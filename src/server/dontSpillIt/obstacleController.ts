// Server obstacle animator ported from the Studio-only
// `ServerScriptService.DontSpillIt.ObstacleController` ModuleScript. It owns
// every moving/hurting hazard inside the active map clone: rotating spatulas,
// rolling cans, moving cutting boards, sliding knives, hammer presses, swinging
// utensil pendulums, periodic stove burners, laser gates, sauce puddles, banana
// peels, SpaceStation sweep rotors / impellers / piston pushers, checkpoints,
// and the finish trigger. Every hazard hit routes through
// SoupManager so spill amount, hazard cooldowns, and elimination all stay
// server-authoritative in one owner, and knockback routes through
// PhysicsCharacterManager when the character is in gameplay-physics mode.
//
// The port keeps the source's exact obstacle prefixes, per-instance attribute
// overrides, timings, amplitudes, and knockback vectors. It reads the
// code-owned `ReplicatedStorage.DontSpillIt.Remotes.Notification` instance by
// name through WaitForChild and a type assertion and never creates or renames a
// remote itself: the server bootstrap ensures that contract before managers
// load, and recreating a separate instance here would disconnect the server
// from the client HUD's notification listener.
//
// The port also intentionally keeps the source's per-map tuning attributes
// (`Amp`, `Spin`, `SpinDir`, `HitPush`, `HitLift`, `HitSpill`, `HitReason`,
// `PivotPos`, `HingeSign`, `StartHot`, `SwingAxis`, `MaxDeg`, `Phase`) because
// the redesigned and later maps rely on them to narrow travel, reverse arm
// rotation, and soften knockback without another code branch per map.

import {
	CHECKPOINT_NAME_PREFIX,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	HINGE_SIGN_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	MAP_COURSE_PATH_FOLDER_NAME,
	MAP_FINISH_ZONE_NAME,
	MAP_OBSTACLES_FOLDER_NAME,
	MAP_START_FINISH_FOLDER_NAME,
	NOTIFICATION_REMOTE_NAME,
	OBSTACLE_AMP_ATTRIBUTE,
	OBSTACLE_HIT_LIFT_ATTRIBUTE,
	OBSTACLE_HIT_PUSH_ATTRIBUTE,
	OBSTACLE_HIT_REASON_ATTRIBUTE,
	OBSTACLE_HIT_SPILL_ATTRIBUTE,
	OBSTACLE_SPIN_ATTRIBUTE,
	OBSTACLE_SPIN_DIR_ATTRIBUTE,
	OBS_BANANA_PEEL_PREFIX,
	OBS_BURNER_FLAME_NAME,
	OBS_BURNER_GLOW_NAME,
	OBS_HAMMER_PRESS_PREFIX,
	OBS_IMPELLER_CAP_NAME,
	OBS_IMPELLER_PREFIX,
	OBS_LASER_GATE_PREFIX,
	OBS_MOVING_BOARD_PREFIX,
	OBS_PISTON_PREFIX,
	OBS_ROLLING_CAN_PREFIX,
	OBS_ROTATING_SPATULA_PREFIX,
	OBS_SAUCE_PUDDLE_PREFIX,
	OBS_SLIDING_KNIFE_PREFIX,
	OBS_STOVE_BURNER_PREFIX,
	OBS_SWEEP_ROTOR_PREFIX,
	OBS_SWINGING_HEAD_NAME,
	OBS_SWINGING_HUB_NAME,
	OBS_SWINGING_PREFIX,
	PIVOT_POS_ATTRIBUTE,
	START_HOT_ATTRIBUTE,
	SWING_AXIS_ATTRIBUTE,
	SWING_MAX_DEG_ATTRIBUTE,
	SWING_PHASE_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { SoupManager } from "server/dontSpillIt/soupManager";
import { IsImmune } from "server/dontSpillIt/powerModifiers";
import { progressCount, ProgressBook, recordCheckpoint, swapProgress } from "./checkpointProgress";

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const notificationInstance = remotesFolder.WaitForChild(NOTIFICATION_REMOTE_NAME);
assert(notificationInstance.IsA("RemoteEvent"), "Expected DontSpillIt.Remotes.Notification RemoteEvent");
const Notification = notificationInstance;

interface PendulumPart {
	part: BasePart;
	relCF: CFrame;
}

interface ModelHazardPart {
	part: BasePart;
	relCF: CFrame;
}

interface RotatingModelHazard {
	model: Model;
	baseCF: CFrame;
	parts: ModelHazardPart[];
	axis: "X" | "Y";
	spin: number;
	dir: number;
}

interface PistonModelHazard {
	model: Model;
	baseCF: CFrame;
	parts: ModelHazardPart[];
	travel: number;
	rate: number;
	phase: number;
	inwardSign: number;
}

interface ImpellerModelHazard {
	model: Model;
	baseCF: CFrame;
	parts: ModelHazardPart[];
	spin: number;
	dir: number;
	angle: number;
	windDir: Vector3;
	windPhase: number;
	windOn: boolean;
}

// Placeholder. SpaceStation's Studio-authored moving assemblies are Models of
// native Parts rather than the single trigger parts used by the older maps.
// These defaults give the new obstacle families motion and knockback until the
// course is playtested; per-model attributes named by the shared contract can
// override them without adding another code branch per map.
const SWEEP_ROTOR_DEFAULT_SPIN = 1.1;
const IMPELLER_DEFAULT_SPIN = 2.4;
const PISTON_DEFAULT_RATE = 4.2;
const PISTON_DEFAULT_TRAVEL = 5.5;
const PISTON_DEFAULT_PHASE_STEP = 0.75;

// The fans are deliberately a timed set piece rather than a touch-only hazard:
// while on they shove every eligible racer in the fan lane hard enough to slide
// them across the deck and lift them over the low rails, then switch off for a
// clear crossing window. Ten seconds on followed by ten seconds off is the
// requested cadence; the model's Phase attribute can stagger individual fans
// later without changing this interval.
const IMPELLER_WIND_ON_SECONDS = 10;
const IMPELLER_WIND_OFF_SECONDS = 10;
const IMPELLER_WIND_CYCLE_SECONDS = IMPELLER_WIND_ON_SECONDS + IMPELLER_WIND_OFF_SECONDS;

// Placeholder. Wind force, lift, and catch volume are first-pass tuning values;
// the fan lane has to reach across the whole deck so a racer cannot simply hug
// the far rail through the active window.
const IMPELLER_WIND_SPEED = 50;
const IMPELLER_WIND_LIFT_SPEED = 26;
const IMPELLER_WIND_RANGE = 34;
const IMPELLER_WIND_LANE_HALF_WIDTH = 7.5;
const IMPELLER_WIND_VERTICAL_RANGE = 8;

interface SpatulaEntry {
	part: BasePart;
	pivCF: CFrame;
	relCF: CFrame;
	dir: number;
	spin: number;
}

interface CanEntry {
	part: BasePart;
	baseCF: CFrame;
	alongX: boolean;
	amp: number;
	phase: number;
}

interface MovingBoardEntry {
	part: BasePart;
	baseCF: CFrame;
	lastPos: Vector3;
	amp: number;
	phase: number;
}

interface KnifeEntry {
	part: BasePart;
	baseCF: CFrame;
	alongX: boolean;
	amp: number;
	phase: number;
}

interface HammerEntry {
	part: BasePart;
	hingeCF: CFrame;
	relCF: CFrame;
	hSign: number;
	phase: number;
	slamming: boolean;
}

interface BurnerEntry {
	part: BasePart;
	flame?: BasePart;
	glow?: PointLight;
	baseFlamePos: Vector3;
	baseFlameSize: Vector3;
	offset: number;
	isHot: boolean;
}

interface PendulumEntry {
	model: Model;
	hubCF: CFrame;
	head: BasePart;
	parts: PendulumPart[];
	axis: string;
	maxRad: number;
	phase: number;
}

interface LaserEntry {
	part: BasePart;
	beams: BasePart[];
	phase: number;
	on: boolean;
}

interface HitPlayer {
	readonly player: Player;
	readonly character: Model;
}

const connections: RBXScriptConnection[] = [];
let running = false;
let activeSessionId = 0;
// Placeholder. Distinct names work across branches without inventing an order, but a
// dead-end toucher can count as ahead of a racer near the finish. Never use this for qualification.
const reachedCP: ProgressBook<Player> = new Map<Player, Set<string>>();
players.PlayerRemoving.Connect((player) => reachedCP.delete(player));

// Lua's `string.find(name, "^PREFIX")` is an anchored literal prefix check.
// Expressing it with `string.sub` avoids working with roblox-ts's LuaTuple
// return from `string.find`, and it matches the convention already used by the
// older ObstacleService port. None of these prefixes contains pattern magic
// characters, so the result is identical.
function hasPrefix(value: string, prefix: string): boolean {
	return string.sub(value, 1, prefix.size()) === prefix;
}

// Attribute reads in the Studio source use `GetAttribute(name) or fallback`.
// Luau treats false and nil as falsy but treats numeric zero as truthy, so the
// port only falls back when the attribute is missing or has the wrong type. A
// per-map tuning attribute whose value is numerically zero must remain zero
// instead of reverting to the default value.
function readNumberAttribute(instance: Instance, attribute: string, fallback: number): number {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "number") ? value : fallback;
}

function readStringAttribute(instance: Instance, attribute: string, fallback: string): string {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "string") ? value : fallback;
}

// Maps may set "Amp" (travel in studs) and "HitReason" (spill message) attributes on an obstacle.
// Without them the original values apply. They exist because the redesigned Giant Kitchen has platforms
// narrower than the default travel, which would otherwise slide clear of the jump that reaches them.
// Swinging and sliding obstacles may also set "HitPush" / "HitLift" (knockback); sliding ones also "HitSpill". The default shove was tuned for wide paths;
// on a small platform it guarantees a fall, so one mistake was charged twice (the hit, then the fall).
function isEligibleInKitchen(player: Player | undefined): player is Player {
	return (
		player !== undefined &&
		player.Parent !== undefined &&
		player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true &&
		player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) === true
	);
}

function getPlayerFromHit(hit: BasePart): HitPlayer | undefined {
	const parent = hit.Parent;
	if (parent === undefined) return undefined;

	let character: Instance | undefined = parent;
	let humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined && character.Parent !== undefined) {
		character = character.Parent;
		humanoid = character.FindFirstChildOfClass("Humanoid");
	}
	if (character === undefined || !character.IsA("Model") || humanoid === undefined || humanoid.Health <= 0) {
		return undefined;
	}

	const player = players.GetPlayerFromCharacter(character);
	if (!isEligibleInKitchen(player)) return undefined;
	return { player, character };
}

function knockPlayer(
	player: Player,
	character: Model,
	awayFromPos: Vector3,
	speed: number,
	up: number | undefined,
	reason: string,
): void {
	if (IsImmune(player)) return;
	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (rootPart === undefined || !rootPart.IsA("BasePart")) return;

	let dir = new Vector3(rootPart.Position.X - awayFromPos.X, 0, rootPart.Position.Z - awayFromPos.Z);
	if (dir.Magnitude < 0.01) dir = new Vector3(1, 0, 0);
	const u = dir.Unit;
	const impulse = u.mul(speed).add(new Vector3(0, up ?? 18, 0));
	const angular = new Vector3(-u.Z, 0.55, u.X).mul(math.clamp(speed * 0.16, 2.5, 8.0));
	if (speed >= 16) {
		const severity = math.clamp(speed / 42, 0.45, 1.35);
		PhysicsCharacterManager.ApplyImpact(player, impulse, angular, severity, reason);
	} else {
		rootPart.AssemblyLinearVelocity = impulse;
	}
}

function stop(): void {
	reachedCP.clear();
	running = false;
	activeSessionId += 1;
	for (const connection of connections) {
		if (connection.Connected) {
			connection.Disconnect();
		}
	}
	connections.clear();
}

function start(mapModel: Model | undefined, speedMult?: number, onPlayerQualified?: (player: Player) => void): void {
	stop();
	if (mapModel === undefined || mapModel.Parent === undefined) return;

	// Capture the narrowed model in a const so the Heartbeat closure can keep
	// checking the exact clone it was started for without re-narrowing a
	// parameter after every yield.
	const activeMap = mapModel;

	running = true;
	const sessionId = activeSessionId;
	const spd = speedMult ?? 1.0;

	const obsFolder = activeMap.FindFirstChild(MAP_OBSTACLES_FOLDER_NAME);
	const pathFolder = activeMap.FindFirstChild(MAP_COURSE_PATH_FOLDER_NAME);
	const sfFolder = activeMap.FindFirstChild(MAP_START_FINISH_FOLDER_NAME);

	const spatulas: SpatulaEntry[] = [];
	const cans: CanEntry[] = [];
	const movingBoards: MovingBoardEntry[] = [];
	const knives: KnifeEntry[] = [];
	const hammers: HammerEntry[] = [];
	const burners: BurnerEntry[] = [];
	const saucePuddles: BasePart[] = [];
	const bananaPeels: BasePart[] = [];
	const pendulums: PendulumEntry[] = [];
	const lasers: LaserEntry[] = [];
	const sweepRotors: RotatingModelHazard[] = [];
	const impellers: ImpellerModelHazard[] = [];
	const pistons: PistonModelHazard[] = [];

	const collectModelHazardParts = (model: Model): ModelHazardPart[] => {
		const baseCF = model.GetPivot();
		const parts: ModelHazardPart[] = [];
		for (const descendant of model.GetDescendants()) {
			if (!descendant.IsA("BasePart")) continue;
			// SpaceStation was imported from Blender as native Parts with
			// CanTouch=false everywhere, so a Touched connection on the arms,
			// fan blades, or piston heads would never fire and no obstacle
			// would spill. Enabling touch on the active-map clone keeps the
			// Studio template untouched and leaves old maps unchanged.
			descendant.CanTouch = true;
			parts.push({ part: descendant, relCF: baseCF.ToObjectSpace(descendant.CFrame) });
		}
		return parts;
	};

	if (obsFolder !== undefined) {
		for (const obs of obsFolder.GetChildren()) {
			if (obs.IsA("Model") && hasPrefix(obs.Name, OBS_SWINGING_PREFIX)) {
				const hub = obs.FindFirstChild(OBS_SWINGING_HUB_NAME);
				const head = obs.FindFirstChild(OBS_SWINGING_HEAD_NAME);
				if (hub !== undefined && hub.IsA("BasePart") && head !== undefined && head.IsA("BasePart")) {
					const parts: PendulumPart[] = [];
					for (const p of obs.GetChildren()) {
						if (p.IsA("BasePart") && p !== hub) {
							parts.push({ part: p, relCF: hub.CFrame.ToObjectSpace(p.CFrame) });
						}
					}
					pendulums.push({
						model: obs,
						hubCF: hub.CFrame,
						head,
						parts,
						axis: readStringAttribute(obs, SWING_AXIS_ATTRIBUTE, "X"),
						maxRad: math.rad(readNumberAttribute(obs, SWING_MAX_DEG_ATTRIBUTE, 44)),
						phase: readNumberAttribute(obs, SWING_PHASE_ATTRIBUTE, 0),
					});
				}
			} else if (obs.IsA("Model") && hasPrefix(obs.Name, OBS_SWEEP_ROTOR_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
					sweepRotors.push({
						model: obs,
						baseCF: obs.GetPivot(),
						parts,
						axis: "Y",
						spin: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, SWEEP_ROTOR_DEFAULT_SPIN),
						dir: readNumberAttribute(
							obs,
							OBSTACLE_SPIN_DIR_ATTRIBUTE,
							sweepRotors.size() % 2 === 0 ? 1 : -1,
						),
					});
				}
			} else if (obs.IsA("Model") && hasPrefix(obs.Name, OBS_IMPELLER_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
					const baseCF = obs.GetPivot();
					// The neon cap sits on the fan's front face. SpaceStation
					// mirrors the cap to the side facing the course, so its
					// local-X sign tells the wind which way to blow across the
					// deck instead of guessing a global direction that would
					// pin racers into the near rail.
					let capSign = 1;
					const cap = obs.FindFirstChild(OBS_IMPELLER_CAP_NAME, true);
					if (cap !== undefined && cap.IsA("BasePart")) {
						const capOffset = baseCF.ToObjectSpace(cap.CFrame).Position.X;
						if (capOffset < 0) capSign = -1;
					}
					const rawWindDir = baseCF.XVector.mul(capSign);
					const flatWindDir = new Vector3(rawWindDir.X, 0, rawWindDir.Z);
					const windDir = flatWindDir.Magnitude > 0.001 ? flatWindDir.Unit : new Vector3(1, 0, 0);
					impellers.push({
						model: obs,
						baseCF,
						parts,
						spin: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, IMPELLER_DEFAULT_SPIN),
						dir: readNumberAttribute(obs, OBSTACLE_SPIN_DIR_ATTRIBUTE, 1),
						angle: 0,
						windDir,
						windPhase: readNumberAttribute(obs, SWING_PHASE_ATTRIBUTE, 0),
						windOn: false,
					});
				}
			} else if (obs.IsA("Model") && hasPrefix(obs.Name, OBS_PISTON_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
					// The assembled piston pose sits at its inward-most point.
					// Averaging the part offsets tells us which local-X sign
					// points into the course, so a piston mounted on the
					// opposite wall retracts away from the path instead of
					// through the wall and back into the player.
					let sumX = 0;
					for (const item of parts) sumX += item.relCF.Position.X;
					pistons.push({
						model: obs,
						baseCF: obs.GetPivot(),
						parts,
						travel: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, PISTON_DEFAULT_TRAVEL),
						rate: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, PISTON_DEFAULT_RATE),
						phase: readNumberAttribute(
							obs,
							SWING_PHASE_ATTRIBUTE,
							pistons.size() * PISTON_DEFAULT_PHASE_STEP,
						),
						inwardSign: sumX >= 0 ? 1 : -1,
					});
				}
			} else if (obs.IsA("BasePart")) {
				const name = obs.Name;
				if (hasPrefix(name, OBS_ROTATING_SPATULA_PREFIX)) {
					const pivAttr = obs.GetAttribute(PIVOT_POS_ATTRIBUTE);
					const pivPos = typeIs(pivAttr, "Vector3") ? pivAttr : obs.Position;
					const pivCF = new CFrame(pivPos);
					spatulas.push({
						part: obs,
						pivCF,
						relCF: pivCF.ToObjectSpace(obs.CFrame),
						// Optional per-map tuning. "Spin" is radians per second and "SpinDir" is 1 or -1. The space map needs both:
						// its arms reach to the deck edge, so at the default speed the tips outrun any player, and neighbouring
						// hammers must turn the same way or their heads pass through each other.
						dir: readNumberAttribute(obs, OBSTACLE_SPIN_DIR_ATTRIBUTE, spatulas.size() % 2 === 0 ? 1 : -1),
						spin: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, 1.45),
					});
				} else if (hasPrefix(name, OBS_ROLLING_CAN_PREFIX)) {
					const alongX = obs.Size.Z > obs.Size.X;
					cans.push({
						part: obs,
						baseCF: obs.CFrame,
						alongX,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, alongX ? 13 : 9.5),
						phase: cans.size() * 1.7,
					});
				} else if (hasPrefix(name, OBS_MOVING_BOARD_PREFIX)) {
					movingBoards.push({
						part: obs,
						baseCF: obs.CFrame,
						lastPos: obs.Position,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, 7.5),
						phase: movingBoards.size() * 2.1,
					});
				} else if (hasPrefix(name, OBS_SLIDING_KNIFE_PREFIX)) {
					const alongX = obs.Size.X > obs.Size.Z;
					knives.push({
						part: obs,
						baseCF: obs.CFrame,
						alongX,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, 8.2),
						phase: knives.size() * 1.9,
					});
				} else if (hasPrefix(name, OBS_HAMMER_PRESS_PREFIX)) {
					// Hinge sits near bottom-back edge so the hammer swings dramatically downward!
					const hSign = readNumberAttribute(obs, HINGE_SIGN_ATTRIBUTE, 1);
					const hingePos = obs.Position.sub(new Vector3(0, obs.Size.Y * 0.42, hSign * obs.Size.Z * 0.35));
					const hingeCF = new CFrame(hingePos);
					hammers.push({
						part: obs,
						hingeCF,
						relCF: hingeCF.ToObjectSpace(obs.CFrame),
						hSign,
						phase: hammers.size() * 1.6,
						slamming: false,
					});
				} else if (hasPrefix(name, OBS_STOVE_BURNER_PREFIX)) {
					const flameInst = obs.FindFirstChild(OBS_BURNER_FLAME_NAME);
					const flame = flameInst !== undefined && flameInst.IsA("BasePart") ? flameInst : undefined;
					const glowInst = flame?.FindFirstChild(OBS_BURNER_GLOW_NAME);
					const glow = glowInst !== undefined && glowInst.IsA("PointLight") ? glowInst : undefined;
					burners.push({
						part: obs,
						flame,
						glow,
						baseFlamePos: flame !== undefined ? flame.Position : obs.Position,
						baseFlameSize: flame !== undefined ? flame.Size : new Vector3(1.4, 10, 10),
						offset: obs.GetAttribute(START_HOT_ATTRIBUTE) === true ? 2.5 : 0.0,
						isHot: false,
					});
				} else if (hasPrefix(name, OBS_LASER_GATE_PREFIX)) {
					// An invisible trigger; its child parts are the visible beams, switched on and off together.
					const beams: BasePart[] = [];
					for (const descendant of obs.GetDescendants()) {
						if (descendant.IsA("BasePart")) {
							beams.push(descendant);
						}
					}
					lasers.push({
						part: obs,
						beams,
						phase: readNumberAttribute(obs, SWING_PHASE_ATTRIBUTE, 0),
						on: true,
					});
				} else if (hasPrefix(name, OBS_SAUCE_PUDDLE_PREFIX)) {
					saucePuddles.push(obs);
				} else if (hasPrefix(name, OBS_BANANA_PEEL_PREFIX)) {
					bananaPeels.push(obs);
				}
			}
		}
	}

	const bindHitHazard = (
		part: BasePart,
		spillAmt: number,
		reason: string,
		knockSpd: number,
		upSpd: number,
		cooldown: number,
		extraCheck?: () => boolean,
		hazardKey?: string,
	): void => {
		connections.push(
			part.Touched.Connect((hit) => {
				if (!running) return;
				if (extraCheck !== undefined && !extraCheck()) return;
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) return;
				// Multi-part model hazards share one model key so one pass through
				// a rotor or fan does not spill once per touching segment; the
				// single-part hazards keep their part-name key.
				const spilled = SoupManager.SpillSoup(
					hitInfo.player,
					spillAmt,
					reason,
					hazardKey ?? part.Name,
					cooldown,
				);
				if (spilled) {
					knockPlayer(hitInfo.player, hitInfo.character, part.Position, knockSpd, upSpd, reason);
				}
			}),
		);
	};

	for (const s of spatulas) {
		bindHitHazard(
			s.part,
			DontSpillItConfig.HAZARD_SPILL.RotatingSpatula,
			readStringAttribute(s.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Whacked by Giant Spatula!"),
			readNumberAttribute(s.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 42),
			readNumberAttribute(s.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
		);
	}
	for (const c of cans) {
		bindHitHazard(c.part, DontSpillItConfig.HAZARD_SPILL.RollingCan, "Flattened by Rolling Can!", 44, 18, 1.1);
	}
	for (const k of knives) {
		bindHitHazard(
			k.part,
			readNumberAttribute(k.part, OBSTACLE_HIT_SPILL_ATTRIBUTE, DontSpillItConfig.HAZARD_SPILL.SlidingKnife),
			readStringAttribute(k.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Clipped by Chef's Knife!"),
			readNumberAttribute(k.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 46),
			readNumberAttribute(k.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
		);
	}
	for (const l of lasers) {
		bindHitHazard(
			l.part,
			readNumberAttribute(l.part, OBSTACLE_HIT_SPILL_ATTRIBUTE, 14),
			readStringAttribute(l.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Zapped by a Laser!"),
			readNumberAttribute(l.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 30),
			readNumberAttribute(l.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16),
			1.1,
			() => l.on,
		);
	}
	for (const h of hammers) {
		bindHitHazard(
			h.part,
			DontSpillItConfig.HAZARD_SPILL.HammerPress,
			"Smashed by Hammer Press!",
			48,
			16,
			1.2,
			() => h.slamming,
		);
	}
	for (const pen of pendulums) {
		bindHitHazard(
			pen.head,
			DontSpillItConfig.HAZARD_SPILL.RotatingSpatula,
			readStringAttribute(pen.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Swiped by Giant Rolling Pin!"),
			readNumberAttribute(pen.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 46),
			readNumberAttribute(pen.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
		);
	}
	for (const rotor of sweepRotors) {
		const spill = readNumberAttribute(
			rotor.model,
			OBSTACLE_HIT_SPILL_ATTRIBUTE,
			DontSpillItConfig.HAZARD_SPILL.SweepRotor,
		);
		const reason = readStringAttribute(rotor.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Swept by a Sweep Rotor!");
		const push = readNumberAttribute(rotor.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 28);
		const lift = readNumberAttribute(rotor.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16);
		for (const item of rotor.parts) {
			bindHitHazard(item.part, spill, reason, push, lift, 1.1, undefined, rotor.model.Name);
		}
	}
	for (const impeller of impellers) {
		const spill = readNumberAttribute(
			impeller.model,
			OBSTACLE_HIT_SPILL_ATTRIBUTE,
			DontSpillItConfig.HAZARD_SPILL.Impeller,
		);
		const reason = readStringAttribute(
			impeller.model,
			OBSTACLE_HIT_REASON_ATTRIBUTE,
			"Caught by a Ventilation Fan!",
		);
		const push = readNumberAttribute(impeller.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 22);
		const lift = readNumberAttribute(impeller.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 14);
		for (const item of impeller.parts) {
			bindHitHazard(item.part, spill, reason, push, lift, 1.1, () => impeller.windOn, impeller.model.Name);
		}
	}
	for (const piston of pistons) {
		const spill = readNumberAttribute(
			piston.model,
			OBSTACLE_HIT_SPILL_ATTRIBUTE,
			DontSpillItConfig.HAZARD_SPILL.Piston,
		);
		const reason = readStringAttribute(piston.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Punched by a Piston Pusher!");
		const push = readNumberAttribute(piston.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 34);
		const lift = readNumberAttribute(piston.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16);
		for (const item of piston.parts) {
			bindHitHazard(item.part, spill, reason, push, lift, 1.2, undefined, piston.model.Name);
		}
	}
	for (const peel of bananaPeels) {
		connections.push(
			peel.Touched.Connect((hit) => {
				if (!running) return;
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) return;
				const spilled = SoupManager.SpillSoup(
					hitInfo.player,
					DontSpillItConfig.HAZARD_SPILL.BananaPeel,
					"Slipped on a Banana Peel!",
					peel.Name,
					1.6,
				);
				if (spilled) {
					const rootPart = hitInfo.character.FindFirstChild("HumanoidRootPart");
					if (rootPart !== undefined && rootPart.IsA("BasePart")) {
						const slideDir = rootPart.CFrame.LookVector.add(
							new Vector3(math.random(-5, 5) * 0.1, 0, math.random(-5, 5) * 0.1),
						);
						rootPart.AssemblyLinearVelocity = slideDir.Unit.mul(36).add(new Vector3(0, 16, 0));
					}
				}
			}),
		);
	}

	// Checkpoints
	if (pathFolder !== undefined) {
		for (const p of pathFolder.GetChildren()) {
			if (p.IsA("BasePart") && hasPrefix(p.Name, CHECKPOINT_NAME_PREFIX)) {
				// A fresh native-Part import can leave CanTouch=false, which
				// would silently disable checkpoint registration. The active
				// map clone is the right place to repair it: the template and
				// the archived maps stay untouched.
				p.CanTouch = true;
				connections.push(
					p.Touched.Connect((hit) => {
						if (!running || sessionId !== activeSessionId) return;
						const hitInfo = getPlayerFromHit(hit);
						if (hitInfo === undefined) return;
						if (recordCheckpoint(reachedCP, hitInfo.player, p.Name)) {
							SoupManager.SetCheckpoint(
								hitInfo.player,
								new CFrame(p.Position.add(new Vector3(0, 4.5, 0))),
							);
							Notification.FireClient(hitInfo.player, "CHECKPOINT REACHED!", "Checkpoint");
						}
					}),
				);
			}
		}
	}

	// Finish Zone
	const finishZone = sfFolder?.FindFirstChild(MAP_FINISH_ZONE_NAME);
	if (finishZone !== undefined && finishZone.IsA("BasePart")) {
		// Same import caveat as the hazards and checkpoints: SpaceStation's
		// FinishZone arrived with CanTouch=false, so without this a racer could
		// cross the finish line and never qualify.
		finishZone.CanTouch = true;
		connections.push(
			finishZone.Touched.Connect((hit) => {
				if (!running) return;
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) return;
				if (onPlayerQualified !== undefined) onPlayerQualified(hitInfo.player);
			}),
		);
	}

	let elapsed = 0;
	let hazardTick = 0;
	connections.push(
		runService.Heartbeat.Connect((dt) => {
			if (!running || sessionId !== activeSessionId) return;
			if (activeMap.Parent === undefined) {
				stop();
				return;
			}
			elapsed += dt;

			// 1. True Hub-Centered Rotating Spatulas
			for (const s of spatulas) {
				if (s.part.Parent !== undefined) {
					s.part.CFrame = s.pivCF.mul(CFrame.Angles(0, elapsed * s.spin * spd * s.dir, 0)).mul(s.relCF);
				}
			}

			// 2. Rolling Cans
			for (const c of cans) {
				if (c.part.Parent !== undefined) {
					const phase = elapsed * 1.35 * spd + c.phase;
					const offset = math.sin(phase) * c.amp;
					const rollAngle = offset * 0.35;
					if (c.alongX) {
						c.part.CFrame = c.baseCF.add(new Vector3(offset, 0, 0)).mul(CFrame.Angles(0, 0, -rollAngle));
					} else {
						c.part.CFrame = c.baseCF.add(new Vector3(0, 0, offset)).mul(CFrame.Angles(rollAngle, 0, 0));
					}
				}
			}

			// 3. Moving Cutting Boards (velocity carry)
			for (const mb of movingBoards) {
				if (mb.part.Parent !== undefined) {
					const offset = math.sin(elapsed * 1.15 * spd + mb.phase) * mb.amp;
					const newPos = mb.baseCF.Position.add(new Vector3(0, 0, offset));
					const vel = newPos.sub(mb.lastPos).div(math.max(dt, 0.005));
					mb.part.CFrame = new CFrame(newPos).mul(mb.baseCF.sub(mb.baseCF.Position));
					mb.part.AssemblyLinearVelocity = vel;
					mb.lastPos = newPos;
				}
			}

			// 4. Sliding Knives
			for (const k of knives) {
				if (k.part.Parent !== undefined) {
					const offset = math.sin(elapsed * 2.0 * spd + k.phase) * k.amp;
					if (k.alongX) {
						k.part.CFrame = k.baseCF.add(new Vector3(offset, 0, 0));
					} else {
						k.part.CFrame = k.baseCF.add(new Vector3(0, 0, offset));
					}
				}
			}

			// 5. Hinged Hammer Presses (wind up back -> fast slam -> hold -> raise!)
			for (const h of hammers) {
				if (h.part.Parent !== undefined) {
					const cycle = (elapsed * spd + h.phase) % 3.2;
					let angle = 0;
					if (cycle < 1.3) {
						angle = math.rad(-26);
						h.slamming = false;
					} else if (cycle < 1.55) {
						const t = (cycle - 1.3) / 0.25;
						angle = math.rad(-26 + 34 * (t * t));
						h.slamming = true;
					} else if (cycle < 2.2) {
						angle = math.rad(8);
						h.slamming = true;
					} else {
						const t = (cycle - 2.2) / 1.0;
						angle = math.rad(8 - 34 * t);
						h.slamming = false;
					}
					h.part.CFrame = h.hingeCF.mul(CFrame.Angles(angle * (h.hSign ?? 1), 0, 0)).mul(h.relCF);
				}
			}

			// 6. Giant Swinging Utensil Pendulums
			for (const pen of pendulums) {
				const swingAngle = math.sin(elapsed * 1.85 * spd + pen.phase) * pen.maxRad;
				const rotCF =
					pen.axis === "Z"
						? pen.hubCF.mul(CFrame.Angles(0, 0, swingAngle))
						: pen.hubCF.mul(CFrame.Angles(swingAngle, 0, 0));
				for (const item of pen.parts) {
					if (item.part.Parent !== undefined) {
						item.part.CFrame = rotCF.mul(item.relCF);
					}
				}
			}

			// 7. Periodic Stove Burners
			for (const b of burners) {
				if (b.flame !== undefined && b.flame.Parent !== undefined) {
					const cyc = (elapsed * spd + b.offset) % 5.0;
					if (cyc < 2.3) {
						b.isHot = false;
						b.flame.Color = Color3.fromRGB(45, 165, 255);
						b.flame.Size = b.baseFlameSize;
						b.flame.Position = b.baseFlamePos;
						if (b.glow !== undefined) {
							b.glow.Color = Color3.fromRGB(60, 175, 255);
							b.glow.Brightness = 1.2;
						}
					} else if (cyc < 3.1) {
						b.isHot = false;
						const flash = math.sin(elapsed * 24) > 0;
						b.flame.Color = flash ? Color3.fromRGB(255, 220, 40) : Color3.fromRGB(255, 140, 20);
						b.flame.Size = b.baseFlameSize.add(new Vector3(0.8, 0.8, 0.8));
						if (b.glow !== undefined) {
							b.glow.Color = Color3.fromRGB(255, 200, 40);
							b.glow.Brightness = 2.0;
						}
					} else {
						b.isHot = true;
						b.flame.Color = Color3.fromRGB(255, 78, 12);
						b.flame.Size = b.baseFlameSize.add(new Vector3(2.8, 1.4, 1.4));
						b.flame.Position = b.baseFlamePos.add(new Vector3(0, 1.2, 0));
						if (b.glow !== undefined) {
							b.glow.Color = Color3.fromRGB(255, 92, 16);
							b.glow.Brightness = 3.2;
						}
					}
				}
			}

			// 7b. Laser gates: beams on for most of a cycle, then a gap to run through.
			// Placeholder: cycle and gap lengths are estimates that have not been playtested.
			for (const l of lasers) {
				const on = (elapsed * spd + l.phase) % 3.4 < 2.0;
				if (on !== l.on) {
					l.on = on;
					for (const b of l.beams) {
						b.Transparency = on ? 0 : 1;
					}
				}
			}

			// 7c. SpaceStation native-Part moving hazard assemblies.
			// Rotors turn around their model pivot's vertical axis, ventilation
			// fans around their local X axis, and piston pushers slide along the
			// local X sign that points into the course. Animating every part
			// relative to one stored pivot keeps the multi-part geometry welded
			// visually even though the Studio import left the parts separate.
			for (const rotor of sweepRotors) {
				const angle = elapsed * rotor.spin * spd * rotor.dir;
				const rotCF = rotor.baseCF.mul(CFrame.Angles(0, angle, 0));
				for (const item of rotor.parts) {
					if (item.part.Parent !== undefined) {
						item.part.CFrame = rotCF.mul(item.relCF);
					}
				}
			}
			for (const impeller of impellers) {
				const cycle = (elapsed * spd + impeller.windPhase) % IMPELLER_WIND_CYCLE_SECONDS;
				const on = cycle < IMPELLER_WIND_ON_SECONDS;
				impeller.windOn = on;
				if (!on) continue;
				// Keep the accumulated angle across off windows so a fan resumes
				// from where it stopped instead of jumping when it switches on.
				impeller.angle += dt * impeller.spin * spd * impeller.dir;
				const rotCF = impeller.baseCF.mul(CFrame.Angles(impeller.angle, 0, 0));
				for (const item of impeller.parts) {
					if (item.part.Parent !== undefined) {
						item.part.CFrame = rotCF.mul(item.relCF);
					}
				}
			}
			for (const piston of pistons) {
				const extension = 0.5 + 0.5 * math.sin(elapsed * piston.rate * spd + piston.phase);
				const retract = piston.travel * (1 - extension);
				const slideCF = piston.baseCF.mul(new CFrame(new Vector3(-piston.inwardSign * retract, 0, 0)));
				for (const item of piston.parts) {
					if (item.part.Parent !== undefined) {
						item.part.CFrame = slideCF.mul(item.relCF);
					}
				}
			}

			// 8. Area Hazard Checks (Sauce Puddles & Hot Burners at 5 Hz)
			hazardTick += dt;
			if (hazardTick >= 0.2) {
				hazardTick = 0;
				for (const player of players.GetPlayers()) {
					if (!isEligibleInKitchen(player)) continue;
					const character = player.Character;
					if (character === undefined) continue;
					const rootPart = character.FindFirstChild("HumanoidRootPart");
					if (rootPart === undefined || !rootPart.IsA("BasePart")) continue;
					const st = SoupManager.GetState(player);
					if (st === undefined || st.eliminated || st.qualified) continue;

					const pos = rootPart.Position;
					if (!IsImmune(player)) {
						for (const impeller of impellers) {
							if (!impeller.windOn) continue;
							const rel = pos.sub(impeller.baseCF.Position);
							const forward = rel.Dot(impeller.windDir);
							if (forward < 0 || forward > IMPELLER_WIND_RANGE) continue;
							const lateral = rel.Dot(impeller.baseCF.ZVector);
							if (math.abs(lateral) > IMPELLER_WIND_LANE_HALF_WIDTH) continue;
							const vertical = rel.Dot(impeller.baseCF.YVector);
							if (math.abs(vertical) > IMPELLER_WIND_VERTICAL_RANGE) continue;
							// The fan's wind is a continuous shove, not a touch
							// event: setting horizontal velocity every hazard tick
							// overwhelms walking speed and carries the character
							// across the deck, while the lift target lets the
							// gust clear the low side rails so a caught racer can
							// actually fall instead of being pinned forever.
							const vel = rootPart.AssemblyLinearVelocity;
							rootPart.AssemblyLinearVelocity = new Vector3(
								impeller.windDir.X * IMPELLER_WIND_SPEED,
								math.max(vel.Y, IMPELLER_WIND_LIFT_SPEED),
								impeller.windDir.Z * IMPELLER_WIND_SPEED,
							);
							break;
						}
					}
					for (const pud of saucePuddles) {
						const dx = math.abs(pos.X - pud.Position.X);
						const dz = math.abs(pos.Z - pud.Position.Z);
						const dy = math.abs(pos.Y - pud.Position.Y);
						if (dx < pud.Size.X * 0.44 && dz < pud.Size.Z * 0.44 && dy < 4.5) {
							if (
								SoupManager.SpillSoup(
									player,
									DontSpillItConfig.HAZARD_SPILL.SaucePuddle,
									"Slipped in Sauce!",
									pud.Name,
									0.9,
								)
							) {
								const vel = rootPart.AssemblyLinearVelocity;
								if (vel.Magnitude > 2) {
									rootPart.AssemblyLinearVelocity = new Vector3(vel.X * 1.32, vel.Y, vel.Z * 1.32);
								}
							}
						}
					}
					for (const b of burners) {
						if (b.isHot) {
							const distXZ = new Vector2(pos.X - b.part.Position.X, pos.Z - b.part.Position.Z).Magnitude;
							const dy = math.abs(pos.Y - b.part.Position.Y);
							if (distXZ < b.part.Size.X * 0.48 && dy < 5.5) {
								if (
									SoupManager.SpillSoup(
										player,
										DontSpillItConfig.HAZARD_SPILL.StoveBurner,
										"Scorched on Stove Burner!",
										b.part.Name,
										1.1,
									)
								) {
									knockPlayer(player, character, b.part.Position, 26, 30, "StoveBurner");
								}
							}
						}
					}
				}
			}
		}),
	);
}

export const ObstacleController = {
	GetProgress: (player: Player) => progressCount(reachedCP, player),
	// Reversal hands each racer the other's checkpoint history together with the
	// position swap so the count and the body never disagree after a swap; see
	// swapProgress in checkpointProgress for the rejected-use bug this prevents.
	SwapProgress: (a: Player, b: Player) => swapProgress(reachedCP, a, b),
	Stop: stop,
	Start: start,
};
