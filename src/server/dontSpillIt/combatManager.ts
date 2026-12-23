// Server combat authority ported from the Studio-only
// `ServerScriptService.DontSpillIt.CombatManager` ModuleScript. It owns the
// punch/throw validation, thrown-tomato projectile simulation, the
// `CombatEnabled` round gate, and the `OnCombatHit` achievement callback seam.
// The exported `CombatManager` object keeps the Studio PascalCase member names
// (`CombatEnabled`, `OnCombatHit`, `ClearProjectiles`) so TournamentManager,
// PickupManager, and GameBootstrap can wire directly.
//
// Every remote payload name/shape and every server-side cooldown/distance
// check is kept exactly as the Studio source wrote it. In particular the
// projectile splash loop applies impacts to nearby characters after
// `SpillSoup` has already rejected eliminated/qualified players, matching the
// live behavior rather than adding an extra eligibility gate here.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FREE_HAND_ACTION_SEQ_ATTRIBUTE,
	FREE_HAND_ACTION_TYPE_ATTRIBUTE,
	FROZEN_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { SoupManager } from "server/dontSpillIt/soupManager";

export type CombatHitKind = "Punch" | "Throw";

export interface CombatManagerApi {
	CombatEnabled: boolean;
	// optional callback(attacker, victim, kind) for Achievements!
	OnCombatHit: ((attacker: Player, victim: Player, kind: CombatHitKind) => void) | undefined;
	ClearProjectiles: () => void;
}

interface ActiveProjectile {
	readonly part: Part;
	readonly stem: Part;
	readonly shooter: Player;
	pos: Vector3;
	vel: Vector3;
	age: number;
}

const players = game.GetService("Players");
const runService = game.GetService("RunService");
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

const lastPunch = new Map<Player, number>();
const lastThrow = new Map<Player, number>();
const lastSteady = new Map<Player, number>();
const activeProjectiles: Array<ActiveProjectile> = [];

function isTruthyAttribute(value: AttributeValue | undefined): boolean {
	return value !== undefined && value !== false;
}

function isFiniteNumber(n: unknown): boolean {
	return typeIs(n, "number") && n === n && math.abs(n) < 1e6;
}

function isValidVector3(v: unknown): v is Vector3 {
	return (
		typeIs(v, "Vector3") && isFiniteNumber(v.X) && isFiniteNumber(v.Y) && isFiniteNumber(v.Z) && v.Magnitude > 0.01
	);
}

// Carried over from the Studio source even though no current call site uses
// it; keeping it avoids silently dropping a helper that the live combat code
// may expect while the port is being verified against the place.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function applyKnockback(
	targetChar: Model | undefined,
	direction: Vector3,
	power: number,
	upBoost: number | undefined,
): void {
	const hrpInstance = targetChar !== undefined ? targetChar.FindFirstChild("HumanoidRootPart") : undefined;
	const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
	if (hrp === undefined) return;
	let horiz = new Vector3(direction.X, 0, direction.Z);
	if (horiz.Magnitude < 0.01) horiz = new Vector3(0, 0, 1);
	horiz = horiz.Unit;
	hrp.AssemblyLinearVelocity = horiz.mul(power).add(new Vector3(0, upBoost ?? 18, 0));
}

function ClearProjectiles(): void {
	for (let i = activeProjectiles.size() - 1; i >= 0; i--) {
		const p = activeProjectiles[i];
		if (p.part.Parent !== undefined) p.part.Destroy();
		activeProjectiles.remove(i);
	}
}

function spawnProjectile(shooter: Player, origin: Vector3, dir: Vector3): void {
	const proj = new Instance("Part");
	proj.Name = "ThrownTomato";
	proj.Shape = Enum.PartType.Ball;
	proj.Size = new Vector3(1.5, 1.5, 1.5);
	proj.Color = Color3.fromRGB(228, 36, 26);
	proj.Material = Enum.Material.SmoothPlastic;
	proj.Anchored = true;
	proj.CanCollide = false;
	proj.CanTouch = false;
	proj.CanQuery = false;
	proj.Position = origin;
	proj.Parent = workspace;

	const stem = new Instance("Part");
	stem.Name = "Stem";
	stem.Size = new Vector3(0.45, 0.25, 0.45);
	stem.Color = Color3.fromRGB(48, 168, 44);
	stem.Material = Enum.Material.SmoothPlastic;
	stem.Anchored = true;
	stem.CanCollide = false;
	stem.CanQuery = false;
	stem.Position = origin.add(new Vector3(0, 0.75, 0));
	stem.Parent = proj;

	const vel = dir.Unit.mul(DontSpillItConfig.THROW_SPEED).add(new Vector3(0, 14, 0));
	activeProjectiles.push({
		part: proj,
		stem,
		shooter,
		pos: origin,
		vel,
		age: 0,
	});
}

runService.Heartbeat.Connect((dt) => {
	if (activeProjectiles.size() === 0) return;
	for (let i = activeProjectiles.size() - 1; i >= 0; i--) {
		const p = activeProjectiles[i];
		p.age += dt;
		if (p.age > 3.5 || p.part.Parent === undefined) {
			if (p.part.Parent !== undefined) p.part.Destroy();
			activeProjectiles.remove(i);
		} else {
			p.vel = p.vel.add(new Vector3(0, -58 * dt, 0));
			const nextPos = p.pos.add(p.vel.mul(dt));
			let hitPoint: Vector3 | undefined;

			for (const other of players.GetPlayers()) {
				const otherChar = other.Character;
				if (other !== p.shooter && otherChar !== undefined) {
					const st = SoupManager.GetState(other);
					if (st !== undefined && !st.eliminated && !st.qualified) {
						const ohrpInstance = otherChar.FindFirstChild("HumanoidRootPart");
						if (
							ohrpInstance !== undefined &&
							ohrpInstance.IsA("BasePart") &&
							ohrpInstance.Position.sub(nextPos).Magnitude <= 3.6
						) {
							hitPoint = ohrpInstance.Position;
							break;
						}
					}
				}
			}

			if (hitPoint === undefined) {
				const params = new RaycastParams();
				params.FilterType = Enum.RaycastFilterType.Exclude;
				const excl: Array<Instance> = [p.part];
				if (p.shooter.Character !== undefined) excl.push(p.shooter.Character);
				params.FilterDescendantsInstances = excl;
				const res = workspace.Raycast(p.pos, nextPos.sub(p.pos), params);
				if (res !== undefined) hitPoint = res.Position;
			}

			if (hitPoint !== undefined) {
				if (CombatManager.CombatEnabled) {
					for (const other of players.GetPlayers()) {
						const otherChar = other.Character;
						if (other !== p.shooter && otherChar !== undefined) {
							const ohrpInstance = otherChar.FindFirstChild("HumanoidRootPart");
							if (ohrpInstance === undefined || !ohrpInstance.IsA("BasePart")) continue;
							const ohrp = ohrpInstance;
							if (ohrp.Position.sub(hitPoint).Magnitude <= DontSpillItConfig.THROW_RADIUS) {
								SoupManager.SpillSoup(
									other,
									DontSpillItConfig.THROW_SPILL,
									`Splat by ${p.shooter.DisplayName}`,
								);
								const dir = ohrp.Position.sub(hitPoint).add(p.vel.mul(0.1));
								let horiz = new Vector3(dir.X, 0, dir.Z);
								if (horiz.Magnitude < 0.01) horiz = new Vector3(0, 0, 1);
								const unit = horiz.Unit;
								PhysicsCharacterManager.ApplyImpact(
									other,
									unit.mul(DontSpillItConfig.THROW_KNOCKBACK).add(new Vector3(0, 18, 0)),
									new Vector3(-unit.Z, 0.5, unit.X).mul(6.0),
									0.95,
									`Splat by ${p.shooter.DisplayName}`,
								);
								if (CombatManager.OnCombatHit !== undefined) {
									CombatManager.OnCombatHit(p.shooter, other, "Throw");
								}
							}
						}
					}
				}
				CombatAction.FireAllClients("TomatoSplash", hitPoint);
				p.part.Destroy();
				activeProjectiles.remove(i);
			} else {
				p.pos = nextPos;
				p.part.CFrame = new CFrame(nextPos);
				p.stem.CFrame = new CFrame(nextPos.add(new Vector3(0, 0.72, 0)));
			}
		}
	}
});

CombatAction.OnServerEvent.Connect((player, ...args) => {
	const actionName = args[0];
	const payload = args[1];
	if (!typeIs(actionName, "string")) return;
	const char = player.Character;
	const hrpInstance = char?.FindFirstChild("HumanoidRootPart");
	const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
	const hum = char?.FindFirstChildOfClass("Humanoid");
	if (hrp === undefined || hum === undefined || hum.Health <= 0) return;

	const now = os.clock();
	if (actionName === "Steady") {
		const lastSteadyTime = lastSteady.get(player);
		if (lastSteadyTime !== undefined && now - lastSteadyTime < 0.08) return;
		lastSteady.set(player, now);
		const active = payload === true;
		player.SetAttribute(STEADY_MODE_ATTRIBUTE, active);
		if (!isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) {
			hum.WalkSpeed = active ? DontSpillItConfig.STEADY_WALK_SPEED : DontSpillItConfig.NORMAL_WALK_SPEED;
		}
		return;
	}

	if (!CombatManager.CombatEnabled) return;
	const st = SoupManager.GetState(player);
	if (st === undefined || st.eliminated || st.qualified) return;

	if (actionName === "Punch") {
		const lastPunchTime = lastPunch.get(player);
		if (lastPunchTime !== undefined && now - lastPunchTime < DontSpillItConfig.PUNCH_COOLDOWN) return;
		lastPunch.set(player, now);
		player.SetAttribute(FREE_HAND_ACTION_TYPE_ATTRIBUTE, "Punch");
		const seqAttr = player.GetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE);
		const seq = typeIs(seqAttr, "number") ? seqAttr : 0;
		player.SetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE, seq + 1);
		CombatAction.FireAllClients("PunchSwing", player, hrp.Position.add(hrp.CFrame.LookVector.mul(3)));

		const forward = hrp.CFrame.LookVector;
		for (const other of players.GetPlayers()) {
			const otherChar = other.Character;
			if (other !== player && otherChar !== undefined) {
				const ost = SoupManager.GetState(other);
				if (ost !== undefined && !ost.eliminated && !ost.qualified) {
					const ohrpInstance = otherChar.FindFirstChild("HumanoidRootPart");
					if (ohrpInstance !== undefined && ohrpInstance.IsA("BasePart")) {
						const ohrp = ohrpInstance;
						const diff = ohrp.Position.sub(hrp.Position);
						const dist = diff.Magnitude;
						if (dist <= DontSpillItConfig.PUNCH_RANGE && dist > 0.01) {
							if (forward.Dot(diff.Unit) >= 0.15) {
								SoupManager.SpillSoup(
									other,
									DontSpillItConfig.PUNCH_SPILL,
									`Punched by ${player.DisplayName}`,
								);
								let pushDir = new Vector3(diff.X, 0, diff.Z);
								if (pushDir.Magnitude < 0.01) pushDir = forward;
								const pushUnit = pushDir.Unit;
								PhysicsCharacterManager.ApplyImpact(
									other,
									pushUnit.mul(DontSpillItConfig.PUNCH_KNOCKBACK).add(new Vector3(0, 20, 0)),
									new Vector3(-pushUnit.Z, 0.7, pushUnit.X).mul(7.5),
									1.05,
									`Punched by ${player.DisplayName}`,
								);
								CombatAction.FireAllClients("PunchHit", ohrp.Position);
								if (CombatManager.OnCombatHit !== undefined) {
									CombatManager.OnCombatHit(player, other, "Punch");
								}
							}
						}
					}
				}
			}
		}
	} else if (actionName === "Throw") {
		const lastThrowTime = lastThrow.get(player);
		if (lastThrowTime !== undefined && now - lastThrowTime < DontSpillItConfig.THROW_COOLDOWN) return;
		lastThrow.set(player, now);
		player.SetAttribute(FREE_HAND_ACTION_TYPE_ATTRIBUTE, "Throw");
		const seqAttr = player.GetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE);
		const seq = typeIs(seqAttr, "number") ? seqAttr : 0;
		player.SetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE, seq + 1);
		let aimDir = hrp.CFrame.LookVector;
		if (isValidVector3(payload)) {
			const unit = payload.Unit;
			aimDir = new Vector3(unit.X, math.clamp(unit.Y, -0.35, 0.55), unit.Z).Unit;
		}
		const origin = hrp.Position.add(new Vector3(0, 1.4, 0)).add(aimDir.mul(2.5));
		spawnProjectile(player, origin, aimDir);
		CombatAction.FireAllClients("ThrowLaunch", player, origin);
	}
});

players.PlayerRemoving.Connect((player) => {
	lastPunch.delete(player);
	lastThrow.delete(player);
	lastSteady.delete(player);
});

export const CombatManager: CombatManagerApi = {
	CombatEnabled: false,
	OnCombatHit: undefined,
	ClearProjectiles,
};
