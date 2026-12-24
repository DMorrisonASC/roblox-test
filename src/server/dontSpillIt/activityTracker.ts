// Server-authoritative, session-only AFK activity tracker for DontSpillIt.
// The client never sends an AFK claim: this module watches server-visible
// activity (character displacement plus accepted remote actions), combines it
// with the sticky manual SET AFK override, and publishes one replicated Player
// attribute. Enrollment code reads ActivityTracker.IsAfk rather than each
// system keeping a private idle flag, so manual AFK and the five-minute
// inactivity timeout always produce the same one-check exclusion.
//
// No persistence is intentional. Being AFK is a live-session condition, not a
// profile preference: persisting it would make a player who closed the game
// while AFK look AFK on their next join until they moved, and would require a
// second write path alongside profile loading. The manual flag lives only in
// this module and dies with the Player instance.
//
// Activity is deliberately sampled on a throttled task rather than a per-frame
// Heartbeat. Existing Heartbeat loops are context-scoped (the lobby attraction
// loop only inspects non-kitchen lobby players, while the physics and soup
// loops only run for active round characters), so none of them covers a player
// in every state. Adding a second per-frame scan would spend frame time just
// to answer a five-minute question; one coarse activity loop covers lobby,
// voting, round, and results alike without competing with gameplay physics.
//
// The engine's client-only idle event is intentionally not used: trusting a
// client idle notification would let a modified client keep itself
// permanently enrolled or dodge enrollment. The server model is the source of
// truth and requires no forwarding remote.

import { logInfo } from "shared/logger";
import { AFK_ATTRIBUTE, HUMANOID_ROOT_PART_NAME, MOVING_ATTRIBUTE } from "shared/constants";
import { isPlayerAfk, movementExceedsThreshold } from "./afkPolicy";

// Placeholder. Master switch: false disables AFK detection and the shared
// movement poll that also publishes MOVING_ATTRIBUTE; every player is treated
// as active and no polling task starts. Keep it as a simple local switch so a
// playtest can bisect enrollment behavior without changing callers or removing
// the replicated attribute contract. With this off, Super Speed's Moving
// condition cannot become true, so its VFX stays hidden until the switch is
// restored.
const ENABLED = true;

// Placeholder. Diagnostic logging switch. Off by default so a full server does
// not spend Output bandwidth narrating every activity change; turn on only
// while investigating why a specific player was or was not marked AFK.
const DEBUG = false;

// Placeholder. Five minutes of no tracked activity marks an idle player AFK.
// This is a tuning value, not a measured rule; the sweep checks it at the
// throttle interval below, so the transition can lag the exact threshold by
// up to one sweep period.
export const AFK_TIMEOUT = 300;

// Placeholder. Minimum displacement from the last movement anchor, in studs.
// Small enough that walking or jumping counts promptly, large enough that
// minor physics jitter while standing on a moving platform or a slightly
// unstable ragdoll is not mistaken for player activity.
export const AFK_MOVE_THRESHOLD = 2;

// Placeholder. Seconds between AFK sweeps. The timeout is measured in minutes,
// so a coarse sweep keeps the task cheap while still updating the replicated
// attribute soon after a threshold crossing.
export const AFK_SWEEP_INTERVAL = 5;

// Placeholder. Seconds between movement polls. A player walking continuously
// still gets a fresh activity timestamp within about a second, which also
// means the automatic AFK flag clears quickly once they resume moving.
export const AFK_MOVE_CHECK_INTERVAL = 1;

// Placeholder. Minimum Humanoid.MoveDirection magnitude that counts as moving
// for the replicated MOVING_ATTRIBUTE. This is deliberately direction-based,
// not position-delta-based: a player running into a wall has almost no
// position change but still holds a nonzero move direction, and the user
// accepted showing the Super Speed trail in that case. Position delta is still
// used for the separate AFK activity timestamp above, where accumulating
// displacement is the right definition of "done something"; the two signals
// answer different questions and must not be conflated.
const MOVING_MOVE_DIRECTION_THRESHOLD = 0.1;

interface ActivityPlayerState {
	// os.clock() timestamp of the last accepted bounded activity signal. It is
	// initialized when the player joins; respawning carries it forward because a
	// respawn is a consequence of the round, not evidence that the player is at
	// the keyboard.
	lastActive: number;
	// The character position that last counted toward a movement poll. Kept
	// separate from the player's previous position so respawns can clear it
	// without fabricating activity: a fresh character spawning far from a dead
	// one would otherwise look like a huge movement step and falsely wake AFK.
	lastPosition: Vector3 | undefined;
	// Sticky manual override. Once set it stays set until an explicit clear;
	// ordinary activity must not silently undo an "I am away" declaration.
	manualAfk: boolean;
	// Connections to this player's character lifecycle events, disconnected on
	// leave so a long server lifetime does not accumulate stale signals.
	connections: RBXScriptConnection[];
	hooked: boolean;
}

const players = game.GetService("Players");
const states = new Map<Player, ActivityPlayerState>();
let started = false;

function publishAfk(player: Player, afk: boolean): void {
	if (player.Parent === undefined) return;
	if (player.GetAttribute(AFK_ATTRIBUTE) === afk) return;
	player.SetAttribute(AFK_ATTRIBUTE, afk);
	if (DEBUG) {
		logInfo(`[ActivityTracker] userId=${player.UserId} afk=${afk ? "true" : "false"}`);
	}
}

function publishMoving(player: Player, moving: boolean): void {
	if (player.Parent === undefined) return;
	if (player.GetAttribute(MOVING_ATTRIBUTE) === moving) return;
	player.SetAttribute(MOVING_ATTRIBUTE, moving);
	if (DEBUG) {
		logInfo(`[ActivityTracker] userId=${player.UserId} moving=${moving ? "true" : "false"}`);
	}
}

function getOrCreateState(player: Player): ActivityPlayerState {
	let state = states.get(player);
	if (state === undefined) {
		state = {
			lastActive: os.clock(),
			lastPosition: undefined,
			manualAfk: false,
			connections: [],
			hooked: false,
		};
		states.set(player, state);
		// Initialize the replicated read channels even before a late joiner's
		// first sweep. A late joiner can read the attributes immediately without
		// waiting for a remote event or for the next throttled sweep.
		publishAfk(player, false);
		publishMoving(player, false);
	}
	return state;
}

function initializePlayer(player: Player): void {
	const state = getOrCreateState(player);
	if (state.hooked) return;
	state.hooked = true;

	const resetMovementAnchor = (): void => {
		const current = states.get(player);
		if (current !== undefined) {
			current.lastPosition = undefined;
		}
		// A missing/respawning body cannot be moving for the presentation flag;
		// clearing it here prevents a Super Speed trail from lingering through
		// the gap until the next poll notices the new character.
		publishMoving(player, false);
	};
	// Respawn / character removal is not activity: keep lastActive untouched
	// while dropping the old position anchor. The next poll then seeds the new
	// character position without counting the spawn teleport as movement.
	state.connections.push(player.CharacterAdded.Connect(resetMovementAnchor));
	state.connections.push(player.CharacterRemoving.Connect(resetMovementAnchor));
}

function removePlayer(player: Player): void {
	const state = states.get(player);
	if (state === undefined) return;
	for (const connection of state.connections) {
		connection.Disconnect();
	}
	states.delete(player);
}

/**
 * Records any bounded server-visible player action, such as moving beyond the
 * threshold or sending an accepted gameplay/menu remote. A manual AFK flag is
 * deliberately left in place: movement or a stray click must not cancel a
 * player's explicit "I am away" state. Only ClearManualAfk (or SetManualAfk
 * false) clears it and refreshes lastActive. For an automatically idle player,
 * this immediately publishes the active state rather than waiting for the next
 * sweep.
 */
function recordActivity(player: Player | undefined): void {
	if (!ENABLED || player === undefined || player.Parent === undefined) return;
	const state = getOrCreateState(player);
	state.lastActive = os.clock();
	if (state.manualAfk) {
		publishAfk(player, true);
		return;
	}
	publishAfk(player, false);
}

/**
 * Manual AFK override: setting it never refreshes lastActive, because the
 * player explicitly declared themselves away and the inactivity timeout should
 * not be reset as if they acted. Clearing it is itself an accepted action and
 * refreshes lastActive so a player who was idle for longer than the timeout is
 * not immediately flipped back to AFK by the next sweep. The flag persists
 * across activity until this explicit clear; it is never cleared by movement
 * or a remote action, which prevents a stray keystroke from undoing the
 * player's declaration.
 */
function setManualAfk(player: Player | undefined, afk: boolean): void {
	if (!ENABLED || player === undefined || player.Parent === undefined) return;
	const state = getOrCreateState(player);
	if (afk) {
		state.manualAfk = true;
		publishAfk(player, true);
		return;
	}
	state.manualAfk = false;
	state.lastActive = os.clock();
	publishAfk(player, false);
}

function clearManualAfk(player: Player | undefined): void {
	setManualAfk(player, false);
}

function isAfk(player: Player | undefined): boolean {
	if (!ENABLED || player === undefined || player.Parent === undefined) return false;
	const state = states.get(player);
	if (state === undefined) return false;
	// Derived rather than only trusting the last sweep's stored attribute: the
	// timeout decision stays live between sweeps, while the sweep republishes
	// the attribute so late joiners and other systems observe the same fact.
	return isPlayerAfk(state.manualAfk, os.clock(), state.lastActive, AFK_TIMEOUT);
}

function isManualAfk(player: Player | undefined): boolean {
	if (!ENABLED || player === undefined || player.Parent === undefined) return false;
	const state = states.get(player);
	return state !== undefined && state.manualAfk;
}

function pollMovement(): void {
	for (const [player, state] of states) {
		if (player.Parent === undefined) continue;

		const character = player.Character;
		const root = character !== undefined ? character.FindFirstChild(HUMANOID_ROOT_PART_NAME) : undefined;
		if (root === undefined || !root.IsA("BasePart")) {
			// No valid root yet (dead/respawning). Clear the anchor so a newly
			// spawned character is always seeded rather than compared with the
			// previous body's position; a missing body is never moving.
			state.lastPosition = undefined;
			publishMoving(player, false);
			continue;
		}

		const humanoid = character?.FindFirstChildOfClass("Humanoid");
		const moving =
			humanoid !== undefined &&
			humanoid.Health > 0 &&
			humanoid.MoveDirection.Magnitude > MOVING_MOVE_DIRECTION_THRESHOLD;
		publishMoving(player, moving);

		const position = root.Position;
		if (state.manualAfk) {
			// Keep the anchor current while manually AFK without recording
			// activity. When the player explicitly clears manual AFK, the next
			// poll starts from their current position instead of treating the
			// entire AFK displacement as one delayed movement burst.
			state.lastPosition = position;
			continue;
		}

		const anchor = state.lastPosition;
		if (anchor === undefined) {
			state.lastPosition = position;
			continue;
		}

		if (
			movementExceedsThreshold(
				anchor.X,
				anchor.Y,
				anchor.Z,
				position.X,
				position.Y,
				position.Z,
				AFK_MOVE_THRESHOLD,
			)
		) {
			state.lastPosition = position;
			recordActivity(player);
		}
	}
}

function sweepAfk(now: number): void {
	for (const [player, state] of states) {
		if (player.Parent === undefined) continue;
		const afk = isPlayerAfk(state.manualAfk, now, state.lastActive, AFK_TIMEOUT);
		publishAfk(player, afk);
	}
}

function start(): void {
	if (started) return;
	if (!ENABLED) {
		logInfo("[ActivityTracker] disabled ENABLED=false; all players treated as active");
		return;
	}
	started = true;

	for (const player of players.GetPlayers()) {
		initializePlayer(player);
	}
	players.PlayerAdded.Connect(initializePlayer);
	players.PlayerRemoving.Connect(removePlayer);

	task.spawn(() => {
		let lastSweep = os.clock();
		while (true) {
			task.wait(AFK_MOVE_CHECK_INTERVAL);
			const now = os.clock();
			// Poll movement before the sweep so a player who moved during the
			// interval has a fresh lastActive timestamp before being judged;
			// otherwise a borderline player could be marked AFK on stale data
			// and only cleared one sweep later.
			pollMovement();
			if (now - lastSweep >= AFK_SWEEP_INTERVAL) {
				lastSweep = now;
				sweepAfk(now);
			}
		}
	});
}

export const ActivityTracker = {
	Start: start,
	RecordActivity: recordActivity,
	SetManualAfk: setManualAfk,
	ClearManualAfk: clearManualAfk,
	IsAfk: isAfk,
	IsManualAfk: isManualAfk,
};
