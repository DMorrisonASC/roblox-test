import {
	ADMIN_CHECK_ACCESS_REMOTE_NAME,
	ADMIN_POWER_ACTIONS,
	ADMIN_REMOTES_FOLDER_NAME,
	ADMIN_SET_FLY_DIRECTION_REMOTE_NAME,
	ADMIN_SET_FLY_REMOTE_NAME,
	ADMIN_SET_FLY_SPEED_REMOTE_NAME,
	ADMIN_SET_ROUND_PAUSED_REMOTE_NAME,
	ADMIN_SET_ROUND_PHASE_REMOTE_NAME,
	ADMIN_SET_WALK_SPEED_REMOTE_NAME,
	ADMIN_WHITELIST_USER_IDS,
	DEFAULT_FLY_SPEED,
	MAX_FLY_SPEED,
	MAX_WALK_SPEED,
	MIN_FLY_SPEED,
	MIN_WALK_SPEED,
} from "shared/admin";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import type { PowerTests } from "server/dontSpillIt/powerManager";
import { setMovementBase } from "server/dontSpillIt/powerModifiers";
import { SoupManager } from "server/dontSpillIt/soupManager";
import { EconomyService } from "server/economyService";
import { ADMIN_POWER_ACTION_REMOTE_NAME } from "shared/constants";
import { isPowerId } from "shared/dontSpillIt/powers";
import { RoundPhase, isRoundPhase } from "shared/roundPhase";
import { RoundServiceApi } from "server/roundService";

interface FlyState {
	attachment: Attachment;
	velocity: LinearVelocity;
	orientation: AlignOrientation;
	humanoid: Humanoid;
	previousPlatformStand: boolean;
	connection?: RBXScriptConnection;
}

interface AdminPlayerState {
	flySpeed: number;
	flyDirection: Vector3;
	fly?: FlyState;
}

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const runService = game.GetService("RunService");

const playerStates = new Map<Player, AdminPlayerState>();
let roundService: RoundServiceApi | undefined;
let powerTests: typeof PowerTests | undefined;
let started = false;

function isAdmin(player: Player): boolean {
	// Studio is the developer sandbox, so every player has access there. In a
	// published session the hardcoded whitelist is the only authority; keeping
	// this check server-side is what prevents a non-admin's forged remote call
	// from becoming an admin action.
	if (runService.IsStudio()) {
		return true;
	}

	for (const userId of ADMIN_WHITELIST_USER_IDS) {
		if (player.UserId === userId) {
			return true;
		}
	}

	return false;
}

function getOrCreatePlayerState(player: Player): AdminPlayerState {
	const existing = playerStates.get(player);
	if (existing !== undefined) {
		return existing;
	}

	const state: AdminPlayerState = {
		flySpeed: DEFAULT_FLY_SPEED,
		flyDirection: new Vector3(0, 0, 0),
	};
	playerStates.set(player, state);
	return state;
}

function uprightOrientationFor(direction: Vector3): CFrame {
	const horizontal = new Vector3(direction.X, 0, direction.Z);
	if (horizontal.Magnitude > 0.001) {
		return CFrame.lookAt(new Vector3(0, 0, 0), horizontal);
	}
	return CFrame.lookAt(new Vector3(0, 0, 0), new Vector3(0, 0, -1));
}

function stopFlying(player: Player): void {
	const state = playerStates.get(player);
	if (state === undefined) {
		return;
	}

	state.flyDirection = new Vector3(0, 0, 0);
	const fly = state.fly;
	if (fly === undefined) {
		return;
	}

	state.fly = undefined;
	if (fly.humanoid.Parent !== undefined) {
		fly.humanoid.PlatformStand = fly.previousPlatformStand;
	}
	fly.connection?.Disconnect();
	if (fly.velocity.Parent !== undefined) {
		fly.velocity.Destroy();
	}
	if (fly.orientation.Parent !== undefined) {
		fly.orientation.Destroy();
	}
	if (fly.attachment.Parent !== undefined) {
		fly.attachment.Destroy();
	}
}

function startFlying(player: Player): void {
	const state = getOrCreatePlayerState(player);
	if (state.fly !== undefined) {
		return;
	}

	const character = player.Character;
	if (character === undefined) {
		return;
	}

	const humanoid = character.FindFirstChildOfClass("Humanoid");
	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (humanoid === undefined || rootPart === undefined || !rootPart.IsA("BasePart") || humanoid.Health <= 0) {
		return;
	}

	const previousPlatformStand = humanoid.PlatformStand;
	// Default humanoid physics still applies gravity and the freefall/landing
	// state machine while a velocity constraint is attached, which reads as the
	// character floating or slowly falling instead of flying. PlatformStand turns
	// that internal controller off; the LinearVelocity constraint then owns all
	// three axes, so the flight input can move up, down, and horizontally without
	// the Humanoid fighting it. The original value is restored on cleanup instead
	// of assuming it was false before the admin toggled fly.
	humanoid.PlatformStand = true;

	const attachment = new Instance("Attachment");
	attachment.Name = "AdminFlyAttachment";
	attachment.Parent = rootPart;

	const velocity = new Instance("LinearVelocity");
	velocity.Name = "AdminFlyVelocity";
	velocity.Attachment0 = attachment;
	velocity.RelativeTo = Enum.ActuatorRelativeTo.World;
	velocity.VelocityConstraintMode = Enum.VelocityConstraintMode.Vector;
	velocity.VectorVelocity = new Vector3(0, 0, 0);
	velocity.ForceLimitsEnabled = false;
	velocity.MaxForce = math.huge;
	velocity.Parent = rootPart;

	// PlatformStand removes the Humanoid's own angular stabilization, so a
	// collision would otherwise send the character spinning. AlignOrientation
	// holds an upright target orientation on the same attachment and gives
	// collisions nothing to rotate; the target follows horizontal flight input.
	const orientation = new Instance("AlignOrientation");
	orientation.Name = "AdminFlyOrientation";
	orientation.AlignType = Enum.AlignType.AllAxes;
	orientation.Attachment0 = attachment;
	orientation.Mode = Enum.OrientationAlignmentMode.OneAttachment;
	orientation.PrimaryAxisOnly = false;
	orientation.ReactionTorqueEnabled = false;
	orientation.RigidityEnabled = true;
	orientation.MaxTorque = math.huge;
	orientation.MaxAngularVelocity = math.huge;
	orientation.CFrame = uprightOrientationFor(rootPart.CFrame.LookVector);
	orientation.Parent = rootPart;

	const fly: FlyState = {
		attachment,
		velocity,
		orientation,
		humanoid,
		previousPlatformStand,
	};
	state.fly = fly;

	// The heartbeat owns the velocity target while flying. It also acts as a
	// respawn safety net: if the character or Humanoid disappears before the
	// CharacterAdded/CharacterRemoving handlers run, this clears the constraint
	// instead of continuing to write through a stale reference to a destroyed
	// root part. That dangling-object bug is why cleanup is explicit in both
	// places rather than relying on the old parent being garbage-collected.
	fly.connection = runService.Heartbeat.Connect(() => {
		const currentCharacter = player.Character;
		const currentHumanoid = currentCharacter?.FindFirstChildOfClass("Humanoid");
		const currentRoot = currentCharacter?.FindFirstChild("HumanoidRootPart");
		if (
			currentCharacter === undefined ||
			currentHumanoid === undefined ||
			currentRoot === undefined ||
			currentRoot !== rootPart ||
			currentHumanoid !== fly.humanoid ||
			currentRoot.Parent === undefined ||
			currentHumanoid.Health <= 0
		) {
			stopFlying(player);
			return;
		}

		fly.velocity.VectorVelocity = state.flyDirection.mul(state.flySpeed);
	});
}

function setFlyEnabled(player: Player, enabled: boolean): void {
	// Every action re-checks the gate at the point the effect executes. Hiding
	// the panel is only a UX affordance; a non-admin can still fire the remote
	// manually, and this check must reject that request before touching a
	// character or the round cycle.
	if (!isAdmin(player)) {
		return;
	}

	if (enabled) {
		startFlying(player);
	} else {
		stopFlying(player);
	}
}

function setFlySpeed(player: Player, speed: number): void {
	if (!isAdmin(player) || !math.isfinite(speed)) {
		return;
	}

	const state = getOrCreatePlayerState(player);
	state.flySpeed = math.clamp(speed, MIN_FLY_SPEED, MAX_FLY_SPEED);
	if (state.fly !== undefined) {
		state.fly.velocity.VectorVelocity = state.flyDirection.mul(state.flySpeed);
	}
}

function setFlyDirection(player: Player, direction: Vector3): void {
	if (!isAdmin(player)) {
		return;
	}
	if (!math.isfinite(direction.X) || !math.isfinite(direction.Y) || !math.isfinite(direction.Z)) {
		return;
	}

	const state = getOrCreatePlayerState(player);
	const magnitude = direction.Magnitude;
	// The client sends a direction intent, not a raw velocity. Clamping its
	// length to one prevents a forged call from multiplying the server's speed
	// limit; the server owns the actual speed through state.flySpeed and applies
	// the final VectorVelocity itself.
	if (magnitude > 1) {
		state.flyDirection = direction.Unit;
	} else if (magnitude > 0.001) {
		state.flyDirection = direction;
	} else {
		state.flyDirection = new Vector3(0, 0, 0);
	}

	if (state.fly !== undefined) {
		state.fly.velocity.VectorVelocity = state.flyDirection.mul(state.flySpeed);
		const horizontal = new Vector3(state.flyDirection.X, 0, state.flyDirection.Z);
		if (horizontal.Magnitude > 0.001) {
			state.fly.orientation.CFrame = uprightOrientationFor(horizontal);
		}
	}
}

function setWalkSpeed(player: Player, speed: number): void {
	if (!isAdmin(player) || !math.isfinite(speed)) {
		return;
	}

	const humanoid = player.Character?.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		return;
	}

	setMovementBase(humanoid, "WalkSpeed", math.clamp(speed, MIN_WALK_SPEED, MAX_WALK_SPEED));
}

function setRoundPaused(player: Player, shouldPause: boolean): void {
	if (!isAdmin(player)) {
		return;
	}
	if (roundService === undefined) {
		// Degrade gracefully if the round service was not supplied: admin fly
		// and walk controls still work, while round controls become a logged
		// no-op instead of taking the whole admin service down.
		warn("AdminService: round controls requested without RoundService");
		return;
	}
	roundService.setPaused(shouldPause);
}

function setRoundPhase(player: Player, phase: RoundPhase): void {
	if (!isAdmin(player)) {
		return;
	}
	if (roundService === undefined) {
		warn("AdminService: round controls requested without RoundService");
		return;
	}
	roundService.setPhase(phase);
}

function setupPlayerLifecycle(player: Player): void {
	getOrCreatePlayerState(player);
	// A respawn replaces the character and destroys the old root part. Stop the
	// fly constraint on both character removal and replacement so the old
	// velocity object cannot remain attached to a destroyed parent or keep a
	// heartbeat alive against the dead Humanoid.
	player.CharacterRemoving.Connect(() => {
		stopFlying(player);
	});
	player.CharacterAdded.Connect(() => {
		stopFlying(player);
	});
}

function createRemoteEvent(parent: Instance, name: string): RemoteEvent {
	const remote = new Instance("RemoteEvent");
	remote.Name = name;
	remote.Parent = parent;
	return remote;
}

function start(targetRoundService?: RoundServiceApi, targetPowerTests?: typeof PowerTests): void {
	if (started) {
		return;
	}
	started = true;
	roundService = targetRoundService;
	powerTests = targetPowerTests;

	const remotesFolder = new Instance("Folder");
	remotesFolder.Name = ADMIN_REMOTES_FOLDER_NAME;
	remotesFolder.Parent = replicatedStorage;

	const checkAccess = new Instance("RemoteFunction");
	checkAccess.Name = ADMIN_CHECK_ACCESS_REMOTE_NAME;
	checkAccess.OnServerInvoke = (player: Player) => isAdmin(player);
	checkAccess.Parent = remotesFolder;

	const setFly = createRemoteEvent(remotesFolder, ADMIN_SET_FLY_REMOTE_NAME);
	setFly.OnServerEvent.Connect((player, ...args) => {
		const enabled = args[0];
		if (typeIs(enabled, "boolean")) {
			setFlyEnabled(player, enabled);
		}
	});

	const setFlySpeedRemote = createRemoteEvent(remotesFolder, ADMIN_SET_FLY_SPEED_REMOTE_NAME);
	setFlySpeedRemote.OnServerEvent.Connect((player, ...args) => {
		const speed = args[0];
		if (typeIs(speed, "number")) {
			setFlySpeed(player, speed);
		}
	});

	const setFlyDirectionRemote = createRemoteEvent(remotesFolder, ADMIN_SET_FLY_DIRECTION_REMOTE_NAME);
	setFlyDirectionRemote.OnServerEvent.Connect((player, ...args) => {
		const direction = args[0];
		if (typeIs(direction, "Vector3")) {
			setFlyDirection(player, direction);
		}
	});

	const setWalkSpeedRemote = createRemoteEvent(remotesFolder, ADMIN_SET_WALK_SPEED_REMOTE_NAME);
	setWalkSpeedRemote.OnServerEvent.Connect((player, ...args) => {
		const speed = args[0];
		if (typeIs(speed, "number")) {
			setWalkSpeed(player, speed);
		}
	});

	const setRoundPausedRemote = createRemoteEvent(remotesFolder, ADMIN_SET_ROUND_PAUSED_REMOTE_NAME);
	setRoundPausedRemote.OnServerEvent.Connect((player, ...args) => {
		const shouldPause = args[0];
		if (typeIs(shouldPause, "boolean")) {
			setRoundPaused(player, shouldPause);
		}
	});

	const setRoundPhaseRemote = createRemoteEvent(remotesFolder, ADMIN_SET_ROUND_PHASE_REMOTE_NAME);
	setRoundPhaseRemote.OnServerEvent.Connect((player, ...args) => {
		const phase = args[0];
		if (isRoundPhase(phase)) {
			setRoundPhase(player, phase);
		}
	});

	// Admin tools address only the sender supplied by Roblox; a userId or target from the
	// panel cannot redirect this privileged grant. Gameplay UsePower has no test dispatch.
	const powerActionRemote = createRemoteEvent(remotesFolder, ADMIN_POWER_ACTION_REMOTE_NAME);
	powerActionRemote.OnServerEvent.Connect((player, ...args) => {
		if (!isAdmin(player)) {
			return;
		}
		if (powerTests === undefined) {
			warn("AdminService: power test actions requested without PowerTests");
			return;
		}
		ActivityTracker.RecordActivity(player);
		const action = args[0];
		const id = args[1];
		if (!typeIs(action, "string") || !ADMIN_POWER_ACTIONS.some((candidate) => candidate === action)) {
			return;
		}
		let outcome: string | boolean = true;
		if (action === "usePower") {
			if (!isPowerId(id)) outcome = "Unknown power id";
			else outcome = powerTests.usePower(player, id);
		} else if (action === "grantPower" || action === "applyPowerBuff") {
			if (!isPowerId(id)) outcome = "Unknown power id";
			else if (action === "grantPower") outcome = powerTests.grantPower(player, id);
			else {
				const result = powerTests.applyPowerBuff(player, id);
				outcome = result.ok || result.reason;
			}
		} else if (action === "resetPowerCooldown") {
			outcome = powerTests.resetPowerCooldown(player);
		} else if (action === "clearPowerBuffs") {
			powerTests.clearPowerBuffs(player);
		} else if (action === "testKnockback") {
			const result = powerTests.testKnockback(player);
			outcome = result.ok || result.reason;
		} else if (action === "grantTestCoins") {
			outcome = EconomyService.award(player, 500, "Placeholder.AdminGrant");
		} else if (action === "testSpill") {
			outcome = SoupManager.SpillSoup(player, 18, "Admin spill test");
		}
		print(`[AdminPower] userId=${player.UserId} action=${tostring(action)} outcome=${tostring(outcome)}`);
	});

	for (const player of players.GetPlayers()) {
		setupPlayerLifecycle(player);
	}
	players.PlayerAdded.Connect(setupPlayerLifecycle);
	players.PlayerRemoving.Connect((player) => {
		stopFlying(player);
		playerStates.delete(player);
	});
}

export const AdminService = {
	start,
	isAdmin,
	setFlyEnabled,
	setFlySpeed,
	setFlyDirection,
	setWalkSpeed,
	setRoundPaused,
	setRoundPhase,
};
