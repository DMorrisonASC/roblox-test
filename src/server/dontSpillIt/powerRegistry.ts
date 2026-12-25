import { cloneBomb } from "./bombProjectile";
import { POWER_METADATA, PASSIVE_POWER_DURATION, PowerId, PowerMetadata } from "shared/dontSpillIt/powers";
import {
	BOMB_BLAST_ACTION_NAME,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	JUMP_WIND_ACTION_NAME,
	REVERSAL_PORTAL_ACTION_NAME,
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

// Placeholder. Steering is an exponential response in inverse seconds. On a slow
// frame the step still stops at the target instead of jumping past it and orbiting.
const BOMB_SPEED = 65;
const BOMB_TURN_RATE = 12;
// Placeholder. Height above the homing path and minimum time for a short toss.
// Without a time floor a nearby target would compress the arc into a few frames.
const BOMB_APEX_HEIGHT = 9;
const BOMB_MIN_ARC_SECONDS = 0.45;
const BOMB_HIT_RADIUS = 3;
const BOMB_TIMEOUT_SECONDS = 8;
const world = game.GetService("Workspace");
const heartbeat = game.GetService("RunService").Heartbeat;
const cancelBomb = new Map<Player, () => void>();

function launchBomb(ctx: PowerContext, victim: Player, root: BasePart, origin: Vector3): PowerResult {
	const caster = ctx.player;
	const projectile = cloneBomb();
	if (!projectile) return fail("TimeBomb model unavailable");
	cancelBomb.get(caster)?.();

	// PivotTo moves all five loose meshes together. Moving only the primary part
	// would leave the fuse behind. Preserve the artist's rotation while keeping the
	// pivot at the exact point the old sphere used for both distance checks.
	const rotation = projectile.GetPivot().Rotation;
	projectile.PivotTo(new CFrame(origin).mul(rotation));
	projectile.Parent = world;
	game.GetService("Debris").AddItem(projectile, BOMB_TIMEOUT_SECONDS);

	// Keep the launch clock fixed. Recomputing it from the moving victim would
	// rewind the arc whenever they ran away and could lift a descending bomb again.
	const launch = root.Position.sub(origin);
	const duration = math.max(BOMB_MIN_ARC_SECONDS, launch.Magnitude / BOMB_SPEED);
	let pathPosition = origin;
	let velocity = launch.div(duration);
	let elapsed = 0;
	// Replacement and every terminal path release both resources together. Destroying
	// just the ball would leak a Heartbeat listener capable of hitting a second time.
	const finish = (): void => {
		connection.Disconnect();
		cancelBomb.delete(caster);
		projectile.Destroy();
	};
	const connection = heartbeat.Connect((dt) => {
		if (cancelBomb.get(caster) !== finish) return;
		elapsed += dt;
		const hum = victim.Character?.FindFirstChildOfClass("Humanoid");
		if (
			elapsed >= BOMB_TIMEOUT_SECONDS ||
			projectile.Parent !== world ||
			caster.Parent !== players ||
			victim.Parent !== players ||
			!ctx.canTarget(victim) ||
			!hum ||
			hum.Health <= 0 ||
			hum.RootPart !== root ||
			!root.IsDescendantOf(world) ||
			root.Anchored ||
			victim.GetAttribute(FROZEN_ATTRIBUTE) === true ||
			(!ctx.adminTest && !PhysicsCharacterManager.IsGameplayPhysicsActive(victim))
		) {
			finish();
			return;
		}

		// Lock the original root, including across respawns. Only its distance can
		// detonate this throw. Touched or a fresh nearest-player search would allow
		// a bystander crossing the flight path to trigger someone else's hit.
		const offset = root.Position.sub(projectile.GetPivot().Position);
		if (offset.Magnitude > BOMB_HIT_RADIUS) {
			// Steer the underlying path independently of the quadratic lift. Steering
			// from the raised ball would immediately fight the upward throw. Once the
			// arc ends, keep pursuing a dodging victim without starting another arc.
			const remaining = root.Position.sub(pathPosition);
			const travelTime = math.max(dt, duration - elapsed + dt, remaining.Magnitude / BOMB_SPEED);
			const desired = remaining.div(travelTime);
			velocity = velocity.Lerp(desired, 1 - math.exp(-BOMB_TURN_RATE * dt));
			const step = velocity.mul(dt);
			pathPosition = pathPosition.add(step.Magnitude >= remaining.Magnitude ? remaining : step);
			const progress = math.min(elapsed / duration, 1);
			const lift = 4 * BOMB_APEX_HEIGHT * progress * (1 - progress);
			projectile.PivotTo(new CFrame(pathPosition.add(Vector3.yAxis.mul(lift))).mul(rotation));
			if (root.Position.sub(projectile.GetPivot().Position).Magnitude > BOMB_HIT_RADIUS) return;
		}

		finish();
		// A late shield blocks fling through its existing immunity check. Like Smite,
		// contact still gets a visual, even when the shield absorbs all knockback.
		fling(victim, velocity.Magnitude > 0 ? velocity : offset, ctx.adminTest);
		CombatAction.FireAllClients(BOMB_BLAST_ACTION_NAME, victim.UserId, caster.UserId);
	});
	cancelBomb.set(caster, finish);
	return success;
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
			// Capture both root CFrames BEFORE the teleport. Clients must open a
			// portal where each racer was standing, not where they land; reading
			// positions at event time after the swap would place both portals at the
			// wrong ends (and could show only one location). The root CFrame is the
			// character's travel position and carries its pre-swap facing without the
			// torso animator's lean. Both CFrames are sent over the existing
			// CombatAction fact below because RemoteEvents serialize Roblox datatypes
			// natively.
			const reverserPreCframe = root.CFrame;
			const targetPreCframe = best.root.CFrame;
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
			// Publish one fact per successful swap, after the authoritative state
			// commit. Failed uses return above before this point, so no portal is
			// ever shown for a rejected Reversal and the failure path stays silent.
			// Both portals are derived from the captured CFrames on every client.
			CombatAction.FireAllClients(
				REVERSAL_PORTAL_ACTION_NAME,
				ctx.player.UserId,
				best.player.UserId,
				reverserPreCframe,
				targetPreCframe,
			);
			return success;
		},
	},
	bomb: {
		...POWER_METADATA.bomb,
		activate: (ctx) => {
			const origin = ctx.humanoid.RootPart?.Position;
			if (!origin) return fail("No launch position");
			const best = pickPowerTarget(
				targets(ctx),
				(t) =>
					IsImmune(t.player) || (!ctx.adminTest && !PhysicsCharacterManager.IsGameplayPhysicsActive(t.player))
						? undefined
						: t.root.Position.sub(origin).Magnitude,
				(t) => t.player.UserId,
			);
			if (!best) return fail("No other player to fling");

			// PowerManager commits the held slot on success. Waiting for contact would
			// let another press launch the same item twice or spend a replacement grant
			// when the first throw finally lands. A fizzle therefore costs the throw.
			return launchBomb(ctx, best.player, best.root, origin);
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
