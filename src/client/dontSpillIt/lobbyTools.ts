import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import { attachPressFeedback } from "shared/ui/press";
import { RAIL_FONT, SPACING, TYPOGRAPHY } from "shared/ui/scale";
import { applyElevation } from "shared/ui/shadow";

// Placeholder. Keep the utility buttons separate from the single tournament
// action. On a narrow screen the row sits under the ticket, clear of jump.
const TOOL_SIZE = UDim2.fromOffset(92, 78);
const ICON_SIZE = 38;
const tools = [
	{ id: "Cosmetics", label: "LOCKER", tint: Theme.VIOLET },
	{ id: "Tasks", label: "TASKS", tint: Theme.GOLD },
	{ id: "Settings", label: "SETTINGS", tint: Theme.CYAN },
];

export function buildLobbyTools(parent: Frame, activate: (id: string) => void) {
	const root = new Instance("Frame");
	root.Name = "LobbyTools";
	root.BackgroundTransparency = 1;
	root.ZIndex = 17;
	root.Visible = false;
	root.Parent = parent;
	const fit = new Instance("UIScale");
	fit.Parent = root;
	const layout = new Instance("UIListLayout");
	layout.Padding = new UDim(0, SPACING.md);
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	layout.VerticalAlignment = Enum.VerticalAlignment.Center;
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.Parent = root;
	let taskCount: TextLabel | undefined;
	let lastTool: TextButton | undefined;

	for (const tool of tools) {
		const button = new Instance("TextButton");
		button.Name = `Nav_${tool.id}`;
		button.Size = TOOL_SIZE;
		button.AutoButtonColor = false;
		button.Text = "";
		button.ZIndex = root.ZIndex + 1;
		button.Parent = root;
		Theme.AddCorner(button, SPACING.lg);
		Theme.AddStroke(button, 3, Theme.DARK_OUTLINE);
		Theme.AddGradient(button, Theme.CARD, Theme.PANEL);
		applyElevation(button, "control", Theme.DARK_OUTLINE);
		Theme.AddGloss(button);
		Theme.BuildIcon(button, tool.id, ICON_SIZE, new UDim2(0.5, -ICON_SIZE / 2, 0, SPACING.sm), button.ZIndex + 2);
		Theme.MakeText(
			button,
			tool.label,
			new UDim2(1, 0, 0, 20),
			new UDim2(0, 0, 1, -26),
			RAIL_FONT,
			TYPOGRAPHY.body2.size,
			tool.tint,
		);
		if (tool.id === "Tasks") {
			taskCount = Theme.MakeText(
				button,
				"",
				UDim2.fromOffset(24, 24),
				new UDim2(1, -21, 0, -5),
				RAIL_FONT,
				TYPOGRAPHY.caption.size,
				Theme.TROUGH,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				button.ZIndex + 5,
			);
			taskCount.Name = "Remaining";
			taskCount.BackgroundColor3 = Theme.GOLD;
			taskCount.BackgroundTransparency = 0;
			taskCount.Visible = false;
			Theme.AddCorner(taskCount, SPACING.md);
			Theme.AddStroke(taskCount, 2, Theme.DARK_OUTLINE);
		}
		attachPressFeedback(button);
		button.Activated.Connect(() => {
			if (!root.Visible) return;
			lastTool = button;
			activate(tool.id);
		});
	}
	return {
		root,
		taskCount,
		lastTool: () => lastTool,
		resize(portrait: boolean, topInset: number, scale: number) {
			fit.Scale = math.max(1, 44 / (TOOL_SIZE.Y.Offset * scale));
			root.AnchorPoint = portrait ? new Vector2(0.5, 0) : new Vector2(1, 0.5);
			root.Size = portrait ? UDim2.fromOffset(310, 82) : UDim2.fromOffset(96, 264);
			root.Position = portrait ? new UDim2(0.5, 0, 0, topInset) : new UDim2(1, -SPACING.lg, 0.5, 0);
			layout.FillDirection = portrait ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical;
		},
	};
}
