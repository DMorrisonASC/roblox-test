import { FONT } from "shared/ui/scale";
import { applyElevation, ELEVATION_LEVELS } from "shared/ui/shadow";
import { outlineText } from "shared/ui/text";
import { chunkyDarkTheme } from "shared/ui/theme";

// Controls inside a panel use a smaller version of the chunky depth arithmetic
// than rail cards: the face is inset by the same depth as the native UIShadow
// offset, so the shadow stays within the control's own layout cell. Deriving
// the inset from the elevation table keeps the face and the UIShadow offset
// in step when the table is retuned. Half of each centred stroke
// still eats into the visible strip. Without that allowance the outline
// would swallow the shadow and make the control read flat.

const CHUNKY_THEME = chunkyDarkTheme();
export const CHUNKY_CONTROL_DEPTH = ELEVATION_LEVELS.control.offset.X.Offset;
export const CHUNKY_CONTROL_STROKE = 2;
export const CHUNKY_CONTROL_CORNER = 12;
export const CHUNKY_CONTROL_OUTLINE = CHUNKY_THEME.colors.outline;
export const CHUNKY_FACE_NAME = "Face";

export interface ChunkyLabelOptions {
	readonly text: string;
	readonly textSize: number;
	readonly color: Color3;
	readonly font?: Enum.Font;
	readonly zIndex: number;
	readonly outline?: boolean;
}

export interface ChunkyChromeOptions {
	readonly color: Color3;
	/** The face-derived darker hue for the control's same-hue shadow. */
	readonly shadowColor: Color3;
	readonly zIndex: number;
	readonly stroke?: number;
	readonly corner?: number;
	readonly label?: ChunkyLabelOptions;
}

export interface ChunkyChrome {
	readonly button: TextButton;
	/** The native UIShadow child; exposed so color/raised state can be updated. */
	readonly shadow: UIShadow;
	readonly face: Frame;
	readonly label?: TextLabel;
	readonly setRaised: (raised: boolean) => void;
}

// The button is a transparent hit area and the face is inset on its
// bottom/right. A native UIShadow child of the face, offset by the same depth,
// supplies the one-sided shadow strip without a separate plate Frame. The
// face grows to fill the cell when pressed and the shadow is disabled; it
// must grow rather than slide so no L-shaped strip is left behind.
export function applyChunkyChrome(button: TextButton, options: ChunkyChromeOptions): ChunkyChrome {
	const depth = CHUNKY_CONTROL_DEPTH;
	const stroke = options.stroke ?? CHUNKY_CONTROL_STROKE;
	const corner = options.corner ?? CHUNKY_CONTROL_CORNER;
	const z = options.zIndex;

	button.BackgroundTransparency = 1;
	button.BorderSizePixel = 0;
	button.AutoButtonColor = false;
	button.Text = "";

	const face = new Instance("Frame");
	face.Name = CHUNKY_FACE_NAME;
	face.Position = UDim2.fromScale(0, 0);
	face.Size = new UDim2(1, -depth, 1, -depth);
	face.BackgroundColor3 = options.color;
	face.BorderSizePixel = 0;
	face.ZIndex = z + 1;
	face.Parent = button;

	const faceCorner = new Instance("UICorner");
	faceCorner.CornerRadius = new UDim(0, corner);
	faceCorner.Parent = face;

	const faceStroke = new Instance("UIStroke");
	faceStroke.Color = CHUNKY_CONTROL_OUTLINE;
	faceStroke.Thickness = math.min(CHUNKY_CONTROL_DEPTH, stroke);
	faceStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	faceStroke.Parent = face;

	// A faint top sheen gives every pressable face the same arcade-cabinet
	// polish as the rail cards and sheet itself. It is a non-interactive child
	// of the face so it follows colour changes, presses, and corner radius
	// automatically instead of being a sibling plate that can drift out of
	// alignment.
	const highlight = new Instance("Frame");
	highlight.Name = "Highlight";
	highlight.Position = new UDim2(0.07, 0, 0.065, 0);
	highlight.Size = new UDim2(0.86, 0, 0.06, 0);
	highlight.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
	highlight.BackgroundTransparency = 0.9;
	highlight.BorderSizePixel = 0;
	highlight.ZIndex = face.ZIndex + 1;
	highlight.Parent = face;
	const highlightCorner = new Instance("UICorner");
	highlightCorner.CornerRadius = new UDim(0, math.max(2, corner - 4));
	highlightCorner.Parent = highlight;

	// The shadow is attached to the face so it moves, resizes and follows the
	// face corner with it. The caller still supplies the same-hue color the
	// chunky controls used for their old plates; neutral black is the sheet's
	// default in the elevation table, not the card identity.
	const shadow = applyElevation(face, "control", options.shadowColor);

	let label: TextLabel | undefined;
	const labelOptions = options.label;
	if (labelOptions !== undefined) {
		const created = new Instance("TextLabel");
		created.Name = "Text";
		created.Position = UDim2.fromScale(0, 0);
		created.Size = UDim2.fromScale(1, 1);
		created.BackgroundTransparency = 1;
		created.BorderSizePixel = 0;
		created.Font = labelOptions.font ?? FONT;
		created.TextSize = labelOptions.textSize;
		created.TextColor3 = labelOptions.color;
		created.TextXAlignment = Enum.TextXAlignment.Center;
		created.TextYAlignment = Enum.TextYAlignment.Center;
		created.TextTruncate = Enum.TextTruncate.AtEnd;
		created.Text = labelOptions.text;
		created.ZIndex = labelOptions.zIndex;
		created.Parent = face;

		if (labelOptions.outline !== false) {
			outlineText(created);
		}

		label = created;
	}

	const setRaised = (raised: boolean) => {
		face.Position = UDim2.fromScale(0, 0);
		face.Size = raised ? new UDim2(1, -depth, 1, -depth) : UDim2.fromScale(1, 1);
		shadow.Enabled = raised;
	};

	return { button, shadow, face, label, setRaised };
}

// A rarity ring must live on its own transparent frame: a GuiObject honours
// exactly one UIStroke, so a second stroke on the face silently replaces the
// chunky outline instead of stacking with it.
export function addChunkyRing(face: Frame, color: Color3, thickness: number): Frame {
	const ring = new Instance("Frame");
	ring.Name = "Ring";
	ring.Position = UDim2.fromScale(0, 0);
	ring.Size = UDim2.fromScale(1, 1);
	ring.BackgroundTransparency = 1;
	ring.BorderSizePixel = 0;
	ring.ZIndex = face.ZIndex + 1;
	ring.Parent = face;

	const faceCorner = face.FindFirstChildOfClass("UICorner");
	if (faceCorner !== undefined) {
		const ringCorner = new Instance("UICorner");
		ringCorner.CornerRadius = faceCorner.CornerRadius;
		ringCorner.Parent = ring;
	}

	const stroke = new Instance("UIStroke");
	stroke.Color = color;
	stroke.Thickness = thickness;
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	stroke.Parent = ring;
	return ring;
}

// Disabled controls dim the face and its labels to 0.45. Dimming the
// button's own TextTransparency after the chrome moved the caption onto a
// child label would do nothing at all.
export function dimChunkyChrome(button: TextButton, dimmed: boolean): void {
	const face = button.FindFirstChild(CHUNKY_FACE_NAME);
	if (face === undefined || !face.IsA("Frame")) {
		return;
	}

	const wash = dimmed ? 0.45 : 0;
	face.BackgroundTransparency = wash;
	for (const descendant of face.GetDescendants()) {
		if (descendant.IsA("TextLabel") || descendant.IsA("TextButton")) {
			descendant.TextTransparency = wash;
		}
	}
}

// Same-hue shadow tint: the face colour at 45% brightness. A neutral black
// control shadow reads as a second material, and a hand-picked shadow can
// drift out of hue when the face is retuned.
export function shadowOf(face: Color3): Color3 {
	return Color3.fromRGB(
		math.floor(face.R * 255 * 0.45),
		math.floor(face.G * 255 * 0.45),
		math.floor(face.B * 255 * 0.45),
	);
}
