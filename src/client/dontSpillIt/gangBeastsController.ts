// Don't Spill It! Gang Beasts-Style Momentum Locomotion, Turn Inertia, Balance & Recovery Controller (Client)
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.GangBeastsController`
// ModuleScript. Runs on LocalPlayer (network owner of their own character) using
// Plane LinearVelocity + soft AlignOrientation so acceleration, braking, sharp
// turns, landings, stumbles, and ragdoll stand-up feel weighty and physical. The
// remote payload, landing thresholds, and constraint tuning are carried over
// unchanged; only Luau table access and untyped remote fields are translated to
// typed roblox-ts forms.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE,
	HUMANOID_ROOT_PART_NAME,
	MOMENTUM_VELOCITY_NAME,
	PHYSICS_IMPULSE_REMOTE_NAME,
	RAGDOLL_STATE_ATTRIBUTE,
	RECOVERY_ALIGNMENT_NAME,
	ROOT_ATTACHMENT_NAME,
	STEADY_MODE_ATTRIBUTE,
	TURN_ALIGNMENT_NAME,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");

// The server bootstrap ensures DontSpillIt.Remotes.PhysicsImpulse. This client
// only waits for that code-owned remote through the shared folder/remote name
// constants and never creates a replacement, so the server authority and the
// client locomotion controller cannot drift onto different remote instances.
const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const physicsImpulseInstance = remotesFolder.WaitForChild(PHYSICS_IMPULSE_REMOTE_NAME);
assert(physicsImpulseInstance.IsA("RemoteEvent"), "Expected DontSpillIt.Remotes.PhysicsImpulse RemoteEvent");
const PhysicsImpulse = physicsImpulseInstance as RemoteEvent;

interface PhysicsImpulsePayload {
	readonly State?: string | false;
	readonly Active?: boolean;
	readonly Impulse?: unknown;
	readonly Angular?: unknown;
	readonly DirX?: unknown;
	readonly DirZ?: unknown;
}

interface GangBeastsControlState {
	char: Model | undefined;
	hum: Humanoid | undefined;
	hrp: BasePart | undefined;
	att: Attachment | undefined;
	planeVel: LinearVelocity | undefined;
	turnAlign: AlignOrientation | undefined;
	recoverAlign: AlignOrientation | undefined;

	momentumXZ: Vector3;
	facingYaw: number;
	stridePhase: number;
	gaitSeed: number;
	prevVelY: number;
	wasAirborne: boolean;
	localState: string;
	impulseGraceUntil: number;
	recoverStart: number;
	recoverLiftApplied: boolean;
	lastReportTime: number;
	sharpTurnStrain: number;
	stumbleDirX: number;
	stumbleDirZ: number;
	prevInputDir: Vector3;
}

const localPlayer = players.LocalPlayer;
let started = false;

const ctrl: GangBeastsControlState = {
	char: undefined,
	hum: undefined,
	hrp: undefined,
	att: undefined,
	planeVel: undefined,
	turnAlign: undefined,
	recoverAlign: undefined,

	momentumXZ: Vector3.zero,
	facingYaw: 0,
	stridePhase: 0,
	gaitSeed: math.random() * 100,
	prevVelY: 0,
	wasAirborne: false,
	localState: "Disabled",
	impulseGraceUntil: 0,
	recoverStart: 0,
	recoverLiftApplied: false,
	lastReportTime: 0,
	sharpTurnStrain: 0,
	stumbleDirX: 0,
	stumbleDirZ: 0,
	prevInputDir: Vector3.zero,
};

// These names are the cleanup contract between instances this controller
// creates on HumanoidRootPart and any leftover rigs from a prior life or
// script reload. The names live in shared/constants so teardown and setup
// cannot disagree on a renamed constraint.
const CONSTRAINT_NAMES = new Set<string>([
	ROOT_ATTACHMENT_NAME,
	MOMENTUM_VELOCITY_NAME,
	TURN_ALIGNMENT_NAME,
	RECOVERY_ALIGNMENT_NAME,
]);

function destroyLeftoverConstraints(char: Model | undefined): void {
	if (char === undefined) return;
	const hrp = char.FindFirstChild(HUMANOID_ROOT_PART_NAME);
	if (hrp === undefined) return;
	for (const child of hrp.GetChildren()) {
		if (CONSTRAINT_NAMES.has(child.Name)) {
			child.Destroy();
		}
	}
}

function cleanupRig(): void {
	if (ctrl.planeVel !== undefined) {
		ctrl.planeVel.Destroy();
		ctrl.planeVel = undefined;
	}
	if (ctrl.turnAlign !== undefined) {
		ctrl.turnAlign.Destroy();
		ctrl.turnAlign = undefined;
	}
	if (ctrl.recoverAlign !== undefined) {
		ctrl.recoverAlign.Destroy();
		ctrl.recoverAlign = undefined;
	}
	if (ctrl.att !== undefined) {
		ctrl.att.Destroy();
		ctrl.att = undefined;
	}
	if (ctrl.char !== undefined) {
		destroyLeftoverConstraints(ctrl.char);
	}
	ctrl.char = undefined;
	ctrl.hum = undefined;
	ctrl.hrp = undefined;
	ctrl.momentumXZ = Vector3.zero;
	ctrl.localState = "Disabled";
	ctrl.wasAirborne = false;
	ctrl.sharpTurnStrain = 0;
	ctrl.impulseGraceUntil = 0;
	ctrl.stumbleDirX = 0;
	ctrl.stumbleDirZ = 0;
}

function deactivateAndRestore(): void {
	const curChar = ctrl.char ?? localPlayer.Character;
	cleanupRig();
	if (curChar === undefined || curChar.Parent === undefined) return;
	destroyLeftoverConstraints(curChar);

	const hum = curChar.FindFirstChildOfClass("Humanoid");
	const hrpInstance = curChar.FindFirstChild(HUMANOID_ROOT_PART_NAME);
	const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
	if (hum !== undefined) {
		hum.PlatformStand = false;
		hum.AutoRotate = true;
	}
	if (hrp !== undefined) {
		hrp.AssemblyAngularVelocity = Vector3.zero;
		if (hrp.CFrame.UpVector.Y < 0.85) {
			const flatLook = new Vector3(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z);
			const yaw = flatLook.Magnitude > 0.05 ? math.atan2(-flatLook.X, -flatLook.Z) : 0;
			hrp.CFrame = new CFrame(hrp.Position).mul(CFrame.Angles(0, yaw, 0));
			if (hum !== undefined) {
				hum.ChangeState(Enum.HumanoidStateType.GettingUp);
			}
		}
	}
}

function setupRig(char: Model): void {
	cleanupRig();
	if (localPlayer.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) return;
	if (char.Parent === undefined) return;
	const humInstance = char.WaitForChild("Humanoid", 6);
	const hrpInstance = char.WaitForChild(HUMANOID_ROOT_PART_NAME, 6);
	if (
		humInstance === undefined ||
		hrpInstance === undefined ||
		!humInstance.IsA("Humanoid") ||
		!hrpInstance.IsA("BasePart")
	) {
		return;
	}
	if (localPlayer.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) return;

	const hum = humInstance;
	const hrp = hrpInstance;

	destroyLeftoverConstraints(char);

	ctrl.char = char;
	ctrl.hum = hum;
	ctrl.hrp = hrp;

	// Extract initial yaw cleanly
	const look = hrp.CFrame.LookVector;
	ctrl.facingYaw = math.atan2(-look.X, -look.Z);
	ctrl.momentumXZ = Vector3.zero;
	const ragAttr = localPlayer.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
	if (typeIs(ragAttr, "string") && ragAttr !== "Disabled") {
		ctrl.localState = ragAttr;
	} else {
		ctrl.localState = "Active";
	}
	ctrl.prevVelY = 0;
	ctrl.wasAirborne = false;

	// Disable rigid instant Roblox AutoRotate; we drive smooth delayed Gang Beasts turning!
	hum.AutoRotate = false;

	const att = new Instance("Attachment");
	att.Name = ROOT_ATTACHMENT_NAME;
	att.Parent = hrp;
	ctrl.att = att;

	// Plane-only LinearVelocity (XZ ONLY — leaves gravity, jumping, ramps & platforms 100% natural!)
	// Bounded MaxForce lets collisions, shoves & stumbles physically overpower momentum!
	const lv = new Instance("LinearVelocity");
	lv.Name = MOMENTUM_VELOCITY_NAME;
	lv.Attachment0 = att;
	lv.RelativeTo = Enum.ActuatorRelativeTo.World;
	lv.VelocityConstraintMode = Enum.VelocityConstraintMode.Plane;
	lv.PrimaryTangentAxis = new Vector3(1, 0, 0);
	lv.SecondaryTangentAxis = new Vector3(0, 0, 1);
	lv.MaxForce = 3000;
	lv.PlaneVelocity = new Vector2(0, 0);
	lv.Enabled = false;
	lv.Parent = hrp;
	ctrl.planeVel = lv;

	// Delayed Gang Beasts turning orientation (high enough torque to overcome floor friction,
	// soft responsiveness = unmistakable weighty swing-around on sharp turns!)
	const ao = new Instance("AlignOrientation");
	ao.Name = TURN_ALIGNMENT_NAME;
	ao.Mode = Enum.OrientationAlignmentMode.OneAttachment;
	ao.Attachment0 = att;
	ao.PrimaryAxisOnly = false;
	ao.MaxTorque = 55000;
	ao.Responsiveness = 8.0;
	ao.CFrame = CFrame.Angles(0, ctrl.facingYaw, 0);
	ao.Enabled = true;
	ao.Parent = hrp;
	ctrl.turnAlign = ao;

	// Physical stand-up torque used ONLY during Recovering state so even upside-down ragdolled bodies push back up naturally!
	const recAO = new Instance("AlignOrientation");
	recAO.Name = RECOVERY_ALIGNMENT_NAME;
	recAO.Mode = Enum.OrientationAlignmentMode.OneAttachment;
	recAO.Attachment0 = att;
	recAO.PrimaryAxisOnly = false;
	recAO.MaxTorque = 6500;
	recAO.Responsiveness = 12.0;
	recAO.CFrame = CFrame.Angles(0, ctrl.facingYaw, 0);
	recAO.Enabled = false;
	recAO.Parent = hrp;
	ctrl.recoverAlign = recAO;
}

function enterRagdollClient(impulse: Vector3, angular: Vector3): void {
	const hum = ctrl.hum;
	const hrp = ctrl.hrp;
	if (hum === undefined || hrp === undefined) return;
	ctrl.localState = "Ragdoll";
	if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
	if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = false;
	if (ctrl.recoverAlign !== undefined) ctrl.recoverAlign.Enabled = false;
	hum.PlatformStand = true;
	hum.AutoRotate = false;

	// Guarantee a clear Gang Beasts tip-over tumble (even from low-speed bumps) so body flops realistically onto floor!
	const tipDir = hrp.CFrame.LookVector.mul(-1);
	let push = impulse.Magnitude > 4 ? impulse : tipDir.mul(11).add(new Vector3(0, 9.5, 0));
	if (push.Y < 7.0) {
		push = new Vector3(push.X, 8.5, push.Z);
	}
	hrp.AssemblyLinearVelocity = hrp.AssemblyLinearVelocity.mul(0.35).add(push);

	const spin =
		angular.Magnitude >= 5.5
			? angular
			: new Vector3(
					(math.random() > 0.5 ? 1 : -1) * 7.5,
					math.random(-2, 2),
					(math.random() > 0.5 ? 1 : -1) * 7.5,
				);
	hrp.AssemblyAngularVelocity = spin;
}

function enterRecoveringClient(): void {
	const hum = ctrl.hum;
	const hrp = ctrl.hrp;
	if (hum === undefined || hrp === undefined) return;
	ctrl.localState = "Recovering";
	ctrl.recoverStart = os.clock();
	ctrl.recoverLiftApplied = false;
	if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
	if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = false;

	// Compute current horizontal yaw so recovery stands up facing naturally (no mechanical snap!)
	const flatLook = new Vector3(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z);
	if (flatLook.Magnitude > 0.05) {
		ctrl.facingYaw = math.atan2(-flatLook.X, -flatLook.Z);
	}

	// Stage 1 of organic stand-up: start with softer righting torque so the body rolls & pushes up smoothly!
	if (ctrl.recoverAlign !== undefined) {
		ctrl.recoverAlign.MaxTorque = 2400;
		ctrl.recoverAlign.Responsiveness = 7.5;
		ctrl.recoverAlign.CFrame = CFrame.Angles(0, ctrl.facingYaw, 0);
		ctrl.recoverAlign.Enabled = true;
	}
}

function enterActiveOrStumbleClient(stateName: string, impulse: Vector3, angular: Vector3): void {
	const hum = ctrl.hum;
	const hrp = ctrl.hrp;
	if (hum === undefined || hrp === undefined) return;
	ctrl.localState = stateName;
	hum.PlatformStand = false;
	hum.AutoRotate = false;
	if (ctrl.recoverAlign !== undefined) ctrl.recoverAlign.Enabled = false;
	if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = true;

	if (impulse.Magnitude > 0.5) {
		ctrl.impulseGraceUntil = os.clock() + 0.3;
		if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
		hrp.AssemblyLinearVelocity = hrp.AssemblyLinearVelocity.mul(0.4).add(impulse);
		ctrl.momentumXZ = new Vector3(hrp.AssemblyLinearVelocity.X, 0, hrp.AssemblyLinearVelocity.Z);
	}
	if (angular.Magnitude > 0.1) {
		hrp.AssemblyAngularVelocity = angular.mul(0.45);
	}
}

function syncGameplayActive(): void {
	if (localPlayer.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) === true) {
		const char = localPlayer.Character;
		if (char !== undefined && char.Parent !== undefined) {
			if (ctrl.char !== char || ctrl.turnAlign === undefined || ctrl.planeVel === undefined) {
				setupRig(char);
			}
		}
	} else {
		deactivateAndRestore();
	}
}

function Start(): void {
	if (started) return;
	started = true;

	PhysicsImpulse.OnClientEvent.Connect((payload: unknown) => {
		if (!typeIs(payload, "table")) return;
		const data = payload as PhysicsImpulsePayload;
		const st = data.State !== undefined && data.State !== false ? data.State : "Active";
		if (st === "Disabled" || data.Active === false) {
			deactivateAndRestore();
			return;
		}
		if (localPlayer.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) {
			return;
		}
		const character = localPlayer.Character;
		if (character !== undefined && (ctrl.char !== character || ctrl.turnAlign === undefined)) {
			setupRig(character);
		}

		const imp = typeIs(data.Impulse, "Vector3") ? data.Impulse : Vector3.zero;
		const ang = typeIs(data.Angular, "Vector3") ? data.Angular : Vector3.zero;
		if (typeIs(data.DirX, "number")) ctrl.stumbleDirX = data.DirX;
		if (typeIs(data.DirZ, "number")) ctrl.stumbleDirZ = data.DirZ;

		if (st === "Ragdoll") {
			enterRagdollClient(imp, ang);
		} else if (st === "Recovering") {
			enterRecoveringClient();
		} else {
			enterActiveOrStumbleClient(st, imp, ang);
		}
	});

	localPlayer.GetAttributeChangedSignal(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE).Connect(syncGameplayActive);

	localPlayer.CharacterAdded.Connect(() => {
		task.defer(syncGameplayActive);
	});
	task.defer(syncGameplayActive);

	runService.PreSimulation.Connect((dt) => {
		if (localPlayer.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) !== true) {
			if (ctrl.char !== undefined || ctrl.turnAlign !== undefined || ctrl.planeVel !== undefined) {
				deactivateAndRestore();
			}
			return;
		}

		const char = ctrl.char;
		const hum = ctrl.hum;
		const hrp = ctrl.hrp;
		if (
			char === undefined ||
			char.Parent === undefined ||
			hum === undefined ||
			hrp === undefined ||
			hum.Health <= 0
		) {
			return;
		}

		const safeDt = math.clamp(dt, 1 / 240, 0.05);
		const now = os.clock();
		const ragAttr = localPlayer.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
		const serverState = typeIs(ragAttr, "string") ? ragAttr : "Active";
		const frozen = localPlayer.GetAttribute(FROZEN_ATTRIBUTE) === true;
		const steady = localPlayer.GetAttribute(STEADY_MODE_ATTRIBUTE) === true;

		// Frozen during Countdown: hold completely still cleanly on spawn circle!
		if (frozen) {
			ctrl.momentumXZ = Vector3.zero;
			if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
			if (ctrl.recoverAlign !== undefined) ctrl.recoverAlign.Enabled = false;
			if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = false;
			hum.AutoRotate = true;
			return;
		}

		// Handle Ragdoll state: pure physics tumble!
		if (serverState === "Ragdoll" || ctrl.localState === "Ragdoll") {
			if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
			if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = false;
			if (!hum.PlatformStand) hum.PlatformStand = true;
			return;
		}

		// Handle Recovering state: two-stage organic physical push-up (never mechanical teleport!)
		if (serverState === "Recovering" || ctrl.localState === "Recovering") {
			if (ctrl.planeVel !== undefined) ctrl.planeVel.Enabled = false;
			if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = false;
			const elapsed = now - ctrl.recoverStart;
			const tRamp = math.clamp(elapsed / 0.65, 0, 1);

			if (ctrl.recoverAlign !== undefined) {
				// Smoothly ramp righting torque from gentle roll -> firm stand-up
				ctrl.recoverAlign.MaxTorque = 2400 + 5200 * tRamp;
				ctrl.recoverAlign.Responsiveness = 7.5 + 6.5 * tRamp;
				const wobble = math.sin(elapsed * 9.5) * math.rad(8) * (1 - tRamp);
				ctrl.recoverAlign.CFrame = CFrame.Angles(0, ctrl.facingYaw, 0).mul(CFrame.Angles(0, 0, wobble));
				ctrl.recoverAlign.Enabled = true;
			}

			// Stage 2 (0.22s in): gentle physical lift off floor & release PlatformStand so legs push up!
			if (elapsed >= 0.22 && !ctrl.recoverLiftApplied) {
				ctrl.recoverLiftApplied = true;
				if (hrp.CFrame.UpVector.Y < 0.72) {
					const v = hrp.AssemblyLinearVelocity;
					hrp.AssemblyLinearVelocity = new Vector3(v.X * 0.45, math.max(v.Y, 10.5), v.Z * 0.45);
				}
				hum.PlatformStand = false;
				hum.ChangeState(Enum.HumanoidStateType.GettingUp);
			}

			if ((elapsed > 0.45 && hrp.CFrame.UpVector.Y > 0.88) || elapsed > 0.9) {
				ctrl.localState = "Active";
				hum.PlatformStand = false;
				if (ctrl.recoverAlign !== undefined) ctrl.recoverAlign.Enabled = false;
				if (ctrl.turnAlign !== undefined) ctrl.turnAlign.Enabled = true;
				PhysicsImpulse.FireServer("Recovered");
			}
			return;
		}

		// Active or Stumble momentum locomotion!
		hum.AutoRotate = false;
		if (hum.PlatformStand) hum.PlatformStand = false;

		const isStumbling = serverState === "Stumble";
		const vel = hrp.AssemblyLinearVelocity;
		const airborne = hum.FloorMaterial === Enum.Material.Air;

		// 1. Landing impact detection -> physical wobble / stumble / hard-fall ragdoll!
		if (ctrl.wasAirborne && !airborne) {
			// Both limits sit above JUMP_POWER on purpose: a jump on level ground lands at that speed. They used to sit
			// below it, so ordinary jumps ragdolled the player, who then slid off any narrow platform they had just reached.
			if (ctrl.prevVelY < -DontSpillItConfig.HARD_LANDING_SPEED && now - ctrl.lastReportTime > 1.0) {
				ctrl.lastReportTime = now;
				PhysicsImpulse.FireServer("ReportRagdoll", 1.15);
			} else if (ctrl.prevVelY < -DontSpillItConfig.STUMBLE_LANDING_SPEED && now - ctrl.lastReportTime > 0.8) {
				ctrl.lastReportTime = now;
				PhysicsImpulse.FireServer("ReportStumble", 0.72);
			}
		}
		ctrl.wasAirborne = airborne;
		ctrl.prevVelY = vel.Y;

		// 2. Weighty momentum steering with delayed direction changes!
		const moveDir = hum.MoveDirection;
		let flatInput = new Vector3(moveDir.X, 0, moveDir.Z);
		const inputMag = flatInput.Magnitude;
		if (inputMag > 0.01) flatInput = flatInput.div(inputMag);

		let targetSpeed = hum.WalkSpeed;
		if (isStumbling) targetSpeed *= 0.76;
		const desiredVel = flatInput.mul(targetSpeed * math.min(1, inputMag));

		// Detect sharp 180-deg direction reversal while moving fast -> dramatic momentum slide & stumble risk!
		const curSpeed = ctrl.momentumXZ.Magnitude;
		if (inputMag > 0.5 && curSpeed > 12.5) {
			const curDir = ctrl.momentumXZ.div(curSpeed);
			const dot = curDir.Dot(flatInput);
			if (dot < -0.35) {
				ctrl.sharpTurnStrain += safeDt * (steady ? 1.2 : 3.6);
				if (ctrl.sharpTurnStrain > 0.42 && !isStumbling && now - ctrl.lastReportTime > 1.2) {
					ctrl.sharpTurnStrain = 0;
					ctrl.lastReportTime = now;
					PhysicsImpulse.FireServer("ReportStumble", 0.7);
				}
			} else {
				ctrl.sharpTurnStrain = math.max(0, ctrl.sharpTurnStrain - safeDt * 2.5);
			}
		} else {
			ctrl.sharpTurnStrain = math.max(0, ctrl.sharpTurnStrain - safeDt * 3.0);
		}

		// Heavy Gang Beasts acceleration & braking inertia (noticeable coasting & delayed response!)
		const accel = steady ? 7.4 : isStumbling ? 3.6 : 5.2;
		const decel = steady ? 6.8 : isStumbling ? 3.0 : 4.5;
		const rate = inputMag > 0.08 ? accel : decel;
		const alpha = 1 - math.exp(-rate * safeDt);
		ctrl.momentumXZ = ctrl.momentumXZ.Lerp(desiredVel, alpha);

		// Organic multi-harmonic Gang Beasts weight-shifting gait (avoids robotic single sine wave!)
		let swayVec = Vector3.zero;
		const momSpeed = ctrl.momentumXZ.Magnitude;
		if (momSpeed > 2.2 && !airborne) {
			const tempoVar = 1.0 + math.sin(now * 1.15 + ctrl.gaitSeed) * 0.06;
			ctrl.stridePhase += safeDt * ((momSpeed > 12 ? 8.4 : 5.9) * tempoVar);
			const dir = ctrl.momentumXZ.div(momSpeed);
			const right = new Vector3(-dir.Z, 0, dir.X);
			const baseAmp = isStumbling ? 3.0 : steady ? 0.3 : math.clamp((momSpeed - 3.5) * 0.1, 0.3, 1.25);
			const organicWave = math.sin(ctrl.stridePhase) + 0.28 * math.sin(ctrl.stridePhase * 2.0 + 0.65);
			swayVec = right.mul(organicWave * baseAmp);
		}

		// Apply plane velocity when grounded & not mid-knockback grace!
		if (ctrl.planeVel !== undefined) {
			if (!airborne && now > ctrl.impulseGraceUntil && (momSpeed > 0.35 || inputMag > 0.05)) {
				const outVel = ctrl.momentumXZ.add(swayVec);
				ctrl.planeVel.MaxForce = isStumbling ? 1900 : 3200;
				ctrl.planeVel.PlaneVelocity = new Vector2(outVel.X, outVel.Z);
				ctrl.planeVel.Enabled = true;
			} else {
				ctrl.planeVel.Enabled = false;
				if (!airborne && momSpeed <= 0.35) {
					ctrl.momentumXZ = Vector3.zero;
				} else if (airborne) {
					// Sync momentum softly to airborne trajectory so landings preserve momentum!
					ctrl.momentumXZ = new Vector3(vel.X, 0, vel.Z);
				}
			}
		}

		// 3. Smooth delayed facing rotation (body lags behind sharp turns like Gang Beasts!)
		const steerVec = momSpeed > 1.8 ? ctrl.momentumXZ : inputMag > 0.1 ? flatInput : Vector3.zero;
		if (steerVec.Magnitude > 0.1) {
			const targetYaw = math.atan2(-steerVec.X, -steerVec.Z);
			// Shortest-angle wrap
			const deltaYaw = ((targetYaw - ctrl.facingYaw + math.pi) % (2 * math.pi)) - math.pi;
			const turnSpeed = isStumbling ? 4.5 : steady ? 10.5 : 7.2;
			ctrl.facingYaw += deltaYaw * (1 - math.exp(-turnSpeed * safeDt));
		}

		if (ctrl.turnAlign !== undefined) {
			// Directional off-balance lean on AlignOrientation during Stumble (reacts to actual hit direction!)
			let stumbleTiltX = 0;
			let stumbleTiltZ = 0;
			if (isStumbling) {
				const osc = 0.65 + 0.35 * math.sin(now * 10.2);
				stumbleTiltX = math.clamp(
					ctrl.stumbleDirZ * math.rad(14) * osc + math.sin(now * 8.4) * math.rad(5),
					-math.rad(16),
					math.rad(16),
				);
				stumbleTiltZ = math.clamp(
					-ctrl.stumbleDirX * math.rad(16) * osc + math.cos(now * 7.6) * math.rad(6),
					-math.rad(18),
					math.rad(18),
				);
			}
			ctrl.turnAlign.Responsiveness = isStumbling ? 5.2 : steady ? 11.5 : 7.8;
			ctrl.turnAlign.MaxTorque = isStumbling ? 18000 : 55000;
			ctrl.turnAlign.CFrame = CFrame.Angles(0, ctrl.facingYaw, 0).mul(
				CFrame.Angles(stumbleTiltX, 0, stumbleTiltZ),
			);
			ctrl.turnAlign.Enabled = true;
		}
	});
}

export const GangBeastsController = {
	Start,
};
