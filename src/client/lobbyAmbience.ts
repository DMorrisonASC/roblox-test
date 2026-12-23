import {
	IN_KITCHEN_ATTRIBUTE,
	KITCHEN_LANDMARKS_MODEL_NAME,
	LOBBY_MODEL_NAME,
	LOBBY_REDESIGN_MODEL_NAME,
	MAP_REMOTES_FOLDER_NAME,
	PORTAL_CURTAIN_NAME,
	PORTAL_MARQUEE_BOARD_NAME,
	PORTAL_STATUS_GUI_NAME,
	PORTAL_SUB_LABEL_NAME,
	ROUND_PHASE_ATTRIBUTE,
	SPINNING_GIANT_DONUT_NAME,
	TOURNAMENT_PORTAL_MODEL_NAME,
	TRAMPOLINE_ADDONS_FOLDER_NAME,
	TRAMPOLINE_EMBLEM_CORE_NAME,
	TRAMPOLINE_EMBLEM_RING_NAME,
	TRAMPOLINE_INNER_CIRCLE_NAME,
	TRAMPOLINE_MODEL_NAME,
	TRAMPOLINE_REST_Y_ATTRIBUTE,
	TRAMPOLINE_VFX_REMOTE_NAME,
} from "shared/constants";
import { getReplicatedRoundPhaseSnapshot } from "shared/roundPhase";

const MAX_CONCURRENT_SPLASH_VFX = 6;

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const runService = game.GetService("RunService");
const tweenService = game.GetService("TweenService");
const workspace = game.GetService("Workspace");

let started = false;
let activeSplashCount = 0;

function spawnBounceRingVfx(position: Vector3, streak: number): void {
	if (activeSplashCount >= MAX_CONCURRENT_SPLASH_VFX) {
		return;
	}
	activeSplashCount += 1;

	const color = streak >= 3 ? Color3.fromRGB(255, 212, 48) : Color3.fromRGB(72, 224, 255);
	const targetScale = 6.2 + streak * 1.4;

	const ring = new Instance("Part");
	ring.Name = "TrampolineBounceVFX";
	ring.Shape = Enum.PartType.Ball;
	ring.Size = new Vector3(1.4, 1.4, 1.4);
	ring.Color = color;
	ring.Material = Enum.Material.Neon;
	ring.Anchored = true;
	ring.CanCollide = false;
	ring.CanTouch = false;
	ring.CanQuery = false;
	ring.Transparency = 0.25;
	ring.Position = position;
	ring.Parent = workspace;

	const emitter = new Instance("ParticleEmitter");
	emitter.Enabled = false;
	emitter.Color = new ColorSequence(color);
	emitter.Size = new NumberSequence(0.36, 0.05);
	emitter.Lifetime = new NumberRange(0.22, 0.48);
	emitter.Speed = new NumberRange(9, 18);
	emitter.SpreadAngle = new Vector2(180, 180);
	emitter.Acceleration = new Vector3(0, -35, 0);
	emitter.Parent = ring;
	emitter.Emit(10);

	tweenService
		.Create(ring, new TweenInfo(0.26, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size: new Vector3(targetScale, targetScale, targetScale),
			Transparency: 1,
		})
		.Play();

	task.delay(0.65, () => {
		activeSplashCount = math.max(0, activeSplashCount - 1);
		if (ring.Parent !== undefined) {
			ring.Destroy();
		}
	});
}

function animateTrampolineCompression(streak: number): void {
	const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	const tramp = lobby?.FindFirstChild(TRAMPOLINE_MODEL_NAME);
	if (tramp === undefined) {
		return;
	}

	const partsToBounce: BasePart[] = [];
	const innerCircle = tramp.FindFirstChild(TRAMPOLINE_INNER_CIRCLE_NAME);
	if (innerCircle !== undefined && innerCircle.IsA("BasePart")) {
		partsToBounce.push(innerCircle);
	}
	const addons = tramp.FindFirstChild(TRAMPOLINE_ADDONS_FOLDER_NAME);
	if (addons !== undefined) {
		for (const partName of [TRAMPOLINE_EMBLEM_RING_NAME, TRAMPOLINE_EMBLEM_CORE_NAME]) {
			const part = addons.FindFirstChild(partName);
			if (part !== undefined && part.IsA("BasePart")) {
				partsToBounce.push(part);
			}
		}
	}

	for (const part of partsToBounce) {
		const restAttr = part.GetAttribute(TRAMPOLINE_REST_Y_ATTRIBUTE);
		const restY = typeIs(restAttr, "number") ? restAttr : part.Position.Y;
		part.SetAttribute(TRAMPOLINE_REST_Y_ATTRIBUTE, restY);

		const dip = 0.72 + streak * 0.14;
		const rotationOnly = part.CFrame.sub(part.CFrame.Position);
		const downCF = new CFrame(part.Position.X, restY - dip, part.Position.Z).mul(rotationOnly);
		const upCF = new CFrame(part.Position.X, restY, part.Position.Z).mul(rotationOnly);

		tweenService
			.Create(part, new TweenInfo(0.075, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { CFrame: downCF })
			.Play();

		task.delay(0.075, () => {
			if (part.Parent !== undefined) {
				tweenService
					.Create(part, new TweenInfo(0.44, Enum.EasingStyle.Elastic, Enum.EasingDirection.Out), {
						CFrame: upCF,
					})
					.Play();
			}
		});
	}
}

// Drive lobby-only visual polish translated from Studio's ClientController:
// 1. Gentle spinning Giant Donut landmark and pulsing Tournament Portal curtain.
// 2. Live 3D Tournament Portal marquee subtitle synced from RoundService's
//    replicated RoundPhase attribute (reusing RoundService without adding a
//    second phase system).
// 3. Trampoline mat compression and ring burst VFX triggered by
//    LobbyAttractionService.
export function startLobbyAmbience(): void {
	if (started) {
		return;
	}
	started = true;

	const localPlayer = players.LocalPlayer;

	const refreshPortalMarquee = (): void => {
		const subLabel = workspace
			.FindFirstChild(LOBBY_MODEL_NAME)
			?.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME)
			?.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME)
			?.FindFirstChild(PORTAL_MARQUEE_BOARD_NAME)
			?.FindFirstChild(PORTAL_STATUS_GUI_NAME)
			?.FindFirstChild(PORTAL_SUB_LABEL_NAME);
		if (subLabel === undefined || !subLabel.IsA("TextLabel")) {
			return;
		}
		const snapshot = getReplicatedRoundPhaseSnapshot();
		if (snapshot === undefined) {
			return;
		}
		subLabel.Text = `PHASE: ${string.upper(snapshot.phase)}`;
	};

	replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_ATTRIBUTE).Connect(refreshPortalMarquee);
	refreshPortalMarquee();

	// Subscribe to trampoline VFX broadcasts once MapRemotes.TrampolineVfx replicates.
	task.spawn(() => {
		const remotesFolder = replicatedStorage.WaitForChild(MAP_REMOTES_FOLDER_NAME, 10);
		const remote = remotesFolder?.WaitForChild(TRAMPOLINE_VFX_REMOTE_NAME, 10);
		if (remote === undefined || !remote.IsA("RemoteEvent")) {
			warn(
				`[LobbyAmbience] ReplicatedStorage.${MAP_REMOTES_FOLDER_NAME}.${TRAMPOLINE_VFX_REMOTE_NAME} did not replicate — trampoline mat VFX disabled`,
			);
			return;
		}
		remote.OnClientEvent.Connect((hitPos: unknown, streakValue: unknown) => {
			const streak = typeIs(streakValue, "number") ? streakValue : 1;
			if (typeIs(hitPos, "Vector3")) {
				spawnBounceRingVfx(hitPos, streak);
			}
			animateTrampolineCompression(streak);
		});
	});

	let warnedMissingLobby = false;
	runService.RenderStepped.Connect((dt) => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
			return;
		}
		const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
		const redesign = lobby?.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME);
		if (redesign === undefined) {
			if (!warnedMissingLobby) {
				warnedMissingLobby = true;
				warn(
					`[LobbyAmbience] Workspace.${LOBBY_MODEL_NAME}.${LOBBY_REDESIGN_MODEL_NAME} not found — skipping lobby ambient animations until assets are imported`,
				);
			}
			return;
		}

		const donut = redesign.FindFirstChild(KITCHEN_LANDMARKS_MODEL_NAME)?.FindFirstChild(SPINNING_GIANT_DONUT_NAME);
		if (donut !== undefined && donut.IsA("Model") && donut.PrimaryPart !== undefined) {
			donut.PivotTo(donut.GetPivot().mul(CFrame.Angles(0, dt * 0.45, 0)));
		}

		const curtain = redesign.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME)?.FindFirstChild(PORTAL_CURTAIN_NAME);
		if (curtain !== undefined && curtain.IsA("BasePart")) {
			curtain.Transparency = 0.32 + math.sin(os.clock() * 2.8) * 0.12;
		}
	});
}
