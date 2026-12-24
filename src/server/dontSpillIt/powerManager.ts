// Server-authoritative per-player held-power grant/consume machine for
// DontSpillIt. This is Model 1 from the item design: every player owns an
// independent cooldown; there is no global spawn clock and no map pad. A player
// with no held power is eligible, the server grants one power id when that
// player's timer completes, and the future Use button consumes it through the
// USE_POWER_REMOTE_NAME RemoteEvent. There is deliberately no inventory, equip
// step, tool, hand attachment, or drop path: "holding" is only the replicated
// HELD_POWER_ATTRIBUTE plus this module's session-scoped state.
//
// The power ids come from the existing placeholder catalogue in
// shared/shopConfig.ts. That catalogue explicitly says no power mechanics exist
// yet, so applyPowerEffect below is a clearly marked placeholder seam and logs
// the consume instead of inventing an effect. No second power catalogue is
// defined here; replacing the real rewards later means replacing POWER_POOL,
// not adding another mapping. The client uses the same catalogue to map the
// replicated id to its token colour/name when the Use button is built.
//
// State is session-scoped only. Nothing here writes PlayerDataManager or a
// DataStore; disconnecting drops the state and reconnecting starts empty.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	HELD_POWER_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	POWER_READY_AT_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	USE_POWER_REMOTE_NAME,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";
import { POWER_POOL, RARITIES } from "shared/shopConfig";
import { SoupManager } from "server/dontSpillIt/soupManager";

export interface PowerPlayerState {
	heldPowerId: string | undefined;
	// os.clock() timestamp when the current cycle's cooldown began. It is reset
	// on round start, every grant, every consume, and every respawn reset.
	// Absolute timestamps keep each cycle independent; no shared/global clock.
	eligibleSince: number;
	// True when the cooldown completed while this player still held a power.
	// This is the ready-hold: the next consume immediately replaces the used
	// power without another full wait, while the new cycle's cooldown still
	// starts at the consume timestamp.
	ready: boolean;
	// True only while the player is an active, alive round participant during
	// ROUND_ACTIVE. Lobby players and eliminated/qualified players are tracked
	// only so their replicated attributes can be cleared, but their timers do
	// not run.
	active: boolean;
	// os.clock() timestamp of the last accepted consume; used for the consume
	// rate limit that stops a spammed UsePower remote from consuming the next
	// ready-granted power in the same press burst.
	lastConsumeAt: number | undefined;
}

export interface PowerManagerApi {
	Start: () => void;
	BeginRound: () => void;
	EndRound: () => void;
	ConsumeHeldPower: (player: Player) => boolean;
	GetState: (player: Player) => PowerPlayerState | undefined;
	// Placeholder seam for the future effect layer. When unset, consume logs a
	// placeholder effect event and still clears/restarts the cooldown. The
	// callback is isolated with pcall so a future effect error cannot leave a
	// consumed power stuck in the player's hand or stop the cooldown restart.
	OnPowerUsed: ((player: Player, powerId: string) => void) | undefined;
}

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const UsePower = getRemoteEvent(USE_POWER_REMOTE_NAME);

// Flatten the existing shared catalogue into a deterministic grant pool. This
// is a derived view, not a second catalogue: adding or renaming a placeholder
// power in shopConfig.ts automatically changes the grant pool here.
const GRANT_POWER_IDS = new Array<string>();
for (const rarity of RARITIES) {
	const tier = POWER_POOL[rarity];
	for (const powerId of tier) {
		GRANT_POWER_IDS.push(powerId);
	}
}
assert(GRANT_POWER_IDS.size() > 0, "POWER_POOL must contain at least one grantable power id");

const playerStates = new Map<Player, PowerPlayerState>();
let started = false;
let roundActive = false;

function currentPhaseLabel(): string {
	const value = replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE);
	return typeIs(value, "string") ? value : "UNKNOWN";
}

function logPowerEvent(event: string, player: Player, phase: string, detail: string): void {
	logInfo(`[PowerManager] event=${event} userId=${player.UserId} phase=${phase} ${detail}`);
}

function pickGrantPowerId(): string {
	const index = math.random(1, GRANT_POWER_IDS.size()) - 1;
	const powerId = GRANT_POWER_IDS[index];
	assert(powerId !== undefined, "Power grant pool index was out of bounds");
	return powerId;
}

function isEligibleParticipant(player: Player): boolean {
	if (!SoupManager.RoundActive) return false;
	if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true || player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) !== true) {
		return false;
	}
	const soupState = SoupManager.GetState(player);
	if (soupState === undefined || soupState.eliminated || soupState.qualified) {
		return false;
	}
	const character = player.Character;
	const humanoid = character?.FindFirstChildOfClass("Humanoid");
	return humanoid !== undefined && humanoid.Health > 0;
}

// Clear every piece of per-player grant state and republish the wire attributes.
// `nextActive` is true for a round start or a mid-round (re)entry that starts a
// fresh full cooldown, and false for round end, leave/ineligibility, or a
// character being removed. Logging only when there was something to clear (or
// when a new active cycle begins) keeps lobby joins/leaves quiet while still
// answering why a participant lost a power or cooldown.
function resetPlayerState(
	player: Player,
	st: PowerPlayerState,
	now: number,
	reason: string,
	phase: string,
	nextActive: boolean,
): void {
	const hadActiveState = st.active || st.heldPowerId !== undefined || st.ready;
	st.heldPowerId = undefined;
	st.ready = false;
	st.eligibleSince = now;
	st.active = nextActive;
	st.lastConsumeAt = undefined;
	if (nextActive) {
		player.SetAttribute(HELD_POWER_ATTRIBUTE, "");
		player.SetAttribute(
			POWER_READY_AT_ATTRIBUTE,
			workspace.GetServerTimeNow() + DontSpillItConfig.ITEM_GRANT_COOLDOWN,
		);
	} else {
		player.SetAttribute(HELD_POWER_ATTRIBUTE, "");
		player.SetAttribute(POWER_READY_AT_ATTRIBUTE, 0);
	}
	if (hadActiveState || nextActive) {
		logPowerEvent(
			"cooldown_reset",
			player,
			phase,
			`reason=${reason} cooldown=${nextActive ? DontSpillItConfig.ITEM_GRANT_COOLDOWN : 0}`,
		);
	}
}

function grantPower(player: Player, st: PowerPlayerState, now: number, phase: string): void {
	const powerId = pickGrantPowerId();
	st.heldPowerId = powerId;
	st.ready = false;
	// Restart the player's cooldown at the grant moment. While they hold this
	// power the timer may complete again and flip `ready`; that ready-hold is
	// what lets a consume immediately replace the item without waiting another
	// full cycle. A per-player timestamp (never a global clock) keeps every
	// racer's cadence independent.
	st.eligibleSince = now;
	player.SetAttribute(HELD_POWER_ATTRIBUTE, powerId);
	player.SetAttribute(POWER_READY_AT_ATTRIBUTE, workspace.GetServerTimeNow() + DontSpillItConfig.ITEM_GRANT_COOLDOWN);
	logPowerEvent("grant", player, phase, `powerId=${powerId} cooldown=${DontSpillItConfig.ITEM_GRANT_COOLDOWN}`);
}

// Placeholder. The real power effect layer plugs into OnPowerUsed or replaces
// this hook. Until then consume is still a complete state transition: it logs
// the seam, clears the held id, and restarts the player's cooldown. Keeping the
// default here means the grant/consume machine is testable without inventing
// bomb/damage/spill mechanics.
function applyPowerEffect(player: Player, powerId: string): void {
	const handler = PowerManager.OnPowerUsed;
	if (handler !== undefined) {
		const [ok, err] = pcall(() => handler(player, powerId));
		if (!ok) {
			warn(
				`[PowerManager] event=effect_error userId=${player.UserId} phase=ROUND_ACTIVE powerId=${powerId} error=${tostring(err)}`,
			);
		}
		return;
	}
	logPowerEvent("effect_placeholder", player, "ROUND_ACTIVE", `powerId=${powerId}`);
}

function consumeHeldPower(player: Player): boolean {
	const st = playerStates.get(player);
	if (st === undefined || !st.active || !roundActive || !isEligibleParticipant(player)) {
		return false;
	}
	const powerId = st.heldPowerId;
	if (powerId === undefined) {
		return false;
	}

	const now = os.clock();
	// One press = one use. This guard matters most under hold-at-ready: the
	// first accepted press can replace a consumed power immediately, so a
	// spammed RemoteEvent in the same burst could otherwise consume the newly
	// granted power without ever waiting for the next cooldown. It also blocks
	// duplicate delivery of the same press from consuming two items.
	if (st.lastConsumeAt !== undefined && now - st.lastConsumeAt < DontSpillItConfig.POWER_USE_RATE_LIMIT) {
		return false;
	}
	st.lastConsumeAt = now;

	const readyHold = st.ready;
	logPowerEvent("consume", player, "ROUND_ACTIVE", `powerId=${powerId} readyHold=${readyHold}`);
	applyPowerEffect(player, powerId);

	if (readyHold) {
		// The cooldown already completed while this item was held. Consume
		// clears the old id and immediately grants the next one, while
		// grantPower restarts the timer from this consume timestamp.
		grantPower(player, st, now, "ROUND_ACTIVE");
	} else {
		st.heldPowerId = undefined;
		st.ready = false;
		st.eligibleSince = now;
		player.SetAttribute(HELD_POWER_ATTRIBUTE, "");
		player.SetAttribute(
			POWER_READY_AT_ATTRIBUTE,
			workspace.GetServerTimeNow() + DontSpillItConfig.ITEM_GRANT_COOLDOWN,
		);
	}
	return true;
}

function registerPlayer(player: Player): void {
	if (playerStates.has(player)) return;
	const now = os.clock();
	playerStates.set(player, {
		heldPowerId: undefined,
		eligibleSince: now,
		ready: false,
		active: false,
		lastConsumeAt: undefined,
	});
	player.SetAttribute(HELD_POWER_ATTRIBUTE, "");
	player.SetAttribute(POWER_READY_AT_ATTRIBUTE, 0);

	// Death/respawn clears any held power and stops the timer. If the player is
	// still an active round participant after the new character arrives, the
	// heartbeat below reactivates them with a full cooldown instead of carrying
	// the old cooldown across a body swap. The CharacterRemoving event is used
	// rather than CharacterAdded so the initial join spawn does not reset state.
	player.CharacterRemoving.Connect(() => {
		const st = playerStates.get(player);
		if (st === undefined || !roundActive) return;
		if (!st.active && st.heldPowerId === undefined && !st.ready) return;
		resetPlayerState(player, st, os.clock(), "character_removing", "ROUND_ACTIVE", false);
	});
}

function beginRound(): void {
	if (!started || roundActive) return;
	roundActive = true;
	const now = os.clock();
	for (const [player, st] of playerStates) {
		if (player.Parent === undefined) continue;
		if (isEligibleParticipant(player)) {
			resetPlayerState(player, st, now, "round_start", "ROUND_ACTIVE", true);
		} else if (st.active || st.heldPowerId !== undefined || st.ready) {
			resetPlayerState(player, st, now, "round_start_inactive", "ROUND_ACTIVE", false);
		}
	}
}

function endRound(): void {
	roundActive = false;
	const now = os.clock();
	for (const [player, st] of playerStates) {
		if (st.active || st.heldPowerId !== undefined || st.ready) {
			resetPlayerState(player, st, now, "round_end", "RESULTS", false);
		}
	}
}

function start(): void {
	if (started) return;
	started = true;

	for (const player of players.GetPlayers()) {
		registerPlayer(player);
	}
	players.PlayerAdded.Connect(registerPlayer);
	players.PlayerRemoving.Connect((player) => {
		const st = playerStates.get(player);
		if (st !== undefined) {
			if (st.active || st.heldPowerId !== undefined || st.ready) {
				logPowerEvent(
					"cooldown_reset",
					player,
					roundActive ? "ROUND_ACTIVE" : currentPhaseLabel(),
					"reason=leave",
				);
			}
			playerStates.delete(player);
		}
	});

	// Heartbeat with absolute os.clock() deadlines is used instead of a
	// task.delay per grant. A delayed callback can outlive its round, fire after
	// the player already left or was granted a replacement, and write stale
	// held state; the heartbeat validates current player/round eligibility on
	// every tick and therefore cannot deliver a stale grant. A lagged frame
	// only delays the grant to the next heartbeat instead of adding drift to
	// every future cycle, because each cycle stores its start timestamp.
	runService.Heartbeat.Connect(() => {
		if (!roundActive) return;
		const now = os.clock();
		for (const [player, st] of playerStates) {
			if (player.Parent === undefined) continue;

			const eligible = isEligibleParticipant(player);
			if (!st.active) {
				if (!eligible) continue;
				// Joining or respawning mid-round starts a fresh full cooldown;
				// there is no immediate grant. The reset publishes the ready-at
				// timestamp for the client and logs the reason.
				resetPlayerState(player, st, now, "joined_or_respawned_mid_round", "ROUND_ACTIVE", true);
				continue;
			}
			if (!eligible) {
				resetPlayerState(player, st, now, "left_round_eligibility", "ROUND_ACTIVE", false);
				continue;
			}

			const cooldownEndsAt = st.eligibleSince + DontSpillItConfig.ITEM_GRANT_COOLDOWN;
			if (st.heldPowerId === undefined) {
				if (now >= cooldownEndsAt) {
					grantPower(player, st, now, "ROUND_ACTIVE");
				}
			} else if (!st.ready && now >= cooldownEndsAt) {
				// Hold at ready: the cooldown has completed while the player
				// still holds a power. Mark it ready and log the skip; the next
				// accepted consume immediately replaces the power without
				// resetting the full wait from the use moment.
				st.ready = true;
				player.SetAttribute(POWER_READY_AT_ATTRIBUTE, workspace.GetServerTimeNow());
				logPowerEvent("skip", player, "ROUND_ACTIVE", `reason=held_at_ready powerId=${st.heldPowerId}`);
			}
		}
	});

	UsePower.OnServerEvent.Connect((player) => {
		PowerManager.ConsumeHeldPower(player);
	});
}

export const PowerManager: PowerManagerApi = {
	Start: start,
	BeginRound: beginRound,
	EndRound: endRound,
	ConsumeHeldPower: consumeHeldPower,
	GetState: (player) => playerStates.get(player),
	OnPowerUsed: undefined,
};
