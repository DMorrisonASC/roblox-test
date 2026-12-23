// Uniform composition scaling for the centered shop sheets. One multiplier is
// applied to the whole designed panel so phones see the same composition
// smaller, not a rearranged layout; a UISizeConstraint is deliberately not
// used here because clamping layout size squashes the bands.

const MAX_FRACTION = new Vector2(0.92, 0.9);
export const MIN_PANEL_SCALE = 0.45;

export function panelScaleFor(viewport: Vector2, design: Vector2): number {
	let smallest = math.huge;
	if (viewport.X > 0 && design.X > 0) {
		smallest = math.min(smallest, (viewport.X * MAX_FRACTION.X) / design.X);
	}
	if (viewport.Y > 0 && design.Y > 0) {
		smallest = math.min(smallest, (viewport.Y * MAX_FRACTION.Y) / design.Y);
	}
	if (smallest === math.huge) {
		return 1;
	}
	return math.clamp(smallest, MIN_PANEL_SCALE, 1);
}

// Recompute on camera ViewportSize and on the root's own Size: an auto-height
// store publishes its resolved height back into Size.Y.Offset only after the
// first layout pass. Disconnected on Destroying so a panel rebuilt many times
// cannot accumulate camera listeners.
export function applyPanelScale(root: Frame): () => void {
	const existing = root.FindFirstChild("PanelScale");
	let uiScale: UIScale;
	if (existing !== undefined && existing.IsA("UIScale")) {
		uiScale = existing;
	} else {
		uiScale = new Instance("UIScale");
		uiScale.Name = "PanelScale";
		uiScale.Parent = root;
	}

	const workspace = game.GetService("Workspace");
	const camera = workspace.CurrentCamera;
	let cameraChanged: RBXScriptConnection | undefined;
	let resized: RBXScriptConnection | undefined;
	let detached = false;

	const detach = () => {
		if (detached) {
			return;
		}
		detached = true;
		if (cameraChanged !== undefined) {
			cameraChanged.Disconnect();
			cameraChanged = undefined;
		}
		if (resized !== undefined) {
			resized.Disconnect();
			resized = undefined;
		}
	};

	const recompute = () => {
		if (detached) {
			return;
		}
		const viewport = camera !== undefined ? camera.ViewportSize : new Vector2(0, 0);
		const design = new Vector2(root.Size.X.Offset, root.Size.Y.Offset);
		uiScale.Scale = panelScaleFor(viewport, design);
	};

	resized = root.GetPropertyChangedSignal("Size").Connect(recompute);
	if (camera !== undefined) {
		cameraChanged = camera.GetPropertyChangedSignal("ViewportSize").Connect(recompute);
	}
	root.Destroying.Connect(detach);
	recompute();
	return detach;
}
