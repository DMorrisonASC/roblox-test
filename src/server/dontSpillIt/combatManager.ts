// Server combat authority. The ported Studio `CombatManager` owned Punch,
// Throw (including the thrown-tomato simulation), Steady, the `CombatEnabled`
// round gate and the `OnCombatHit` achievement seam. Slap has replaced Punch
// and the pickup/throw/drop systems are gone: Slap is a pure-server stun
// action that never calls `SoupManager.SpillSoup`, while Steady keeps its
// original path untouched.
//
// A slap is resolved at `SLAP_CONTACT_TIME` rather than on the remote event
// itself. That delay is the future animation hit marker (no animation asset
// exists in the place, so the mechanic must not depend on one), and it also
// means the hit query uses the attacker's authoritative position at contact
// time rather than a client-supplied position. The client only sends the
// intent string `"Slap"` over the existing `CombatAction` RemoteEvent and
// shows a local placeholder cue; the server alone decides hits and stuns.

import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { IsImmune, setMovementBase } from "server/dontSpillIt/powerModifiers";
import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	RAGDOLL_STATE_ATTRIBUTE,
	SLAP_HIT_ACTION_NAME,
	STEADY_MODE_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { SoupManager } from "server/dontSpillIt/soupManager";

export type CombatHitKind = "Slap";

export interface CombatManagerApi {
	CombatEnabled: boolean;
	// optional callback(attacker, victim, kind) for Achievements!
	OnCombatHit: ((attacker: Player, victim: Player, kind: CombatHitKind) => void) | undefined;
}

const players = game.GetService("Players");
const workspace = game.GetService("Workspace");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const CombatAction = getRemoteEvent(COMBAT_ACTION_REMOTE_NAME);

const lastSlap = new Map<Player, number>();
const lastSteady = new Map<Player, number>();

// Placeholder. A small extra guard beyond the visible stun duration absorbs
// the frame between Stumble ending and the client/server state settling; the
// SoupManager monitor clears its detection baseline while guarded so no
// delayed landing or turn spill can leak out after the guard expires.
const SLAP_SPILL_GUARD_MARGIN = 0.35;

function isTruthyAttribute(value: AttributeValue | undefined): boolean {
	return value !== undefined && value !== false;
}

// PhysicsCharacterManager owns these replicated states; Stumble, Ragdoll and
// Recovering all mean the player is not in control enough to wind up a slap.
// The check is read from the replicated attribute instead of duplicating
// physics state in CombatManager.
function isStunned(player: Player): boolean {
	const state = player.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
	return state === "Stumble" || state === "Ragdoll" || state === "Recovering";
}

function isAliveParticipant(player: Player, char: Model | undefined): boolean {
	if (player.Parent === undefined || char === undefined) return false;
	if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true) return false;
	if (isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) return false;
	const hum = char.FindFirstChildOfClass("Humanoid");
	if (hum === undefined || hum.Health <= 0) return false;
	const st = SoupManager.GetState(player);
	return st !== undefined && !st.eliminated && !st.qualified;
}

function getRootPart(char: Model | undefined): BasePart | undefined {
	const hrpInstance = char?.FindFirstChild("HumanoidRootPart");
	return hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
}

function resolveSlapContact(attacker: Player, attackerChar: Model): void {
	if (!CombatManager.CombatEnabled) return;
	if (attacker.Character !== attackerChar || attacker.Parent === undefined) return;
	if (isStunned(attacker)) return;
	if (!isAliveParticipant(attacker, attackerChar)) return;
	const hrp = getRootPart(attackerChar);
	if (hrp === undefined) return;

	// Collect every other eligible course participant as the inclusive query
	// set. The attacker's own character is explicitly excluded even though it
	// is not in the include list: this keeps the filter safe if the include
	// list is ever widened.
	const eligibleCharacters: Array<Instance> = [];
	for (const other of players.GetPlayers()) {
		if (other === attacker) continue;
		const otherChar = other.Character;
		if (!isAliveParticipant(other, otherChar)) continue;
		if (otherChar === undefined) continue;
		eligibleCharacters.push(otherChar);
	}
	if (eligibleCharacters.size() === 0) return;

	const overlapParams = new OverlapParams();
	overlapParams.IncludeInstances = eligibleCharacters;
	overlapParams.ExcludeInstances = [attackerChar];
	overlapParams.MaxParts = 0;
	overlapParams.RespectCanCollide = false;

	// The box is placed in the root's local frame: negative Z is forward, so
	// rotating it with the attacker makes it a frontal slap volume without a
	// separate cone math check. Its forward edge ends around 7 studs from the
	// root, matching the old Punch's approximate reach without its spill.
	const boxCFrame = hrp.CFrame.mul(new CFrame(0, 0, -DontSpillItConfig.SLAP_FORWARD_OFFSET));
	const hitParts = workspace.GetPartBoundsInBox(boxCFrame, DontSpillItConfig.SLAP_BOX_SIZE, overlapParams);
	const hitPlayers = new Set<Player>();
	for (const part of hitParts) {
		let node: Instance | undefined = part;
		let target: Player | undefined;
		while (node !== undefined) {
			if (node.IsA("Model")) {
				const found = players.GetPlayerFromCharacter(node);
				if (found !== undefined) {
					target = found;
					break;
				}
			}
			node = node.Parent;
		}
		if (target === undefined || target === attacker || hitPlayers.has(target)) continue;
		if (!isAliveParticipant(target, target.Character) || IsImmune(target)) continue;
		hitPlayers.add(target);

		// Stun with Stumble without an impulse: no PlatformStand, no ragdoll
		// and no forced launch, so the target stays on their feet. The spill
		// monitor is guarded for the stun + margin because a stumbling player
		// who was already moving near an edge could otherwise trip the
		// landing/fall monitor after the contact — that indirect spill would
		// defeat the slap's "stun, never spill" contract.
		SoupManager.SuppressSpillFor(target, DontSpillItConfig.SLAP_STUN_DURATION + SLAP_SPILL_GUARD_MARGIN);
		PhysicsCharacterManager.SetState(target, "Stumble", DontSpillItConfig.SLAP_STUN_DURATION);
		const targetRoot = getRootPart(target.Character);
		if (targetRoot !== undefined) {
			// One broadcast per slapped victim, after the server-authoritative
			// immunity, eligibility, and hit-query checks above. The hit position
			// stays first for the existing splash/audio consumer; victim identity
			// follows so the body-following slapHit VFX can resolve the live
			// character instead of guessing from a world point, and the attacker
			// identity preserves attribution on the single shared fact.
			CombatAction.FireAllClients(SLAP_HIT_ACTION_NAME, targetRoot.Position, target.UserId, attacker.UserId);
		}
		if (CombatManager.OnCombatHit !== undefined) {
			CombatManager.OnCombatHit(attacker, target, "Slap");
		}
	}
}

CombatAction.OnServerEvent.Connect((player, ...args) => {
	const actionName = args[0];
	const payload = args[1];
	if (!typeIs(actionName, "string")) return;
	const char = player.Character;
	const hrp = getRootPart(char);
	const hum = char?.FindFirstChildOfClass("Humanoid");
	if (hrp === undefined || hum === undefined || hum.Health <= 0) return;

	const now = os.clock();
	if (actionName === "Steady") {
		const lastSteadyTime = lastSteady.get(player);
		if (lastSteadyTime !== undefined && now - lastSteadyTime < 0.08) return;
		lastSteady.set(player, now);
		// Steady is an accepted player action: it keeps an active player out
		// of AFK even if they are standing still while steadying their bowl.
		ActivityTracker.RecordActivity(player);
		const active = payload === true;
		player.SetAttribute(STEADY_MODE_ATTRIBUTE, active);
		if (!isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) {
			setMovementBase(
				hum,
				"WalkSpeed",
				active ? DontSpillItConfig.STEADY_WALK_SPEED : DontSpillItConfig.NORMAL_WALK_SPEED,
			);
		}
		return;
	}

	if (!CombatManager.CombatEnabled) return;
	const st = SoupManager.GetState(player);
	if (st === undefined || st.eliminated || st.qualified) return;

	if (actionName === "Slap") {
		if (!isAliveParticipant(player, char)) return;
		if (isStunned(player)) return;
		const lastSlapTime = lastSlap.get(player);
		if (lastSlapTime !== undefined && now - lastSlapTime < DontSpillItConfig.SLAP_COOLDOWN) return;
		lastSlap.set(player, now);
		// Record only after the full validation/rate checks: a rejected spam
		// call must not keep an idle player artificially active.
		ActivityTracker.RecordActivity(player);
		const attackerChar = char;
		if (attackerChar === undefined) return;
		// Broadcast the accepted swing for other clients' feedback; the
		// attacker's client already played its immediate local cue. The hit
		// query deliberately waits for the contact marker and uses no
		// client-reported target or position, which is the seam where a later
		// hybrid predictor can hook in without trusting the client.
		CombatAction.FireAllClients(
			"SlapSwing",
			player,
			hrp.Position.add(hrp.CFrame.LookVector.mul(DontSpillItConfig.SLAP_FORWARD_OFFSET * 0.6)),
		);
		task.delay(DontSpillItConfig.SLAP_CONTACT_TIME, () => {
			resolveSlapContact(player, attackerChar);
		});
	}
});

players.PlayerRemoving.Connect((player) => {
	lastSlap.delete(player);
	lastSteady.delete(player);
});

export const CombatManager: CombatManagerApi = {
	CombatEnabled: false,
	OnCombatHit: undefined,
};
