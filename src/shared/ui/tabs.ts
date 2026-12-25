import { SHEET_ACTION } from "shared/ui/layoutMetrics";
import { applyChunkyChrome, ChunkyChrome, shadowOf } from "shared/ui/chunky-chrome";
import { attachPressFeedback } from "shared/ui/press";
import { PANEL_TYPE, RAIL_FONT, SPACING } from "shared/ui/scale";
import { Theme } from "shared/ui/theme";

// Placeholder. Tab strip height. Fixed so the content band below never moves
// when a tab label's length changes.
export const TAB_STRIP_HEIGHT = SHEET_ACTION + SPACING.sm;

const TAB_CORNER_RADIUS = 8;
const TAB_SIDE_PADDING = SPACING.md;
const TAB_Z_INDEX = 7;

export interface TabStripOptions {
	readonly theme: Theme;
	readonly parent: Instance;
	readonly tabs: Array<string>;
	readonly selected: string;
	readonly onSelect: (tab: string) => void;
}

export function TabStrip(options: TabStripOptions): Frame {
	const { theme, parent, tabs, selected, onSelect } = options;

	const frame = new Instance("Frame");
	frame.Name = "Tabs";
	frame.Size = new UDim2(1, 0, 0, TAB_STRIP_HEIGHT);
	frame.BackgroundTransparency = 1;
	frame.BorderSizePixel = 0;
	frame.LayoutOrder = 2;
	frame.ZIndex = TAB_Z_INDEX;
	frame.Parent = parent;

	const padding = new Instance("UIPadding");
	padding.PaddingLeft = new UDim(0, SPACING.md);
	padding.PaddingRight = new UDim(0, SPACING.md);
	padding.PaddingBottom = new UDim(0, SPACING.sm);
	padding.Parent = frame;

	const row = new Instance("Frame");
	row.Name = "Row";
	row.AnchorPoint = new Vector2(0.5, 0);
	row.Position = UDim2.fromScale(0.5, 0);
	row.Size = new UDim2(0, 0, 1, 0);
	row.AutomaticSize = Enum.AutomaticSize.X;
	row.BackgroundTransparency = 1;
	row.BorderSizePixel = 0;
	row.ZIndex = TAB_Z_INDEX;
	row.Parent = frame;

	const rowLayout = new Instance("UIListLayout");
	rowLayout.FillDirection = Enum.FillDirection.Horizontal;
	rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	rowLayout.Padding = new UDim(0, SPACING.xs);
	rowLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
	rowLayout.Parent = row;

	const chromes = new Map<string, ChunkyChrome>();
	const buttons = new Map<string, TextButton>();
	let current = selected;

	const restyle = () => {
		for (const [name, button] of buttons) {
			const isSelected = name === current;
			const chrome = chromes.get(name);
			if (chrome === undefined) {
				continue;
			}
			const fill = isSelected ? theme.colors.accent : theme.paint.trough.color;
			chrome.face.BackgroundColor3 = fill;
			chrome.shadow.Color = shadowOf(fill);
			if (chrome.label !== undefined) {
				chrome.label.TextColor3 = isSelected ? theme.colors.onAccent : theme.colors.textSecondary;
			}
			// Selection is depth, not a second palette: the chosen tab is drawn
			// pressed while the other sits proud of its shadow.
			chrome.setRaised(!isSelected);
			button.ZIndex = TAB_Z_INDEX;
		}
	};

	let order = 1;
	for (const name of tabs) {
		const button = new Instance("TextButton");
		button.Name = `${name}Tab`;
		button.Size = new UDim2(0, 0, 1, 0);
		button.AutomaticSize = Enum.AutomaticSize.X;
		button.BorderSizePixel = 0;
		button.AutoButtonColor = false;
		button.Text = "";
		button.LayoutOrder = order;
		button.ZIndex = TAB_Z_INDEX;
		button.Parent = row;
		order++;

		const buttonPadding = new Instance("UIPadding");
		buttonPadding.PaddingLeft = new UDim(0, TAB_SIDE_PADDING);
		buttonPadding.PaddingRight = new UDim(0, TAB_SIDE_PADDING);
		buttonPadding.Parent = button;

		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(0, TAB_CORNER_RADIUS);
		corner.Parent = button;

		const chrome = applyChunkyChrome(button, {
			color: name === current ? theme.colors.accent : theme.paint.trough.color,
			shadowColor: shadowOf(theme.paint.trough.color),
			zIndex: TAB_Z_INDEX,
			corner: TAB_CORNER_RADIUS,
			label: {
				text: name,
				textSize: PANEL_TYPE.body2.size,
				color: name === current ? theme.colors.onAccent : theme.colors.textSecondary,
				font: RAIL_FONT,
				zIndex: TAB_Z_INDEX + 2,
				outline: true,
			},
		});
		chromes.set(name, chrome);

		attachPressFeedback(button);
		button.Activated.Connect(() => {
			if (current === name) {
				return;
			}
			current = name;
			restyle();
			onSelect(name);
		});
		buttons.set(name, button);
	}

	restyle();
	return frame;
}
