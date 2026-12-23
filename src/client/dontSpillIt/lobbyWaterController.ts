// Don't Spill It! Lobby Cartoony Water Animation & Swimmable Pool Controller
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.LobbyWaterController`
// ModuleScript. Drives GPU/TweenService ripple, foam, and shimmer animations plus
// real buoyant 3D swimming (float, swim, dive underwater, surface, jump-exit)
// compatible with R6, R15, multiplayer, and character respawns. The animation
// timings, swim tuning, and buoyancy spring constants are carried over unchanged;
// only Luau table/attribute access and untyped instance lookups are translated
// to typed roblox-ts forms.

import {
	ANIM_PERIOD_ATTRIBUTE,
	ANIM_PHASE_ATTRIBUTE,
	FLOATING_ISLAND_NAME,
	HUMANOID_ROOT_PART_NAME,
	IN_KITCHEN_ATTRIBUTE,
	IN_LOBBY_WATER_ATTRIBUTE,
	LOBBY_MODEL_NAME,
	LOBBY_WATER_FOAM_TAG,
	LOBBY_WATER_RIPPLE_TAG,
	LOBBY_WATER_SHIMMER_TAG,
	LOBBY_WATER_ZONE_TAG,
	MAX_SCALE_ATTRIBUTE,
	RING_STROKE_NAME,
	SPLASH_PART_NAME,
	STARTED_ATTR,
	SWIM_ATTACHMENT_NAME,
	SWIM_BUBBLES_NAME,
	SWIM_DIVE_REQUEST_ATTRIBUTE,
	SWIM_ORIENTATION_NAME,
	SWIM_VELOCITY_NAME,
	UNDERWATER_TINT_NAME,
	WATER_FLOOR_Y_ATTRIBUTE,
	WATER_FLOW_DIR_ATTRIBUTE,
	WATER_POND_NAME,
	WATER_POND_WATER_NAME,
	WATER_SURFACE_Y_ATTRIBUTE,
} from "shared/constants";

const collectionService = game.GetService("CollectionService");
const lighting = game.GetService("Lighting");
const players = game.GetService("Players");
const runService = game.GetService("RunService");
const tweenService = game.GetService("TweenService");
const userInputService = game.GetService("UserInputService");
const workspace = game.GetService("Workspace");

// The saved place owns the CollectionService tags, tunable part attributes,
// and hierarchy/VFX names imported above from shared/constants. Keeping the
// registry in shared code means the Studio place, the client swim controller,
// and any future server writer agree on one spelling instead of scattering
// unregistered literals through the animation and buoyancy math.

const SWIM_HORIZONTAL_SPEED = 16.5;
const SWIM_VERTICAL_SPEED = 9.5;
const SURFACE_FLOAT_OFFSET = 0.6;
const MIN_FLOOR_CLEARANCE = 0.95;
const BUOYANCY_SPRING_GAIN = 8.5;
const WATER_EXIT_JUMP_Y = 40;
const WATER_EXIT_FORWARD_BOOST = 15;
const EXIT_REENTRY_COOLDOWN = 0.45;
const SWIM_MAX_FORCE = 85000;
const SPLASH_COOLDOWN = 0.35;
const WAKE_INTERVAL = 0.42;

interface WaterZone {
	readonly part: BasePart;
	readonly surfaceY: number;
	readonly floorY: number;
	readonly flowDir: Vector3;
}

let started = false;
const activeZones: WaterZone[] = [];
const animatedParts = new Set<Instance>();

function numAttr(inst: Instance, name: string, fallback: number): number {
	const v = inst.GetAttribute(name);
	return typeIs(v, "number") ? v : fallback;
}

function vecAttr(inst: Instance, name: string, fallback: Vector3): Vector3 {
	const v = inst.GetAttribute(name);
	return typeIs(v, "Vector3") ? v : fallback;
}

function registerWaterZone(inst: Instance): void {
	if (!inst.IsA("BasePart")) return;
	for (const z of activeZones) {
		if (z.part === inst) return;
	}
	activeZones.push({
		part: inst,
		surfaceY: numAttr(inst, WATER_SURFACE_Y_ATTRIBUTE, inst.Position.Y + inst.Size.Y * 0.5),
		floorY: numAttr(inst, WATER_FLOOR_Y_ATTRIBUTE, inst.Position.Y - inst.Size.Y * 0.5),
		flowDir: vecAttr(inst, WATER_FLOW_DIR_ATTRIBUTE, Vector3.zero),
	});
}

function unregisterWaterZone(inst: Instance): void {
	for (let i = activeZones.size() - 1; i >= 0; i--) {
		const zone = activeZones[i];
		if (zone !== undefined && zone.part === inst) {
			activeZones.remove(i);
		}
	}
}

function findContainingWaterZone(worldPos: Vector3): WaterZone | undefined {
	for (const zone of activeZones) {
		if (zone.part.Parent !== undefined) {
			const loc = zone.part.CFrame.PointToObjectSpace(worldPos);
			const half = zone.part.Size.mul(0.5);
			if (
				math.abs(loc.X) <= half.X &&
				math.abs(loc.Z) <= half.Z &&
				worldPos.Y <= zone.surfaceY + 0.85 &&
				worldPos.Y >= zone.floorY - 2.5
			) {
				return zone;
			}
		}
	}
	return undefined;
}

function bindRipple(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) return;
	const part = inst;
	animatedParts.add(part);
	const baseSize = part.Size;
	const period = numAttr(part, ANIM_PERIOD_ATTRIBUTE, 2.8);
	const phase = numAttr(part, ANIM_PHASE_ATTRIBUTE, 0);
	const maxScale = numAttr(part, MAX_SCALE_ATTRIBUTE, 2.6);
	const stroke = part.FindFirstChild(RING_STROKE_NAME, true);

	task.spawn(() => {
		if (phase > 0) task.wait(phase);
		while (part.Parent !== undefined) {
			part.Size = new Vector3(baseSize.X * 0.35, baseSize.Y, baseSize.Z * 0.35);
			if (stroke !== undefined && stroke.IsA("UIStroke")) {
				stroke.Transparency = 0.18;
				tweenService
					.Create(stroke, new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.Out), {
						Transparency: 1,
					})
					.Play();
			} else {
				part.Transparency = 0.45;
			}
			const tw = tweenService.Create(
				part,
				new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.Out),
				{
					Size: new Vector3(baseSize.X * maxScale, baseSize.Y, baseSize.Z * maxScale),
				},
			);
			tw.Play();
			tw.Completed.Wait();
			task.wait(0.08);
		}
		animatedParts.delete(part);
	});
}

function bindFoam(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) return;
	const part = inst;
	animatedParts.add(part);
	const period = numAttr(part, ANIM_PERIOD_ATTRIBUTE, 1.35);
	const phase = numAttr(part, ANIM_PHASE_ATTRIBUTE, 0);
	const baseSize = part.Size;
	const baseCF = part.CFrame;

	task.spawn(() => {
		if (phase > 0) task.wait(phase);
		if (part.Parent === undefined) {
			animatedParts.delete(part);
			return;
		}
		tweenService
			.Create(part, new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true), {
				Size: new Vector3(baseSize.X * 1.1, baseSize.Y * 1.18, baseSize.Z * 1.1),
				CFrame: baseCF.mul(new CFrame(0, 0.14, 0)),
			})
			.Play();
	});
}

function bindShimmer(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) return;
	const part = inst;
	animatedParts.add(part);
	const period = numAttr(part, ANIM_PERIOD_ATTRIBUTE, 3.6);
	const phase = numAttr(part, ANIM_PHASE_ATTRIBUTE, 0);
	const baseCF = part.CFrame;
	const baseTrans = part.Transparency;

	task.spawn(() => {
		if (phase > 0) task.wait(phase);
		if (part.Parent === undefined) {
			animatedParts.delete(part);
			return;
		}
		tweenService
			.Create(part, new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true), {
				CFrame: baseCF.mul(new CFrame(2.2, 0.04, 1.3)),
				Transparency: math.min(0.95, baseTrans + 0.14),
			})
			.Play();
	});
}

function bindPondBreathing(): void {
	const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	const fi = lobby?.FindFirstChild(FLOATING_ISLAND_NAME);
	const wp = fi?.FindFirstChild(WATER_POND_NAME);
	const mesh = wp?.FindFirstChild(WATER_POND_WATER_NAME, true);
	if (mesh === undefined || !mesh.IsA("BasePart") || animatedParts.has(mesh)) return;
	const part = mesh;
	animatedParts.add(part);
	const baseCF = part.CFrame;
	tweenService
		.Create(part, new TweenInfo(2.4, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true), {
			CFrame: baseCF.mul(new CFrame(0, 0.09, 0)),
		})
		.Play();
}

function spawnSplashBurst(pos: Vector3, intensity: number): void {
	const ring = new Instance("Part");
	ring.Name = SPLASH_PART_NAME;
	ring.Size = new Vector3(1.8 * intensity, 0.06, 1.8 * intensity);
	ring.CFrame = new CFrame(pos);
	ring.Transparency = 1;
	ring.Anchored = true;
	ring.CanCollide = false;
	ring.CanTouch = false;
	ring.CanQuery = false;
	ring.CastShadow = false;
	ring.Parent = workspace;

	const sg = new Instance("SurfaceGui");
	sg.Face = Enum.NormalId.Top;
	sg.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize;
	sg.CanvasSize = new Vector2(128, 128);
	sg.LightInfluence = 0.2;
	sg.Brightness = 1.3;
	sg.Parent = ring;
	const rf = new Instance("Frame");
	rf.AnchorPoint = new Vector2(0.5, 0.5);
	rf.Position = UDim2.fromScale(0.5, 0.5);
	rf.Size = UDim2.fromScale(0.84, 0.84);
	rf.BackgroundTransparency = 1;
	rf.Parent = sg;
	const cr = new Instance("UICorner");
	cr.CornerRadius = new UDim(1, 0);
	cr.Parent = rf;
	const st = new Instance("UIStroke");
	st.Color = Color3.fromRGB(240, 254, 255);
	st.Thickness = 6;
	st.Transparency = 0.1;
	st.Parent = rf;

	const em = new Instance("ParticleEmitter");
	em.Enabled = false;
	em.Color = new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(255, 255, 255)),
		new ColorSequenceKeypoint(0.6, Color3.fromRGB(115, 232, 255)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(56, 200, 245)),
	]);
	em.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.38 * intensity),
		new NumberSequenceKeypoint(0.6, 0.22 * intensity),
		new NumberSequenceKeypoint(1, 0.04),
	]);
	em.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.1),
		new NumberSequenceKeypoint(0.7, 0.35),
		new NumberSequenceKeypoint(1, 1),
	]);
	em.Lifetime = new NumberRange(0.32, 0.62);
	em.Speed = new NumberRange(6 * intensity, 13 * intensity);
	em.SpreadAngle = new Vector2(65, 65);
	em.Acceleration = new Vector3(0, -34, 0);
	em.Parent = ring;
	em.Emit(math.floor(10 * intensity));

	tweenService
		.Create(ring, new TweenInfo(0.52, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: new Vector3(6.8 * intensity, 0.06, 6.8 * intensity),
		})
		.Play();
	tweenService
		.Create(st, new TweenInfo(0.52, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Transparency: 1,
		})
		.Play();

	task.delay(0.75, () => {
		if (ring.Parent !== undefined) ring.Destroy();
	});
}

function getOrCreateUnderwaterTint(): ColorCorrectionEffect {
	const existing = lighting.FindFirstChild(UNDERWATER_TINT_NAME);
	if (existing !== undefined && existing.IsA("ColorCorrectionEffect")) return existing;
	const cc = new Instance("ColorCorrectionEffect");
	cc.Name = UNDERWATER_TINT_NAME;
	cc.TintColor = Color3.fromRGB(128, 232, 255);
	cc.Saturation = 0.18;
	cc.Brightness = -0.04;
	cc.Enabled = false;
	cc.Parent = lighting;
	return cc;
}

function setSwimStatesEnabled(humanoid: Humanoid, inWater: boolean): void {
	humanoid.SetStateEnabled(Enum.HumanoidStateType.FallingDown, !inWater);
	humanoid.SetStateEnabled(Enum.HumanoidStateType.GettingUp, !inWater);
	humanoid.SetStateEnabled(Enum.HumanoidStateType.Ragdoll, !inWater);
	humanoid.SetStateEnabled(Enum.HumanoidStateType.Climbing, !inWater);
}

function Start(): void {
	if (started || workspace.GetAttribute(STARTED_ATTR) === true) return;
	started = true;
	workspace.SetAttribute(STARTED_ATTR, true);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_ZONE_TAG)) registerWaterZone(inst);
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_ZONE_TAG).Connect(registerWaterZone);
	collectionService.GetInstanceRemovedSignal(LOBBY_WATER_ZONE_TAG).Connect(unregisterWaterZone);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_RIPPLE_TAG)) bindRipple(inst);
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_RIPPLE_TAG).Connect(bindRipple);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_FOAM_TAG)) bindFoam(inst);
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_FOAM_TAG).Connect(bindFoam);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_SHIMMER_TAG)) bindShimmer(inst);
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_SHIMMER_TAG).Connect(bindShimmer);

	bindPondBreathing();

	const localPlayer = players.LocalPlayer;
	const underwaterTint = getOrCreateUnderwaterTint();

	let swimVel: LinearVelocity | undefined;
	let swimAlign: AlignOrientation | undefined;
	let swimAtt: Attachment | undefined;
	let bubbleEmit: ParticleEmitter | undefined;
	let isSwimming = false;
	let lastSplashTime = 0;
	let lastWakeTime = 0;
	let exitCooldownUntil = 0;
	let diveHeld = false;
	let facingDir = new Vector3(0, 0, -1);

	userInputService.InputBegan.Connect((input, processed) => {
		if (processed) return;
		if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.C) {
			diveHeld = true;
		}
	});
	userInputService.InputEnded.Connect((input) => {
		if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.C) {
			diveHeld = false;
		}
	});

	function cleanupSwim(humanoid?: Humanoid, jumpOut?: boolean): void {
		if (swimVel !== undefined) {
			swimVel.Destroy();
			swimVel = undefined;
		}
		if (swimAlign !== undefined) {
			swimAlign.Destroy();
			swimAlign = undefined;
		}
		if (swimAtt !== undefined) {
			swimAtt.Destroy();
			swimAtt = undefined;
		}
		if (bubbleEmit !== undefined) {
			bubbleEmit.Destroy();
			bubbleEmit = undefined;
		}
		underwaterTint.Enabled = false;
		if (isSwimming) {
			isSwimming = false;
			localPlayer.SetAttribute(IN_LOBBY_WATER_ATTRIBUTE, false);
			if (humanoid !== undefined && humanoid.Parent !== undefined && humanoid.Health > 0) {
				setSwimStatesEnabled(humanoid, false);
				humanoid.ChangeState(jumpOut ? Enum.HumanoidStateType.Jumping : Enum.HumanoidStateType.Running);
			}
		}
	}

	function hookCharacter(char: Model): void {
		cleanupSwim();
		const hum = char.WaitForChild("Humanoid", 10);
		if (hum !== undefined && hum.IsA("Humanoid")) {
			hum.Died.Connect(() => cleanupSwim());
		}
	}

	const initialCharacter = localPlayer.Character;
	if (initialCharacter !== undefined) hookCharacter(initialCharacter);
	localPlayer.CharacterAdded.Connect(hookCharacter);
	localPlayer.CharacterRemoving.Connect(() => cleanupSwim());

	runService.Heartbeat.Connect(() => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
			cleanupSwim();
			return;
		}

		const char = localPlayer.Character;
		const hum = char?.FindFirstChildOfClass("Humanoid");
		const rootInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
		if (
			char === undefined ||
			hum === undefined ||
			hum.Health <= 0 ||
			hum.PlatformStand ||
			rootInstance === undefined ||
			!rootInstance.IsA("BasePart")
		) {
			cleanupSwim(hum);
			return;
		}
		const root = rootInstance;

		const now = os.clock();
		const rootPos = root.Position;
		const zone = now >= exitCooldownUntil ? findContainingWaterZone(rootPos) : undefined;

		const cam = workspace.CurrentCamera;
		underwaterTint.Enabled =
			cam !== undefined && zone !== undefined && cam.CFrame.Position.Y < zone.surfaceY - 0.15;

		if (zone === undefined) {
			if (isSwimming) cleanupSwim(hum, false);
			return;
		}

		if (!isSwimming) {
			if (rootPos.Y > zone.surfaceY + 0.15) return;
			isSwimming = true;
			localPlayer.SetAttribute(IN_LOBBY_WATER_ATTRIBUTE, true);
			const lookH = new Vector3(root.CFrame.LookVector.X, 0, root.CFrame.LookVector.Z);
			facingDir = lookH.Magnitude > 0.05 ? lookH.Unit : new Vector3(0, 0, -1);

			const att = new Instance("Attachment");
			att.Name = SWIM_ATTACHMENT_NAME;
			att.Parent = root;
			swimAtt = att;

			const vel = new Instance("LinearVelocity");
			vel.Name = SWIM_VELOCITY_NAME;
			vel.Attachment0 = att;
			vel.VelocityConstraintMode = Enum.VelocityConstraintMode.Vector;
			vel.ForceLimitMode = Enum.ForceLimitMode.Magnitude;
			vel.MaxForce = SWIM_MAX_FORCE;
			vel.RelativeTo = Enum.ActuatorRelativeTo.World;
			vel.VectorVelocity = Vector3.zero;
			vel.Parent = root;
			swimVel = vel;

			// Smooth horizontal swim orientation prevents feet dragging on shallow pond floor
			const align = new Instance("AlignOrientation");
			align.Name = SWIM_ORIENTATION_NAME;
			align.Mode = Enum.OrientationAlignmentMode.OneAttachment;
			align.Attachment0 = att;
			align.RigidityEnabled = false;
			align.MaxTorque = 24000;
			align.Responsiveness = 14;
			align.CFrame = CFrame.lookAt(Vector3.zero, facingDir).mul(CFrame.Angles(math.rad(-20), 0, 0));
			align.Parent = root;
			swimAlign = align;

			const bubbles = new Instance("ParticleEmitter");
			bubbles.Name = SWIM_BUBBLES_NAME;
			bubbles.Color = new ColorSequence(Color3.fromRGB(220, 250, 255));
			bubbles.Size = new NumberSequence(0.24, 0.08);
			bubbles.Transparency = new NumberSequence(0.18, 0.85);
			bubbles.Lifetime = new NumberRange(0.45, 0.95);
			bubbles.Rate = 7;
			bubbles.Speed = new NumberRange(2.5, 5.5);
			bubbles.SpreadAngle = new Vector2(30, 30);
			bubbles.Acceleration = new Vector3(0, 6, 0);
			bubbles.Parent = att;
			bubbleEmit = bubbles;

			setSwimStatesEnabled(hum, true);
			hum.ChangeState(Enum.HumanoidStateType.Swimming);

			if (now - lastSplashTime >= SPLASH_COOLDOWN) {
				lastSplashTime = now;
				spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.08, rootPos.Z), 1.1);
			}
		}

		if (hum.GetState() !== Enum.HumanoidStateType.Swimming) {
			hum.ChangeState(Enum.HumanoidStateType.Swimming);
		}

		const moveDir = hum.MoveDirection;
		const horizMove = new Vector3(moveDir.X, 0, moveDir.Z);
		const isMoving = horizMove.Magnitude > 0.08;
		if (isMoving) {
			facingDir = horizMove.Unit;
		}

		const surfaceTargetY = zone.surfaceY - SURFACE_FLOAT_OFFSET + math.sin(now * 2.6) * 0.16;
		const minSwimY = zone.floorY + MIN_FLOOR_CLEARANCE;

		// Surface jump-exit leap onto surrounding banks/rocks/bridge
		if (hum.Jump && rootPos.Y >= zone.surfaceY - 1.35) {
			exitCooldownUntil = now + EXIT_REENTRY_COOLDOWN;
			const boostDir = isMoving ? horizMove.Unit : facingDir;
			cleanupSwim(hum, true);
			root.AssemblyLinearVelocity = new Vector3(
				boostDir.X * WATER_EXIT_FORWARD_BOOST,
				WATER_EXIT_JUMP_Y,
				boostDir.Z * WATER_EXIT_FORWARD_BOOST,
			);
			spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.08, rootPos.Z), 0.95);
			return;
		}

		const wantsDive = diveHeld || localPlayer.GetAttribute(SWIM_DIVE_REQUEST_ATTRIBUTE) === true;
		let targetVy = (surfaceTargetY - rootPos.Y) * BUOYANCY_SPRING_GAIN;
		let pitchDeg = isMoving ? -52 : -14;

		if (hum.Jump) {
			targetVy = SWIM_VERTICAL_SPEED;
			pitchDeg = 18;
		} else if (wantsDive) {
			targetVy = -SWIM_VERTICAL_SPEED;
			pitchDeg = -72;
		} else if (isMoving && cam !== undefined) {
			const lookY = cam.CFrame.LookVector.Y;
			if (lookY < -0.22) {
				targetVy = lookY * SWIM_VERTICAL_SPEED * 1.35;
				pitchDeg = -68;
			} else if (lookY > 0.28 && rootPos.Y < surfaceTargetY) {
				targetVy = lookY * SWIM_VERTICAL_SPEED * 1.15;
				pitchDeg = 10;
			}
		}

		if (rootPos.Y <= minSwimY && targetVy < 0) {
			targetVy = (minSwimY - rootPos.Y) * 6;
		} else if (rootPos.Y >= zone.surfaceY - 0.25 && targetVy > 0) {
			targetVy = math.min(targetVy, (surfaceTargetY - rootPos.Y) * 4);
		}

		const targetVx = horizMove.X * SWIM_HORIZONTAL_SPEED + zone.flowDir.X;
		const targetVz = horizMove.Z * SWIM_HORIZONTAL_SPEED + zone.flowDir.Z;
		if (swimVel !== undefined) {
			swimVel.VectorVelocity = new Vector3(targetVx, targetVy, targetVz);
		}
		if (swimAlign !== undefined) {
			swimAlign.CFrame = CFrame.lookAt(Vector3.zero, facingDir).mul(CFrame.Angles(math.rad(pitchDeg), 0, 0));
		}
		if (bubbleEmit !== undefined) {
			bubbleEmit.Enabled = isMoving || wantsDive || rootPos.Y < zone.surfaceY - 1.15;
		}

		if (isMoving && rootPos.Y >= zone.surfaceY - 1.4 && now - lastWakeTime >= WAKE_INTERVAL) {
			lastWakeTime = now;
			spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.06, rootPos.Z), 0.52);
		}
	});
}

export const LobbyWaterController = {
	Start,
};
