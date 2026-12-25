import {
	IN_KITCHEN_ATTRIBUTE,
	LOBBY_MODEL_NAME,
	LOBBY_WATER_FOAM_TAG,
	LOBBY_WATER_RIPPLE_TAG,
	LOBBY_WATER_SHIMMER_TAG,
	LOBBY_WATER_STARTED_ATTRIBUTE,
	LOBBY_WATER_ZONE_TAG,
	WATER_FLOOR_Y_ATTRIBUTE,
	WATER_FLOW_DIR_ATTRIBUTE,
	WATER_MAX_SCALE_ATTRIBUTE,
	WATER_PERIOD_ATTRIBUTE,
	WATER_PHASE_OFFSET_ATTRIBUTE,
	WATER_SURFACE_Y_ATTRIBUTE,
	WATER_SWIMMING_ATTRIBUTE,
} from "shared/constants";

const collectionService = game.GetService("CollectionService");
const lighting = game.GetService("Lighting");
const players = game.GetService("Players");
const runService = game.GetService("RunService");
const tweenService = game.GetService("TweenService");
const userInputService = game.GetService("UserInputService");
const workspace = game.GetService("Workspace");

// Horizontal swim speed, gentle buoyancy bob, and water-exit hop tuning.
// Because the existing FloatingIsland mesh ponds are ~3 to 4 studs deep below
// the water plane rather than deep Terrain pits, driving velocity through a
// LinearVelocity while holding HumanoidStateType.Swimming lets both R6 and R15
// avatars float naturally at the surface, dive fully below the water plane,
// and hop cleanly onto the surrounding banks without altering the island mesh.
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

interface WaterZoneInfo {
	part: BasePart;
	surfaceY: number;
	floorY: number;
	flowDir: Vector3;
}

let started = false;
const activeZones: WaterZoneInfo[] = [];
const animatedParts = new Set<Instance>();

function readNumberAttr(inst: Instance, attr: string, fallback: number): number {
	const value = inst.GetAttribute(attr);
	return typeIs(value, "number") ? value : fallback;
}

function readVectorAttr(inst: Instance, attr: string, fallback: Vector3): Vector3 {
	const value = inst.GetAttribute(attr);
	return typeIs(value, "Vector3") ? value : fallback;
}

function registerWaterZone(inst: Instance): void {
	if (!inst.IsA("BasePart")) {
		return;
	}
	for (const existing of activeZones) {
		if (existing.part === inst) {
			return;
		}
	}
	const defaultSurfaceY = inst.Position.Y + inst.Size.Y * 0.5;
	const defaultFloorY = inst.Position.Y - inst.Size.Y * 0.5;
	activeZones.push({
		part: inst,
		surfaceY: readNumberAttr(inst, WATER_SURFACE_Y_ATTRIBUTE, defaultSurfaceY),
		floorY: readNumberAttr(inst, WATER_FLOOR_Y_ATTRIBUTE, defaultFloorY),
		flowDir: readVectorAttr(inst, WATER_FLOW_DIR_ATTRIBUTE, Vector3.zero),
	});
}

function unregisterWaterZone(inst: Instance): void {
	for (let i = activeZones.size() - 1; i >= 0; i--) {
		if (activeZones[i].part === inst) {
			activeZones.remove(i);
		}
	}
}

// Fast local-space OBB containment test against each registered LobbyWaterZone.
// Avoiding Workspace:GetPartsInPart() every frame keeps client frame overhead
// negligible even with 10+ players swimming simultaneously in the lobby.
function findContainingWaterZone(worldPos: Vector3): WaterZoneInfo | undefined {
	for (const zone of activeZones) {
		if (zone.part.Parent === undefined) {
			continue;
		}
		const localPos = zone.part.CFrame.PointToObjectSpace(worldPos);
		const half = zone.part.Size.mul(0.5);
		if (
			math.abs(localPos.X) <= half.X &&
			math.abs(localPos.Z) <= half.Z &&
			worldPos.Y <= zone.surfaceY + 0.65 &&
			worldPos.Y >= zone.floorY - 2.5
		) {
			return zone;
		}
	}
	return undefined;
}

// Animate expanding and fading circular cartoony ripple rings using TweenService
// with staggered per-instance phases and periods so adjacent puddles and pools
// never pulse in robotic unison.
function bindRippleAnimation(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) {
		return;
	}
	animatedParts.add(inst);

	const baseSize = inst.Size;
	const period = readNumberAttr(inst, WATER_PERIOD_ATTRIBUTE, 2.8);
	const phase = readNumberAttr(inst, WATER_PHASE_OFFSET_ATTRIBUTE, 0);
	const maxScale = readNumberAttr(inst, WATER_MAX_SCALE_ATTRIBUTE, 2.6);
	const stroke = inst.FindFirstChild("RingStroke", true);

	task.spawn(() => {
		if (phase > 0) {
			task.wait(phase);
		}
		while (inst.Parent !== undefined) {
			inst.Size = new Vector3(baseSize.X * 0.35, baseSize.Y, baseSize.Z * 0.35);
			if (stroke !== undefined && stroke.IsA("UIStroke")) {
				stroke.Transparency = 0.18;
				tweenService
					.Create(stroke, new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.Out), {
						Transparency: 1,
					})
					.Play();
			} else {
				inst.Transparency = 0.45;
			}

			const expandTween = tweenService.Create(
				inst,
				new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.Out),
				{
					Size: new Vector3(baseSize.X * maxScale, baseSize.Y, baseSize.Z * maxScale),
				},
			);
			expandTween.Play();
			expandTween.Completed.Wait();
			task.wait(0.08);
		}
		animatedParts.delete(inst);
	});
}

// Gentle continuous breathing/pulsing on waterfall crest foam pillows and splash
// clusters using a single infinitely repeating reversing TweenService tween per
// foam part (zero RunService polling cost).
function bindFoamAnimation(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) {
		return;
	}
	animatedParts.add(inst);

	const period = readNumberAttr(inst, WATER_PERIOD_ATTRIBUTE, 1.35);
	const phase = readNumberAttr(inst, WATER_PHASE_OFFSET_ATTRIBUTE, 0);
	const baseSize = inst.Size;
	const baseCFrame = inst.CFrame;

	task.spawn(() => {
		if (phase > 0) {
			task.wait(phase);
		}
		if (inst.Parent === undefined) {
			animatedParts.delete(inst);
			return;
		}
		const tween = tweenService.Create(
			inst,
			new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
			{
				Size: new Vector3(baseSize.X * 1.12, baseSize.Y * 1.18, baseSize.Z * 1.12),
				CFrame: baseCFrame.mul(new CFrame(0, 0.14, 0)),
			},
		);
		tween.Play();
	});
}

// Drifting specular cartoon highlight planes that glide gently across puddle
// and pond surfaces using a single repeating reversing TweenService tween.
function bindShimmerAnimation(inst: Instance): void {
	if (!inst.IsA("BasePart") || animatedParts.has(inst)) {
		return;
	}
	animatedParts.add(inst);

	const period = readNumberAttr(inst, WATER_PERIOD_ATTRIBUTE, 3.6);
	const phase = readNumberAttr(inst, WATER_PHASE_OFFSET_ATTRIBUTE, 0);
	const baseCFrame = inst.CFrame;
	const baseTrans = inst.Transparency;

	task.spawn(() => {
		if (phase > 0) {
			task.wait(phase);
		}
		if (inst.Parent === undefined) {
			animatedParts.delete(inst);
			return;
		}
		const tween = tweenService.Create(
			inst,
			new TweenInfo(period, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
			{
				CFrame: baseCFrame.mul(new CFrame(2.4, 0.05, 1.4)),
				Transparency: math.min(0.92, baseTrans + 0.24),
			},
		);
		tween.Play();
	});
}

// Subtle vertical tide breathing on the existing Water_Pond_Water mesh so the
// entire pond surface feels gently buoyant without displacing it from the banks.
function bindPondSurfaceBreathing(): void {
	const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	const island = lobby?.FindFirstChild("FloatingIsland");
	const waterPond = island?.FindFirstChild("Water_Pond");
	const waterMesh = waterPond?.FindFirstChild("Water_Pond_Water", true);
	if (waterMesh === undefined || !waterMesh.IsA("BasePart") || animatedParts.has(waterMesh)) {
		return;
	}
	animatedParts.add(waterMesh);

	const baseCF = waterMesh.CFrame;
	const tween = tweenService.Create(
		waterMesh,
		new TweenInfo(2.4, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
		{
			CFrame: baseCF.mul(new CFrame(0, 0.09, 0)),
		},
	);
	tween.Play();
}

// Spawn a short-lived local cartoony splash ring and water droplet burst when
// a player enters, exits, or strokes across a swimmable pool.
function spawnSplashBurst(position: Vector3, intensity: number): void {
	const ring = new Instance("Part");
	ring.Name = "LobbyWaterSplashVFX";
	ring.Shape = Enum.PartType.Cylinder;
	ring.Size = new Vector3(0.16, 1.8 * intensity, 1.8 * intensity);
	ring.CFrame = new CFrame(position).mul(CFrame.Angles(0, 0, math.rad(90)));
	ring.Color = Color3.fromRGB(220, 250, 255);
	ring.Material = Enum.Material.Neon;
	ring.Transparency = 0.22;
	ring.Anchored = true;
	ring.CanCollide = false;
	ring.CanTouch = false;
	ring.CanQuery = false;
	ring.CastShadow = false;
	ring.Parent = workspace;

	const emitter = new Instance("ParticleEmitter");
	emitter.Enabled = false;
	emitter.Color = new ColorSequence([
		new ColorSequenceKeypoint(0, Color3.fromRGB(255, 255, 255)),
		new ColorSequenceKeypoint(0.6, Color3.fromRGB(115, 232, 255)),
		new ColorSequenceKeypoint(1, Color3.fromRGB(56, 200, 245)),
	]);
	emitter.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.38 * intensity),
		new NumberSequenceKeypoint(0.6, 0.22 * intensity),
		new NumberSequenceKeypoint(1, 0.04),
	]);
	emitter.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.1),
		new NumberSequenceKeypoint(0.7, 0.35),
		new NumberSequenceKeypoint(1, 1),
	]);
	emitter.Lifetime = new NumberRange(0.32, 0.62);
	emitter.Speed = new NumberRange(6 * intensity, 13 * intensity);
	emitter.SpreadAngle = new Vector2(65, 65);
	emitter.EmissionDirection = Enum.NormalId.Right;
	emitter.Acceleration = new Vector3(0, -34, 0);
	emitter.Parent = ring;
	emitter.Emit(math.floor(10 * intensity));

	tweenService
		.Create(ring, new TweenInfo(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: new Vector3(0.08, 6.2 * intensity, 6.2 * intensity),
			Transparency: 1,
		})
		.Play();

	task.delay(0.75, () => {
		if (ring.Parent !== undefined) {
			ring.Destroy();
		}
	});
}

function getOrCreateUnderwaterTint(): ColorCorrectionEffect {
	const existing = lighting.FindFirstChild("LobbyUnderwaterTint");
	if (existing !== undefined && existing.IsA("ColorCorrectionEffect")) {
		return existing;
	}
	const cc = new Instance("ColorCorrectionEffect");
	cc.Name = "LobbyUnderwaterTint";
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

// Start the client-side cartoony lobby water visual animations and full-body
// swimming physics controller. Idempotent via a Workspace attribute so Studio's
// Luau DontSpillIt controller and the roblox-ts bundle can never double-bind.
export function startLobbyWater(): void {
	if (started || workspace.GetAttribute(LOBBY_WATER_STARTED_ATTRIBUTE) === true) {
		return;
	}
	started = true;
	workspace.SetAttribute(LOBBY_WATER_STARTED_ATTRIBUTE, true);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_ZONE_TAG)) {
		registerWaterZone(inst);
	}
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_ZONE_TAG).Connect(registerWaterZone);
	collectionService.GetInstanceRemovedSignal(LOBBY_WATER_ZONE_TAG).Connect(unregisterWaterZone);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_RIPPLE_TAG)) {
		bindRippleAnimation(inst);
	}
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_RIPPLE_TAG).Connect(bindRippleAnimation);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_FOAM_TAG)) {
		bindFoamAnimation(inst);
	}
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_FOAM_TAG).Connect(bindFoamAnimation);

	for (const inst of collectionService.GetTagged(LOBBY_WATER_SHIMMER_TAG)) {
		bindShimmerAnimation(inst);
	}
	collectionService.GetInstanceAddedSignal(LOBBY_WATER_SHIMMER_TAG).Connect(bindShimmerAnimation);

	bindPondSurfaceBreathing();

	const localPlayer = players.LocalPlayer;
	const underwaterTint = getOrCreateUnderwaterTint();

	let swimVelocity: LinearVelocity | undefined;
	let swimAlign: AlignOrientation | undefined;
	let swimAttachment: Attachment | undefined;
	let bubbleEmitter: ParticleEmitter | undefined;
	let isSwimming = false;
	let lastSplashTime = 0;
	let lastWakeTime = 0;
	let exitCooldownUntil = 0;
	let diveHeld = false;
	let facingDir = new Vector3(0, 0, -1);

	userInputService.InputBegan.Connect((input, processed) => {
		if (processed) {
			return;
		}
		if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.C) {
			diveHeld = true;
		}
	});
	userInputService.InputEnded.Connect((input) => {
		if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.C) {
			diveHeld = false;
		}
	});

	const cleanupSwimPhysics = (humanoid?: Humanoid, jumpOut?: boolean): void => {
		if (swimVelocity !== undefined) {
			swimVelocity.Destroy();
			swimVelocity = undefined;
		}
		if (swimAlign !== undefined) {
			swimAlign.Destroy();
			swimAlign = undefined;
		}
		if (swimAttachment !== undefined) {
			swimAttachment.Destroy();
			swimAttachment = undefined;
		}
		if (bubbleEmitter !== undefined) {
			bubbleEmitter.Destroy();
			bubbleEmitter = undefined;
		}
		underwaterTint.Enabled = false;
		if (isSwimming) {
			isSwimming = false;
			localPlayer.SetAttribute(WATER_SWIMMING_ATTRIBUTE, false);
			if (humanoid !== undefined && humanoid.Parent !== undefined && humanoid.Health > 0) {
				setSwimStatesEnabled(humanoid, false);
				humanoid.ChangeState(
					jumpOut === true ? Enum.HumanoidStateType.Jumping : Enum.HumanoidStateType.Running,
				);
			}
		}
	};

	const hookCharacter = (character: Model): void => {
		cleanupSwimPhysics();
		const humanoid = character.WaitForChild("Humanoid", 10);
		if (humanoid !== undefined && humanoid.IsA("Humanoid")) {
			humanoid.Died.Connect(() => cleanupSwimPhysics());
		}
	};

	if (localPlayer.Character !== undefined) {
		hookCharacter(localPlayer.Character);
	}
	localPlayer.CharacterAdded.Connect(hookCharacter);
	localPlayer.CharacterRemoving.Connect(() => cleanupSwimPhysics());

	runService.Heartbeat.Connect(() => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
			cleanupSwimPhysics();
			return;
		}

		const character = localPlayer.Character;
		const humanoid = character?.FindFirstChildOfClass("Humanoid");
		const rootPart = character?.FindFirstChild("HumanoidRootPart");
		if (
			character === undefined ||
			humanoid === undefined ||
			humanoid.Health <= 0 ||
			humanoid.PlatformStand ||
			rootPart === undefined ||
			!rootPart.IsA("BasePart")
		) {
			cleanupSwimPhysics(humanoid);
			return;
		}

		const now = os.clock();
		const rootPos = rootPart.Position;
		const zone = now >= exitCooldownUntil ? findContainingWaterZone(rootPos) : undefined;

		// Check camera submersion for subtle stylized turquoise underwater tint.
		const cam = workspace.CurrentCamera;
		underwaterTint.Enabled = cam !== undefined && zone !== undefined && cam.CFrame.Position.Y < zone.surfaceY - 0.15;

		if (zone === undefined) {
			if (isSwimming) {
				cleanupSwimPhysics(humanoid, false);
			}
			return;
		}

		// Engage swimming once the player drops into the pool volume.
		if (!isSwimming) {
			if (rootPos.Y > zone.surfaceY + 0.15) {
				return;
			}
			isSwimming = true;
			localPlayer.SetAttribute(WATER_SWIMMING_ATTRIBUTE, true);
			const lookH = new Vector3(rootPart.CFrame.LookVector.X, 0, rootPart.CFrame.LookVector.Z);
			facingDir = lookH.Magnitude > 0.05 ? lookH.Unit : new Vector3(0, 0, -1);

			swimAttachment = new Instance("Attachment");
			swimAttachment.Name = "LobbySwimAttachment";
			swimAttachment.Parent = rootPart;

			swimVelocity = new Instance("LinearVelocity");
			swimVelocity.Name = "LobbySwimVelocity";
			swimVelocity.Attachment0 = swimAttachment;
			swimVelocity.VelocityConstraintMode = Enum.VelocityConstraintMode.Vector;
			swimVelocity.ForceLimitMode = Enum.ForceLimitMode.Magnitude;
			swimVelocity.MaxForce = SWIM_MAX_FORCE;
			swimVelocity.RelativeTo = Enum.ActuatorRelativeTo.World;
			swimVelocity.VectorVelocity = Vector3.zero;
			swimVelocity.Parent = rootPart;

			// Smooth horizontal swim posture prevents feet from dragging on the
			// concave 3-to-4-stud-deep island pond floor.
			swimAlign = new Instance("AlignOrientation");
			swimAlign.Name = "LobbySwimOrientation";
			swimAlign.Mode = Enum.OrientationAlignmentMode.OneAttachment;
			swimAlign.Attachment0 = swimAttachment;
			swimAlign.RigidityEnabled = false;
			swimAlign.MaxTorque = 24000;
			swimAlign.Responsiveness = 14;
			swimAlign.CFrame = CFrame.lookAt(Vector3.zero, facingDir).mul(CFrame.Angles(math.rad(-20), 0, 0));
			swimAlign.Parent = rootPart;

			bubbleEmitter = new Instance("ParticleEmitter");
			bubbleEmitter.Name = "LobbySwimBubbles";
			bubbleEmitter.Color = new ColorSequence(Color3.fromRGB(220, 250, 255));
			bubbleEmitter.Size = new NumberSequence(0.24, 0.08);
			bubbleEmitter.Transparency = new NumberSequence(0.18, 0.85);
			bubbleEmitter.Lifetime = new NumberRange(0.45, 0.95);
			bubbleEmitter.Rate = 7;
			bubbleEmitter.Speed = new NumberRange(2.5, 5.5);
			bubbleEmitter.SpreadAngle = new Vector2(30, 30);
			bubbleEmitter.Acceleration = new Vector3(0, 6, 0);
			bubbleEmitter.Parent = swimAttachment;

			setSwimStatesEnabled(humanoid, true);
			humanoid.ChangeState(Enum.HumanoidStateType.Swimming);

			if (now - lastSplashTime >= SPLASH_COOLDOWN) {
				lastSplashTime = now;
				spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.08, rootPos.Z), 1.1);
			}
		}

		if (humanoid.GetState() !== Enum.HumanoidStateType.Swimming) {
			humanoid.ChangeState(Enum.HumanoidStateType.Swimming);
		}

		const moveDir = humanoid.MoveDirection;
		const horizMove = new Vector3(moveDir.X, 0, moveDir.Z);
		const isMoving = horizMove.Magnitude > 0.08;
		if (isMoving) {
			facingDir = horizMove.Unit;
		}
		const surfaceTargetY = zone.surfaceY - SURFACE_FLOAT_OFFSET + math.sin(now * 2.6) * 0.16;
		const minSwimY = zone.floorY + MIN_FLOOR_CLEARANCE;

		// Water-exit leap: pressing Space/Jump while near the water surface pops
		// the player cleanly onto the bank or wooden bridge without snagging.
		if (humanoid.Jump && rootPos.Y >= zone.surfaceY - 1.35) {
			exitCooldownUntil = now + EXIT_REENTRY_COOLDOWN;
			const boostDir = isMoving ? horizMove.Unit : facingDir;
			cleanupSwimPhysics(humanoid, true);
			rootPart.AssemblyLinearVelocity = new Vector3(
				boostDir.X * WATER_EXIT_FORWARD_BOOST,
				WATER_EXIT_JUMP_Y,
				boostDir.Z * WATER_EXIT_FORWARD_BOOST,
			);
			spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.08, rootPos.Z), 0.95);
			return;
		}

		const wantsDive = diveHeld || localPlayer.GetAttribute("SwimDiveRequest") === true;
		let targetVy = (surfaceTargetY - rootPos.Y) * BUOYANCY_SPRING_GAIN;
		let pitchDeg = isMoving ? -52 : -14;
		if (humanoid.Jump) {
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

		if (swimVelocity !== undefined) {
			swimVelocity.VectorVelocity = new Vector3(targetVx, targetVy, targetVz);
		}
		if (swimAlign !== undefined) {
			swimAlign.CFrame = CFrame.lookAt(Vector3.zero, facingDir).mul(CFrame.Angles(math.rad(pitchDeg), 0, 0));
		}
		if (bubbleEmitter !== undefined) {
			bubbleEmitter.Enabled = isMoving || wantsDive || rootPos.Y < zone.surfaceY - 1.15;
		}

		if (isMoving && rootPos.Y >= zone.surfaceY - 1.4 && now - lastWakeTime >= WAKE_INTERVAL) {
			lastWakeTime = now;
			spawnSplashBurst(new Vector3(rootPos.X, zone.surfaceY + 0.06, rootPos.Z), 0.52);
		}
	});
}
