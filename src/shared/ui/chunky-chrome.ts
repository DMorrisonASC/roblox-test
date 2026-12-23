import { FONT } from "shared/ui/scale";
import { outlineText } from "shared/ui/text";

// Controls inside a panel use a smaller version of the offset-plate
// arithmetic than rail cards: depth 6 against a 3 px stroke leaves a visible
// 4.5 px shadow strip (6 - 3/2). Below D = 2X the outline eats the shadow and
// the control reads flat, which is the failure this constant pair prevents.

export const CHUNKY_CONTROL_DEPTH = 6;
export const CHUNKY_CONTROL_STROKE = 3;
export const CHUNKY_CONTROL_CORNER = 8;
export const CHUNKY_CONTROL_OUTLINE = Color3.fromRGB(20, 20, 20);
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
	readonly shadowColor: Color3;
	readonly zIndex: number;
	readonly depth?: number;
	readonly stroke?: number;
	readonly corner?: number;
	readonly label?: ChunkyLabelOptions;
}

export interface ChunkyChrome {
	readonly button: TextButton;
	readonly shadow: Frame;
	readonly face: Frame;
	readonly label?: TextLabel;
	readonly setRaised: (raised: boolean) => void;
}

// Inverts a button's stack: the button becomes a transparent hit area, a
// darker plate fills the cell, and the face is inset on its bottom/right so
// the plate shows as a one-sided shadow strip. The face grows to fill the
// cell when pressed; it must grow rather than slide so no L-shaped shadow is
// left behind.
export function applyChunkyChrome(button: TextButton, options: ChunkyChromeOptions): ChunkyChrome {
	const depth = options.depth ?? CHUNKY_CONTROL_DEPTH;
	const stroke = options.stroke ?? CHUNKY_CONTROL_STROKE;
	const corner = options.corner ?? CHUNKY_CONTROL_CORNER;
	const z = options.zIndex;

	button.BackgroundTransparency = 1;
	button.BorderSizePixel = 0;
	button.AutoButtonColor = false;
	button.Text = "";

	const shadow = new Instance("Frame");
	shadow.Name = "Chunk";
	shadow.Position = UDim2.fromScale(0, 0);
	shadow.Size = UDim2.fromScale(1, 1);
	shadow.BackgroundColor3 = options.shadowColor;
	shadow.BorderSizePixel = 0;
	shadow.ZIndex = z;
	shadow.Parent = button;

	const shadowCorner = new Instance("UICorner");
	shadowCorner.CornerRadius = new UDim(0, corner);
	shadowCorner.Parent = shadow;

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
	faceStroke.Thickness = stroke;
	faceStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	faceStroke.Parent = face;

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

// Shadow plates are the face colour at 45% brightness in the same hue. A
// neutral black shadow reads as a second material, and a hand-picked shadow
// can drift out of hue when the face is retuned.
export function shadowOf(face: Color3): Color3 {
	return Color3.fromRGB(
		math.floor(face.R * 255 * 0.45),
		math.floor(face.G * 255 * 0.45),
		math.floor(face.B * 255 * 0.45),
	);
}
