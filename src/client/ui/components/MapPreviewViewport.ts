import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, RADIUS, STROKE, TYPE } from "client/ui/theme";
import { MAP_PREVIEWS_FOLDER_NAME, PREVIEW_PART_COUNT_ATTRIBUTE } from "shared/constants";
import type { MapOption } from "shared/dontSpillIt/config";

const replicatedStorage = game.GetService("ReplicatedStorage");
const runService = game.GetService("RunService");
const userInputService = game.GetService("UserInputService");

const CAMERA_FOV = 38;
const INITIAL_YAW_RAD = math.rad(35);
const INITIAL_PITCH_RAD = math.rad(28);
const MIN_PITCH_RAD = math.rad(10);
const MAX_PITCH_RAD = math.rad(72);
const MIN_ZOOM_MULT = 0.55;
const MAX_ZOOM_MULT = 1.45;
const AUTO_ROTATE_RAD_PER_SEC = 0.34;
const IDLE_RESUME_SECONDS = 1.6;
const SMOOTH_DAMP_RATE = 12;

export interface MapPreviewViewportProps {
	readonly mapOption: MapOption;
	readonly visible: Fusion.UsedAs<boolean>;
	readonly height?: number;
	readonly layoutOrder?: number;
}

function getLightingForMap(option: MapOption): {
	readonly ambient: Color3;
	readonly lightColor: Color3;
	readonly lightDirection: Vector3;
	readonly bgGradient: ColorSequence;
} {
	if (option.Theme === "Space") {
		return {
			ambient: Color3.fromRGB(125, 135, 174),
			lightColor: Color3.fromRGB(170, 165, 195),
			lightDirection: new Vector3(-0.55, -0.95, -0.45).Unit,
			bgGradient: new ColorSequence(Color3.fromRGB(36, 22, 82), Color3.fromRGB(18, 10, 46)),
		};
	}
	if (option.Theme === "Supermarket") {
		return {
			ambient: Color3.fromRGB(129, 136, 152),
			lightColor: Color3.fromRGB(172, 169, 161),
			lightDirection: new Vector3(-0.6, -1.0, -0.4).Unit,
			bgGradient: new ColorSequence(Color3.fromRGB(82, 162, 232), Color3.fromRGB(36, 74, 152)),
		};
	}
	return {
		ambient: Color3.fromRGB(155, 140, 125),
		lightColor: Color3.fromRGB(194, 185, 169),
		lightDirection: new Vector3(-0.58, -1.0, -0.42).Unit,
		bgGradient: new ColorSequence(Color3.fromRGB(255, 198, 132), Color3.fromRGB(132, 72, 48)),
	};
}

// Reusable interactive 360-degree 3D map preview backed by a ViewportFrame,
// WorldModel, and dedicated Camera. Clones the lightweight server-prepared
// geometry from ReplicatedStorage.MapPreviews only while visible, supports both
// mouse and touch drag rotation plus zoom and smooth idle turntable motion,
// and destroys cloned instances + disconnects RenderStepped immediately when
// closed so hidden UI consumes zero extra rendering or memory.
export function MapPreviewViewport(scope: Fusion.Scope<typeof Fusion>, props: MapPreviewViewportProps): Frame {
	const lighting = getLightingForMap(props.mapOption);
	const hasInteracted = Fusion.Value(scope, false);
	const unavailable = Fusion.Value(scope, false);
	const previewReady = Fusion.Value(scope, false);
	const isDragging = Fusion.Value(scope, false);

	const worldModel = new Instance("WorldModel");
	worldModel.Name = "PreviewWorld";

	const camera = new Instance("Camera");
	camera.Name = "PreviewCamera";
	camera.FieldOfView = CAMERA_FOV;

	const viewport = new Instance("ViewportFrame");
	viewport.Name = `MapViewport_${props.mapOption.Id}`;
	viewport.Size = UDim2.fromScale(1, 1);
	viewport.BackgroundTransparency = 1;
	viewport.BorderSizePixel = 0;
	viewport.Ambient = lighting.ambient;
	viewport.LightColor = lighting.lightColor;
	viewport.LightDirection = lighting.lightDirection;
	viewport.Active = true;

	worldModel.Parent = viewport;
	camera.Parent = viewport;
	viewport.CurrentCamera = camera;

	let targetYaw = INITIAL_YAW_RAD;
	let currentYaw = INITIAL_YAW_RAD;
	let targetPitch = INITIAL_PITCH_RAD;
	let currentPitch = INITIAL_PITCH_RAD;
	let center = Vector3.zero;
	let baseDistance = 160;
	let targetZoom = 1.0;
	let currentZoom = 1.0;
	let lastInteractionClock = 0;

	let activeDragInput: InputObject | undefined;
	let lastPointerPos: Vector2 | undefined;
	let activeClone: Model | undefined;
	let renderConn: RBXScriptConnection | undefined;
	let mountToken = 0;

	const updateCameraTransform = (): void => {
		const dist = baseDistance * currentZoom;
		const cosPitch = math.cos(currentPitch);
		const offset = new Vector3(
			math.sin(currentYaw) * cosPitch * dist,
			math.sin(currentPitch) * dist,
			math.cos(currentYaw) * cosPitch * dist,
		);
		camera.CFrame = CFrame.lookAt(center.add(offset), center);
	};

	const adjustZoom = (delta: number): void => {
		targetZoom = math.clamp(targetZoom + delta, MIN_ZOOM_MULT, MAX_ZOOM_MULT);
		lastInteractionClock = os.clock();
		hasInteracted.set(true);
	};

	const cleanupPreview = (): void => {
		mountToken += 1;
		activeDragInput = undefined;
		lastPointerPos = undefined;
		isDragging.set(false);
		if (renderConn !== undefined) {
			renderConn.Disconnect();
			renderConn = undefined;
		}
		if (activeClone !== undefined) {
			activeClone.Destroy();
			activeClone = undefined;
		}
		worldModel.ClearAllChildren();
		previewReady.set(false);
	};

	const mountPreview = (): void => {
		cleanupPreview();
		const myToken = mountToken;
		targetYaw = INITIAL_YAW_RAD;
		currentYaw = INITIAL_YAW_RAD;
		targetPitch = INITIAL_PITCH_RAD;
		currentPitch = INITIAL_PITCH_RAD;
		targetZoom = 1.0;
		currentZoom = 1.0;
		lastInteractionClock = os.clock();
		hasInteracted.set(false);
		unavailable.set(false);

		task.spawn(() => {
			let folder = replicatedStorage.FindFirstChild(MAP_PREVIEWS_FOLDER_NAME);
			if (folder === undefined) {
				folder = replicatedStorage.WaitForChild(MAP_PREVIEWS_FOLDER_NAME, 5);
			}
			let sourceModel = folder?.FindFirstChild(props.mapOption.Id);
			if (sourceModel === undefined && folder !== undefined) {
				sourceModel = folder.WaitForChild(props.mapOption.Id, 5);
			}
			if (myToken !== mountToken) return;
			if (sourceModel === undefined || !sourceModel.IsA("Model")) {
				unavailable.set(true);
				return;
			}
			// A model can replicate before its parts. Cloning that partial tree once
			// would leave an empty viewport for the entire vote. Keep the wait bounded
			// and cancel outstanding work whenever another modal hides this ballot.
			const count = sourceModel.GetAttribute(PREVIEW_PART_COUNT_ATTRIBUTE);
			if (!typeIs(count, "number") || count <= 0) {
				unavailable.set(true);
				return;
			}
			const deadline = os.clock() + 4;
			while (myToken === mountToken && sourceModel.GetChildren().size() < count && os.clock() < deadline)
				task.wait();
			if (myToken !== mountToken) return;
			if (sourceModel.GetChildren().size() !== count) {
				unavailable.set(true);
				return;
			}
			const clone = sourceModel.Clone();
			clone.Parent = worldModel;
			activeClone = clone;

			const [bounds, size] = clone.GetBoundingBox();
			center = bounds.Position;
			const radius = math.max(12, size.Magnitude * 0.5);
			const halfFovRad = math.rad(CAMERA_FOV * 0.5);
			baseDistance = math.max(24, (radius / math.sin(halfFovRad)) * 0.76);
			updateCameraTransform();
			previewReady.set(true);

			renderConn = runService.RenderStepped.Connect((dt) => {
				const safeDt = math.clamp(dt, 1 / 240, 0.05);
				const now = os.clock();
				if (activeDragInput === undefined && now - lastInteractionClock >= IDLE_RESUME_SECONDS) {
					targetYaw += AUTO_ROTATE_RAD_PER_SEC * safeDt;
				}
				const alpha = 1 - math.exp(-SMOOTH_DAMP_RATE * safeDt);
				currentYaw += (targetYaw - currentYaw) * alpha;
				currentPitch += (targetPitch - currentPitch) * alpha;
				currentZoom += (targetZoom - currentZoom) * alpha;
				updateCameraTransform();
			});
		});
	};

	const inputBeganConn = viewport.InputBegan.Connect((input) => {
		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			activeDragInput = input;
			lastPointerPos = new Vector2(input.Position.X, input.Position.Y);
			lastInteractionClock = os.clock();
			isDragging.set(true);
			hasInteracted.set(true);
		}
	});

	const inputWheelConn = viewport.InputChanged.Connect((input) => {
		if (input.UserInputType === Enum.UserInputType.MouseWheel) {
			adjustZoom(-input.Position.Z * 0.12);
		}
	});

	const globalChangedConn = userInputService.InputChanged.Connect((input) => {
		if (activeDragInput === undefined) {
			return;
		}
		const matchesMouse =
			activeDragInput.UserInputType === Enum.UserInputType.MouseButton1 &&
			input.UserInputType === Enum.UserInputType.MouseMovement;
		const matchesTouch = activeDragInput.UserInputType === Enum.UserInputType.Touch && input === activeDragInput;
		if (!matchesMouse && !matchesTouch) {
			return;
		}

		const pos = new Vector2(input.Position.X, input.Position.Y);
		const prev = lastPointerPos ?? pos;
		const delta = pos.sub(prev);
		lastPointerPos = pos;

		targetYaw -= delta.X * 0.012;
		targetPitch = math.clamp(targetPitch + delta.Y * 0.0085, MIN_PITCH_RAD, MAX_PITCH_RAD);
		lastInteractionClock = os.clock();
	});

	const globalEndedConn = userInputService.InputEnded.Connect((input) => {
		if (activeDragInput === undefined) {
			return;
		}
		if (
			input === activeDragInput ||
			(activeDragInput.UserInputType === Enum.UserInputType.MouseButton1 &&
				input.UserInputType === Enum.UserInputType.MouseButton1)
		) {
			activeDragInput = undefined;
			lastPointerPos = undefined;
			isDragging.set(false);
			lastInteractionClock = os.clock();
		}
	});

	const isVisibleComputed = Fusion.Computed(scope, (use) => use(props.visible));
	const visObserver = Fusion.Observer(scope, isVisibleComputed);
	scope.push(
		visObserver.onBind(() => {
			if (Fusion.peek(isVisibleComputed)) {
				mountPreview();
			} else {
				cleanupPreview();
			}
		}),
	);

	scope.push(() => {
		cleanupPreview();
		inputBeganConn.Disconnect();
		inputWheelConn.Disconnect();
		globalChangedConn.Disconnect();
		globalEndedConn.Disconnect();
	});

	const badgeBorder = Fusion.Computed(scope, (use) => (use(isDragging) ? COLORS.accentCyan : COLORS.outlineRimLight));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: `PreviewFrame_${props.mapOption.Id}`,
		LayoutOrder: props.layoutOrder ?? 2,
		Size: new UDim2(1, 0, 0, props.height ?? 168),
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UICorner",
			)({
				CornerRadius: new UDim(0, RADIUS.sm),
			}),
			Fusion.New(
				scope,
				"UIStroke",
			)({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				Color: COLORS.outlineHeavy,
				Thickness: STROKE.medium,
			}),
			Fusion.New(
				scope,
				"UIGradient",
			)({
				Color: lighting.bgGradient,
				Rotation: 90,
			}),
			viewport,
			// Top-left 360 badge
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "OrbitBadge",
				Position: UDim2.fromOffset(8, 8),
				Size: new UDim2(0, 0, 0, 22),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundColor3: COLORS.panelDeep,
				BackgroundTransparency: 0.22,
				BorderSizePixel: 0,
				ZIndex: 4,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: badgeBorder,
						Thickness: STROKE.thin,
					}),
					Fusion.New(
						scope,
						"UIPadding",
					)({
						PaddingLeft: new UDim(0, 8),
						PaddingRight: new UDim(0, 8),
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Size: UDim2.fromScale(0, 1),
						AutomaticSize: Enum.AutomaticSize.X,
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: "360°",
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.badgeLabel,
					}),
				],
			}),
			// Top-right Zoom +/- controls for touch and mouse convenience
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ZoomControls",
				AnchorPoint: new Vector2(1, 0),
				Position: new UDim2(1, -8, 0, 8),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				BackgroundTransparency: 1,
				ZIndex: 4,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 4),
					}),
					Fusion.New(
						scope,
						"TextButton",
					)({
						Name: "ZoomInButton",
						LayoutOrder: 1,
						Size: UDim2.fromOffset(24, 24),
						BackgroundColor3: COLORS.panelDeep,
						BackgroundTransparency: 0.22,
						BorderSizePixel: 0,
						FontFace: FONT_FACE,
						Text: "+",
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.bodyDefault,
						AutoButtonColor: false,
						[Fusion.OnEvent("Activated")]: () => adjustZoom(-0.18),
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.thin,
							}),
						],
					}),
					Fusion.New(
						scope,
						"TextButton",
					)({
						Name: "ZoomOutButton",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(24, 24),
						BackgroundColor3: COLORS.panelDeep,
						BackgroundTransparency: 0.22,
						BorderSizePixel: 0,
						FontFace: FONT_FACE,
						Text: "-",
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.bodyDefault,
						AutoButtonColor: false,
						[Fusion.OnEvent("Activated")]: () => adjustZoom(0.18),
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.thin,
							}),
						],
					}),
				],
			}),
			// Bottom drag hint (hides once user drags or zooms)
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "DragHintPill",
				AnchorPoint: new Vector2(0.5, 1),
				Position: new UDim2(0.5, 0, 1, -6),
				Size: new UDim2(0, 0, 0, 20),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundColor3: COLORS.dimScrim,
				BackgroundTransparency: 0.35,
				BorderSizePixel: 0,
				Visible: Fusion.Computed(scope, (use) => use(previewReady) && !use(hasInteracted)),
				ZIndex: 4,
				[Fusion.Children]: [
					Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
					Fusion.New(
						scope,
						"UIPadding",
					)({
						PaddingLeft: new UDim(0, 10),
						PaddingRight: new UDim(0, 10),
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Size: UDim2.fromScale(0, 1),
						AutomaticSize: Enum.AutomaticSize.X,
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: "DRAG TO ROTATE",
						TextColor3: COLORS.textSecondary,
						TextSize: TYPE.badgeLabel,
					}),
				],
			}),
			// Loading fallback label while preview replicates
			Fusion.New(
				scope,
				"TextLabel",
			)({
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: UDim2.fromScale(0.5, 0.5),
				Size: new UDim2(1, -16, 0, 24),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: Fusion.Computed(scope, (use) =>
					use(unavailable) ? "Preview unavailable" : "Loading 3D Preview...",
				),
				TextColor3: COLORS.textSecondary,
				TextSize: TYPE.bodySmall,
				Visible: Fusion.Computed(scope, (use) => !use(previewReady)),
				ZIndex: 3,
			}),
		],
	});
}
