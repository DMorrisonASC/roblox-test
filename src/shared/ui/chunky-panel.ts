import { applyElevation } from "shared/ui/shadow";
import { chunkyDarkTheme } from "shared/ui/theme";

// Placeholder. Panel geometry. A panel is a surface, not a control: one face,
// one ink border, one corner radius, and a native UIShadow child attached
// by the shared elevation helper. There is still no sibling shadow plate: an
// offset plate inside an auto-sized container makes the container measure the
// overhang and leaves a sliver, while a UIShadow moves and resizes with the
// surface, follows its corner, and does not participate in layout.
const CHUNKY_THEME = chunkyDarkTheme();
export const CHUNKY_PANEL_STROKE = 3;
export const CHUNKY_PANEL_CORNER = 20;
export const CHUNKY_PANEL_FACE = CHUNKY_THEME.paint.panel.color;
const CHUNKY_PANEL_OUTLINE = CHUNKY_THEME.colors.outline;

export interface ChunkyPanelOptions {
	readonly name: string;
	readonly parent: Instance;
	readonly size: UDim2;
	readonly color?: Color3;
	readonly autoHeight?: boolean;
	readonly cornerRadius?: number;
	readonly clipsDescendants?: boolean;
	readonly zIndex?: number;
}

export interface ChunkyPanel {
	readonly frame: Frame;
	readonly surface: Frame;
}

export function buildChunkyPanel(options: ChunkyPanelOptions): ChunkyPanel {
	const radius = options.cornerRadius ?? CHUNKY_PANEL_CORNER;
	const z = options.zIndex ?? 1;

	const frame = new Instance("Frame");
	frame.Name = options.name;
	frame.AnchorPoint = new Vector2(0.5, 0.5);
	frame.Position = UDim2.fromScale(0.5, 0.5);
	frame.Size = options.size;
	frame.BackgroundTransparency = 1;
	frame.BorderSizePixel = 0;
	if (options.autoHeight === true) {
		frame.AutomaticSize = Enum.AutomaticSize.Y;
	}
	frame.Parent = options.parent;

	// The wrapper stays transparent; its UICorner exists only so the native
	// shadow attached below follows the sheet's rounded silhouette. The
	// surface keeps its own corner for the face, border and optional content
	// clipping. Keeping elevation on the wrapper also means a clipped surface
	// (the Inventory sheet) cannot cut its own sheet shadow.
	const frameCorner = new Instance("UICorner");
	frameCorner.CornerRadius = new UDim(0, radius);
	frameCorner.Parent = frame;

	const surface = new Instance("Frame");
	surface.Name = "Surface";
	surface.Position = UDim2.fromScale(0, 0);
	if (options.autoHeight === true) {
		// The face reports its own content height; a scale-1 face inside an
		// AutomaticSize.Y container is the circular measurement that clips
		// the bottom band.
		surface.Size = new UDim2(1, 0, 0, 0);
		surface.AutomaticSize = Enum.AutomaticSize.Y;
	} else {
		surface.Size = UDim2.fromScale(1, 1);
	}
	surface.BackgroundColor3 = options.color ?? CHUNKY_PANEL_FACE;
	surface.BackgroundTransparency = 0;
	surface.BorderSizePixel = 0;
	surface.Active = true;
	surface.ClipsDescendants = options.clipsDescendants === true;
	surface.ZIndex = z;
	surface.Parent = frame;

	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, radius);
	corner.Parent = surface;

	// A restrained top-to-bottom sheen gives the flat charcoal sheet a
	// machined, arcade-cabinet finish without turning it into a glossy bubble.
	// UIGradient multiplies BackgroundColor3, so callers that pass a custom
	// panel colour still keep that hue; the bottom cools to a slightly deeper slate.
	const sheen = new Instance("UIGradient");
	sheen.Color = new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(226, 234, 255));
	sheen.Rotation = 90;
	sheen.Parent = surface;

	const stroke = new Instance("UIStroke");
	stroke.Color = CHUNKY_PANEL_OUTLINE;
	stroke.Thickness = CHUNKY_PANEL_STROKE;
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	stroke.Parent = surface;

	// Attach elevation to the positioned wrapper rather than the surface: the
	// modifier rides the panel's Size (including auto-height resolution) and is
	// outside any surface clipping. There is still no separate backdrop Frame.
	applyElevation(frame, "overlay");

	return { frame, surface };
}
