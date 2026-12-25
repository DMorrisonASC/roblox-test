import {
	CHECKPOINT_NAME_PREFIX,
	HINGE_SIGN_ATTRIBUTE,
	MAP_COURSE_PATH_FOLDER_NAME,
	MAP_FINISH_ZONE_NAME,
	MAP_OBSTACLES_FOLDER_NAME,
	MAP_START_FINISH_FOLDER_NAME,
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
import { progressCount, ProgressBook, recordCheckpoint, swapProgress } from "server/dontSpillIt/checkpointProgress";
import { logInfo } from "shared/logger";

export type HazardKind =
	| "RotatingSpatula"
	| "RollingCan"
	| "SlidingKnife"
	| "HammerPress"
	| "SaucePuddle"
	| "BananaPeel"
	| "StoveBurner"
	| "SweepRotor"
	| "Impeller"
	| "Piston";

export interface HazardHitEvent {
	readonly player: Player;
	readonly character: Model;
	readonly kind: HazardKind;
	readonly partName: string;
	readonly reason: string;
	readonly knockSpeed: number;
	readonly upSpeed: number;
	readonly awayFromPos: Vector3;
	readonly spillOverride?: number;
}

export interface ObstacleStartOptions {
	readonly speedMultiplier?: number;
	// Optional callbacks allow future Soup/Physics/Round services to react to
	// obstacle hits, checkpoints, and finish crossings without coupling
	// ObstacleService to unported Studio gameplay scripts.
	readonly onHazardHit?: (event: HazardHitEvent) => void;
	readonly onCheckpointReached?: (player: Player, checkpointName: string, respawnCFrame: CFrame) => void;
	readonly onPlayerQualified?: (player: Player) => void;
}

interface SpatulaEntry {
	part: BasePart;
	pivCF: CFrame;
	relCF: CFrame;
	dir: number;
	spin: number;
}

interface ModelHazardPart {
	part: BasePart;
	relCF: CFrame;
}

interface RotatingModelHazard {
	model: Model;
	baseCF: CFrame;
	parts: ModelHazardPart[];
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

interface LaserEntry {
	part: BasePart;
	beams: BasePart[];
	phase: number;
	on: boolean;
}

const SWEEP_ROTOR_DEFAULT_SPIN = 1.1;
const IMPELLER_DEFAULT_SPIN = 2.4;
const PISTON_DEFAULT_RATE = 4.2;
const PISTON_DEFAULT_TRAVEL = 5.5;
const PISTON_DEFAULT_PHASE_STEP = 0.75;
const IMPELLER_WIND_ON_SECONDS = 10;
const IMPELLER_WIND_OFF_SECONDS = 10;
const IMPELLER_WIND_CYCLE_SECONDS = IMPELLER_WIND_ON_SECONDS + IMPELLER_WIND_OFF_SECONDS;
const IMPELLER_WIND_SPEED = 50;
const IMPELLER_WIND_LIFT_SPEED = 26;
const IMPELLER_WIND_RANGE = 34;
const IMPELLER_WIND_LANE_HALF_WIDTH = 7.5;
const IMPELLER_WIND_VERTICAL_RANGE = 8;

function readNumberAttribute(instance: Instance, attribute: string, fallback: number): number {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "number") ? value : fallback;
}

function readStringAttribute(instance: Instance, attribute: string, fallback: string): string {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "string") ? value : fallback;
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

interface PendulumPart {
	part: BasePart;
	relCF: CFrame;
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

const players = game.GetService("Players");
const runService = game.GetService("RunService");

const connections: RBXScriptConnection[] = [];
const hazardCooldowns = new Map<string, number>();
const reachedCheckpoints: ProgressBook<Player> = new Map<Player, Set<string>>();
let running = false;
let activeSessionId = 0;

function startsWith(value: string, prefix: string): boolean {
	return string.sub(value, 1, prefix.size()) === prefix;
}

interface HitPlayer {
	readonly player: Player;
	readonly character: Model;
}

function getPlayerFromHit(hit: BasePart): HitPlayer | undefined {
	const parent = hit.Parent;
	if (parent === undefined) {
		return undefined;
	}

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
	if (player === undefined) {
		return undefined;
	}

	return { player, character };
}

function canTriggerHazard(player: Player, partName: string, cooldownSeconds: number): boolean {
	const now = os.clock();
	const key = `${player.UserId}_${partName}`;
	const last = hazardCooldowns.get(key);
	if (last !== undefined && now - last < cooldownSeconds) {
		return false;
	}
	hazardCooldowns.set(key, now);
	return true;
}

function applyKnockVelocity(character: Model, awayFromPos: Vector3, speed: number, up: number): void {
	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (rootPart === undefined || !rootPart.IsA("BasePart")) {
		return;
	}
	const dir = new Vector3(rootPart.Position.X - awayFromPos.X, 0, rootPart.Position.Z - awayFromPos.Z);
	const unit = dir.Magnitude < 0.01 ? new Vector3(1, 0, 0) : dir.Unit;
	rootPart.AssemblyLinearVelocity = unit.mul(speed).add(new Vector3(0, up, 0));
}

function stop(): void {
	running = false;
	activeSessionId += 1;
	for (const connection of connections) {
		if (connection.Connected) {
			connection.Disconnect();
		}
	}
	connections.clear();
	hazardCooldowns.clear();
	reachedCheckpoints.clear();
}

// Start animating all map obstacles, checkpoints, and the FinishZone inside
// the active map clone. Faithfully translates Studio's ObstacleController.lua
// obstacle timings, amplitudes, and prefix conventions while exposing narrow
// callbacks instead of depending on unported Studio gameplay scripts.
function start(mapModel: Model | undefined, options: ObstacleStartOptions = {}): void {
	stop();
	if (mapModel === undefined) {
		warn("[ObstacleService] start called with undefined mapModel — skipping obstacle binding");
		return;
	}

	running = true;
	const mySessionId = activeSessionId;
	const spd = options.speedMultiplier ?? 1.0;

	const obsFolder = mapModel.FindFirstChild(MAP_OBSTACLES_FOLDER_NAME);
	const pathFolder = mapModel.FindFirstChild(MAP_COURSE_PATH_FOLDER_NAME);
	const sfFolder = mapModel.FindFirstChild(MAP_START_FINISH_FOLDER_NAME);

	if (obsFolder === undefined) {
		warn(`[ObstacleService] '${MAP_OBSTACLES_FOLDER_NAME}' folder missing inside map '${mapModel.Name}'`);
	}
	if (pathFolder === undefined) {
		warn(`[ObstacleService] '${MAP_COURSE_PATH_FOLDER_NAME}' folder missing inside map '${mapModel.Name}'`);
	}
	if (sfFolder === undefined) {
		warn(`[ObstacleService] '${MAP_START_FINISH_FOLDER_NAME}' folder missing inside map '${mapModel.Name}'`);
	}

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
			descendant.CanTouch = true;
			parts.push({ part: descendant, relCF: baseCF.ToObjectSpace(descendant.CFrame) });
		}
		return parts;
	};

	if (obsFolder !== undefined) {
		for (const obs of obsFolder.GetChildren()) {
			if (obs.IsA("Model") && startsWith(obs.Name, OBS_SWINGING_PREFIX)) {
				const hub = obs.FindFirstChild(OBS_SWINGING_HUB_NAME);
				const head = obs.FindFirstChild(OBS_SWINGING_HEAD_NAME);
				if (hub !== undefined && hub.IsA("BasePart") && head !== undefined && head.IsA("BasePart")) {
					const parts: PendulumPart[] = [];
					for (const child of obs.GetChildren()) {
						if (child.IsA("BasePart") && child !== hub) {
							parts.push({ part: child, relCF: hub.CFrame.ToObjectSpace(child.CFrame) });
						}
					}
					const axisAttr = obs.GetAttribute(SWING_AXIS_ATTRIBUTE);
					const maxDegAttr = obs.GetAttribute(SWING_MAX_DEG_ATTRIBUTE);
					const phaseAttr = obs.GetAttribute(SWING_PHASE_ATTRIBUTE);
					pendulums.push({
						model: obs,
						hubCF: hub.CFrame,
						head,
						parts,
						axis: typeIs(axisAttr, "string") ? axisAttr : "X",
						maxRad: math.rad(typeIs(maxDegAttr, "number") ? maxDegAttr : 44),
						phase: typeIs(phaseAttr, "number") ? phaseAttr : 0,
					});
				}
			} else if (obs.IsA("Model") && startsWith(obs.Name, OBS_SWEEP_ROTOR_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
					sweepRotors.push({
						model: obs,
						baseCF: obs.GetPivot(),
						parts,
						spin: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, SWEEP_ROTOR_DEFAULT_SPIN),
						dir: readNumberAttribute(
							obs,
							OBSTACLE_SPIN_DIR_ATTRIBUTE,
							sweepRotors.size() % 2 === 0 ? 1 : -1,
						),
					});
				}
			} else if (obs.IsA("Model") && startsWith(obs.Name, OBS_IMPELLER_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
					const baseCF = obs.GetPivot();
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
			} else if (obs.IsA("Model") && startsWith(obs.Name, OBS_PISTON_PREFIX)) {
				const parts = collectModelHazardParts(obs);
				if (parts.size() > 0) {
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
				if (startsWith(name, OBS_ROTATING_SPATULA_PREFIX)) {
					const pivAttr = obs.GetAttribute(PIVOT_POS_ATTRIBUTE);
					const pivPos = typeIs(pivAttr, "Vector3") ? pivAttr : obs.Position;
					const pivCF = new CFrame(pivPos);
					spatulas.push({
						part: obs,
						pivCF,
						relCF: pivCF.ToObjectSpace(obs.CFrame),
						dir: readNumberAttribute(obs, OBSTACLE_SPIN_DIR_ATTRIBUTE, spatulas.size() % 2 === 0 ? 1 : -1),
						spin: readNumberAttribute(obs, OBSTACLE_SPIN_ATTRIBUTE, 1.45),
					});
				} else if (startsWith(name, OBS_ROLLING_CAN_PREFIX)) {
					const alongX = obs.Size.Z > obs.Size.X;
					cans.push({
						part: obs,
						baseCF: obs.CFrame,
						alongX,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, alongX ? 13 : 9.5),
						phase: cans.size() * 1.7,
					});
				} else if (startsWith(name, OBS_MOVING_BOARD_PREFIX)) {
					movingBoards.push({
						part: obs,
						baseCF: obs.CFrame,
						lastPos: obs.Position,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, 7.5),
						phase: movingBoards.size() * 2.1,
					});
				} else if (startsWith(name, OBS_SLIDING_KNIFE_PREFIX)) {
					const alongX = obs.Size.X > obs.Size.Z;
					knives.push({
						part: obs,
						baseCF: obs.CFrame,
						alongX,
						amp: readNumberAttribute(obs, OBSTACLE_AMP_ATTRIBUTE, 8.2),
						phase: knives.size() * 1.9,
					});
				} else if (startsWith(name, OBS_HAMMER_PRESS_PREFIX)) {
					const hSignAttr = obs.GetAttribute(HINGE_SIGN_ATTRIBUTE);
					const hSign = typeIs(hSignAttr, "number") ? hSignAttr : 1;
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
				} else if (startsWith(name, OBS_STOVE_BURNER_PREFIX)) {
					const flameInst = obs.FindFirstChild(OBS_BURNER_FLAME_NAME);
					const flame = flameInst !== undefined && flameInst.IsA("BasePart") ? flameInst : undefined;
					const glowInst = flame?.FindFirstChild(OBS_BURNER_GLOW_NAME);
					const glow = glowInst !== undefined && glowInst.IsA("PointLight") ? glowInst : undefined;
					const startHot = obs.GetAttribute(START_HOT_ATTRIBUTE) === true;
					burners.push({
						part: obs,
						flame,
						glow,
						baseFlamePos: flame !== undefined ? flame.Position : obs.Position,
						baseFlameSize: flame !== undefined ? flame.Size : new Vector3(1.4, 10, 10),
						offset: startHot ? 2.5 : 0.0,
						isHot: false,
					});
				} else if (startsWith(name, OBS_LASER_GATE_PREFIX)) {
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
				} else if (startsWith(name, OBS_SAUCE_PUDDLE_PREFIX)) {
					saucePuddles.push(obs);
				} else if (startsWith(name, OBS_BANANA_PEEL_PREFIX)) {
					bananaPeels.push(obs);
				}
			}
		}
	}

	const dispatchHazard = (
		player: Player,
		character: Model,
		kind: HazardKind,
		partName: string,
		reason: string,
		awayFromPos: Vector3,
		knockSpeed: number,
		upSpeed: number,
		cooldown: number,
		spillOverride?: number,
	): boolean => {
		if (!canTriggerHazard(player, partName, cooldown)) {
			return false;
		}
		if (options.onHazardHit !== undefined) {
			options.onHazardHit({
				player,
				character,
				kind,
				partName,
				reason,
				knockSpeed,
				upSpeed,
				awayFromPos,
				spillOverride,
			});
		} else if (knockSpeed > 0) {
			applyKnockVelocity(character, awayFromPos, knockSpeed, upSpeed);
		}
		return true;
	};

	const bindTouchHazard = (
		part: BasePart,
		kind: HazardKind,
		reason: string,
		knockSpeed: number,
		upSpeed: number,
		cooldown: number,
		extraCheck?: () => boolean,
		hazardKey?: string,
		spillOverride?: number,
	): void => {
		connections.push(
			part.Touched.Connect((hit) => {
				if (!running) {
					return;
				}
				if (extraCheck !== undefined && !extraCheck()) {
					return;
				}
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) {
					return;
				}
				dispatchHazard(
					hitInfo.player,
					hitInfo.character,
					kind,
					hazardKey ?? part.Name,
					reason,
					part.Position,
					knockSpeed,
					upSpeed,
					cooldown,
					spillOverride,
				);
			}),
		);
	};

	for (const s of spatulas) {
		bindTouchHazard(
			s.part,
			"RotatingSpatula",
			readStringAttribute(s.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Whacked by Giant Spatula!"),
			readNumberAttribute(s.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 42),
			readNumberAttribute(s.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
		);
	}
	for (const c of cans) {
		bindTouchHazard(c.part, "RollingCan", "Flattened by Rolling Can!", 44, 18, 1.1);
	}
	for (const k of knives) {
		const spillOv = k.part.GetAttribute(OBSTACLE_HIT_SPILL_ATTRIBUTE);
		bindTouchHazard(
			k.part,
			"SlidingKnife",
			readStringAttribute(k.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Clipped by Chef's Knife!"),
			readNumberAttribute(k.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 46),
			readNumberAttribute(k.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
			undefined,
			undefined,
			typeIs(spillOv, "number") ? spillOv : undefined,
		);
	}
	for (const l of lasers) {
		bindTouchHazard(
			l.part,
			"SlidingKnife",
			readStringAttribute(l.part, OBSTACLE_HIT_REASON_ATTRIBUTE, "Zapped by a Laser!"),
			readNumberAttribute(l.part, OBSTACLE_HIT_PUSH_ATTRIBUTE, 30),
			readNumberAttribute(l.part, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16),
			1.1,
			() => l.on,
			undefined,
			readNumberAttribute(l.part, OBSTACLE_HIT_SPILL_ATTRIBUTE, 14),
		);
	}
	for (const h of hammers) {
		bindTouchHazard(h.part, "HammerPress", "Smashed by Hammer Press!", 48, 16, 1.2, () => h.slamming);
	}
	for (const pen of pendulums) {
		bindTouchHazard(
			pen.head,
			"RotatingSpatula",
			readStringAttribute(pen.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Swiped by Giant Rolling Pin!"),
			readNumberAttribute(pen.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 46),
			readNumberAttribute(pen.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 20),
			1.1,
		);
	}
	for (const rotor of sweepRotors) {
		const spillOv = rotor.model.GetAttribute(OBSTACLE_HIT_SPILL_ATTRIBUTE);
		const reason = readStringAttribute(rotor.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Swept by a Sweep Rotor!");
		const push = readNumberAttribute(rotor.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 28);
		const lift = readNumberAttribute(rotor.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16);
		for (const item of rotor.parts) {
			bindTouchHazard(
				item.part,
				"SweepRotor",
				reason,
				push,
				lift,
				1.1,
				undefined,
				rotor.model.Name,
				typeIs(spillOv, "number") ? spillOv : undefined,
			);
		}
	}
	for (const impeller of impellers) {
		const spillOv = impeller.model.GetAttribute(OBSTACLE_HIT_SPILL_ATTRIBUTE);
		const reason = readStringAttribute(
			impeller.model,
			OBSTACLE_HIT_REASON_ATTRIBUTE,
			"Caught by a Ventilation Fan!",
		);
		const push = readNumberAttribute(impeller.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 22);
		const lift = readNumberAttribute(impeller.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 14);
		for (const item of impeller.parts) {
			bindTouchHazard(
				item.part,
				"Impeller",
				reason,
				push,
				lift,
				1.1,
				() => impeller.windOn,
				impeller.model.Name,
				typeIs(spillOv, "number") ? spillOv : undefined,
			);
		}
	}
	for (const piston of pistons) {
		const spillOv = piston.model.GetAttribute(OBSTACLE_HIT_SPILL_ATTRIBUTE);
		const reason = readStringAttribute(piston.model, OBSTACLE_HIT_REASON_ATTRIBUTE, "Punched by a Piston Pusher!");
		const push = readNumberAttribute(piston.model, OBSTACLE_HIT_PUSH_ATTRIBUTE, 34);
		const lift = readNumberAttribute(piston.model, OBSTACLE_HIT_LIFT_ATTRIBUTE, 16);
		for (const item of piston.parts) {
			bindTouchHazard(
				item.part,
				"Piston",
				reason,
				push,
				lift,
				1.2,
				undefined,
				piston.model.Name,
				typeIs(spillOv, "number") ? spillOv : undefined,
			);
		}
	}
	for (const peel of bananaPeels) {
		connections.push(
			peel.Touched.Connect((hit) => {
				if (!running) {
					return;
				}
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) {
					return;
				}
				if (
					dispatchHazard(
						hitInfo.player,
						hitInfo.character,
						"BananaPeel",
						peel.Name,
						"Slipped on a Banana Peel!",
						peel.Position,
						0,
						0,
						1.6,
					)
				) {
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

	// Checkpoints under CoursePath (PATH_Checkpoint*).
	let checkpointCount = 0;
	if (pathFolder !== undefined) {
		for (const child of pathFolder.GetChildren()) {
			if (child.IsA("BasePart") && startsWith(child.Name, CHECKPOINT_NAME_PREFIX)) {
				child.CanTouch = true;
				checkpointCount += 1;
				connections.push(
					child.Touched.Connect((hit) => {
						if (!running) {
							return;
						}
						const hitInfo = getPlayerFromHit(hit);
						if (hitInfo === undefined) {
							return;
						}
						const player = hitInfo.player;
						if (recordCheckpoint(reachedCheckpoints, player, child.Name)) {
							options.onCheckpointReached?.(
								player,
								child.Name,
								new CFrame(child.Position.add(new Vector3(0, 4.5, 0))),
							);
						}
					}),
				);
			}
		}
	}
	connections.push(
		players.PlayerRemoving.Connect((player) => {
			reachedCheckpoints.delete(player);
		}),
	);

	// Finish Zone under StartFinish.FinishZone.
	const finishZone = sfFolder?.FindFirstChild(MAP_FINISH_ZONE_NAME);
	if (finishZone !== undefined && finishZone.IsA("BasePart")) {
		finishZone.CanTouch = true;
		connections.push(
			finishZone.Touched.Connect((hit) => {
				if (!running) {
					return;
				}
				const hitInfo = getPlayerFromHit(hit);
				if (hitInfo === undefined) {
					return;
				}
				options.onPlayerQualified?.(hitInfo.player);
			}),
		);
	} else {
		warn(
			`[ObstacleService] '${MAP_START_FINISH_FOLDER_NAME}.${MAP_FINISH_ZONE_NAME}' missing inside '${mapModel.Name}'`,
		);
	}

	let elapsed = 0;
	let hazardTick = 0;

	connections.push(
		runService.Heartbeat.Connect((dt) => {
			if (!running || activeSessionId !== mySessionId || mapModel.Parent === undefined) {
				return;
			}
			elapsed += dt;

			// 1. Hub-centered rotating spatulas.
			for (const s of spatulas) {
				if (s.part.Parent !== undefined) {
					s.part.CFrame = s.pivCF.mul(CFrame.Angles(0, elapsed * s.spin * spd * s.dir, 0)).mul(s.relCF);
				}
			}

			// 2. Rolling cans.
			for (const c of cans) {
				if (c.part.Parent !== undefined) {
					const phase = elapsed * 1.35 * spd + c.phase;
					const offset = math.sin(phase) * c.amp;
					const rollAngle = offset * 0.35;
					c.part.CFrame = c.alongX
						? c.baseCF.add(new Vector3(offset, 0, 0)).mul(CFrame.Angles(0, 0, -rollAngle))
						: c.baseCF.add(new Vector3(0, 0, offset)).mul(CFrame.Angles(rollAngle, 0, 0));
				}
			}

			// 3. Moving cutting boards (write AssemblyLinearVelocity so Roblox
			// carries standing characters along with the anchored platform).
			for (const mb of movingBoards) {
				if (mb.part.Parent !== undefined) {
					const offset = math.sin(elapsed * 1.15 * spd + mb.phase) * mb.amp;
					const newPos = mb.baseCF.Position.add(new Vector3(0, 0, offset));
					const vel = newPos.sub(mb.lastPos).div(math.max(dt, 0.005));
					const rotationOnly = mb.baseCF.sub(mb.baseCF.Position);
					mb.part.CFrame = new CFrame(newPos).mul(rotationOnly);
					mb.part.AssemblyLinearVelocity = vel;
					mb.lastPos = newPos;
				}
			}

			// 4. Sliding knives.
			for (const k of knives) {
				if (k.part.Parent !== undefined) {
					const offset = math.sin(elapsed * 2.0 * spd + k.phase) * k.amp;
					k.part.CFrame = k.alongX
						? k.baseCF.add(new Vector3(offset, 0, 0))
						: k.baseCF.add(new Vector3(0, 0, offset));
				}
			}

			// 5. Hinged hammer presses (wind up -> fast slam -> hold -> raise).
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
					h.part.CFrame = h.hingeCF.mul(CFrame.Angles(angle * h.hSign, 0, 0)).mul(h.relCF);
				}
			}

			// 6. Giant swinging utensil pendulums.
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

			// 7. Periodic stove burners (cool blue -> flashing yellow warning -> hot orange).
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

			// 7b. Laser gates.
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

			// 8. Area hazard checks (impeller wind, sauce puddles & hot burners at 5 Hz).
			// Note: Studio's original ObstacleController.lua line 353 called
			// knockPlayer(char, b.part.Position, 26, 30), omitting the leading
			// player argument and passing a Vector3 as character; TypeScript
			// enforces the full parameter list here so hot-burner knockback
			// cannot throw a nil FindFirstChild error at runtime.
			hazardTick += dt;
			if (hazardTick >= 0.2) {
				hazardTick = 0;
				for (const player of players.GetPlayers()) {
					const character = player.Character;
					const humanoid = character?.FindFirstChildOfClass("Humanoid");
					const rootPart = character?.FindFirstChild("HumanoidRootPart");
					if (
						character === undefined ||
						humanoid === undefined ||
						humanoid.Health <= 0 ||
						rootPart === undefined ||
						!rootPart.IsA("BasePart")
					) {
						continue;
					}

					const pos = rootPart.Position;
					for (const impeller of impellers) {
						if (!impeller.windOn) continue;
						const rel = pos.sub(impeller.baseCF.Position);
						const forward = rel.Dot(impeller.windDir);
						if (forward < 0 || forward > IMPELLER_WIND_RANGE) continue;
						const lateral = rel.Dot(impeller.baseCF.ZVector);
						if (math.abs(lateral) > IMPELLER_WIND_LANE_HALF_WIDTH) continue;
						const vertical = rel.Dot(impeller.baseCF.YVector);
						if (math.abs(vertical) > IMPELLER_WIND_VERTICAL_RANGE) continue;
						const vel = rootPart.AssemblyLinearVelocity;
						rootPart.AssemblyLinearVelocity = new Vector3(
							impeller.windDir.X * IMPELLER_WIND_SPEED,
							math.max(vel.Y, IMPELLER_WIND_LIFT_SPEED),
							impeller.windDir.Z * IMPELLER_WIND_SPEED,
						);
						break;
					}
					for (const pud of saucePuddles) {
						const dx = math.abs(pos.X - pud.Position.X);
						const dz = math.abs(pos.Z - pud.Position.Z);
						const dy = math.abs(pos.Y - pud.Position.Y);
						if (dx < pud.Size.X * 0.44 && dz < pud.Size.Z * 0.44 && dy < 4.5) {
							if (
								dispatchHazard(
									player,
									character,
									"SaucePuddle",
									pud.Name,
									"Slipped in Sauce!",
									pud.Position,
									0,
									0,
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
								dispatchHazard(
									player,
									character,
									"StoveBurner",
									b.part.Name,
									"Scorched on Stove Burner!",
									b.part.Position,
									26,
									30,
									1.1,
								);
							}
						}
					}
				}
			}
		}),
	);

	logInfo(
		`[ObstacleService] bound map='${mapModel.Name}' spatulas=${spatulas.size()} cans=${cans.size()} boards=${movingBoards.size()} knives=${knives.size()} hammers=${hammers.size()} pendulums=${pendulums.size()} lasers=${lasers.size()} rotors=${sweepRotors.size()} impellers=${impellers.size()} pistons=${pistons.size()} burners=${burners.size()} puddles=${saucePuddles.size()} peels=${bananaPeels.size()} checkpoints=${checkpointCount}`,
	);
}

export const ObstacleService = {
	start,
	stop,
	getProgress: (player: Player) => progressCount(reachedCheckpoints, player),
	// Reversal hands each racer the other's checkpoint history together with the
	// position swap so the count and the body never disagree after a swap; see
	// swapProgress in checkpointProgress for the rejected-use bug this prevents.
	swapProgress: (a: Player, b: Player) => swapProgress(reachedCheckpoints, a, b),
};

export type ObstacleServiceApi = typeof ObstacleService;
