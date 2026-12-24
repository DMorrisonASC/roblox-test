import { POWER_METADATA, PASSIVE_POWER_DURATION, PowerId, PowerMetadata } from "shared/dontSpillIt/powers";
import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	JUMP_WIND_ACTION_NAME,
	SMITE_HIT_ACTION_NAME,
	SUPER_SPEED_ACTIVE_ATTRIBUTE,
} from "shared/constants";
import { ObstacleController } from "./obstacleController";
import { PhysicsCharacterManager } from "./physicsCharacterManager";
import { addMovementBonus, IsImmune, removeMovementBonus, setShield } from "./powerModifiers";
import { aheadScore, pickPowerTarget } from "./pickPowerTarget";

export type PowerResult = { ok: true } | { ok: false; reason: string };
export interface PowerContext {
	player: Player;
	character: Model;
	humanoid: Humanoid;
	now: number;
	adminTest: boolean;
	canTarget: (player: Player) => boolean;
}
export type PowerDefinition = PowerMetadata & {
	activate: (ctx: PowerContext) => PowerResult;
	deactivate?: (ctx: PowerContext) => void;
};

// Placeholder. Initial playtest tuning; impact severity is passed to the existing physics
// owner rather than translating Bomb into a second balance or soup damage calculation.
const MOVEMENT_BONUS = 10;
const FLING_HORIZONTAL = 42;
const FLING_LIFT = 24;
const FLING_SEVERITY = 1;
const SMITE_SECONDS = 1.2;
const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const remotesFolder = replicatedStorage
	.WaitForChild(DONT_SPILL_IT_FOLDER_NAME)
	.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const combatActionInstance = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
assert(combatActionInstance.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
const CombatAction = combatActionInstance;

interface SuperJumpState {
	readonly stat: "JumpPower" | "JumpHeight";
	readonly expiresAt: number;
	readonly stateChanged: RBXScriptConnection;
}

// The Super Jump buff lives for a bounded window and fires the jump-wind VFX
// fact on every Jumping state transition during that window. Keeping the
// Humanoid.StateChanged connection here, beside the movement bonus, makes the
// fact's lifecycle identical to the buff: activation connects it, deactivation
// disconnects it, and every expiry/death/respawn/round-end/leave cleanup route
// already calls deactivate. A global player watcher would keep reporting jumps
// after the buff had ended and would need a second ownership map to tear down.
const jumpStates = new Map<Humanoid, SuperJumpState>();
const success = { ok: true } as const;
const fail = (reason: string): PowerResult => ({ ok: false, reason });

function targets(ctx: PowerContext) {
	const result: { player: Player; character: Model; root: BasePart }[] = [];
	for (const player of players.GetPlayers()) {
		if (player === ctx.player || !ctx.canTarget(player) || player.GetAttribute(FROZEN_ATTRIBUTE) === true) continue;
		const character = player.Character;
		const hum = character?.FindFirstChildOfClass("Humanoid");
		const root = hum?.RootPart;
		if (character && hum && hum.Health > 0 && root && !root.Anchored) result.push({ player, character, root });
	}
	return result;
}

export function fling(player: Player, direction: Vector3, adminTest: boolean): PowerResult {
	if (IsImmune(player)) return fail("Shield blocked knockback");
	const hum = player.Character?.FindFirstChildOfClass("Humanoid");
	const root = hum?.RootPart;
	if (!hum || hum.Health <= 0 || !root || root.Anchored || player.GetAttribute(FROZEN_ATTRIBUTE) === true)
		return fail("No movable target");
	const flat = new Vector3(direction.X, 0, direction.Z);
	const velocity = (flat.Magnitude > 0 ? flat.Unit : Vector3.xAxis)
		.mul(FLING_HORIZONTAL)
		.add(Vector3.yAxis.mul(FLING_LIFT));
	if (PhysicsCharacterManager.IsGameplayPhysicsActive(player)) {
		PhysicsCharacterManager.ApplyImpact(player, velocity, Vector3.zero, FLING_SEVERITY, "Power knockback");
	} else if (adminTest) {
		// Lobby rigs reject ApplyImpact. Exercise the same shield decision without enabling
		// gameplay physics or manufacturing a soup state just to demonstrate a fling.
		root.ApplyImpulse(velocity.mul(root.AssemblyMass));
	} else return fail("Target physics inactive");
	return success;
}

export const POWER_REGISTRY: { [K in PowerId]: PowerDefinition & { id: K } } = {
	shield: {
		...POWER_METADATA.shield,
		activate: (ctx) => {
			setShield(ctx.player, ctx.now + PASSIVE_POWER_DURATION);
			return success;
		},
		deactivate: (ctx) => setShield(ctx.player),
	},
	super_speed: {
		...POWER_METADATA.super_speed,
		activate: (ctx) => {
			addMovementBonus(ctx.humanoid, "WalkSpeed", MOVEMENT_BONUS);
			// Replicated presentation fact stays in lockstep with the movement
			// bonus. Every passive cleanup route (expiry, death, character
			// removal, leaving, round end, admin clear) goes through
			// deactivate, so writing false here is what keeps the client trail
			// from sticking after the buff ends. The client ANDs this with the
			// server's per-player Moving attribute; the attribute itself is not
			// gameplay authority and never changes the speed bonus.
			ctx.player.SetAttribute(SUPER_SPEED_ACTIVE_ATTRIBUTE, true);
			return success;
		},
		deactivate: (ctx) => {
			removeMovementBonus(ctx.humanoid, "WalkSpeed");
			ctx.player.SetAttribute(SUPER_SPEED_ACTIVE_ATTRIBUTE, false);
		},
	},
	super_jump: {
		...POWER_METADATA.super_jump,
		activate: (ctx) => {
			const stat = ctx.humanoid.UseJumpPower ? "JumpPower" : "JumpHeight";
			const expiresAt = ctx.now + PASSIVE_POWER_DURATION;
			// One state transition produces one presentation fact. The server
			// already owns the buff deadline, so gate the broadcast on that same
			// deadline as well as on the connection teardown: a Heartbeat expiry
			// can lag a jump by a frame, and a stale connection firing after the
			// bonus ended would show wind for a normal jump.
			const stateChanged = ctx.humanoid.StateChanged.Connect((_oldState, newState) => {
				if (newState !== Enum.HumanoidStateType.Jumping) return;
				if (os.clock() >= expiresAt) return;
				if (ctx.player.Parent === undefined || ctx.humanoid.Parent === undefined) return;
				if (ctx.humanoid.Health <= 0) return;
				if (ctx.player.Character?.FindFirstChildOfClass("Humanoid") !== ctx.humanoid) return;
				CombatAction.FireAllClients(JUMP_WIND_ACTION_NAME, ctx.player.UserId);
			});
			jumpStates.set(ctx.humanoid, { stat, expiresAt, stateChanged });
			addMovementBonus(ctx.humanoid, stat, MOVEMENT_BONUS);
			return success;
		},
		deactivate: (ctx) => {
			const state = jumpStates.get(ctx.humanoid);
			if (state !== undefined) {
				state.stateChanged.Disconnect();
				removeMovementBonus(ctx.humanoid, state.stat);
				jumpStates.delete(ctx.humanoid);
			}
		},
	},
	reversal: {
		...POWER_METADATA.reversal,
		activate: (ctx) => {
			const progress = ObstacleController.GetProgress(ctx.player);
			const best = pickPowerTarget(
				targets(ctx),
				(t) => aheadScore(progress, ObstacleController.GetProgress(t.player), IsImmune(t.player)),
				(t) => t.player.UserId,
			);
			const root = ctx.humanoid.RootPart;
			if (!best || !root || root.Anchored) return fail("No available racer ahead to swap with");
			const a = ctx.character.GetPivot(),
				b = best.character.GetPivot();
			// Position and progress swap in the same synchronous server step so no
			// frame exists where the victim is physically behind yet still ahead by
			// count. Moving only the bodies left that disagreement in place: the
			// victim's own Reversal read the reverser as behind by the metric and
			// rejected the use. Progress travels with the body now, so the reverser
			// is ahead by both measures and the victim is behind by both. This is
			// not checkpoint rollback; see ObstacleController.SwapProgress.
			ctx.character.PivotTo(a.add(b.Position.sub(a.Position)));
			best.character.PivotTo(b.add(a.Position.sub(b.Position)));
			ObstacleController.SwapProgress(ctx.player, best.player);
			for (const part of [root, best.root]) {
				part.AssemblyLinearVelocity = Vector3.zero;
				part.AssemblyAngularVelocity = Vector3.zero;
			}
			return success;
		},
	},
	bomb: {
		...POWER_METADATA.bomb,
		activate: (ctx) => {
			const origin = ctx.character.GetPivot().Position;
			const best = pickPowerTarget(
				targets(ctx),
				(t) => t.root.Position.sub(origin).Magnitude,
				(t) => t.player.UserId,
			);
			return best
				? fling(best.player, best.root.Position.sub(origin), ctx.adminTest)
				: fail("No other player to fling");
		},
	},
	smite: {
		...POWER_METADATA.smite,
		activate: (ctx) => {
			// Candidate and effect sets are deliberately separate. targets(ctx)
			// is the full candidate set — every eligible other player, shielded
			// included — and is what the VFX fact carries so a shielded player
			// still sees the lightning strike. The effect set below is the same
			// candidates after IsImmune rejects shielded ones; that check must
			// stay here or a shield would either suppress the visual (if the fact
			// used the effect-filtered list) or let the ragdoll through (if the
			// effect stopped filtering once the candidate set included shields).
			const candidates = targets(ctx);
			let effectTargets = 0;
			for (const target of candidates) {
				if (IsImmune(target.player)) continue;
				if (ctx.adminTest) {
					PhysicsCharacterManager.TestRagdoll(target.player, SMITE_SECONDS);
				} else if (PhysicsCharacterManager.IsGameplayPhysicsActive(target.player)) {
					PhysicsCharacterManager.SetState(target.player, "Ragdoll", SMITE_SECONDS);
				} else {
					continue;
				}
				effectTargets += 1;
			}
			// Consume only when at least one unshielded effect target landed. If
			// every candidate is shielded the power is rejected as before, and
			// the fact is not broadcast: a rejected use must not consume the held
			// power or play a lightning strike that had no effect.
			if (effectTargets === 0) return fail("No unshielded targets");
			const candidateUserIds = new Array<number>();
			for (const candidate of candidates) {
				candidateUserIds.push(candidate.player.UserId);
			}
			// One broadcast over the existing CombatAction fact channel carries
			// the caster and the full candidate list (shielded included). Clients
			// anchor the strike on every listed candidate; the server already
			// applied ragdoll only to the unshielded ones above. Publishing after
			// effect validation keeps the all-shielded failure path silent.
			CombatAction.FireAllClients(SMITE_HIT_ACTION_NAME, ctx.player.UserId, candidateUserIds);
			return success;
		},
	},
};
