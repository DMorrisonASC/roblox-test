// Procedural Gang Beasts Active-Ragdoll Gait, Lean, Stumble Flail & Two-Handed Carry Animator (R15 + R6, All Players!)
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.CharacterCarryAnimator`
// ModuleScript. Runs in RunService.PreSimulation per Roblox Avatar Joint Upgrade
// guidance (respecting Animator.EvaluationThrottled). Layers physics-driven body
// lean, waddle, head bob, stumble flail, landing dip, and disjoint Bowl/Free arm
// poses cleanly onto AnimationConstraint.Transform so limbs physically react via
// spring torques without fighting. All spring constants, action curves, and
// per-frame math are carried over unchanged; only Luau table/attribute access
// and multi-return helpers are translated to typed roblox-ts forms.

import {
	CARRIED_ITEM_NAME_ATTRIBUTE,
	FREE_HAND_ACTION_SEQ_ATTRIBUTE,
	FREE_HAND_ACTION_TYPE_ATTRIBUTE,
	GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE,
	HEAD_NAME,
	HUMANOID_ROOT_PART_NAME,
	RAGDOLL_STATE_ATTRIBUTE,
	SOUP_BOWL_NAME,
	SOUP_HAND_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
	STUMBLE_DIR_X_ATTRIBUTE,
	STUMBLE_DIR_Z_ATTRIBUTE,
	TORSO_NAME,
	UPPER_TORSO_NAME,
} from "shared/constants";

const players = game.GetService("Players");
const runService = game.GetService("RunService");

interface CarryAnimState {
	lastActionSeq: number;
	actionType: string;
	actionStart: number;
	actionDur: number;
	phase: number;
	gaitSeed: number;
	blendBowl: number;
	blendFree: number;
	prevLocalVel: Vector3;
	prevVelY: number;
	wasAirborne: boolean;
	leanPitch: number;
	leanPitchVel: number;
	leanRoll: number;
	leanRollVel: number;
	waistYaw: number;
	waistYawVel: number;
	headPitch: number;
	headPitchVel: number;
	headRoll: number;
	headRollVel: number;
	armLagP: number;
	armLagPVel: number;
	armLagS: number;
	armLagSVel: number;
	landDip: number;
	wasPhysActive: boolean;
}

const ACTION_DURATIONS: { readonly [action: string]: number | undefined } = {
	Pickup: 0.28,
	Throw: 0.36,
	Drop: 0.24,
	Punch: 0.26,
};

let started = false;
const animData = new Map<Player, CarryAnimState>(); // [Player] = per-character spring & animation tracking

function getNumberAttribute(instance: Instance, attribute: string, fallback: number): number {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "number") ? value : fallback;
}

function getOrInit(player: Player): CarryAnimState {
	const existing = animData.get(player);
	if (existing !== undefined) {
		return existing;
	}

	const d: CarryAnimState = {
		lastActionSeq: getNumberAttribute(player, FREE_HAND_ACTION_SEQ_ATTRIBUTE, 0),
		actionType: "",
		actionStart: -10,
		actionDur: 0.25,
		phase: math.random() * 6.28,
		gaitSeed: math.random() * 50,
		blendBowl: 0,
		blendFree: 0,
		prevLocalVel: Vector3.zero,
		prevVelY: 0,
		wasAirborne: false,
		// True 2nd-order spring states for organic upper-body follow-through & delayed arm/head reactions!
		leanPitch: 0,
		leanPitchVel: 0,
		leanRoll: 0,
		leanRollVel: 0,
		waistYaw: 0,
		waistYawVel: 0,
		headPitch: 0,
		headPitchVel: 0,
		headRoll: 0,
		headRollVel: 0,
		armLagP: 0,
		armLagPVel: 0,
		armLagS: 0,
		armLagSVel: 0,
		landDip: 0,
		wasPhysActive: false,
	};
	animData.set(player, d);
	return d;
}

function stepSpring(val: number, vel: number, target: number, k: number, damp: number, dt: number): [number, number] {
	let nextVel = vel;
	nextVel += ((target - val) * k - nextVel * damp) * dt;
	let nextVal = val;
	nextVal += nextVel * dt;
	return [nextVal, nextVel];
}

function isAnimJoint(inst: Instance | undefined): inst is Motor6D | AnimationConstraint {
	return inst !== undefined && (inst.IsA("Motor6D") || inst.IsA("AnimationConstraint"));
}

function computeActionOffsets(actionType: string, alpha: number): [number, number, number] {
	if (actionType === "Pickup") {
		if (alpha < 0.45) {
			const t = math.sin((alpha / 0.45) * math.pi * 0.5);
			return [math.rad(15 + 35 * t), math.rad(8 * t), math.rad(25 * t)];
		} else {
			const t = (alpha - 0.45) / 0.55;
			const s = math.sin(t * math.pi * 0.5);
			return [math.rad(50 - 6 * s), math.rad(8 * (1 - s)), math.rad(25 + 15 * s)];
		}
	} else if (actionType === "Throw") {
		if (alpha < 0.32) {
			const t = math.sin((alpha / 0.32) * math.pi * 0.5);
			return [math.rad(42 + 98 * t), math.rad(14 * t), math.rad(55 * t)];
		} else if (alpha < 0.72) {
			const t = (alpha - 0.32) / 0.4;
			const whip = 1 - (1 - t) * (1 - t);
			return [math.rad(140 - 92 * whip), math.rad(14 * (1 - whip)), math.rad(55 * (1 - whip))];
		} else {
			const t = (alpha - 0.72) / 0.28;
			return [math.rad(48 * (1 - t)), 0, 0];
		}
	} else if (actionType === "Drop") {
		const wave = math.sin(alpha * math.pi);
		return [math.rad(36 * wave), math.rad(6 * wave), math.rad(18 * wave)];
	} else if (actionType === "Punch") {
		if (alpha < 0.42) {
			const t = math.sin((alpha / 0.42) * math.pi * 0.5);
			return [math.rad(96 * t), math.rad(-10 * t), math.rad(12 * (1 - t))];
		} else {
			const t = (alpha - 0.42) / 0.58;
			return [math.rad(96 * (1 - t)), math.rad(-10 * (1 - t)), 0];
		}
	}
	return [0, 0, 0];
}

function poseR6Arm(
	motor: Instance | undefined,
	isLeft: boolean,
	pitchRad: number,
	splayOutRad: number,
	blend: number,
): void {
	if (!isAnimJoint(motor)) return;
	const zRot = isLeft ? -pitchRad : pitchRad;
	const xRot = isLeft ? -splayOutRad : splayOutRad;
	const target = CFrame.Angles(xRot, 0, zRot);
	if (blend >= 0.99) {
		motor.Transform = target;
	} else {
		motor.Transform = motor.Transform.Lerp(target, blend);
	}
}

function poseR15BowlArm(
	char: Model,
	isLeft: boolean,
	pitchOffset: number,
	splayOutRad: number,
	counterPitch: number,
	counterRoll: number,
	blend: number,
): void {
	const prefix = isLeft ? "Left" : "Right";
	const upper = char.FindFirstChild(`${prefix}UpperArm`);
	const lower = char.FindFirstChild(`${prefix}LowerArm`);
	const hand = char.FindFirstChild(`${prefix}Hand`);

	const sh = upper?.FindFirstChild(`${prefix}Shoulder`);
	const el = lower?.FindFirstChild(`${prefix}Elbow`);
	const wr = hand?.FindFirstChild(`${prefix}Wrist`);

	const sign = isLeft ? -1 : 1;
	// Natural waiter palm-carry pose + subtle counter-lean stabilization so the bowl stays readable while moving!
	if (isAnimJoint(sh)) {
		const shTarget = CFrame.Angles(0, -sign * (math.rad(16) + splayOutRad * 0.45), 0).mul(
			CFrame.Angles(math.rad(28) + pitchOffset * 0.45 + counterPitch * 0.55, 0, counterRoll * 0.35),
		);
		sh.Transform = blend >= 0.99 ? shTarget : sh.Transform.Lerp(shTarget, blend);
	}
	if (isAnimJoint(el)) {
		const elTarget = CFrame.Angles(math.rad(62) + pitchOffset * 0.55 + counterPitch * 0.45, 0, 0);
		el.Transform = blend >= 0.99 ? elTarget : el.Transform.Lerp(elTarget, blend);
	}
	if (isAnimJoint(wr)) {
		const wrTarget = CFrame.Angles(0, 0, counterRoll * 0.3);
		wr.Transform = blend >= 0.99 ? wrTarget : wr.Transform.Lerp(wrTarget, blend);
	}
}

function poseR15FreeArm(
	char: Model,
	isLeft: boolean,
	pitchRad: number,
	splayOutRad: number,
	elbowRad: number,
	blend: number,
): void {
	const prefix = isLeft ? "Left" : "Right";
	const upper = char.FindFirstChild(`${prefix}UpperArm`);
	const lower = char.FindFirstChild(`${prefix}LowerArm`);
	const hand = char.FindFirstChild(`${prefix}Hand`);

	const sh = upper?.FindFirstChild(`${prefix}Shoulder`);
	const el = lower?.FindFirstChild(`${prefix}Elbow`);
	const wr = hand?.FindFirstChild(`${prefix}Wrist`);

	const sign = isLeft ? -1 : 1;
	if (isAnimJoint(sh)) {
		const shTarget = CFrame.Angles(0, -sign * splayOutRad, -sign * (splayOutRad * 0.65)).mul(
			CFrame.Angles(pitchRad * 0.55, 0, 0),
		);
		sh.Transform = blend >= 0.99 ? shTarget : sh.Transform.Lerp(shTarget, blend);
	}
	if (isAnimJoint(el)) {
		const elTarget = CFrame.Angles(pitchRad * 0.45 + elbowRad, 0, 0);
		el.Transform = blend >= 0.99 ? elTarget : el.Transform.Lerp(elTarget, blend);
	}
	if (isAnimJoint(wr)) {
		wr.Transform = blend >= 0.99 ? new CFrame() : wr.Transform.Lerp(new CFrame(), blend);
	}
}

// Layer organic Gang Beasts follow-through, weight shifting, directional stumbles & gait variation onto R15 joints!
function layerGangBeastsBody(
	char: Model,
	player: Player,
	d: CarryAnimState,
	horizSpeed: number,
	airborne: boolean,
	isStumbling: boolean,
	steady: boolean,
): [number, number] {
	const upperTorso = char.FindFirstChild(UPPER_TORSO_NAME);
	const head = char.FindFirstChild(HEAD_NAME);
	const waist = upperTorso?.FindFirstChild("Waist");
	const neck = head?.FindFirstChild("Neck");

	const runRatio = math.clamp(horizSpeed / 16, 0, 1.35);
	const steadyMult = steady ? 0.45 : 1.0;
	const p = d.phase;

	// Subtle asymmetric weight shift + organic 2-harmonic gait (never robotic metronome!)
	let waddleRoll = (math.sin(p * 7.4) + 0.24 * math.sin(p * 14.8 + 0.7)) * math.rad(6.2) * runRatio * steadyMult;
	let waddlePitch = math.abs(math.cos(p * 7.4)) * math.rad(3.6) * runRatio * steadyMult;
	const strideTwist = math.sin(p * 7.4 + 0.25) * math.rad(9.5) * runRatio * steadyMult;

	if (isStumbling) {
		// Directional stumble torso reaction (lurches in actual direction of impact!)
		const sdx = getNumberAttribute(player, STUMBLE_DIR_X_ATTRIBUTE, 0);
		const sdz = getNumberAttribute(player, STUMBLE_DIR_Z_ATTRIBUTE, 0);
		const wave = 0.72 + 0.28 * math.sin(p * 11.5);
		waddlePitch += sdz * math.rad(16) * wave + math.cos(p * 9.8) * math.rad(6);
		waddleRoll += -sdx * math.rad(18) * wave + math.sin(p * 11.2) * math.rad(7);
	} else if (horizSpeed < 1.2) {
		// Subtle living idle weight-shift breathing
		waddleRoll += math.sin(p * 1.85 + d.gaitSeed) * math.rad(2.0);
		waddlePitch += math.cos(p * 1.45 + d.gaitSeed) * math.rad(1.4);
	}

	const totalWaistPitch = math.clamp(d.leanPitch + waddlePitch - d.landDip * 0.45, -math.rad(24), math.rad(26));
	const totalWaistRoll = math.clamp(d.leanRoll + waddleRoll, -math.rad(24), math.rad(24));
	const totalWaistYaw = math.clamp(d.waistYaw + strideTwist, -math.rad(18), math.rad(18));

	if (isAnimJoint(waist)) {
		waist.Transform = CFrame.Angles(totalWaistPitch, totalWaistYaw, totalWaistRoll);
	}

	if (isAnimJoint(neck)) {
		const headBob = math.sin(p * 7.4 - 0.85) * math.rad(6.0) * runRatio * steadyMult;
		const hp = math.clamp(d.headPitch - d.landDip * 0.48, -math.rad(24), math.rad(24));
		const hr = math.clamp(d.headRoll + headBob, -math.rad(24), math.rad(24));
		neck.Transform = CFrame.Angles(hp, -totalWaistYaw * 0.45, hr);
	}

	// Subtle energetic Gang Beasts leg bounce & landing knee compression!
	if (d.landDip > 0.03 || runRatio > 0.18 || airborne) {
		const lUpper = char.FindFirstChild("LeftUpperLeg");
		const rUpper = char.FindFirstChild("RightUpperLeg");
		const lLower = char.FindFirstChild("LeftLowerLeg");
		const rLower = char.FindFirstChild("RightLowerLeg");
		const lHip = lUpper?.FindFirstChild("LeftHip");
		const rHip = rUpper?.FindFirstChild("RightHip");
		const lKnee = lLower?.FindFirstChild("LeftKnee");
		const rKnee = rLower?.FindFirstChild("RightKnee");

		const strideL =
			(math.sin(p * 7.4) + 0.18 * math.cos(p * 3.7 + d.gaitSeed)) * math.rad(7.5) * runRatio * steadyMult;
		const strideR = -strideL;
		const kneeBend = -d.landDip * 0.85 - (airborne ? math.rad(16) : 0);

		if (isAnimJoint(lHip)) {
			lHip.Transform = CFrame.Angles(strideL + d.landDip * 0.45, 0, math.rad(3) * runRatio).mul(lHip.Transform);
		}
		if (isAnimJoint(rHip)) {
			rHip.Transform = CFrame.Angles(strideR + d.landDip * 0.45, 0, -math.rad(3) * runRatio).mul(rHip.Transform);
		}
		if (isAnimJoint(lKnee) && kneeBend < -0.03) {
			lKnee.Transform = CFrame.Angles(kneeBend, 0, 0).mul(lKnee.Transform);
		}
		if (isAnimJoint(rKnee) && kneeBend < -0.03) {
			rKnee.Transform = CFrame.Angles(kneeBend, 0, 0).mul(rKnee.Transform);
		}
	}

	return [totalWaistPitch, totalWaistRoll];
}

function Start(): void {
	if (started) return;
	started = true;

	players.PlayerRemoving.Connect((player) => {
		animData.delete(player);
	});

	runService.PreSimulation.Connect((dt) => {
		const safeDt = math.clamp(dt, 1 / 240, 0.05);
		const now = os.clock();

		for (const player of players.GetPlayers()) {
			const char = player.Character;
			if (char === undefined) continue;

			const hum = char.FindFirstChildOfClass("Humanoid");
			const hrpInstance = char.FindFirstChild(HUMANOID_ROOT_PART_NAME);
			if (hum === undefined || hrpInstance === undefined || !hrpInstance.IsA("BasePart") || hum.Health <= 0) {
				continue;
			}
			const hrp = hrpInstance;

			const animator = hum.FindFirstChildOfClass("Animator");
			if (animator !== undefined && animator.EvaluationThrottled) continue;

			const d = getOrInit(player);
			d.phase += safeDt;

			const physActive = player.GetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE) === true;
			if (d.wasPhysActive && !physActive) {
				// Leaving active obby round: clear all Gang Beasts springs & residual torso/head overrides cleanly!
				d.leanPitch = 0;
				d.leanPitchVel = 0;
				d.leanRoll = 0;
				d.leanRollVel = 0;
				d.waistYaw = 0;
				d.waistYawVel = 0;
				d.headPitch = 0;
				d.headPitchVel = 0;
				d.headRoll = 0;
				d.headRollVel = 0;
				d.armLagP = 0;
				d.armLagPVel = 0;
				d.armLagS = 0;
				d.armLagSVel = 0;
				d.landDip = 0;
				d.blendFree = 0;
				d.wasAirborne = false;
				d.prevLocalVel = Vector3.zero;
				const ut = char.FindFirstChild(UPPER_TORSO_NAME);
				const hd = char.FindFirstChild(HEAD_NAME);
				const wst = ut?.FindFirstChild("Waist");
				const nck = hd?.FindFirstChild("Neck");
				if (isAnimJoint(wst)) {
					wst.Transform = CFrame.identity;
				}
				if (isAnimJoint(nck)) {
					nck.Transform = CFrame.identity;
				}
			}
			d.wasPhysActive = physActive;

			const hasBowl = char.FindFirstChild(SOUP_BOWL_NAME) !== undefined;

			// Outside active obby gameplay: use 100% normal Roblox avatar animation!
			// (Only hold the bowl calmly on the palm during Countdown while frozen on the start pad.)
			if (!physActive) {
				d.blendFree = 0;
				if (!hasBowl) {
					d.blendBowl = 0;
					continue;
				}
				const blendRate = 1 - math.exp(-14 * safeDt);
				d.blendBowl += (1 - d.blendBowl) * blendRate;
				const bowlIsLeft = player.GetAttribute(SOUP_HAND_ATTRIBUTE) === "Left";
				const torso = char.FindFirstChild(TORSO_NAME);
				const calmPitch = math.sin(d.phase * 1.8) * math.rad(1.0);
				if (torso !== undefined) {
					const bowlMotor = torso.FindFirstChild(bowlIsLeft ? "Left Shoulder" : "Right Shoulder");
					if (d.blendBowl >= 0.01 && isAnimJoint(bowlMotor)) {
						poseR6Arm(bowlMotor, bowlIsLeft, math.rad(88) + calmPitch, math.rad(10), d.blendBowl);
					}
				} else {
					if (d.blendBowl >= 0.01) {
						poseR15BowlArm(char, bowlIsLeft, calmPitch, math.rad(10), 0, 0, d.blendBowl);
					}
				}
				continue;
			}

			const ragAttr = player.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
			const ragState = typeIs(ragAttr, "string") ? ragAttr : "Active";
			const isRagdoll = ragState === "Ragdoll";
			const isStumbling = ragState === "Stumble";
			const isRecovering = ragState === "Recovering";

			// Measure real body velocity, local acceleration & landing compression for all players!
			const vel = hrp.AssemblyLinearVelocity;
			const localVel = hrp.CFrame.VectorToObjectSpace(vel);
			const localAccel = localVel.sub(d.prevLocalVel).div(safeDt);
			d.prevLocalVel = localVel;

			const horizSpeed = math.sqrt(vel.X * vel.X + vel.Z * vel.Z);
			const airborne = hum.FloorMaterial === Enum.Material.Air || math.abs(vel.Y) > 6.5;

			if (d.wasAirborne && !airborne && d.prevVelY < -10) {
				d.landDip = math.clamp(-d.prevVelY / 42, 0.2, 0.72);
			} else {
				d.landDip = d.landDip * math.exp(-9.0 * safeDt);
			}
			d.wasAirborne = airborne;
			d.prevVelY = vel.Y;

			// Second-order damped springs for authentic upper-body follow-through, head lag & delayed arm reactions!
			const targetPitch = math.clamp(
				-localVel.Z * 0.011 - math.clamp(localAccel.Z, -55, 55) * 0.0052,
				-math.rad(20),
				math.rad(24),
			);
			const targetRoll = math.clamp(
				localVel.X * 0.018 + math.clamp(localAccel.X, -55, 55) * 0.0062,
				-math.rad(24),
				math.rad(24),
			);
			const targetYaw = math.clamp(-math.clamp(localAccel.X, -45, 45) * 0.004, -math.rad(14), math.rad(14));

			const [leanPitch, leanPitchVel] = stepSpring(d.leanPitch, d.leanPitchVel, targetPitch, 48, 7.6, safeDt);
			d.leanPitch = leanPitch;
			d.leanPitchVel = leanPitchVel;

			const [leanRoll, leanRollVel] = stepSpring(d.leanRoll, d.leanRollVel, targetRoll, 46, 7.2, safeDt);
			d.leanRoll = leanRoll;
			d.leanRollVel = leanRollVel;

			const [waistYaw, waistYawVel] = stepSpring(d.waistYaw, d.waistYawVel, targetYaw, 42, 7.0, safeDt);
			d.waistYaw = waistYaw;
			d.waistYawVel = waistYawVel;

			// Head trails torso with softer slower spring -> genuine organic head bobble & follow-through!
			const [headPitch, headPitchVel] = stepSpring(
				d.headPitch,
				d.headPitchVel,
				-d.leanPitch * 0.35,
				28,
				5.2,
				safeDt,
			);
			d.headPitch = headPitch;
			d.headPitchVel = headPitchVel;

			const [headRoll, headRollVel] = stepSpring(d.headRoll, d.headRollVel, -d.leanRoll * 0.72, 26, 4.8, safeDt);
			d.headRoll = headRoll;
			d.headRollVel = headRollVel;

			// Free arm trails body momentum & turns with delayed independent reaction!
			const targetArmP = math.clamp(
				localVel.Z * 0.015 + math.clamp(localAccel.Z, -45, 45) * 0.008,
				-math.rad(28),
				math.rad(38),
			);
			const targetArmS = math.clamp(
				math.abs(d.leanRoll) * 1.15 + math.clamp(math.abs(localAccel.X), 0, 45) * 0.007,
				0,
				math.rad(34),
			);
			const [armLagP, armLagPVel] = stepSpring(d.armLagP, d.armLagPVel, targetArmP, 26, 4.6, safeDt);
			d.armLagP = armLagP;
			d.armLagPVel = armLagPVel;

			const [armLagS, armLagSVel] = stepSpring(d.armLagS, d.armLagSVel, targetArmS, 24, 4.4, safeDt);
			d.armLagS = armLagS;
			d.armLagSVel = armLagSVel;

			// During full Ragdoll: release procedural pose overrides so all 14 physics joints flop freely!
			if (isRagdoll) {
				d.blendBowl = d.blendBowl * math.exp(-10 * safeDt);
				d.blendFree = d.blendFree * math.exp(-10 * safeDt);
				continue;
			}

			// Detect replicated free-hand action triggers (Pickup / Throw / Drop / Punch)
			const seq = getNumberAttribute(player, FREE_HAND_ACTION_SEQ_ATTRIBUTE, 0);
			if (seq !== d.lastActionSeq) {
				d.lastActionSeq = seq;
				const aTypeAttr = player.GetAttribute(FREE_HAND_ACTION_TYPE_ATTRIBUTE);
				const aType = typeIs(aTypeAttr, "string") ? aTypeAttr : "";
				const actionDuration = ACTION_DURATIONS[aType];
				if (actionDuration !== undefined) {
					d.actionType = aType;
					d.actionStart = now;
					d.actionDur = actionDuration;
				}
			}

			const carriedNameAttr = player.GetAttribute(CARRIED_ITEM_NAME_ATTRIBUTE);
			const carriedName = typeIs(carriedNameAttr, "string") ? carriedNameAttr : "";
			const isCarryingItem = carriedName !== "";

			const actionElapsed = now - d.actionStart;
			const actionActive = d.actionType !== "" && actionElapsed >= 0 && actionElapsed < d.actionDur;
			if (!actionActive) d.actionType = "";

			const steady = player.GetAttribute(STEADY_MODE_ATTRIBUTE) === true;
			const soupHand = player.GetAttribute(SOUP_HAND_ATTRIBUTE);
			const bowlIsLeft = soupHand === "Left";
			const freeIsLeft = !bowlIsLeft;

			// Free arm reacts independently to lean, turns, jumps, and directional stumbles!
			const wantFlail =
				!isCarryingItem &&
				!actionActive &&
				(isStumbling || airborne || math.abs(d.leanRoll) > math.rad(8) || math.abs(d.armLagP) > math.rad(10));

			const targetBowlBlend = hasBowl ? (isRecovering ? 0.65 : 1) : 0;
			const targetFreeBlend = isCarryingItem || actionActive || wantFlail ? 1 : 0;
			const blendRate = 1 - math.exp(-14 * safeDt);
			d.blendBowl += (targetBowlBlend - d.blendBowl) * blendRate;
			d.blendFree += (targetFreeBlend - d.blendFree) * blendRate;

			// Apply expressive Gang Beasts body lean, waddle & leg bounce on R15!
			const torso = char.FindFirstChild(TORSO_NAME);
			let waistPitch = 0;
			let waistRoll = 0;
			if (torso === undefined) {
				const [bodyPitch, bodyRoll] = layerGangBeastsBody(
					char,
					player,
					d,
					horizSpeed,
					airborne,
					isStumbling,
					steady,
				);
				waistPitch = bodyPitch;
				waistRoll = bodyRoll;
			}

			// Bowl arm stays reasonably level & readable across walk/run/jump while reacting to stumbles!
			let bowlPitchOffset = 0;
			let bowlSplay = math.rad(10);
			if (isStumbling) {
				bowlPitchOffset = math.sin(d.phase * 14) * math.rad(10);
				bowlSplay = math.rad(18) + math.cos(d.phase * 11) * math.rad(8);
			} else if (airborne) {
				bowlPitchOffset = math.clamp(-vel.Y * 0.005, -math.rad(8), math.rad(9));
			} else if (horizSpeed > 1.2) {
				let runAmp = horizSpeed > 12 ? 1.0 : 0.55;
				if (steady) runAmp *= 0.42;
				bowlPitchOffset = math.sin(d.phase * 8.2) * math.rad(3.2) * runAmp;
				bowlSplay += math.cos(d.phase * 4.1) * math.rad(2.0) * runAmp;
			} else {
				bowlPitchOffset = math.sin(d.phase * 2.1) * math.rad(1.4);
			}

			// Free arm: action > carrying item > Gang Beasts balance flail!
			let freePitch = 0;
			let freeSplay = math.rad(6);
			let freeElbow = math.rad(18);
			if (actionActive) {
				const alpha = math.clamp(actionElapsed / d.actionDur, 0, 1);
				const [ap, ay, ae] = computeActionOffsets(d.actionType, alpha);
				freePitch = ap;
				freeSplay = math.rad(6) + ay;
				freeElbow = ae;
			} else if (isCarryingItem) {
				const stride =
					horizSpeed > 1.2
						? math.sin(d.phase * 7.4 - 0.35) * math.rad(10)
						: math.sin(d.phase * 1.9) * math.rad(2.0);
				freePitch =
					math.rad(46) +
					stride +
					d.armLagP * 0.45 +
					(isStumbling ? math.sin(d.phase * 12) * math.rad(16) : 0);
				freeSplay = math.rad(12) + d.armLagS * 0.45;
				freeElbow = math.rad(34);
			} else if (wantFlail) {
				// Delayed independent balance arm reaction (reaches opposite lean / flails directionally on stumble!)
				const flailWave = math.sin(d.phase * 11.5 - 0.4);
				if (isStumbling) {
					const sdz = getNumberAttribute(player, STUMBLE_DIR_Z_ATTRIBUTE, 0);
					freePitch = math.rad(56) - sdz * math.rad(22) + flailWave * math.rad(28);
					freeSplay = math.rad(36) + d.armLagS + math.cos(d.phase * 9.5) * math.rad(18);
					freeElbow = math.rad(18) + math.abs(flailWave) * math.rad(24);
				} else if (airborne) {
					freePitch = math.rad(68) + flailWave * math.rad(24);
					freeSplay = math.rad(34) + d.armLagS;
					freeElbow = math.rad(14);
				} else {
					// Natural delayed arm counter-swing during turns & acceleration
					freePitch = math.rad(18) + d.armLagP;
					freeSplay = math.rad(14) + d.armLagS;
					freeElbow = math.rad(16) + math.abs(d.armLagP) * 0.4;
				}
			}

			if (torso !== undefined) {
				// R6 Fallback
				const bowlMotor = torso.FindFirstChild(bowlIsLeft ? "Left Shoulder" : "Right Shoulder");
				const freeMotor = torso.FindFirstChild(freeIsLeft ? "Left Shoulder" : "Right Shoulder");
				if (d.blendBowl >= 0.01 && isAnimJoint(bowlMotor)) {
					poseR6Arm(bowlMotor, bowlIsLeft, math.rad(88) + bowlPitchOffset, bowlSplay, d.blendBowl);
				}
				if (d.blendFree >= 0.01 && isAnimJoint(freeMotor)) {
					poseR6Arm(freeMotor, freeIsLeft, freePitch, freeSplay, d.blendFree);
				}
			} else {
				// R15 Active Ragdoll (AnimationConstraint.Transform targets driven by physical spring torques!)
				if (d.blendBowl >= 0.01) {
					// Counter-compensate ~65% of torso lean during Active so walking stays fair, less during Stumble!
					const comp = isStumbling ? 0.25 : 0.65;
					poseR15BowlArm(
						char,
						bowlIsLeft,
						bowlPitchOffset,
						bowlSplay,
						-waistPitch * comp,
						-waistRoll * comp,
						d.blendBowl,
					);
				}
				if (d.blendFree >= 0.01) {
					poseR15FreeArm(char, freeIsLeft, freePitch, freeSplay, freeElbow, d.blendFree);
				}
			}
		}
	});
}

export const CharacterCarryAnimator = {
	Start,
};
