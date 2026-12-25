import { sheetFit, sheetLayout } from "shared/ui/layoutMetrics";

// Reuse instances on rotation so a selected power and the current tab survive.
export function onSheetLayout(root: Frame, layout: (stacked: boolean) => void): void {
	const screen = root.FindFirstAncestorWhichIsA("ScreenGui");
	if (!screen) return;
	const refresh = () => layout(sheetLayout(screen.AbsoluteSize.X, screen.AbsoluteSize.Y).stacked);
	const connection = screen.GetPropertyChangedSignal("AbsoluteSize").Connect(refresh);
	root.Destroying.Connect(() => connection.Disconnect());
	refresh();
}

export function panelScaleFor(viewport: Vector2, design: Vector2): number {
	if (viewport.X <= 0 || viewport.Y <= 0 || design.X <= 0) return 1;
	return sheetFit(viewport.X, viewport.Y, design.X, math.max(1, design.Y)).scale;
}

// The outer viewport takes the overflow when the uniform scale needed to
// show the entire sheet would make its buttons too small. Keep the existing
// item scrollers independent and preserve their offsets on orientation changes.
export function applyPanelScale(root: Frame): () => void {
	const screen = root.FindFirstAncestorWhichIsA("ScreenGui");
	if (!screen) return () => {};
	const viewport = new Instance("ScrollingFrame");
	viewport.Name = root.Name + "Viewport";
	viewport.AnchorPoint = new Vector2(0.5, 0.5);
	viewport.Position = UDim2.fromScale(0.5, 0.5);
	viewport.BackgroundTransparency = 1;
	viewport.BorderSizePixel = 0;
	viewport.ScrollingDirection = Enum.ScrollingDirection.Y;
	viewport.ScrollBarThickness = 4;
	viewport.Visible = root.Visible;
	viewport.ZIndex = 2;
	viewport.Parent = screen;
	const inset = 6;
	root.AnchorPoint = new Vector2(0.5, 0);
	root.Position = new UDim2(0.5, 0, 0, inset);
	root.Parent = viewport;
	const uiScale = new Instance("UIScale");
	uiScale.Name = "PanelScale";
	uiScale.Parent = root;

	const recompute = () => {
		const area = screen.AbsoluteSize;
		const width = root.Size.X.Offset;
		if (area.X <= 0 || area.Y <= 0 || width <= 0) return;
		const height = root.Size.Y.Offset > 0 ? root.Size.Y.Offset : root.AbsoluteSize.Y / uiScale.Scale;
		const fit = sheetFit(area.X, area.Y, width, math.max(1, height));
		// AutomaticSize is rounded in screen pixels. Ignore subpixel jitter.
		if (math.abs(fit.scale - uiScale.Scale) > 0.003) uiScale.Scale = fit.scale;
		const contentHeight = math.ceil(height * uiScale.Scale) + 2 * inset;
		viewport.Size = UDim2.fromOffset(math.ceil(width * uiScale.Scale) + 2 * inset,
			fit.scroll ? fit.maxHeight : contentHeight);
		viewport.CanvasSize = UDim2.fromOffset(0, contentHeight);
		viewport.ClipsDescendants = fit.scroll;
		viewport.ScrollingEnabled = fit.scroll;
		if (!fit.scroll) viewport.CanvasPosition = Vector2.zero;
	};
	const resized = screen.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute);
	const measured = root.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute);
	const visibility = root.GetPropertyChangedSignal("Visible").Connect(() => {
		viewport.Visible = root.Visible;
		if (root.Visible) {
			viewport.CanvasPosition = Vector2.zero;
			recompute();
		}
	});
	const detach = () => {
		resized.Disconnect();
		measured.Disconnect();
		visibility.Disconnect();
	};
	root.Destroying.Connect(() => {
		detach();
		if (viewport.Parent !== undefined) viewport.Destroy();
	});
	recompute();
	return detach;
}
