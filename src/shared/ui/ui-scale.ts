// Uniform composition scaling for the centered shop sheets. One multiplier is
// applied to the whole designed panel so phones see the same composition
// smaller, not a rearranged layout; a UISizeConstraint is deliberately not
// used here because clamping layout size squashes the bands.

const MAX_FRACTION = new Vector2(0.82, 0.94);

// Portrait needs its own layout before measuring the sheet. Reuse the
// same instances and event subscriptions on rotation, otherwise a selected
// power or a scrolled list would reset when the player turns the phone.
export function onSheetLayout(root: Frame, layout: (portrait: boolean) => void): void {
	const screen = root.FindFirstAncestorWhichIsA("ScreenGui");
	if (!screen) return;
	const refresh = () => layout(screen.AbsoluteSize.Y > screen.AbsoluteSize.X);
	const connection = screen.GetPropertyChangedSignal("AbsoluteSize").Connect(refresh);
	root.Destroying.Connect(() => connection.Disconnect());
	refresh();
}

export function panelScaleFor(viewport: Vector2, design: Vector2): number {
	// In portrait the panel tabs move below the sheet. Give their side
	// gutters back to the content and reserve room for a bottom row.
	const fraction = viewport.Y > viewport.X ? new Vector2(0.94, 0.78) : MAX_FRACTION;
	let smallest = math.huge;
	if (viewport.X > 0 && design.X > 0) {
		smallest = math.min(smallest, (viewport.X * fraction.X) / design.X);
	}
	if (viewport.Y > 0 && design.Y > 0) {
		smallest = math.min(smallest, (viewport.Y * fraction.Y) / design.Y);
	}
	if (smallest === math.huge) {
		return 1;
	}
	return math.min(smallest, 1);
}

// AutomaticSize leaves Size.Y.Offset at zero. Read its measured height
// in design units, otherwise short phones clip the bottom of the shop.
// Disconnect on destruction so rebuilding a sheet cannot accumulate listeners.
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
	// The camera includes the Roblox top bar. The actual sheet is centred in
	// CoreUISafeInsets, so measuring the camera clipped the Inventory footer.
	const screen = root.FindFirstAncestorWhichIsA("ScreenGui");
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
		const viewport = screen?.AbsoluteSize ?? camera?.ViewportSize ?? Vector2.zero;
		const height =
			root.Size.Y.Offset > 0 ? root.Size.Y.Offset : root.AbsoluteSize.Y / math.max(uiScale.Scale, 0.01);
		const design = new Vector2(root.Size.X.Offset, height);
		const nextScale = panelScaleFor(viewport, design);
		// Ignore subpixel rounding when the scaled height feeds back through
		// AbsoluteSize. Otherwise consecutive frames can oscillate by a pixel.
		if (math.abs(nextScale - uiScale.Scale) > 0.003) uiScale.Scale = nextScale;
	};

	resized = root.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute);
	if (screen) {
		cameraChanged = screen.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute);
	} else if (camera !== undefined) {
		cameraChanged = camera.GetPropertyChangedSignal("ViewportSize").Connect(recompute);
	}
	root.Destroying.Connect(detach);
	recompute();
	return detach;
}
