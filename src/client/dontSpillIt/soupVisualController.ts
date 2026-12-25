// Client liquid-slosh visual controller ported from the Studio-only
// `StarterPlayerScripts.DontSpillIt.SoupVisualController` ModuleScript. It owns
// one render-step pass that advances each player's spring-mass bowl kinematics
// and hands the result to the shared SoupBuilder.UpdateLiquidVisual, so every
// client presents the authoritative Soup/LastSpillSeq attributes with the same
// slosh, spill shockwave, ragdoll, and landing response. The per-frame math and
// spring constants are carried over unchanged; only Luau table access and
// untyped attribute reads are translated to typed roblox-ts forms.
//
// The bowl/liquid child names and render-step name live in shared/constants so
// this client renderer, the server soup authority, and the carry animator all
// read the same Studio hierarchy contract instead of drifting on a rename.

import {
	BOWL_REF_NAME,
	HUMANOID_ROOT_PART_NAME,
	LAST_SPILL_AMOUNT_ATTRIBUTE,
	LAST_SPILL_SEQ_ATTRIBUTE,
	RAGDOLL_STATE_ATTRIBUTE,
	SOUP_ATTRIBUTE,
	SOUP_BOWL_NAME,
	SOUP_LIQUID_RENDER_STEP_NAME,
	SOUP_LIQUID_VISUAL_NAME,
	STEADY_MODE_ATTRIBUTE,
} from "shared/constants";
import { emitSpill, updateLiquidVisual } from "shared/dontSpillIt/soupBuilder";

const players = game.GetService("Players");
const runService = game.GetService("RunService");

interface SoupVisualState {
	liqModelRef?: Model;
	displaySoup: number;
	lastSpillSeq: number;
	prevBowlPos?: Vector3;
	prevBowlLook?: Vector3;
	prevLocalVel: Vector3;
	prevHrpVelY: number;
	wasAirborne: boolean;
	pitch: number;
	pitchVel: number;
	roll: number;
	rollVel: number;
	offX: number;
	offXVel: number;
	offZ: number;
	offZVel: number;
	bob: number;
	bobVel: number;
	energy: number;
	swirlTime: number;
}

const animState = new Map<Player, SoupVisualState>(); // [Player] = spring & local-space bowl kinematics state
let started = false;

function getOrInit(player: Player): SoupVisualState {
	const existing = animState.get(player);
	if (existing !== undefined) {
		return existing;
	}

	const soupAttr = player.GetAttribute(SOUP_ATTRIBUTE);
	const lastSpillSeqAttr = player.GetAttribute(LAST_SPILL_SEQ_ATTRIBUTE);
	const st: SoupVisualState = {
		displaySoup: typeIs(soupAttr, "number") ? soupAttr : 100,
		lastSpillSeq: typeIs(lastSpillSeqAttr, "number") ? lastSpillSeqAttr : 0,
		prevBowlPos: undefined,
		prevBowlLook: undefined,
		prevLocalVel: Vector3.zero,
		prevHrpVelY: 0,
		wasAirborne: false,
		pitch: 0,
		pitchVel: 0,
		roll: 0,
		rollVel: 0,
		offX: 0,
		offXVel: 0,
		offZ: 0,
		offZVel: 0,
		bob: 0,
		bobVel: 0,
		energy: 0.08,
		swirlTime: math.random() * 10,
	};
	animState.set(player, st);
	return st;
}

function GetState(player: Player): SoupVisualState | undefined {
	return animState.get(player);
}

function Start(): void {
	if (started) return;
	started = true;

	players.PlayerRemoving.Connect((player) => {
		animState.delete(player);
	});

	runService.BindToRenderStep(SOUP_LIQUID_RENDER_STEP_NAME, Enum.RenderPriority.Last.Value, (dt) => {
		const safeDt = math.clamp(dt, 1 / 240, 0.05);

		for (const player of players.GetPlayers()) {
			const char = player.Character;
			if (char === undefined) continue;

			const liquidVisual = char.FindFirstChild(SOUP_LIQUID_VISUAL_NAME);
			if (liquidVisual === undefined || !liquidVisual.IsA("Model")) continue;
			const liqModel = liquidVisual;

			const bowlRef = liqModel.FindFirstChild(BOWL_REF_NAME);
			let bowlRoot: BasePart | undefined;
			if (bowlRef !== undefined && bowlRef.IsA("ObjectValue")) {
				const refValue = bowlRef.Value;
				if (refValue !== undefined && refValue.IsA("BasePart") && refValue.Parent !== undefined) {
					bowlRoot = refValue;
				}
			}
			if (bowlRoot === undefined) {
				const bowl = char.FindFirstChild(SOUP_BOWL_NAME);
				if (bowl !== undefined && bowl.IsA("Model")) {
					bowlRoot = bowl.PrimaryPart;
				}
			}

			if (bowlRoot !== undefined) {
				const st = getOrInit(player);
				const targetSoupAttr = player.GetAttribute(SOUP_ATTRIBUTE);
				const targetSoup = typeIs(targetSoupAttr, "number") ? targetSoupAttr : 100;
				const spillSeqAttr = player.GetAttribute(LAST_SPILL_SEQ_ATTRIBUTE);
				const spillSeq = typeIs(spillSeqAttr, "number") ? spillSeqAttr : 0;

				// Reset visual tracking cleanly if a new SoupLiquidVisual instance
				// was attached (respawn, round reset, or mid-round cosmetic swap)
				// so stale percentages or spill sequences never flash or replay.
				if (st.liqModelRef !== liqModel) {
					st.liqModelRef = liqModel;
					st.displaySoup = targetSoup;
					st.lastSpillSeq = spillSeq;
					st.prevBowlPos = undefined;
				} else if (targetSoup >= 99.5 && st.displaySoup < 5) {
					st.displaySoup = targetSoup;
				}

				// Smooth liquid level animation (downward loss glides smoothly so
				// every spill reads clearly without abrupt jumps).
				const levelRate = targetSoup < st.displaySoup ? 6.5 : 10.0;
				const alpha = 1 - math.exp(-levelRate * safeDt);
				st.displaySoup = st.displaySoup + (targetSoup - st.displaySoup) * alpha;
				if (math.abs(targetSoup - st.displaySoup) < 0.08) {
					st.displaySoup = targetSoup;
				}

				// Detect authoritative server spill event -> strong slosh shockwave + droplets + splash!
				if (spillSeq !== st.lastSpillSeq) {
					st.lastSpillSeq = spillSeq;
					const spillAmtAttr = player.GetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE);
					const spillAmt = typeIs(spillAmtAttr, "number") ? spillAmtAttr : 4;
					const impulse = math.clamp(0.7 + spillAmt * 0.085, 0.7, 2.9);
					st.pitchVel += (math.random() > 0.5 ? 1 : -1) * impulse;
					st.rollVel += (math.random() > 0.5 ? 1 : -1) * impulse;
					st.offXVel += (math.random() > 0.5 ? 1 : -1) * (0.3 + spillAmt * 0.032);
					st.offZVel += (math.random() > 0.5 ? 1 : -1) * (0.3 + spillAmt * 0.032);
					st.bobVel -= math.clamp(0.28 + spillAmt * 0.03, 0.28, 0.78);
					st.energy = math.min(1.5, st.energy + 0.6 + spillAmt * 0.045);
					emitSpill(liqModel, spillAmt);
				}

				// True BOWL-LOCAL-SPACE velocity, acceleration & angular turn rate!
				const bowlCF = bowlRoot.CFrame;
				const bowlPos = bowlCF.Position;
				const hrpInstance = char.FindFirstChild(HUMANOID_ROOT_PART_NAME);
				const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
				const hum = char.FindFirstChildOfClass("Humanoid");
				st.swirlTime += safeDt;

				let targetPitch = 0;
				let targetRoll = 0;
				let targetBob = 0;
				let targetOffX = 0;
				let targetOffZ = 0;
				let targetEnergy = 0.08;

				// Reset tracking smoothly if bowl teleported (e.g. respawn or hand switch)
				let prevBowlPos = st.prevBowlPos;
				if (prevBowlPos === undefined || bowlPos.sub(prevBowlPos).Magnitude > 6.5) {
					prevBowlPos = bowlPos;
					st.prevBowlPos = bowlPos;
					st.prevBowlLook = new Vector3(bowlCF.LookVector.X, 0, bowlCF.LookVector.Z);
					st.prevLocalVel = Vector3.zero;
				}

				let worldVel = bowlPos.sub(prevBowlPos).div(safeDt);
				// Blend with HRP velocity when stationary/micro-jitter to keep velocity smooth
				if (hrp !== undefined) {
					worldVel = worldVel.Lerp(hrp.AssemblyLinearVelocity, 0.45);
				}
				const localVel = bowlCF.VectorToObjectSpace(worldVel);
				const localAccel = localVel.sub(st.prevLocalVel).div(safeDt);
				// Clamp spikes from frame hitches
				const ax = math.clamp(localAccel.X, -85, 85);
				const az = math.clamp(localAccel.Z, -85, 85);

				// Measure yaw turn rate for centrifugal slosh toward opposite side of turn!
				let flatLook = new Vector3(bowlCF.LookVector.X, 0, bowlCF.LookVector.Z);
				let yawRate = 0;
				if (flatLook.Magnitude > 0.01) {
					flatLook = flatLook.Unit;
					const prevBowlLook = st.prevBowlLook;
					if (prevBowlLook !== undefined && prevBowlLook.Magnitude > 0.01) {
						const crossY = prevBowlLook.Cross(flatLook).Y;
						const dot = math.clamp(prevBowlLook.Dot(flatLook), -1, 1);
						yawRate = math.clamp(math.atan2(crossY, dot) / safeDt, -14, 14);
					}
					st.prevBowlLook = flatLook;
				}

				const horizSpeed = math.sqrt(worldVel.X * worldVel.X + worldVel.Z * worldVel.Z);
				const steadyMult = player.GetAttribute(STEADY_MODE_ATTRIBUTE) === true ? 0.48 : 1.0;

				if (horizSpeed > 1.2) {
					// Walking vs Running slosh curve
					const moveFactor = math.clamp((horizSpeed - 2) / 16, 0.22, 1.05) * steadyMult;
					targetEnergy = math.max(targetEnergy, 0.22 + moveFactor * 0.58);
					// Stride harmonic slosh
					const freq = horizSpeed > 12 ? 8.2 : 5.6;
					targetPitch += math.sin(st.swirlTime * freq) * 0.072 * moveFactor;
					targetRoll += math.cos(st.swirlTime * (freq * 0.78)) * 0.064 * moveFactor;
					targetBob += math.sin(st.swirlTime * (freq * 1.15)) * 0.012 * moveFactor;
					// Trailing tilt backward slightly when accelerating forward
					targetPitch += math.clamp(localVel.Z * 0.0028, -0.06, 0.06) * steadyMult;
				} else {
					// Standing still: liquid settles into calm subtle idle breathing!
					targetEnergy = 0.08;
					targetPitch += math.sin(st.swirlTime * 2.0) * 0.01;
					targetRoll += math.cos(st.swirlTime * 1.65) * 0.01;
				}

				// Inertial acceleration + centrifugal sharp-turn response (liquid shifts to OPPOSITE side!)
				const centrifugal = yawRate * math.min(horizSpeed, 22) * 0.0032 * steadyMult;
				targetRoll += math.clamp((-ax * 0.0034 + centrifugal) * steadyMult, -0.24, 0.24);
				targetPitch += math.clamp(az * 0.003 * steadyMult, -0.22, 0.22);

				// Lateral local-space wave shift coupled to tilt/inertia
				targetOffX = math.clamp(-targetRoll * 0.22, -0.08, 0.08);
				targetOffZ = math.clamp(targetPitch * 0.22, -0.08, 0.08);

				const accelMag = math.sqrt(ax * ax + az * az);
				if (accelMag > 16 || math.abs(yawRate) > 2.8) {
					targetEnergy = math.max(
						targetEnergy,
						math.clamp(0.45 + accelMag * 0.012 + math.abs(yawRate) * 0.08, 0.45, 1.35),
					);
				}

				// Couple Gang Beasts Stumble / Ragdoll instability into visible liquid sloshing!
				const ragState = player.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
				if (ragState === "Stumble") {
					targetPitch += math.sin(st.swirlTime * 13.0) * 0.14;
					targetRoll += math.cos(st.swirlTime * 11.5) * 0.16;
					targetEnergy = math.max(targetEnergy, 1.05);
				} else if (ragState === "Ragdoll") {
					targetPitch += math.sin(st.swirlTime * 16.0) * 0.22;
					targetRoll += math.cos(st.swirlTime * 14.5) * 0.22;
					targetEnergy = math.max(targetEnergy, 1.35);
				}

				// Jump takeoff & landing impact rebound!
				const velY = hrp !== undefined ? hrp.AssemblyLinearVelocity.Y : worldVel.Y;
				const airborne = (hum !== undefined && hum.FloorMaterial === Enum.Material.Air) || math.abs(velY) > 6;
				if (!st.wasAirborne && airborne && velY > 8) {
					st.bobVel -= 0.28;
					st.pitchVel += 0.48;
					st.energy = math.min(1.4, st.energy + 0.35);
				} else if (st.wasAirborne && !airborne && st.prevHrpVelY < -9) {
					const impact = math.clamp(-st.prevHrpVelY / 40, 0.3, 1.35);
					st.bobVel -= 0.48 * impact;
					st.pitchVel += (math.random() > 0.5 ? 1 : -1) * 1.15 * impact;
					st.rollVel += (math.random() > 0.5 ? 1 : -1) * 1.05 * impact;
					st.offXVel += (math.random() > 0.5 ? 1 : -1) * 0.24 * impact;
					st.offZVel += (math.random() > 0.5 ? 1 : -1) * 0.24 * impact;
					st.energy = math.min(1.5, st.energy + 0.55 * impact);
				}
				st.wasAirborne = airborne;
				st.prevHrpVelY = velY;
				st.prevBowlPos = bowlPos;
				st.prevLocalVel = localVel;

				// Coupled damped spring-mass integration (smooth organic sloshing & settling!)
				const k = 62.0;
				const d = 6.8;
				st.pitchVel += ((targetPitch - st.pitch) * k - st.pitchVel * d) * safeDt;
				st.rollVel += ((targetRoll - st.roll) * k - st.rollVel * d) * safeDt;
				st.offXVel += ((targetOffX - st.offX) * 56 - st.offXVel * 7.2) * safeDt;
				st.offZVel += ((targetOffZ - st.offZ) * 56 - st.offZVel * 7.2) * safeDt;
				st.bobVel += ((targetBob - st.bob) * 78 - st.bobVel * 8.2) * safeDt;

				st.pitch = math.clamp(st.pitch + st.pitchVel * safeDt, -0.28, 0.28);
				st.roll = math.clamp(st.roll + st.rollVel * safeDt, -0.28, 0.28);
				st.offX = math.clamp(st.offX + st.offXVel * safeDt, -0.09, 0.09);
				st.offZ = math.clamp(st.offZ + st.offZVel * safeDt, -0.09, 0.09);
				st.bob = math.clamp(st.bob + st.bobVel * safeDt, -0.05, 0.05);

				const energyRate = targetEnergy > st.energy ? 9.0 : 3.6;
				st.energy += (targetEnergy - st.energy) * (1 - math.exp(-energyRate * safeDt));

				// Apply 3D bottom-aligned volume, local-space tilt/shift, wave crests & floating ingredients!
				updateLiquidVisual(
					liqModel,
					bowlCF,
					st.displaySoup,
					st.pitch,
					st.roll,
					st.bob,
					st.swirlTime,
					st.offX,
					st.offZ,
					st.energy,
				);
			}
		}
	});
}

export const SoupVisualController = {
	GetState,
	Start,
};
