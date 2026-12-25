// Every chunky label carries its own black glyph outline. One helper is
// called at each creation site so "all labels are outlined" is checkable by
// searching for one name instead of remembering a property per builder.

export const TEXT_OUTLINE_THICKNESS = 2;
export const TITLE_OUTLINE_THICKNESS = 3;

const TEXT_OUTLINE_COLOR = Color3.fromRGB(0, 0, 0);

// Placeholder. Text labels use the default Contextual ApplyStrokeMode, which
// strokes the glyphs (the sticker look). Setting Border here would draw a
// rectangle around the label instead; plate strokes name Border explicitly.
export function outlineText(text: TextLabel | TextButton, thickness = TEXT_OUTLINE_THICKNESS): UIStroke {
	const stroke = new Instance("UIStroke");
	stroke.Color = TEXT_OUTLINE_COLOR;
	// Keep the stroke object for callers that change selection state, but
	// avoid filling the counters of small letters with a second dark outline.
	stroke.Thickness = math.min(thickness, 1);
	stroke.Transparency = 0.74;
	stroke.Parent = text;
	return stroke;
}

export function addTextSizeConstraint(
	text: TextLabel | TextButton,
	minSize: number,
	maxSize: number,
): UITextSizeConstraint {
	const constraint = new Instance("UITextSizeConstraint");
	constraint.MinTextSize = minSize;
	constraint.MaxTextSize = maxSize;
	constraint.Parent = text;
	return constraint;
}

// A small label factory that cannot forget the outline or the transparent
// background. Callers can still set AutomaticSize/TextWrapped afterwards when
// the text needs to grow.
export interface LabelOptions {
	readonly name?: string;
	readonly text: string;
	readonly size: UDim2;
	readonly font?: Enum.Font;
	readonly textSize: number;
	readonly color: Color3;
	readonly xAlignment?: Enum.TextXAlignment;
	readonly yAlignment?: Enum.TextYAlignment;
	readonly wrap?: boolean;
	readonly truncate?: boolean;
	readonly layoutOrder?: number;
	readonly zIndex?: number;
	readonly parent: Instance;
}

export function createLabel(options: LabelOptions): TextLabel {
	const label = new Instance("TextLabel");
	label.Name = options.name ?? "Text";
	label.Size = options.size;
	label.BackgroundTransparency = 1;
	label.BorderSizePixel = 0;
	label.Font = options.font ?? Enum.Font.GothamMedium;
	label.TextSize = options.textSize;
	label.TextColor3 = options.color;
	label.TextXAlignment = options.xAlignment ?? Enum.TextXAlignment.Left;
	label.TextYAlignment = options.yAlignment ?? Enum.TextYAlignment.Center;
	label.TextWrapped = options.wrap === true;
	label.TextTruncate = options.truncate === true ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None;
	label.Text = options.text;
	if (options.layoutOrder !== undefined) {
		label.LayoutOrder = options.layoutOrder;
	}
	if (options.zIndex !== undefined) {
		label.ZIndex = options.zIndex;
	}
	outlineText(label);
	label.Parent = options.parent;
	return label;
}
