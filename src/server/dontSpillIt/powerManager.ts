// Server-authoritative per-player held-power grant/consume machine for
// DontSpillIt. This is Model 1 from the item design: every player owns an
// independent cooldown; there is no global spawn clock and no map pad. A player
// with no held power is eligible, the server grants one power id when that
// player's timer completes, and the future Use button consumes it through the
// USE_POWER_REMOTE_NAME RemoteEvent. There is deliberately no inventory, equip
// step, tool, hand attachment, or drop path: "holding" is only the replicated
// HELD_POWER_ATTRIBUTE plus this module's session-scoped state.
//
// Grants draw from shared gameplay metadata, not the shop's mock prize previews.
// Clients can identify a replicated id without receiving the implementations; only
// the server registry gets to resolve a target or declare that activation succeeded.
//
// State is session-scoped only. Nothing here writes PlayerDataManager or a
// DataStore; disconnecting drops the state and reconnecting starts empty.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	EQUIP_SKILL_REMOTE_NAME,
	EQUIPPED_SKILL_ATTRIBUTE,
	HELD_POWER_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	POWER_READY_AT_ATTRIBUTE,
	ROUND_PHASE_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	USE_POWER_REMOTE_NAME,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { isPowerId, POWER_IDS, PowerId } from "shared/dontSpillIt/powers";
import { POWER_REGISTRY, PowerContext, PowerDefinition, PowerResult, fling } from "./powerRegistry";
import { IsImmune } from "./powerModifiers";
import { SoupManager } from "server/dontSpillIt/soupManager";

export interface PowerPlayerState {
	heldPowerId: PowerId | undefined;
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
	// Cross-subsystem shield query. Damage owners import the leaf powerModifiers
	// query to avoid a require cycle through the registry; this public mirror is
	// the manager-facing contract for callers that already depend on PowerManager.
	IsImmune: (player: Player) => boolean;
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
const EquipSkill = getRemoteEvent(EQUIP_SKILL_REMOTE_NAME);

interface Buff {
	ctx: PowerContext;
	def: PowerDefinition;
	expiresAt: number;
	death: RBXScriptConnection;
}
const buffs = new Map<Player, Map<PowerId, Buff>>();
// Always deactivate against the captured Humanoid, including when the player leaves before
// the timer fires. Looking up player.Character here could restore a stale buff on a fresh body.
function endBuff(player: Player, id: PowerId): void {
	const entries = buffs.get(player);
	const buff = entries?.get(id);
	if (!entries || !buff) return;
	entries.delete(id);
	if (entries.size() === 0) buffs.delete(player);
	buff.death.Disconnect();
	buff.def.deactivate?.(buff.ctx);
}
function clearBuffs(player: Player): void {
	const entries = buffs.get(player);
	if (entries) for (const [id] of entries) endBuff(player, id);
}

const playerStates = new Map<Player, PowerPlayerState>();
const equippedSkillByPlayer = new Map<Player, PowerId>();
let started = false;
let roundActive = false;

function currentPhaseLabel(): string {
	const value = replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE);
	if (typeIs(value, "string") && value !== "") {
		return value;
	}
	const roundPhase = replicatedStorage.GetAttribute(ROUND_PHASE_ATTRIBUTE);
	return typeIs(roundPhase, "string") ? roundPhase : "UNKNOWN";
}

function logPowerEvent(event: string, player: Player, phase: string, detail: string): void {
	logInfo(`[PowerManager] event=${event} userId=${player.UserId} phase=${phase} ${detail}`);
}

function pickGrantPowerId(player?: Player): PowerId {
	if (player !== undefined) {
		const equipped = equippedSkillByPlayer.get(player);
		if (equipped !== undefined) {
			return equipped;
		}
	}
	const index = math.random(1, POWER_IDS.size()) - 1;
	const powerId = POWER_IDS[index];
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
	clearBuffs(player);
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

function grantPower(
	player: Player,
	st: PowerPlayerState,
	now: number,
	phase: string,
	powerId = pickGrantPowerId(player),
): void {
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

// Resolve the effect before committing a consume. A tied leader can keep Reversal until
// someone pulls ahead; clearing the slot first would silently charge for a swap that never ran.
function activate(player: Player, id: PowerId, now: number, adminTest: boolean): PowerResult {
	const character = player.Character;
	const humanoid = character?.FindFirstChildOfClass("Humanoid");
	if (!character || !humanoid || humanoid.Health <= 0) return { ok: false, reason: "No live character" };
	const def: PowerDefinition = POWER_REGISTRY[id];
	const existing = buffs.get(player)?.get(id);
	if (existing && now < existing.expiresAt) return { ok: false, reason: "Buff already active" };
	if (existing) endBuff(player, id);
	const ctx: PowerContext = {
		player,
		character,
		humanoid,
		now,
		adminTest,
		canTarget: (other) => adminTest || isEligibleParticipant(other),
	};
	const result = def.activate(ctx);
	if (result.ok && def.kind === "passive") {
		let entries = buffs.get(player);
		if (!entries) {
			entries = new Map();
			buffs.set(player, entries);
		}
		entries.set(id, {
			ctx,
			def,
			expiresAt: now + def.durationSeconds,
			death: humanoid.Died.Connect(() => endBuff(player, id)),
		});
	}
	return result;
}

function consumeHeldPower(player: Player, adminTest = false): boolean {
	const st = playerStates.get(player);
	if (st === undefined || (!adminTest && (!st.active || !roundActive || !isEligibleParticipant(player)))) {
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
	if (
		!adminTest &&
		st.lastConsumeAt !== undefined &&
		now - st.lastConsumeAt < DontSpillItConfig.POWER_USE_RATE_LIMIT
	) {
		return false;
	}
	st.lastConsumeAt = now;

	const readyHold = st.ready;
	const phase = currentPhaseLabel();
	const result = activate(player, powerId, now, adminTest);
	if (!result.ok) {
		logPowerEvent("use_rejected", player, phase, `powerId=${powerId} reason=${result.reason}`);
		return false;
	}
	logPowerEvent("consume", player, phase, `powerId=${powerId} readyHold=${readyHold}`);

	if (readyHold) {
		// The cooldown already completed while this item was held. Consume
		// clears the old id and immediately grants the next one, while
		// grantPower restarts the timer from this consume timestamp.
		grantPower(player, st, now, phase);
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
	const equipped = equippedSkillByPlayer.get(player);
	player.SetAttribute(EQUIPPED_SKILL_ATTRIBUTE, equipped ?? "");

	// Death/respawn clears any held power and stops the timer. If the player is
	// still an active round participant after the new character arrives, the
	// heartbeat below reactivates them with a full cooldown instead of carrying
	// the old cooldown across a body swap. The CharacterRemoving event is used
	// rather than CharacterAdded so the initial join spawn does not reset state.
	player.CharacterRemoving.Connect(() => {
		clearBuffs(player);
		const st = playerStates.get(player);
		if (st === undefined) return;
		if (!st.active && st.heldPowerId === undefined && !st.ready) return;
		resetPlayerState(player, st, os.clock(), "character_removing", currentPhaseLabel(), false);
	});
}

function beginRound(): void {
	if (!started || roundActive) return;
	roundActive = true;
	const now = os.clock();
	for (const [player, st] of playerStates) {
		if (player.Parent === undefined) continue;
		clearBuffs(player);
		if (isEligibleParticipant(player)) {
			resetPlayerState(player, st, now, "round_start", "ROUND_ACTIVE", true);
			if (equippedSkillByPlayer.has(player)) {
				grantPower(player, st, now, "ROUND_ACTIVE");
			}
		} else if (st.active || st.heldPowerId !== undefined || st.ready) {
			resetPlayerState(player, st, now, "round_start_inactive", "ROUND_ACTIVE", false);
		}
	}
}

function endRound(): void {
	roundActive = false;
	const now = os.clock();
	for (const [player, st] of playerStates) {
		clearBuffs(player);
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
		clearBuffs(player);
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
		equippedSkillByPlayer.delete(player);
	});

	// Heartbeat with absolute os.clock() deadlines is used instead of a
	// task.delay per grant. A delayed callback can outlive its round, fire after
	// the player already left or was granted a replacement, and write stale
	// held state; the heartbeat validates current player/round eligibility on
	// every tick and therefore cannot deliver a stale grant. A lagged frame
	// only delays the grant to the next heartbeat instead of adding drift to
	// every future cycle, because each cycle stores its start timestamp.
	runService.Heartbeat.Connect(() => {
		const now = os.clock();
		for (const [player, entries] of buffs) {
			for (const [id, buff] of entries) if (now >= buff.expiresAt) endBuff(player, id);
		}
		if (!roundActive) return;
		for (const [player, st] of playerStates) {
			if (player.Parent === undefined) continue;

			const eligible = isEligibleParticipant(player);
			if (!st.active) {
				if (!eligible) continue;
				// Joining or respawning mid-round starts a fresh full cooldown;
				// if the player equipped a skill in Inventory, grant it right on
				// entry while starting the refill cooldown for their next charge.
				resetPlayerState(player, st, now, "joined_or_respawned_mid_round", "ROUND_ACTIVE", true);
				if (equippedSkillByPlayer.has(player)) {
					grantPower(player, st, now, "ROUND_ACTIVE");
				}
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
		// Pressing the power action is player activity even when the consume is
		// on cooldown or the held power is unusable; ConsumeHeldPower remains the
		// sole authority over whether anything is consumed.
		ActivityTracker.RecordActivity(player);
		PowerManager.ConsumeHeldPower(player);
	});

	EquipSkill.OnServerEvent.Connect((player, ...args) => {
		const rawId = args[0];
		if (!typeIs(rawId, "string")) return;
		ActivityTracker.RecordActivity(player);
		if (rawId === "") {
			equippedSkillByPlayer.delete(player);
			player.SetAttribute(EQUIPPED_SKILL_ATTRIBUTE, "");
			logPowerEvent("equip_skill", player, currentPhaseLabel(), "skill=none");
			return;
		}
		if (!isPowerId(rawId)) return;
		equippedSkillByPlayer.set(player, rawId);
		player.SetAttribute(EQUIPPED_SKILL_ATTRIBUTE, rawId);
		logPowerEvent("equip_skill", player, currentPhaseLabel(), `skill=${rawId}`);

		// If the player is already active in a round with no held power and their
		// ready-hold flag is set, grant the newly equipped skill immediately;
		// otherwise it takes effect on their next grant/round entry so equipping
		// mid-round cannot bypass the grant cooldown.
		const st = playerStates.get(player);
		if (st !== undefined && st.active && roundActive && isEligibleParticipant(player)) {
			if (st.heldPowerId === undefined && st.ready) {
				grantPower(player, st, os.clock(), "ROUND_ACTIVE", rawId);
			}
		}
	});
}

export const PowerManager: PowerManagerApi = {
	Start: start,
	BeginRound: beginRound,
	EndRound: endRound,
	ConsumeHeldPower: (player) => consumeHeldPower(player),
	GetState: (player) => playerStates.get(player),
	IsImmune: (player) => IsImmune(player),
};

// Only AdminService calls these after checking the authenticated sender. Do not add a
// bypass flag to the gameplay remote: it would let a normal client opt itself out of the
// round, eligibility and rate checks. A test grant does not enroll anyone in a round.
function grantTestPower(player: Player, id: PowerId): boolean {
	const st = playerStates.get(player);
	if (!st) return false;
	grantPower(player, st, os.clock(), currentPhaseLabel(), id);
	st.ready = true;
	player.SetAttribute(POWER_READY_AT_ATTRIBUTE, workspace.GetServerTimeNow());
	return true;
}

export const PowerTests = {
	grantPower: grantTestPower,
	// Admin one-click test: stage the selected id into the held slot and consume
	// it through the same adminTest path. If activation fails (for example a
	// shielded Bomb target), the selected power stays held just as it did after
	// the old Grant -> Use sequence, so the admin can retry without re-staging.
	usePower(player: Player, id: PowerId): boolean {
		return grantTestPower(player, id) && consumeHeldPower(player, true);
	},
	useHeldPower: (player: Player) => consumeHeldPower(player, true),
	resetPowerCooldown(player: Player) {
		const st = playerStates.get(player);
		if (!st) return false;
		const now = os.clock();
		st.eligibleSince = now - DontSpillItConfig.ITEM_GRANT_COOLDOWN;
		if (st.heldPowerId === undefined) grantPower(player, st, now, currentPhaseLabel());
		else {
			st.ready = true;
			player.SetAttribute(POWER_READY_AT_ATTRIBUTE, workspace.GetServerTimeNow());
		}
		return true;
	},
	clearPowerBuffs: clearBuffs,
	applyPowerBuff(player: Player, id: PowerId): PowerResult {
		return POWER_REGISTRY[id].kind === "passive"
			? activate(player, id, os.clock(), true)
			: { ok: false, reason: "Select a passive" };
	},
	testKnockback: (player: Player) => fling(player, player.Character?.GetPivot().LookVector ?? Vector3.xAxis, true),
};
