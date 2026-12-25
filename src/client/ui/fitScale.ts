import Fusion from "@rbxts/fusion-3.0";

const workspace = game.GetService("Workspace");

// Reference Figma canvas dimensions (1280 x 720).
export const REFERENCE_CANVAS = new Vector2(1280, 720);

const DEFAULT_MODAL_MAX_FRACTION = new Vector2(0.92, 0.9);
const MIN_LEGIBLE_MODAL_SCALE = 0.45;
const MIN_LEGIBLE_HUD_SCALE = 0.3;

// Pure uniform scale calculation for designed modal/overlay compositions.
// One multiplier applies to both axes so widths, gaps, corners, and strokes
// scale proportionally together without squashing the layout. Never enlarges
// above 1 so 1280x720..4K monitors render the composition at 1:1 crisp design
// coordinates, and skips zero axes on initial frame-1 layout passes so nothing
// divides by zero or collapses permanently.
export function fitScaleFor(
	viewport: Vector2,
	design: Vector2,
	maxFraction: Vector2 = DEFAULT_MODAL_MAX_FRACTION,
	minScale: number = MIN_LEGIBLE_MODAL_SCALE,
): number {
	let smallest = math.huge;

	if (viewport.X > 0 && design.X > 0) {
		smallest = math.min(smallest, (viewport.X * maxFraction.X) / design.X);
	}
	if (viewport.Y > 0 && design.Y > 0) {
		smallest = math.min(smallest, (viewport.Y * maxFraction.Y) / design.Y);
	}

	if (smallest === math.huge) {
		return 1;
	}

	return math.clamp(smallest, minScale, 1);
}

// Pure uniform scale calculation for full-screen HUD/stage containers.
// Above or equal to the 1280x720 reference canvas, scale stays 1 and edge-
// anchored HUD containers fill 100% of the screen natively. On viewports
// narrower or shorter than 1280x720 (such as 1024x768 or mobile landscape/
// portrait), the HUD stage scales down uniformly while inflating its logical
// Scale size by (1 / scale) so edges still touch 100% of the physical screen
// with zero overlapping or clipped corner widgets.
export function hudScaleFor(viewport: Vector2, reference: Vector2 = REFERENCE_CANVAS): number {
	if (viewport.X <= 0 || viewport.Y <= 0) {
		return 1;
	}
	const ratioX = viewport.X / reference.X;
	const ratioY = viewport.Y / reference.Y;
	return math.clamp(math.min(ratioX, ratioY, 1), MIN_LEGIBLE_HUD_SCALE, 1);
}

function getViewportSize(container?: GuiBase2d): Vector2 {
	if (container !== undefined) {
		const abs = container.AbsoluteSize;
		if (abs.X > 0 && abs.Y > 0) {
			return abs;
		}
	}
	const camera = workspace.CurrentCamera;
	return camera !== undefined ? camera.ViewportSize : new Vector2(0, 0);
}

// Attach a single uniform UIScale to a centered designed composition root.
// Reacts to both Workspace.CurrentCamera.ViewportSize changes (including camera
// replacement) and root Size resolution for auto-height modals, cleaning up all
// connections when the Fusion scope cleans up.
export function attachUniformFitScale(
	scope: Fusion.Scope<typeof Fusion>,
	root: GuiObject,
	designFallback: Vector2,
	maxFraction: Vector2 = DEFAULT_MODAL_MAX_FRACTION,
	minScale: number = MIN_LEGIBLE_MODAL_SCALE,
): UIScale {
	const fitScale = new Instance("UIScale");
	fitScale.Name = "FitScale";
	fitScale.Parent = root;

	let cameraViewportConn: RBXScriptConnection | undefined;

	const recompute = (): void => {
		const viewport = getViewportSize();
		const designX = root.Size.X.Offset > 0 ? root.Size.X.Offset : designFallback.X;
		const designY =
			root.Size.Y.Offset > 0
				? root.Size.Y.Offset
				: root.AbsoluteSize.Y > 0 && fitScale.Scale > 0
					? root.AbsoluteSize.Y / fitScale.Scale
					: designFallback.Y;
		fitScale.Scale = fitScaleFor(viewport, new Vector2(designX, designY), maxFraction, minScale);
	};

	const bindCamera = (): void => {
		cameraViewportConn?.Disconnect();
		cameraViewportConn = undefined;
		const camera = workspace.CurrentCamera;
		if (camera !== undefined) {
			cameraViewportConn = camera.GetPropertyChangedSignal("ViewportSize").Connect(recompute);
		}
		recompute();
	};

	const sizeConn = root.GetPropertyChangedSignal("Size").Connect(recompute);
	const camSwapConn = workspace.GetPropertyChangedSignal("CurrentCamera").Connect(bindCamera);
	bindCamera();

	scope.push(() => {
		sizeConn.Disconnect();
		camSwapConn.Disconnect();
		cameraViewportConn?.Disconnect();
		cameraViewportConn = undefined;
	});

	return fitScale;
}

// Attach responsive full-bleed HUD scaling to a ScreenGui child container.
// Unlike a fixed-pixel modal, the HUD root keeps AnchorPoint(0.5, 0.5) and
// Position(0.5, 0.5) while setting Size = UDim2.fromScale(1 / s, 1 / s) and
// UIScale.Scale = s. Because s * (1 / s) === 1, corner-anchored HUD panels
// always align cleanly to the ScreenGui's safe-area bounds on every aspect
// ratio from 1920x1080 down to mobile portrait without device-specific branches.
export function attachFullBleedHudScale(
	scope: Fusion.Scope<typeof Fusion>,
	root: Frame,
	parentGui: ScreenGui,
	reference: Vector2 = REFERENCE_CANVAS,
): UIScale {
	root.AnchorPoint = new Vector2(0.5, 0.5);
	root.Position = UDim2.fromScale(0.5, 0.5);

	const fitScale = new Instance("UIScale");
	fitScale.Name = "HudScale";
	fitScale.Parent = root;

	let cameraViewportConn: RBXScriptConnection | undefined;

	const recompute = (): void => {
		const viewport = getViewportSize(parentGui);
		const s = hudScaleFor(viewport, reference);
		fitScale.Scale = s;
		root.Size = UDim2.fromScale(1 / s, 1 / s);
	};

	const bindCamera = (): void => {
		cameraViewportConn?.Disconnect();
		cameraViewportConn = undefined;
		const camera = workspace.CurrentCamera;
		if (camera !== undefined) {
			cameraViewportConn = camera.GetPropertyChangedSignal("ViewportSize").Connect(recompute);
		}
		recompute();
	};

	const guiSizeConn = parentGui.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute);
	const camSwapConn = workspace.GetPropertyChangedSignal("CurrentCamera").Connect(bindCamera);
	bindCamera();

	scope.push(() => {
		guiSizeConn.Disconnect();
		camSwapConn.Disconnect();
		cameraViewportConn?.Disconnect();
		cameraViewportConn = undefined;
	});

	return fitScale;
}
