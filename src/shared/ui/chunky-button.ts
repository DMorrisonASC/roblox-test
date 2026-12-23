import { attachPressFeedback } from "shared/ui/press";
import { RAIL_FONT } from "shared/ui/scale";
import { addTextSizeConstraint, outlineText, TITLE_OUTLINE_THICKNESS } from "shared/ui/text";

// Placeholder. Rail card geometry. Depth 8 against a 4 px stroke leaves a
// 6 px visible shadow strip (8 - 4/2); D >= 2X is what stops the outline
// eating the shadow and making the card read flat.
export const CHUNKY_DEPTH = 8;
const CORNER_RADIUS = 8;
const BORDER_THICKNESS = 4;
const OUTLINE_COLOR = Color3.fromRGB(20, 20, 20);
const ICON_SIZE = 40;
const ICON_TOP_GAP = 8;
const TITLE_HEIGHT = 16;
const TITLE_BOTTOM_GAP = 4;
const TITLE_MIN_SIZE = 10;
const TITLE_MAX_SIZE = 14;
const ICON_MIN_SIZE = 16;
const ICON_MAX_SIZE = 26;

export interface ChunkyButtonOptions {
	readonly name: string;
	readonly size: UDim2;
	readonly title: string;
	readonly iconGlyph: string;
	readonly color: Color3;
	readonly shadowColor: Color3;
	readonly layoutOrder?: number;
	readonly zIndex?: number;
	readonly onActivated: () => void;
	readonly parent: Instance;
}

export interface ChunkyButton {
	readonly root: TextButton;
	readonly front: Frame;
	readonly back: Frame;
	readonly setRaised: (raised: boolean) => void;
}

// The rail's poster card: transparent cell, darker shadow plate, bright face
// inset on the bottom/right, thick outline, fixed icon slot, and a bottom
// title band whose TextScaled label is capped by a UITextSizeConstraint.
export function buildChunkyButton(options: ChunkyButtonOptions): ChunkyButton {
	const z = options.zIndex ?? 1;

	const root = new Instance("TextButton");
	root.Name = options.name;
	root.Size = options.size;
	root.BackgroundTransparency = 1;
	root.Text = "";
	root.BorderSizePixel = 0;
	root.AutoButtonColor = false;
	root.ZIndex = z;
	if (options.layoutOrder !== undefined) {
		root.LayoutOrder = options.layoutOrder;
	}
	root.Parent = options.parent;

	const back = new Instance("Frame");
	back.Name = "Shadow";
	back.Position = UDim2.fromScale(0, 0);
	back.Size = UDim2.fromScale(1, 1);
	back.BackgroundColor3 = options.shadowColor;
	back.BorderSizePixel = 0;
	back.ZIndex = z;
	back.Parent = root;

	const backCorner = new Instance("UICorner");
	backCorner.CornerRadius = new UDim(0, CORNER_RADIUS);
	backCorner.Parent = back;

	const front = new Instance("Frame");
	front.Name = "Face";
	front.Position = UDim2.fromScale(0, 0);
	front.BackgroundColor3 = options.color;
	front.BorderSizePixel = 0;
	front.ZIndex = z + 1;
	front.Parent = root;

	const frontCorner = new Instance("UICorner");
	frontCorner.CornerRadius = new UDim(0, CORNER_RADIUS);
	frontCorner.Parent = front;

	const frontStroke = new Instance("UIStroke");
	frontStroke.Color = OUTLINE_COLOR;
	frontStroke.Thickness = BORDER_THICKNESS;
	frontStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	frontStroke.Parent = front;

	const icon = new Instance("TextLabel");
	icon.Name = "Icon";
	icon.AnchorPoint = new Vector2(0.5, 0);
	icon.Position = new UDim2(0.5, 0, 0, ICON_TOP_GAP);
	icon.Size = UDim2.fromOffset(ICON_SIZE, ICON_SIZE);
	icon.BackgroundTransparency = 1;
	icon.BorderSizePixel = 0;
	icon.Font = RAIL_FONT;
	icon.Text = options.iconGlyph;
	icon.TextColor3 = Color3.fromRGB(255, 255, 255);
	icon.TextXAlignment = Enum.TextXAlignment.Center;
	icon.TextYAlignment = Enum.TextYAlignment.Center;
	icon.TextScaled = true;
	icon.ZIndex = z + 2;
	icon.Parent = front;
	addTextSizeConstraint(icon, ICON_MIN_SIZE, ICON_MAX_SIZE);
	outlineText(icon, TITLE_OUTLINE_THICKNESS);

	const label = new Instance("TextLabel");
	label.Name = "Title";
	label.AnchorPoint = new Vector2(0.5, 1);
	label.Position = new UDim2(0.5, 0, 1, -TITLE_BOTTOM_GAP);
	label.Size = new UDim2(1, -BORDER_THICKNESS * 2, 0, TITLE_HEIGHT);
	label.BackgroundTransparency = 1;
	label.BorderSizePixel = 0;
	label.Font = RAIL_FONT;
	label.Text = options.title;
	label.TextColor3 = Color3.fromRGB(255, 255, 255);
	label.TextXAlignment = Enum.TextXAlignment.Center;
	label.TextYAlignment = Enum.TextYAlignment.Center;
	label.TextScaled = true;
	label.ZIndex = z + 2;
	label.Parent = front;
	addTextSizeConstraint(label, TITLE_MIN_SIZE, TITLE_MAX_SIZE);
	outlineText(label, TITLE_OUTLINE_THICKNESS);

	const setRaised = (raised: boolean) => {
		front.Position = UDim2.fromScale(0, 0);
		// Pressed means the face grows flush with the shadow plate; it must
		// cover the plate, not slide over it and leave an L-shaped strip.
		front.Size = raised ? new UDim2(1, -CHUNKY_DEPTH, 1, -CHUNKY_DEPTH) : UDim2.fromScale(1, 1);
	};
	setRaised(true);

	attachPressFeedback(root);
	root.Activated.Connect(options.onActivated);

	return { root, front, back, setRaised };
}
