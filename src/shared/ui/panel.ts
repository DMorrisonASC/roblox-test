import { attachPressFeedback } from "shared/ui/press";
import { FONT, PANEL_TYPE, RAIL_FONT, SPACING } from "shared/ui/scale";
import { applyElevation } from "shared/ui/shadow";
import { outlineText } from "shared/ui/text";
import { Theme } from "shared/ui/theme";

// Placeholder. Inventory band heights. The fixed inventory sheet is exactly
// 44 + 36 + 380 + 34 = 494 px, matching the shipped composition; the store
// has its own 50 px header because that header carries the coin pill.
export const PANEL_HEADER_HEIGHT = 44;
export const PANEL_FOOTER_HEIGHT = 34;

const PANEL_SIDE_PADDING = SPACING.md;
const CLOSE_BUTTON_SIZE = 30;

export interface PanelHeaderOptions {
	readonly theme: Theme;
	readonly parent: Instance;
	readonly title: string;
	readonly onClose: () => void;
	readonly zIndex?: number;
}

export function PanelHeader(options: PanelHeaderOptions): Frame {
	const { theme, parent, title } = options;
	const scale = PANEL_TYPE;
	const z = options.zIndex ?? 7;

	const band = new Instance("Frame");
	band.Name = "Header";
	band.Size = new UDim2(1, 0, 0, PANEL_HEADER_HEIGHT);
	band.BackgroundTransparency = 1;
	band.BorderSizePixel = 0;
	band.ZIndex = z;
	band.LayoutOrder = 1;
	band.Parent = parent;

	const padding = new Instance("UIPadding");
	padding.PaddingLeft = new UDim(0, PANEL_SIDE_PADDING);
	padding.PaddingRight = new UDim(0, PANEL_SIDE_PADDING);
	padding.Parent = band;

	const heading = new Instance("TextLabel");
	heading.Name = "Title";
	heading.Size = new UDim2(1, -(CLOSE_BUTTON_SIZE + SPACING.sm), 1, 0);
	heading.BackgroundTransparency = 1;
	heading.BorderSizePixel = 0;
	heading.Font = RAIL_FONT;
	heading.TextSize = scale.h6.size;
	heading.TextColor3 = theme.colors.textPrimary;
	heading.TextXAlignment = Enum.TextXAlignment.Left;
	heading.TextYAlignment = Enum.TextYAlignment.Center;
	heading.Text = title;
	heading.ZIndex = z + 3;
	heading.Parent = band;
	outlineText(heading);

	const close = new Instance("TextButton");
	close.Name = "Close";
	close.AnchorPoint = new Vector2(1, 0.5);
	close.Position = UDim2.fromScale(1, 0.5);
	close.Size = UDim2.fromOffset(CLOSE_BUTTON_SIZE, CLOSE_BUTTON_SIZE);
	close.BackgroundColor3 = theme.paint.trough.color;
	close.BackgroundTransparency = theme.paint.trough.transparency;
	close.BorderSizePixel = 0;
	close.AutoButtonColor = false;
	close.Font = FONT;
	close.TextSize = scale.h6.size;
	close.TextColor3 = theme.colors.textPrimary;
	close.Text = "X";
	close.ZIndex = z + 3;
	close.Parent = band;

	const closeCorner = new Instance("UICorner");
	closeCorner.CornerRadius = new UDim(1, 0);
	closeCorner.Parent = close;
	const closeStroke = new Instance("UIStroke");
	closeStroke.Color = theme.colors.outline;
	closeStroke.Thickness = 3;
	closeStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	closeStroke.Parent = close;
	outlineText(close);
	// The header close is a pill rather than a chunky face, so it does not go
	// through applyChunkyChrome; it still calls the shared elevation helper
	// directly so every interactive button in the sheet has native depth and
	// no local UIShadow creation leaks into the header builder.
	applyElevation(close, "control");
	attachPressFeedback(close);
	close.Activated.Connect(options.onClose);

	return band;
}

export interface PanelFooterOptions {
	readonly theme: Theme;
	readonly parent: Instance;
	readonly text: string;
	readonly zIndex?: number;
	readonly layoutOrder?: number;
}

export function PanelFooter(options: PanelFooterOptions): TextLabel {
	const { theme, parent, text } = options;
	const z = options.zIndex ?? 7;

	const label = new Instance("TextLabel");
	label.Name = "Footer";
	label.Size = new UDim2(1, 0, 0, PANEL_FOOTER_HEIGHT);
	label.BackgroundTransparency = 1;
	label.BorderSizePixel = 0;
	label.Font = FONT;
	label.TextSize = PANEL_TYPE.caption.size;
	label.TextColor3 = theme.colors.textSecondary;
	label.TextXAlignment = Enum.TextXAlignment.Left;
	label.TextYAlignment = Enum.TextYAlignment.Center;
	label.Text = text;
	label.ZIndex = z + 3;
	label.LayoutOrder = options.layoutOrder ?? 9;
	label.Parent = parent;
	outlineText(label);

	const padding = new Instance("UIPadding");
	padding.PaddingLeft = new UDim(0, PANEL_SIDE_PADDING);
	padding.PaddingRight = new UDim(0, PANEL_SIDE_PADDING);
	padding.Parent = label;

	return label;
}
