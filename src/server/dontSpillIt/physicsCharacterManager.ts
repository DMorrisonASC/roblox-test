// Don't Spill It! Gang Beasts-Style Active Ragdoll, Balance, Collision &
// Recovery Manager (Server), ported from the Studio-only
// `ServerScriptService.DontSpillIt.PhysicsCharacterManager` ModuleScript.
// Uses Roblox's native Avatar Joint Upgrade (AnimationConstraint +
// BallSocketConstraint) for genuine physically simulated floppy limbs,
// momentum bumps, controlled stumbles/ragdolls, and guaranteed recovery!
//
// The exported `PhysicsCharacterManager` object keeps the Studio PascalCase
// member names (`SetupCharacter`, `SetGameplayPhysicsActive`, `SetState`,
// `ApplyImpact`, ...) so CombatManager, ObstacleController, and
// TournamentManager callers can bind directly. The client-facing
// PhysicsImpulse payload fields and ordering are preserved exactly because
// the unported GangBeastsController/CharacterCarryAnimator read them by key.

import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { IsImmune } from "server/dontSpillIt/powerModifiers";
import {
	ACTIVE_RAGDOLL_RIG_ATTRIBUTE,
	BALANCE_ATTRIBUTE,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE,
	PHYSICS_IMPULSE_REMOTE_NAME,
	RAGDOLL_STATE_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	STUMBLE_DIR_X_ATTRIBUTE,
	STUMBLE_DIR_Z_ATTRIBUTE,
} from "shared/constants";
import { SoupManager } from "server/dontSpillIt/soupManager";
import type { HandSide } from "server/dontSpillIt/soupManager";

export type PhysicsState = "Disabled" | "Active" | "Stumble" | "Ragdoll" | "Recovering";

type JointGroup = "Waist" | "Neck" | "Legs" | "FreeArm" | "BowlArm";

interface JointSpringProfile {
	readonly str: number;
	readonly damp: number;
	readonly torque: number;
}

type JointProfile = Record<JointGroup, JointSpringProfile>;

interface SocketInfo {
	readonly socket: BallSocketConstraint;
	readonly defaultAngle: number;
	readonly gameplayAngle: number | undefined;
}

interface CharacterRecord {
	readonly player: Player;
	readonly char: Model;
	readonly hum: Humanoid;
	readonly hrp: BasePart;
	readonly joints: Array<AnimationConstraint>;
	readonly sockets: Array<SocketInfo>;
	readonly isR15: boolean;
	enabled: boolean;
	state: PhysicsState;
	stateEndsAt: number;
	recoverEndsAt: number;
	balance: number;
	lastBumpTime: number;
}

export interface PhysicsCharacterManagerApi {
	SetupCharacter: (player: Player | undefined, char: Model | undefined) => void;
	IsGameplayPhysicsActive: (player: Player) => boolean;
	SetGameplayPhysicsActive: (player: Player, active: boolean) => void;
	TestRagdoll: (player: Player, duration: number) => void;
	SetState: (
		player: Player,
		newState: PhysicsState,
		duration?: number,
		impulseVec?: Vector3,
		angularVec?: Vector3,
	) => void;
	ApplyImpact: (
		player: Player,
		impulseVec?: Vector3,
		angularVec?: Vector3,
		severity?: number,
		reason?: string,
	) => void;
	RegisterTestRig: (model: Instance | undefined) => void;
	ClearTestRigs: () => void;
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

const PhysicsImpulse = getRemoteEvent(PHYSICS_IMPULSE_REMOTE_NAME);
const CombatAction = getRemoteEvent(COMBAT_ACTION_REMOTE_NAME);

// Per-state Active-Ragdoll joint spring profiles calibrated for Roblox gravity
// (g = 196.2, AssemblyMass ~9.4)
const ACTIVE_PROFILE: JointProfile = {
	Waist: { str: 0.44, damp: 0.4, torque: 1750 },
	Neck: { str: 0.36, damp: 0.32, torque: 820 },
	Legs: { str: 0.54, damp: 0.48, torque: 1950 },
	FreeArm: { str: 0.27, damp: 0.3, torque: 560 },
	BowlArm: { str: 0.74, damp: 0.68, torque: 2400 },
};

const PROFILES = new Map<string, JointProfile>([
	["Active", ACTIVE_PROFILE],
	[
		"Stumble",
		{
			Waist: { str: 0.26, damp: 0.26, torque: 920 },
			Neck: { str: 0.2, damp: 0.22, torque: 420 },
			Legs: { str: 0.32, damp: 0.32, torque: 1050 },
			FreeArm: { str: 0.16, damp: 0.22, torque: 300 },
			BowlArm: { str: 0.5, damp: 0.52, torque: 1600 },
		},
	],
	[
		"Ragdoll",
		{
			Waist: { str: 0.08, damp: 0.34, torque: 85 },
			Neck: { str: 0.06, damp: 0.3, torque: 40 },
			Legs: { str: 0.08, damp: 0.34, torque: 80 },
			FreeArm: { str: 0.06, damp: 0.3, torque: 42 },
			BowlArm: { str: 0.2, damp: 0.42, torque: 290 },
		},
	],
	[
		"Recovering",
		{
			Waist: { str: 0.46, damp: 0.5, torque: 1850 },
			Neck: { str: 0.38, damp: 0.44, torque: 900 },
			Legs: { str: 0.54, damp: 0.54, torque: 1950 },
			FreeArm: { str: 0.28, damp: 0.38, torque: 620 },
			BowlArm: { str: 0.68, damp: 0.64, torque: 2250 },
		},
	],
]);

function resolveProfile(stateName: string): JointProfile {
	const profile = PROFILES.get(stateName);
	return profile !== undefined ? profile : ACTIVE_PROFILE;
}

// Expressive Gang Beasts BallSocket limits (kept anatomically safe so limbs
// flop realistically without tangling!)
const SOCKET_LIMITS = new Map<string, number>([
	["WaistBallSocket", 34],
	["NeckBallSocket", 52],
	["LeftElbowBallSocket", 48],
	["RightElbowBallSocket", 48],
	["LeftKneeBallSocket", 42],
	["RightKneeBallSocket", 42],
	["LeftAnkleBallSocket", 28],
	["RightAnkleBallSocket", 28],
	["LeftWristBallSocket", 36],
	["RightWristBallSocket", 36],
]);

// [Player] = {char, joints, state, stateEndsAt, recoverEndsAt, balance,
// isR15, lastBumpTime}
const charRecords = new Map<Player, CharacterRecord>();
// ["uid1_uid2"] = clock
const pairBumpCooldown = new Map<string, number>();
// optional list of non-player physics rigs/dummies for testing!
const extraCollidableRigs: Array<Model> = [];

function isTruthyAttribute(value: AttributeValue | undefined): boolean {
	return value !== undefined && value !== false;
}

function getSoupHandForPhysics(player: Player): HandSide {
	return player.GetAttribute(SOUP_HAND_ATTRIBUTE) === "Left" ? "Left" : "Right";
}

function containsFragment(value: string, fragment: string): boolean {
	const [startIndex] = string.find(value, fragment);
	return startIndex !== undefined;
}

function classifyJoint(jointName: string, soupHand: HandSide): JointGroup {
	const isLeftSoup = soupHand === "Left";
	if (jointName === "Waist") return "Waist";
	if (jointName === "Neck") return "Neck";
	if (
		containsFragment(jointName, "Hip") ||
		containsFragment(jointName, "Knee") ||
		containsFragment(jointName, "Ankle")
	) {
		return "Legs";
	}
	const isLeftJoint = string.sub(jointName, 1, 4) === "Left";
	const isRightJoint = string.sub(jointName, 1, 5) === "Right";
	if (isLeftJoint || isRightJoint) {
		if ((isLeftJoint && isLeftSoup) || (isRightJoint && !isLeftSoup)) {
			return "BowlArm";
		}
		return "FreeArm";
	}
	return "Waist";
}

function setLimbCollision(char: Model, enableLimbCollide: boolean): void {
	for (const part of char.GetChildren()) {
		if (part.IsA("BasePart") && part.Name !== "HumanoidRootPart") {
			if (part.Name === "UpperTorso" || part.Name === "LowerTorso" || part.Name === "Head") {
				part.CanCollide = enableLimbCollide;
			} else if (
				containsFragment(part.Name, "Arm") ||
				containsFragment(part.Name, "Leg") ||
				containsFragment(part.Name, "Hand") ||
				containsFragment(part.Name, "Foot")
			) {
				part.CanCollide = enableLimbCollide;
			}
		}
	}
}

const BODY_PHYS = new PhysicalProperties(0.85, 0.55, 0.12, 1.0, 0.4);

function applyJointProfile(
	rec: CharacterRecord | undefined,
	stateName: PhysicsState,
	soupHand: HandSide | undefined,
): void {
	if (rec === undefined || rec.char.Parent === undefined || !rec.isR15) return;
	const prof = resolveProfile(stateName);
	const hand = soupHand ?? "Right";
	for (const j of rec.joints) {
		if (j.Parent !== undefined) {
			const group = classifyJoint(j.Name, hand);
			const cfg = prof[group] ?? prof.Waist;
			j.IsKinematic = false;
			j.AngularStrength = cfg.str;
			j.AngularDamping = cfg.damp;
			j.MaxTorque = cfg.torque;
		}
	}
	// Enable physical floor/wall collision on limbs during Ragdoll so body
	// flops & tumbles realistically!
	setLimbCollision(rec.char, stateName === "Ragdoll");
}

function restoreNormalJoints(rec: CharacterRecord | undefined): void {
	if (rec === undefined || rec.char.Parent === undefined) return;
	// Restore standard kinematic Roblox R15 joints (zero floppy ragdoll outside
	// active obby!)
	if (rec.isR15) {
		for (const j of rec.joints) {
			if (j.Parent !== undefined) {
				j.IsKinematic = true;
				j.Transform = CFrame.identity;
			}
		}
		for (const sInfo of rec.sockets ?? []) {
			if (sInfo.socket.Parent !== undefined) {
				sInfo.socket.UpperAngle = sInfo.defaultAngle;
			}
		}
	}
	setLimbCollision(rec.char, false);
	for (const p of rec.char.GetChildren()) {
		if (p.IsA("BasePart") && p.Name !== "HumanoidRootPart") {
			p.CustomPhysicalProperties = undefined;
		}
	}
}

function applyGameplayPhysicsToRig(rec: CharacterRecord | undefined): void {
	if (rec === undefined || rec.char.Parent === undefined) return;
	if (rec.hum.Parent !== undefined) {
		rec.hum.BreakJointsOnDeath = false;
		rec.hum.RequiresNeck = false;
	}
	// Tune body weight for satisfying Gang Beasts physical presence during
	// active obby rounds
	for (const p of rec.char.GetChildren()) {
		if (p.IsA("BasePart") && p.Name !== "HumanoidRootPart") {
			p.CustomPhysicalProperties = BODY_PHYS;
		}
	}
	for (const sInfo of rec.sockets ?? []) {
		if (sInfo.socket.Parent !== undefined && sInfo.gameplayAngle !== undefined) {
			sInfo.socket.UpperAngle = sInfo.gameplayAngle;
		}
	}
	if (rec.isR15) {
		applyJointProfile(rec, "Active", getSoupHandForPhysics(rec.player));
	}
}

function SetupCharacter(player: Player | undefined, char: Model | undefined): void {
	if (player === undefined || char === undefined) return;
	const humInstance = char.WaitForChild("Humanoid", 6);
	const hrpInstance = char.WaitForChild("HumanoidRootPart", 6);
	if (humInstance === undefined || hrpInstance === undefined) return;
	if (!humInstance.IsA("Humanoid") || !hrpInstance.IsA("BasePart")) return;
	const hum = humInstance;
	const hrp = hrpInstance;

	const joints: Array<AnimationConstraint> = [];
	const sockets: Array<SocketInfo> = [];
	for (const d of char.GetDescendants()) {
		if (d.IsA("AnimationConstraint") && d.Name !== "Root") {
			joints.push(d);
		} else if (d.IsA("BallSocketConstraint")) {
			const targetLim = SOCKET_LIMITS.get(d.Name);
			sockets.push({
				socket: d,
				defaultAngle: d.UpperAngle,
				gameplayAngle: targetLim,
			});
		}
	}

	const isR15 = joints.size() > 0;
	const rec: CharacterRecord = {
		player,
		char,
		hum,
		hrp,
		joints,
		sockets,
		isR15,
		enabled: false,
		state: "Disabled",
		stateEndsAt: 0,
		recoverEndsAt: 0,
		balance: 100,
		lastBumpTime: 0,
	};
	charRecords.set(player, rec);

	player.SetAttribute(ACTIVE_RAGDOLL_RIG_ATTRIBUTE, isR15 ? "R15_AnimationConstraint" : "R6_Fallback");

	// Activate Gang Beasts physics ONLY if this player is currently in an
	// active obby round!
	if (player.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) === true) {
		PhysicsCharacterManager.SetGameplayPhysicsActive(player, true);
	} else {
		player.SetAttribute(RAGDOLL_STATE_ATTRIBUTE, "Disabled");
		player.SetAttribute(BALANCE_ATTRIBUTE, 100);
		player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, 0);
		player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, 0);
		restoreNormalJoints(rec);
	}
}

function IsGameplayPhysicsActive(player: Player): boolean {
	const rec = charRecords.get(player);
	return rec !== undefined && rec.enabled === true;
}

// The lobby normally disables the joint controller. A short admin preview borrows it;
// a real tournament enable/disable invalidates the preview so its timer cannot disable a racer.
const previews = new Map<Player, object>();
function TestRagdoll(player: Player, duration: number): void {
	if (IsImmune(player)) return;
	if (!IsGameplayPhysicsActive(player) || previews.has(player)) {
		SetGameplayPhysicsActive(player, true);
		const token = {};
		const character = player.Character;
		previews.set(player, token);
		task.delay(duration, () => {
			if (previews.get(player) !== token) return;
			previews.delete(player);
			if (player.Parent && player.Character === character) SetGameplayPhysicsActive(player, false);
		});
	}
	SetState(player, "Ragdoll", duration);
}

function SetGameplayPhysicsActive(player: Player, active: boolean): void {
	previews.delete(player);
	if (player.Parent === undefined) return;
	const want = active === true;
	player.SetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE, want);

	let rec = charRecords.get(player);
	const character = player.Character;
	if (character !== undefined && (rec === undefined || rec.char !== character)) {
		SetupCharacter(player, character);
		rec = charRecords.get(player);
	}

	if (rec === undefined || rec.char.Parent === undefined) {
		player.SetAttribute(RAGDOLL_STATE_ATTRIBUTE, want ? "Active" : "Disabled");
		player.SetAttribute(BALANCE_ATTRIBUTE, 100);
		player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, 0);
		player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, 0);
		PhysicsImpulse.FireClient(player, {
			State: want ? "Active" : "Disabled",
			Active: want,
			Duration: 0,
			Impulse: Vector3.zero,
			Angular: Vector3.zero,
			DirX: 0,
			DirZ: 0,
		});
		return;
	}

	if (want) {
		rec.enabled = true;
		rec.state = "Active";
		rec.stateEndsAt = 0;
		rec.recoverEndsAt = 0;
		rec.balance = 100;

		player.SetAttribute(RAGDOLL_STATE_ATTRIBUTE, "Active");
		player.SetAttribute(BALANCE_ATTRIBUTE, 100);
		player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, 0);
		player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, 0);

		applyGameplayPhysicsToRig(rec);

		PhysicsImpulse.FireClient(player, {
			State: "Active",
			Active: true,
			Duration: 0,
			Impulse: Vector3.zero,
			Angular: Vector3.zero,
			DirX: 0,
			DirZ: 0,
		});
	} else {
		rec.enabled = false;
		rec.state = "Disabled";
		rec.stateEndsAt = 0;
		rec.recoverEndsAt = 0;
		rec.balance = 100;

		player.SetAttribute(RAGDOLL_STATE_ATTRIBUTE, "Disabled");
		player.SetAttribute(BALANCE_ATTRIBUTE, 100);
		player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, 0);
		player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, 0);

		restoreNormalJoints(rec);

		if (rec.hum.Parent !== undefined) {
			rec.hum.PlatformStand = false;
			rec.hum.AutoRotate = true;
		}
		if (rec.hrp.Parent !== undefined) {
			rec.hrp.AssemblyAngularVelocity = Vector3.zero;
			if (rec.hrp.CFrame.UpVector.Y < 0.85) {
				const look = rec.hrp.CFrame.LookVector;
				const flatLook = new Vector3(look.X, 0, look.Z);
				const yaw = flatLook.Magnitude > 0.05 ? math.atan2(-flatLook.X, -flatLook.Z) : 0;
				rec.hrp.CFrame = new CFrame(rec.hrp.Position).mul(CFrame.Angles(0, yaw, 0));
			}
		}

		PhysicsImpulse.FireClient(player, {
			State: "Disabled",
			Active: false,
			Duration: 0,
			Impulse: Vector3.zero,
			Angular: Vector3.zero,
			DirX: 0,
			DirZ: 0,
		});
	}
}

function SetState(
	player: Player,
	newState: PhysicsState,
	duration?: number,
	impulseVec?: Vector3,
	angularVec?: Vector3,
): void {
	if ((newState === "Stumble" || newState === "Ragdoll") && IsImmune(player)) return;
	const rec = charRecords.get(player);
	if (rec === undefined || rec.char.Parent === undefined) return;
	if (!rec.enabled) return;
	const now = os.clock();

	if (newState === "Ragdoll") {
		// Clamp ragdoll duration so character NEVER stays permanently
		// ragdolled!
		const dur = math.clamp(duration ?? 1.25, 0.65, 2.0);
		rec.state = "Ragdoll";
		rec.stateEndsAt = now + dur;
		rec.recoverEndsAt = rec.stateEndsAt + 0.8;
		rec.balance = 0;
	} else if (newState === "Stumble") {
		if (rec.state === "Ragdoll") return;
		const dur = math.clamp(duration ?? 0.85, 0.45, 1.4);
		rec.state = "Stumble";
		rec.stateEndsAt = now + dur;
		rec.recoverEndsAt = 0;
		rec.balance = math.min(rec.balance, 38);
	} else if (newState === "Recovering") {
		rec.state = "Recovering";
		rec.stateEndsAt = 0;
		rec.recoverEndsAt = now + (duration ?? 0.78);
		rec.balance = 55;
	} else {
		rec.state = "Active";
		rec.stateEndsAt = 0;
		rec.recoverEndsAt = 0;
		rec.balance = 100;
	}

	if (newState === "Active") {
		player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, 0);
		player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, 0);
	} else if (
		(newState === "Stumble" || newState === "Ragdoll") &&
		impulseVec !== undefined &&
		impulseVec.Magnitude > 0.2 &&
		rec.hrp.Parent !== undefined
	) {
		// Compute character-local impact direction so stumbles react
		// authentically forward/back/left/right!
		const localImp = rec.hrp.CFrame.VectorToObjectSpace(impulseVec);
		let flat = new Vector3(localImp.X, 0, localImp.Z);
		if (flat.Magnitude > 0.05) {
			flat = flat.Unit;
			player.SetAttribute(STUMBLE_DIR_X_ATTRIBUTE, math.floor(flat.X * 100 + 0.5) / 100);
			player.SetAttribute(STUMBLE_DIR_Z_ATTRIBUTE, math.floor(flat.Z * 100 + 0.5) / 100);
		}
	}

	player.SetAttribute(RAGDOLL_STATE_ATTRIBUTE, rec.state);
	player.SetAttribute(BALANCE_ATTRIBUTE, math.floor(rec.balance + 0.5));

	if (rec.isR15) {
		applyJointProfile(rec, rec.state, getSoupHandForPhysics(player));
	}

	// Notify owning client to apply immediate physical impulse, PlatformStand,
	// and smooth stand-up recovery!
	PhysicsImpulse.FireClient(player, {
		State: rec.state,
		Duration: duration ?? 0.9,
		Impulse: impulseVec ?? Vector3.zero,
		Angular: angularVec ?? Vector3.zero,
		DirX: player.GetAttribute(STUMBLE_DIR_X_ATTRIBUTE) ?? 0,
		DirZ: player.GetAttribute(STUMBLE_DIR_Z_ATTRIBUTE) ?? 0,
	});
}

// Public API for CombatManager, ObstacleController, and Player-to-Player bumps!
function ApplyImpact(
	player: Player,
	impulseVec?: Vector3,
	angularVec?: Vector3,
	severity?: number,
	reason?: string,
): void {
	if (IsImmune(player)) return;
	const rec = charRecords.get(player);
	if (rec === undefined || rec.char.Parent === undefined) return;
	if (!rec.enabled || player.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) return;
	if (isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) return;

	const sev = math.clamp(severity ?? 0.5, 0.1, 2.0);
	const now = os.clock();
	rec.balance = math.max(0, rec.balance - sev * 58);
	player.SetAttribute(BALANCE_ATTRIBUTE, math.floor(rec.balance + 0.5));

	let targetState: PhysicsState = "Stumble";
	let dur = 0.75 + sev * 0.25;
	if (sev >= 0.95 || rec.balance <= 12 || (rec.state === "Stumble" && sev >= 0.55)) {
		targetState = "Ragdoll";
		dur = math.clamp(0.95 + sev * 0.35, 0.95, 1.65);
	}

	// Controlled soup spill on real physical impacts during active rounds
	// (normal walking = 0%)
	if (SoupManager.RoundActive && sev >= 0.45) {
		const spill = math.clamp(sev * 6.5, 2.5, 12.0);
		SoupManager.SpillSoup(player, spill, reason ?? "Lost balance!", "_PhysImpact", 0.55);
	}

	rec.lastBumpTime = now;
	if (rec.hrp.Parent !== undefined && sev >= 0.38) {
		CombatAction.FireAllClients("BumpImpact", rec.hrp.Position.add(new Vector3(0, 0.8, 0)), sev);
	}
	PhysicsCharacterManager.SetState(player, targetState, dur, impulseVec, angularVec);
}

function RegisterTestRig(model: Instance | undefined): void {
	if (model !== undefined && model.IsA("Model")) {
		extraCollidableRigs.push(model);
	}
}

function ClearTestRigs(): void {
	extraCollidableRigs.clear();
}

// Listen to client-reported severe self-stumbles (hard landing, high-speed
// wall slam, or balance depletion)
PhysicsImpulse.OnServerEvent.Connect((player, ...args) => {
	const action = args[0];
	const payload = args[1];
	if (!typeIs(action, "string")) return;
	if ((action === "ReportStumble" || action === "ReportRagdoll") && IsImmune(player)) return;
	const rec = charRecords.get(player);
	if (rec === undefined || rec.char.Parent === undefined) return;
	if (!rec.enabled || player.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) return;
	if (isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) return;

	// Accepted physics lifecycle reports (stumble/ragdoll/recovery) are
	// tracked player actions. They are gated by the active-physics and frozen
	// checks above, so a rejected report cannot refresh lastActive.
	ActivityTracker.RecordActivity(player);

	if (action === "ReportStumble") {
		const dur = typeIs(payload, "number") ? math.clamp(payload, 0.5, 1.2) : 0.8;
		if (rec.state === "Active") {
			PhysicsCharacterManager.SetState(player, "Stumble", dur);
		}
	} else if (action === "ReportRagdoll") {
		const dur = typeIs(payload, "number") ? math.clamp(payload, 0.8, 1.6) : 1.15;
		if (rec.state !== "Ragdoll") {
			// A slap stun guards the spill monitor. A client-reported hard
			// tumble during that same guard is the other landing-spill path;
			// skip its direct spill too so a stunned target cannot lose soup
			// through a fall or landing the stun may have contributed to.
			if (SoupManager.RoundActive && !SoupManager.IsSpillGuarded(player)) {
				SoupManager.SpillSoup(player, 5.5, "Hard tumble!", "_HardTumble", 0.75);
			}
			PhysicsCharacterManager.SetState(player, "Ragdoll", dur);
		}
	} else if (action === "Recovered") {
		if (rec.state === "Recovering") {
			PhysicsCharacterManager.SetState(player, "Active", 0);
		}
	}
});

// Main Server Physics Heartbeat:
// 1. Guaranteed state machine progression (Ragdoll -> Recovering -> Active;
//    Stumble -> Active; Balance regen)
// 2. Player-to-Player (and Rig) physical body bumping & pushing!
runService.Heartbeat.Connect((dt) => {
	const now = os.clock();
	const activeList: Array<CharacterRecord> = [];

	for (const [player, rec] of charRecords) {
		if (!(
			rec.enabled &&
			player.Parent !== undefined &&
			rec.char.Parent !== undefined &&
			rec.hrp.Parent !== undefined &&
			rec.hum.Health > 0
		)) {
			continue;
		}

		// State progression (guarantees character NEVER remains permanently
		// ragdolled!)
		if (rec.state === "Ragdoll" && now >= rec.stateEndsAt) {
			PhysicsCharacterManager.SetState(player, "Recovering", 0.78);
		} else if (rec.state === "Recovering" && now >= rec.recoverEndsAt) {
			PhysicsCharacterManager.SetState(player, "Active", 0);
		} else if (rec.state === "Stumble" && now >= rec.stateEndsAt) {
			PhysicsCharacterManager.SetState(player, "Active", 0);
		} else if (rec.state === "Active" && rec.balance < 100) {
			rec.balance = math.min(100, rec.balance + dt * 26);
			player.SetAttribute(BALANCE_ATTRIBUTE, math.floor(rec.balance + 0.5));
		}

		if (!isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) {
			activeList.push(rec);
		}
	}

	// Physical Player-to-Player body collisions & pushing!
	for (let i = 0; i < activeList.size(); i++) {
		const a = activeList[i];
		for (let j = i + 1; j < activeList.size(); j++) {
			const b = activeList[j];
			const diff = b.hrp.Position.sub(a.hrp.Position);
			const horiz = new Vector3(diff.X, 0, diff.Z);
			const dist = horiz.Magnitude;
			if (dist < 2.85 && dist > 0.05 && math.abs(diff.Y) < 3.6) {
				const pairKey = `${math.min(a.player.UserId, b.player.UserId)}_${math.max(
					a.player.UserId,
					b.player.UserId,
				)}`;
				const lastBump = pairBumpCooldown.get(pairKey);
				if (lastBump === undefined || now - lastBump >= 0.32) {
					const normal = horiz.Unit; // from A toward B
					const velA = a.hrp.AssemblyLinearVelocity;
					const velB = b.hrp.AssemblyLinearVelocity;
					const closingSpeed = velA.sub(velB).Dot(normal);
					const combinedSpeed =
						new Vector3(velA.X, 0, velA.Z).Magnitude + new Vector3(velB.X, 0, velB.Z).Magnitude;

					if (closingSpeed > 2.8 || combinedSpeed > 7.5) {
						pairBumpCooldown.set(pairKey, now);
						const speedA = math.max(0, velA.Dot(normal));
						const speedB = math.max(0, velB.mul(-1).Dot(normal));
						const pushMag = math.clamp(14 + math.max(closingSpeed, combinedSpeed * 0.45) * 1.35, 14, 42);

						// Faster moving player transfers heavier shove to the
						// other!
						const weightOnB = math.clamp(0.45 + (speedA - speedB) * 0.035, 0.25, 0.85);
						const weightOnA = 1.0 - weightOnB;

						const impB = normal
							.mul(pushMag * (0.55 + weightOnB))
							.add(new Vector3(0, 7 + pushMag * 0.14, 0));
						const impA = normal
							.mul(-(pushMag * (0.55 + weightOnA)))
							.add(new Vector3(0, 7 + pushMag * 0.14, 0));
						const angB = new Vector3(-normal.Z, 0.4, normal.X).mul(3.5 + weightOnB * 4.0);
						const angA = new Vector3(normal.Z, -0.4, -normal.X).mul(3.5 + weightOnA * 4.0);

						const sevB = math.clamp((pushMag / 34) * (0.65 + weightOnB), 0.35, 1.35);
						const sevA = math.clamp((pushMag / 34) * (0.65 + weightOnA), 0.35, 1.35);

						PhysicsCharacterManager.ApplyImpact(
							b.player,
							impB,
							angB,
							sevB,
							`Bumped by ${a.player.DisplayName}`,
						);
						PhysicsCharacterManager.ApplyImpact(
							a.player,
							impA,
							angA,
							sevA,
							`Bumped into ${b.player.DisplayName}`,
						);
					}
				}
			}
		}

		// Also check optional test physics rigs/dummies for physical bumping!
		for (let k = extraCollidableRigs.size() - 1; k >= 0; k--) {
			const rig = extraCollidableRigs[k];
			const rhrpInstance = rig.Parent !== undefined ? rig.FindFirstChild("HumanoidRootPart") : undefined;
			const rhrp = rhrpInstance !== undefined && rhrpInstance.IsA("BasePart") ? rhrpInstance : undefined;
			if (rhrp === undefined) {
				extraCollidableRigs.remove(k);
			} else {
				const diff = rhrp.Position.sub(a.hrp.Position);
				const horiz = new Vector3(diff.X, 0, diff.Z);
				const dist = horiz.Magnitude;
				if (dist < 2.85 && dist > 0.05 && math.abs(diff.Y) < 3.6) {
					const key = `rig_${a.player.UserId}_${rig.Name}`;
					const lastRigBump = pairBumpCooldown.get(key);
					if (lastRigBump === undefined || now - lastRigBump >= 0.45) {
						const normal = horiz.Unit;
						const velA = a.hrp.AssemblyLinearVelocity;
						const closing = velA.Dot(normal);
						if (closing > 3.5 || new Vector3(velA.X, 0, velA.Z).Magnitude > 8.0) {
							pairBumpCooldown.set(key, now);
							const push = math.clamp(16 + math.abs(closing) * 1.4, 16, 42);
							// Physically knock the dummy rig AND make the player
							// physically recoil/stumble!
							rhrp.AssemblyLinearVelocity = normal.mul(push).add(new Vector3(0, 12, 0));
							rhrp.AssemblyAngularVelocity = new Vector3(-normal.Z, 0.6, normal.X).mul(5.5);
							const rhum = rig.FindFirstChildOfClass("Humanoid");
							if (rhum !== undefined) {
								rhum.PlatformStand = true;
								task.delay(1.1, () => {
									if (rhum.Parent !== undefined) {
										rhum.PlatformStand = false;
										rhum.ChangeState(Enum.HumanoidStateType.GettingUp);
									}
								});
							}
							const sev = math.clamp(push / 36, 0.42, 1.15);
							PhysicsCharacterManager.ApplyImpact(
								a.player,
								normal.mul(-(push * 0.65)).add(new Vector3(0, 8, 0)),
								new Vector3(normal.Z, 0.3, -normal.X).mul(4.0),
								sev,
								"Bumped rival!",
							);
						}
					}
				}
			}
		}
	}
});

function bindPlayer(player: Player): void {
	player.CharacterRemoving.Connect(() => {
		if (previews.has(player)) SetGameplayPhysicsActive(player, false);
	});
	if (player.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) === undefined) {
		player.SetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE, false);
	}
	player.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(() => {
		const rec = charRecords.get(player);
		if (rec !== undefined && rec.enabled && rec.isR15) {
			applyJointProfile(rec, rec.state, getSoupHandForPhysics(player));
		}
	});
	player.CharacterAdded.Connect((char) => {
		task.defer(() => {
			PhysicsCharacterManager.SetupCharacter(player, char);
		});
	});
	if (player.Character !== undefined) {
		task.defer(() => {
			PhysicsCharacterManager.SetupCharacter(player, player.Character);
		});
	}
}

for (const p of players.GetPlayers()) bindPlayer(p);
players.PlayerAdded.Connect(bindPlayer);
players.PlayerRemoving.Connect((player) => {
	previews.delete(player);
	charRecords.delete(player);
});

export const PhysicsCharacterManager: PhysicsCharacterManagerApi = {
	TestRagdoll,
	SetupCharacter,
	IsGameplayPhysicsActive,
	SetGameplayPhysicsActive,
	SetState,
	ApplyImpact,
	RegisterTestRig,
	ClearTestRigs,
};
