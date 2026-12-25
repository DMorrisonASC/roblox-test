import { TICKET_ACTION } from "shared/ui/layoutMetrics";
import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, RAIL_FONT, SPACING, TYPOGRAPHY } from "shared/ui/scale";
import { applyElevation } from "shared/ui/shadow";
import { addTextSizeConstraint } from "shared/ui/text";

// Placeholder. Keep a full-size action on small screens and let the centre
// column absorb the spare width. The status chip pulses without resizing the row.
export const TICKET_HEIGHT = 68;
const ACTION_WIDTH = 104;
const STATUS_WIDTH = 84;
const ACTION_HEIGHT = TICKET_ACTION;

export function buildTournamentTicket(parent: ScreenGui, onToggle: () => void) {
	const root = new Instance("Frame");
	root.Name = "TournamentOptInBar";
	root.AnchorPoint = new Vector2(0.5, 0);
	root.Position = new UDim2(0.5, 0, 0, SPACING.sm);
	root.BackgroundColor3 = Theme.PANEL;
	root.Visible = false;
	root.ZIndex = 16;
	root.Parent = parent;
	Theme.AddCorner(root, 19);
	Theme.AddStroke(root, 3, Theme.DARK_OUTLINE);
	applyElevation(root, "overlay");

	const fit = new Instance("UIScale");
	fit.Parent = root;
	const flow = new Instance("UIListLayout");
	flow.FillDirection = Enum.FillDirection.Horizontal;
	flow.SortOrder = Enum.SortOrder.LayoutOrder;
	flow.VerticalAlignment = Enum.VerticalAlignment.Center;
	flow.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	flow.Padding = new UDim(0, SPACING.sm);
	flow.Parent = root;

	const status = Theme.MakeText(
		root,
		"AFK",
		UDim2.fromOffset(STATUS_WIDTH, 34),
		UDim2.fromOffset(0, 0),
		RAIL_FONT,
		TYPOGRAPHY.caption.size,
		Theme.TEXT_SECONDARY,
	);
	status.Name = "StatusPill";
	status.BackgroundColor3 = Theme.TROUGH;
	status.BackgroundTransparency = 0;
	status.LayoutOrder = 1;
	Theme.AddCorner(status, 11);
	const rim = Theme.AddStroke(status, 2, Theme.BORDER);
	const pulse = new Instance("UIScale");
	pulse.Parent = status;

	const info = new Instance("Frame");
	info.Name = "Queue";
	info.BackgroundTransparency = 1;
	info.LayoutOrder = 2;
	info.Parent = root;
	const copy = new Instance("UIListLayout");
	copy.VerticalAlignment = Enum.VerticalAlignment.Center;
	copy.SortOrder = Enum.SortOrder.LayoutOrder;
	copy.Parent = info;
	const line = (name: string, order: number, size: number, color: Color3, font: Enum.Font) => {
		const label = Theme.MakeText(
			info,
			"",
			new UDim2(1, 0, 0, size + SPACING.xs),
			UDim2.fromOffset(0, 0),
			font,
			size,
			color,
		);
		label.Name = name;
		label.LayoutOrder = order;
		label.TextScaled = true;
		label.TextWrapped = false;
		addTextSizeConstraint(label, TYPOGRAPHY.overline.size, size);
		return label;
	};
	const heading = line("Phase", 1, TYPOGRAPHY.h6.size, Theme.GOLD, RAIL_FONT);
	const detail = line("Count", 2, TYPOGRAPHY.body2.size, Theme.TEXT_SECONDARY, FONT);

	const action = new Instance("TextButton");
	action.Name = "TournamentOptInBtn";
	action.LayoutOrder = 3;
	action.Size = UDim2.fromOffset(ACTION_WIDTH, ACTION_HEIGHT);
	action.AutoButtonColor = false;
	action.Text = "";
	action.Parent = root;
	Theme.AddCorner(action, 13);
	Theme.AddStroke(action, 2, Theme.DARK_OUTLINE);
	const shade = Theme.AddGradient(action, Theme.GREEN, Theme.GREEN_TOP);
	const depth = applyElevation(action, "control", Theme.GREEN_BOT);
	Theme.AddGloss(action);
	const caption = Theme.MakeText(
		action,
		"JOIN RACE",
		UDim2.fromScale(1, 1),
		UDim2.fromScale(0, 0),
		RAIL_FONT,
		TYPOGRAPHY.button.size,
		Theme.TROUGH,
	);
	attachPressFeedback(action);
	action.Activated.Connect(onToggle);

	return {
		root,
		action,
		resize(width: number, scale: number) {
			fit.Scale = scale;
			root.Size = UDim2.fromOffset(width, TICKET_HEIGHT);
			info.Size = UDim2.fromOffset(
				width - STATUS_WIDTH - ACTION_WIDTH - 2 * (SPACING.md + SPACING.sm),
				ACTION_HEIGHT,
			);
		},
		update(state: string, title: string, queue: string, button: string, queued: boolean, animate: boolean) {
			heading.Text = title;
			detail.Text = queue;
			status.Text = state;
			const accent = state === "OUT" ? Theme.ERROR : queued ? Theme.GREEN : Theme.TEXT_SECONDARY;
			status.TextColor3 = accent;
			rim.Color = queued ? accent : Theme.BORDER;
			if (caption.Text !== button) {
				caption.Text = button;
				shade.Color = queued
					? new ColorSequence(Theme.GOLD, Theme.ORANGE)
					: new ColorSequence(Theme.GREEN, Theme.GREEN_TOP);
				depth.Color = queued ? Theme.ORANGE : Theme.GREEN_BOT;
			}
			if (animate && !game.GetService("GuiService").ReducedMotionEnabled) {
				pulse.Scale = 1.09;
				game.GetService("TweenService")
					.Create(pulse, new TweenInfo(0.22, Enum.EasingStyle.Back), { Scale: 1 })
					.Play();
			}
		},
	};
}
