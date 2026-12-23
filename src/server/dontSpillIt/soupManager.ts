// Server soup authority ported from the Studio-only
// `ServerScriptService.DontSpillIt.SoupManager` ModuleScript. It owns the
// per-player soup percentage, spill validation, hand/bowl attachment, the
// elimination callback seam, and the fall-zone/landing physics monitor. The
// exported `SoupManager` object keeps the Studio PascalCase member names
// (`GetState`, `SpillSoup`, `RoundActive`, ...) so the other ported
// DontSpillIt managers can call it without an adapter layer while the live
// Studio place is still the source of truth for the remote/attribute names.
//
// The module only reads the existing Studio-owned remotes under
// `ReplicatedStorage.DontSpillIt.Remotes`; it never creates or renames one.
// The heartbeat monitor stays server-authoritative: clients receive
// SoupUpdate/Notification messages and never write soup state.

import {
	BOWL_PART_NAMES,
	DONT_SPILL_IT_FOLDER_NAME,
	HOLD_PART_NAMES,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	EQUIPPED_BOWL_SKIN_ATTRIBUTE,
	EQUIPPED_SOUP_STYLE_ATTRIBUTE,
	HELD_HAND_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	LAST_SPILL_AMOUNT_ATTRIBUTE,
	LAST_SPILL_SEQ_ATTRIBUTE,
	NOTIFICATION_REMOTE_NAME,
	QUALIFIED_ATTRIBUTE,
	SET_SOUP_HAND_REMOTE_NAME,
	SOUP_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	SOUP_UPDATE_REMOTE_NAME,
	STEADY_MODE_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { createHollowBowlModel, createLiquidVisualModel, updateLiquidVisual } from "shared/dontSpillIt/soupBuilder";

export type HandSide = "Left" | "Right";

export interface SoupPlayerState {
	soup: number;
	eliminated: boolean;
	qualified: boolean;
	lastVel: Vector3;
	lastDir: Vector3;
	wasAirborne: boolean;
	// Kept optional even though ResetPlayer always seeds it: the original
	// monitor guarded the checkpoint teleport with a truthiness check, and a
	// future state producer that forgets the checkpoint must still fail safe.
	lastCheckpointCF: CFrame | undefined;
	lastHazardTime: Map<string, number>;
	spillSeq: number;
	graceUntil: number | undefined;
	diedConn: RBXScriptConnection | undefined;
}

export interface SoupManagerApi {
	RoundActive: boolean;
	SpillMultiplier: number;
	FallOutY: number;
	FallReason: string | undefined;
	FallZones: Instance | undefined;
	OnPlayerEliminated: ((player: Player) => void) | undefined;
	// optional callback(player, newHand) for PickupManager!
	OnHandChanged: ((player: Player, newHand: HandSide) => void) | undefined;
	GetBowlHand: (player: Player) => HandSide;
	GetFreeHand: (player: Player) => HandSide;
	// The Studio function returned three Luau values. A TS tuple keeps the
	// same three values visible to destructuring callers without introducing a
	// user-defined LuaTuple lint violation for a helper with no external call
	// sites today.
	GetHandAndPalmCFrame: (
		char: Model | undefined,
		handSide: HandSide,
	) => [BasePart | undefined, CFrame | undefined, boolean];
	RemoveBowl: (player: Player) => void;
	AttachBowl: (player: Player) => void;
	SetSoupHand: (player: Player, handSide: string) => boolean;
	ResetPlayer: (player: Player, startCFrame: CFrame) => void;
	ClearPlayer: (player: Player) => void;
	GetState: (player: Player) => SoupPlayerState | undefined;
	SetCheckpoint: (player: Player, cf: CFrame) => void;
	MarkQualified: (player: Player) => boolean;
	SpillSoup: (player: Player, amount: number, reason?: string, hazardKey?: string, cooldown?: number) => boolean;
}

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const SoupUpdate = getRemoteEvent(SOUP_UPDATE_REMOTE_NAME);
const Notification = getRemoteEvent(NOTIFICATION_REMOTE_NAME);
const SetSoupHandRemote = getRemoteEvent(SET_SOUP_HAND_REMOTE_NAME);

const playerState = new Map<Player, SoupPlayerState>();
// [Player] = "Right" | "Left" (remembered for the entire session!)
const preferredHand = new Map<Player, HandSide>();
const lastHandSwitch = new Map<Player, number>();

function isTruthyAttribute(value: AttributeValue | undefined): boolean {
	// Luau treats only nil and false as falsy; a stored 0 or empty string is
	// still truthy. Attribute values written by this port are booleans, but
	// keeping the exact Lua truthiness here avoids silently changing edge
	// behavior if a Studio-authored value is inspected.
	return value !== undefined && value !== false;
}

function findAttachment(parent: Instance, name: string): Attachment | undefined {
	const child = parent.FindFirstChild(name);
	if (child !== undefined && child.IsA("Attachment")) {
		return child;
	}
	return undefined;
}

function GetBowlHand(player: Player): HandSide {
	const h = preferredHand.get(player) ?? player.GetAttribute(SOUP_HAND_ATTRIBUTE);
	if (h === "Left") {
		return "Left";
	}
	return "Right";
}

function GetFreeHand(player: Player): HandSide {
	return SoupManager.GetBowlHand(player) === "Right" ? "Left" : "Right";
}

// Locate R15 Hand or R6 Arm for the requested side ("Right" | "Left") and
// compute proportion-aware open-palm CFrame so the bowl's foot sits directly
// ON TOP of the palm!
function GetHandAndPalmCFrame(
	char: Model | undefined,
	handSide: HandSide,
): [BasePart | undefined, CFrame | undefined, boolean] {
	if (char === undefined) {
		return [undefined, undefined, false];
	}
	const isLeft = handSide === "Left";
	const r15Hand = char.FindFirstChild(isLeft ? "LeftHand" : "RightHand");
	if (r15Hand !== undefined && r15Hand.IsA("BasePart")) {
		// When CharacterCarryAnimator extends the R15 arm forward & palm-up,
		// hand local -Z points WORLD UP and hand local -Y points FORWARD.
		// Rotating BowlGripAttachment by Angles(-pi/2, 0, 0) aligns Bowl +Y with
		// hand -Z (WORLD UP), placing BowlFoot (y = 0) flush on top of the open
		// palm face (z = -hand.Size.Z * 0.50).
		const sz = r15Hand.Size;
		const outward = isLeft ? -sz.X * 0.22 : sz.X * 0.22;
		const palmCF = new CFrame(outward, -sz.Y * 0.22, -sz.Z * 0.5).mul(CFrame.Angles(-math.pi / 2, 0, 0));
		return [r15Hand, palmCF, true];
	}

	const r6Arm = char.FindFirstChild(isLeft ? "Left Arm" : "Right Arm");
	if (r6Arm !== undefined && r6Arm.IsA("BasePart")) {
		// When CharacterCarryAnimator pitches the R6 arm forward ~86 deg
		// (open-palm waiter hold), arm local -Y points FORWARD and arm local -Z
		// points WORLD UP. Placing the attachment at the distal palm
		// (y = -0.40 * Size.Y, z = -0.50 * Size.Z) rotated by Angles(-pi/2, 0, 0)
		// seats the bowl's base flush ON TOP of the open palm!
		const sz = r6Arm.Size;
		const outward = isLeft ? -sz.X * 0.14 : sz.X * 0.14;
		const palmCF = new CFrame(outward, -sz.Y * 0.4, -sz.Z * 0.5).mul(CFrame.Angles(-math.pi / 2, 0, 0));
		return [r6Arm, palmCF, false];
	}

	return [undefined, undefined, false];
}

function clearHoldAttachments(char: Model | undefined): void {
	if (char === undefined) return;
	for (const partName of HOLD_PART_NAMES) {
		const p = char.FindFirstChild(partName);
		if (p !== undefined) {
			const att = p.FindFirstChild("BowlHoldAttachment");
			if (att !== undefined) att.Destroy();
		}
	}
}

function ensurePalmAttachment(
	char: Model | undefined,
	handSide: HandSide,
): [BasePart | undefined, Attachment | undefined] {
	clearHoldAttachments(char);
	const [handPart, palmCF] = SoupManager.GetHandAndPalmCFrame(char, handSide);
	if (handPart === undefined || palmCF === undefined) return [undefined, undefined];
	const holdAtt = new Instance("Attachment");
	holdAtt.Name = "BowlHoldAttachment";
	holdAtt.CFrame = palmCF;
	holdAtt.Parent = handPart;
	return [handPart, holdAtt];
}

function disconnectDied(st: SoupPlayerState | undefined): void {
	if (st !== undefined && st.diedConn !== undefined) {
		if (st.diedConn.Connected) st.diedConn.Disconnect();
		st.diedConn = undefined;
	}
}

function RemoveBowl(player: Player): void {
	const char = player.Character;
	if (char === undefined) return;
	clearHoldAttachments(char);
	for (const name of BOWL_PART_NAMES) {
		const old = char.FindFirstChild(name);
		if (old !== undefined) old.Destroy();
	}
}

function AttachBowl(player: Player): void {
	const char = player.Character;
	if (char === undefined) return;
	SoupManager.RemoveBowl(player);

	const handSide = SoupManager.GetBowlHand(player);
	player.SetAttribute(SOUP_HAND_ATTRIBUTE, handSide);

	const [handPart, holdAtt] = ensurePalmAttachment(char, handSide);
	if (handPart === undefined || holdAtt === undefined) return;

	// The Studio builder indexes the catalog with the raw attribute, so a
	// missing or non-string attribute resolves to the catalog's fallback skin
	// and soup style. The typed builder requires a string id; an empty id
	// takes the same fallback path without changing valid id handling.
	const bowlSkinAttr = player.GetAttribute(EQUIPPED_BOWL_SKIN_ATTRIBUTE);
	const soupStyleAttr = player.GetAttribute(EQUIPPED_SOUP_STYLE_ATTRIBUTE);
	const bowlSkin = typeIs(bowlSkinAttr, "string") ? bowlSkinAttr : "";
	const soupStyle = typeIs(soupStyleAttr, "string") ? soupStyleAttr : "";

	const bowl = createHollowBowlModel(bowlSkin);
	bowl.SetAttribute(HELD_HAND_ATTRIBUTE, handSide);
	bowl.Parent = char;

	const bowlRoot = bowl.PrimaryPart;
	assert(bowlRoot !== undefined, "SoupBowl model is missing its PrimaryPart");
	const bowlAtt = findAttachment(bowlRoot, "BowlGripAttachment");
	bowlRoot.CFrame = handPart.CFrame.mul(holdAtt.CFrame);

	const rc = new Instance("RigidConstraint");
	rc.Name = "BowlHandConstraint";
	rc.Attachment0 = holdAtt;
	rc.Attachment1 = bowlAtt;
	rc.Parent = bowlRoot;

	const st = playerState.get(player);
	const curSoup = st !== undefined ? st.soup : DontSpillItConfig.MAX_SOUP;

	const liqModel = createLiquidVisualModel(bowlRoot, soupStyle);
	liqModel.Parent = char;
	updateLiquidVisual(liqModel, bowlRoot.CFrame, curSoup, 0, 0, 0, 0, 0, 0, 0.1);
}

// Safely switch soup-carrying hand without duplicating/dropping the bowl or
// resetting soup %!
function SetSoupHand(player: Player, handSide: string): boolean {
	if (handSide !== "Left" && handSide !== "Right") return false;
	const now = os.clock();
	const lastSwitch = lastHandSwitch.get(player);
	if (lastSwitch !== undefined && now - lastSwitch < 0.16) {
		return false;
	}
	lastHandSwitch.set(player, now);

	const prev = SoupManager.GetBowlHand(player);
	preferredHand.set(player, handSide);
	player.SetAttribute(SOUP_HAND_ATTRIBUTE, handSide);

	if (prev === handSide) {
		return true;
	}

	const char = player.Character;
	if (char !== undefined) {
		const bowl = char.FindFirstChild("SoupBowl");
		const bowlRoot = bowl !== undefined && bowl.IsA("Model") ? bowl.PrimaryPart : undefined;
		if (bowl !== undefined && bowl.IsA("Model") && bowlRoot !== undefined) {
			const [handPart, holdAtt] = ensurePalmAttachment(char, handSide);
			if (handPart !== undefined && holdAtt !== undefined) {
				const bowlAtt = findAttachment(bowlRoot, "BowlGripAttachment");
				const existingConstraint = bowlRoot.FindFirstChild("BowlHandConstraint");
				let rc: RigidConstraint;
				if (existingConstraint === undefined) {
					const created = new Instance("RigidConstraint");
					created.Name = "BowlHandConstraint";
					created.Attachment1 = bowlAtt;
					created.Parent = bowlRoot;
					rc = created;
				} else {
					assert(
						existingConstraint.IsA("RigidConstraint"),
						"SoupBowl BowlHandConstraint is not a RigidConstraint",
					);
					rc = existingConstraint;
				}
				rc.Attachment0 = holdAtt;
				bowlRoot.CFrame = handPart.CFrame.mul(holdAtt.CFrame);
				bowl.SetAttribute(HELD_HAND_ATTRIBUTE, handSide);
			}
		}
	}

	if (SoupManager.OnHandChanged !== undefined) {
		SoupManager.OnHandChanged(player, handSide);
	}
	return true;
}

SetSoupHandRemote.OnServerEvent.Connect((player, ...args) => {
	const handSide = args[0];
	if (!typeIs(handSide, "string")) return;
	SoupManager.SetSoupHand(player, handSide);
});

players.PlayerAdded.Connect((player) => {
	const existing = preferredHand.get(player);
	const hand = existing ?? "Right";
	preferredHand.set(player, hand);
	player.SetAttribute(SOUP_HAND_ATTRIBUTE, hand);
});

function eliminatePlayer(
	player: Player,
	st: SoupPlayerState,
	reason: string | undefined,
	spillAmt: number | undefined,
): void {
	if (st.eliminated || st.qualified) return;
	st.soup = 0;
	st.eliminated = true;
	disconnectDied(st);
	player.SetAttribute(SOUP_ATTRIBUTE, 0);
	player.SetAttribute(ELIMINATED_ATTRIBUTE, true);
	SoupUpdate.FireClient(player, 0, spillAmt ?? 0, true, false);
	Notification.FireAllClients(
		string.format("%s SPILLED ALL THEIR SOUP! (%s)", player.DisplayName, reason ?? "Eliminated"),
		"Eliminated",
	);
	if (SoupManager.OnPlayerEliminated !== undefined) {
		SoupManager.OnPlayerEliminated(player);
	}
}

function ResetPlayer(player: Player, startCFrame: CFrame): void {
	const old = playerState.get(player);
	if (old !== undefined) disconnectDied(old);

	const st: SoupPlayerState = {
		soup: DontSpillItConfig.MAX_SOUP,
		eliminated: false,
		qualified: false,
		lastVel: Vector3.zero,
		lastDir: Vector3.zero,
		wasAirborne: false,
		lastCheckpointCF: startCFrame,
		lastHazardTime: new Map<string, number>(),
		spillSeq: 0,
		graceUntil: os.clock() + 1.25,
		diedConn: undefined,
	};
	playerState.set(player, st);

	player.SetAttribute(SOUP_ATTRIBUTE, DontSpillItConfig.MAX_SOUP);
	player.SetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE, 0);
	player.SetAttribute(LAST_SPILL_SEQ_ATTRIBUTE, 0);
	player.SetAttribute(ELIMINATED_ATTRIBUTE, false);
	player.SetAttribute(QUALIFIED_ATTRIBUTE, false);
	player.SetAttribute(STEADY_MODE_ATTRIBUTE, false);

	// Guard against mid-round Reset Character / death soft-locks!
	const char = player.Character;
	const hum = char?.FindFirstChildOfClass("Humanoid");
	if (hum !== undefined) {
		st.diedConn = hum.Died.Connect(() => {
			if (SoupManager.RoundActive && !st.eliminated && !st.qualified) {
				eliminatePlayer(player, st, "Reset / Knocked Out!", st.soup);
			}
		});
	}

	SoupManager.AttachBowl(player);
	SoupUpdate.FireClient(player, DontSpillItConfig.MAX_SOUP, 0, false, false);
}

function ClearPlayer(player: Player): void {
	const old = playerState.get(player);
	if (old !== undefined) disconnectDied(old);
	playerState.delete(player);
	player.SetAttribute(SOUP_ATTRIBUTE, DontSpillItConfig.MAX_SOUP);
	player.SetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE, 0);
	player.SetAttribute(ELIMINATED_ATTRIBUTE, false);
	player.SetAttribute(QUALIFIED_ATTRIBUTE, false);
	SoupManager.RemoveBowl(player);
}

function GetState(player: Player): SoupPlayerState | undefined {
	return playerState.get(player);
}

function SetCheckpoint(player: Player, cf: CFrame): void {
	if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true || player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) !== true) {
		return;
	}
	const st = playerState.get(player);
	if (st !== undefined && !st.eliminated && !st.qualified) {
		st.lastCheckpointCF = cf;
	}
}

function MarkQualified(player: Player): boolean {
	const st = playerState.get(player);
	if (st === undefined || st.eliminated || st.qualified) return false;
	st.qualified = true;
	disconnectDied(st);
	player.SetAttribute(QUALIFIED_ATTRIBUTE, true);
	SoupUpdate.FireClient(player, math.floor(st.soup + 0.5), 0, false, true);
	return true;
}

function SpillSoup(player: Player, amount: number, reason?: string, hazardKey?: string, cooldown?: number): boolean {
	if (!SoupManager.RoundActive) return false;
	if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true || player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) !== true) {
		return false;
	}
	const st = playerState.get(player);
	if (st === undefined || st.eliminated || st.qualified) return false;

	if (hazardKey !== undefined && cooldown !== undefined) {
		const now = os.clock();
		const lastHazard = st.lastHazardTime.get(hazardKey);
		if (lastHazard !== undefined && now - lastHazard < cooldown) {
			return false;
		}
		st.lastHazardTime.set(hazardKey, now);
	}

	const finalAmt = amount * (SoupManager.SpillMultiplier ?? 1.0);
	if (finalAmt <= 0.05) return false;

	st.soup = math.max(0, st.soup - finalAmt);
	st.spillSeq += 1;
	const rounded = math.floor(st.soup + 0.5);
	player.SetAttribute(SOUP_ATTRIBUTE, rounded);
	player.SetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE, finalAmt);
	player.SetAttribute(LAST_SPILL_SEQ_ATTRIBUTE, st.spillSeq);

	if (st.soup <= 0) {
		eliminatePlayer(player, st, reason, finalAmt);
	} else {
		SoupUpdate.FireClient(player, rounded, finalAmt, false, false);
	}
	return true;
}

// FallOutY is one height for the whole map, but the redesigned kitchen has a
// deck running under the course. Without zones a player who misses a jump
// would stand on that deck, stuck or free to walk past every obstacle. Boxes
// in the map's FallZones folder count as falling; maps without the folder
// behave as before.
function isInFallZone(pos: Vector3): boolean {
	const folder = SoupManager.FallZones;
	if (folder === undefined || folder.Parent === undefined) return false;
	for (const zone of folder.GetChildren()) {
		if (zone.IsA("BasePart")) {
			const p = zone.CFrame.PointToObjectSpace(pos);
			const h = zone.Size.mul(0.5);
			if (math.abs(p.X) <= h.X && math.abs(p.Y) <= h.Y && math.abs(p.Z) <= h.Z) return true;
		}
	}
	return false;
}

// Frame-accurate Server Physics Monitor (checks direction reversals & landings
// cleanly without draining normal walks!)
runService.Heartbeat.Connect((dt) => {
	if (!SoupManager.RoundActive) return;
	const safeDt = math.clamp(dt, 1 / 240, 0.15);
	const now = os.clock();

	for (const [player, st] of playerState) {
		if (
			player.Parent !== undefined &&
			!st.eliminated &&
			!st.qualified &&
			player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true &&
			player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) === true
		) {
			const char = player.Character;
			const hrpInstance = char?.FindFirstChild("HumanoidRootPart");
			const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
			const hum = char?.FindFirstChildOfClass("Humanoid");
			if (char === undefined || hrp === undefined || hum === undefined || hum.Health <= 0) {
				// Character vanished mid-round (e.g., reset) -> eliminate cleanly!
				if (st.graceUntil !== undefined && now > st.graceUntil) {
					eliminatePlayer(player, st, "Lost Bowl!", st.soup);
				}
				continue;
			}

			const vel = hrp.AssemblyLinearVelocity;
			if (st.graceUntil !== undefined && now < st.graceUntil) {
				st.lastVel = vel;
				st.wasAirborne = false;
				continue;
			}

			const horizVel = new Vector3(vel.X, 0, vel.Z);
			const speed = horizVel.Magnitude;
			const steadyMult = isTruthyAttribute(player.GetAttribute(STEADY_MODE_ATTRIBUTE))
				? DontSpillItConfig.STEADY_SPILL_FACTOR
				: 1.0;

			// 1. Sharp direction reversal at running speed (ordinary walking/
			// starting/stopping = 0% spill!)
			if (speed > 13.5) {
				const curDir = horizVel.Unit;
				if (st.lastDir.Magnitude > 0.5) {
					const dot = curDir.Dot(st.lastDir);
					// Sharp turn > ~78 degrees at running speed triggers
					// controlled spill with 0.45s cooldown!
					if (dot < 0.2) {
						const severity = math.clamp((0.2 - dot) * 4.5, 1.5, 5.0) * steadyMult;
						SoupManager.SpillSoup(player, severity, "Sharp turn!", "_SharpTurn", 0.45);
					}
				}
				// Smoothly track running heading (~0.18s window so sharp
				// zig-zags always register!)
				st.lastDir = st.lastDir.Lerp(curDir, math.clamp(safeDt * 5.5, 0, 1));
				if (st.lastDir.Magnitude > 0.01) st.lastDir = st.lastDir.Unit;
			} else if (speed < 4.0) {
				st.lastDir = Vector3.zero;
			}

			// 2. Hard Landing Impact
			const airborne = hum.FloorMaterial === Enum.Material.Air;
			if (st.wasAirborne && !airborne && st.lastVel.Y < -DontSpillItConfig.HARD_LANDING_SPEED) {
				const spill =
					DontSpillItConfig.HARD_LANDING_SPILL *
					(isTruthyAttribute(player.GetAttribute(STEADY_MODE_ATTRIBUTE)) ? 0.6 : 1.0);
				SoupManager.SpillSoup(player, spill, "Hard landing!", "_HardLand", 0.5);
			}
			st.wasAirborne = airborne;
			st.lastVel = vel;

			// 3. Falling off the elevated kitchen course -> Checkpoint
			// recovery + soup penalty
			if (hrp.Position.Y < SoupManager.FallOutY || isInFallZone(hrp.Position)) {
				SoupManager.SpillSoup(
					player,
					DontSpillItConfig.FALL_OFF_PENALTY,
					SoupManager.FallReason ?? "Fell off the counter!",
					"_FallOff",
					1.0,
				);
				if (!st.eliminated && st.lastCheckpointCF !== undefined) {
					hrp.AssemblyLinearVelocity = Vector3.zero;
					hrp.AssemblyAngularVelocity = Vector3.zero;
					st.graceUntil = now + 1.25;
					st.lastDir = Vector3.zero;
					char.PivotTo(st.lastCheckpointCF);
					Notification.FireClient(player, "Respawned at Checkpoint! (-15% Soup)", "Warning");
				}
			}
		}
	}
});

players.PlayerRemoving.Connect((player) => {
	const st = playerState.get(player);
	if (st !== undefined) disconnectDied(st);
	playerState.delete(player);
	preferredHand.delete(player);
	lastHandSwitch.delete(player);
});

export const SoupManager: SoupManagerApi = {
	RoundActive: false,
	SpillMultiplier: 1.0,
	FallOutY: 55,
	FallReason: undefined,
	FallZones: undefined,
	OnPlayerEliminated: undefined,
	OnHandChanged: undefined,
	GetBowlHand,
	GetFreeHand,
	GetHandAndPalmCFrame,
	RemoveBowl,
	AttachBowl,
	SetSoupHand,
	ResetPlayer,
	ClearPlayer,
	GetState,
	SetCheckpoint,
	MarkQualified,
	SpillSoup,
};
