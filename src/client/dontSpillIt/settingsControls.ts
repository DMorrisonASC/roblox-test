import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, RAIL_FONT, SPACING, TYPOGRAPHY } from "shared/ui/scale";
import type { UIControllerCallbacks } from "client/dontSpillIt/uiController";

// Placeholder. Stable buttons keep focus while the server confirms a hand
// change. The audio switch is a local preference, with instant feedback.
export function buildPreferences(
	parent: ScrollingFrame,
	callbacks: UIControllerCallbacks,
	muted: boolean,
	onMute: (value: boolean) => void,
) {
	const row = (title: string, order: number, height: number) => {
		const frame = new Instance("Frame");
		frame.Name = title;
		frame.Size = new UDim2(1, -SPACING.sm, 0, height);
		frame.LayoutOrder = order;
		frame.BackgroundColor3 = Theme.CARD;
		frame.Parent = parent;
		Theme.AddCorner(frame, SPACING.md);
		const flow = new Instance("UIListLayout");
		flow.Padding = new UDim(0, SPACING.sm);
		flow.HorizontalAlignment = Enum.HorizontalAlignment.Center;
		flow.VerticalAlignment = Enum.VerticalAlignment.Center;
		flow.SortOrder = Enum.SortOrder.LayoutOrder;
		flow.Parent = frame;
		return frame;
	};
	const control = (host: Frame, name: string, order: number) => {
		const button = new Instance("TextButton");
		button.Name = name;
		button.Text = name;
		button.Font = RAIL_FONT;
		button.TextSize = TYPOGRAPHY.subtitle1.size;
		button.LayoutOrder = order;
		button.AutoButtonColor = false;
		button.Parent = host;
		Theme.AddCorner(button, SPACING.md);
		Theme.AddStroke(button, 2, Theme.DARK_OUTLINE);
		Theme.AddGloss(button);
		attachPressFeedback(button);
		return button;
	};
	const hand = row("Hand", 1, 102);
	Theme.MakeText(hand, "Carrying hand", new UDim2(1, 0, 0, 22), UDim2.fromScale(0, 0), RAIL_FONT, TYPOGRAPHY.h6.size);
	const choices = new Instance("Frame");
	choices.BackgroundTransparency = 1;
	choices.LayoutOrder = 1;
	choices.Size = new UDim2(1, -SPACING.xl, 0, 54);
	choices.Parent = hand;
	const pair = new Instance("UIListLayout");
	pair.FillDirection = Enum.FillDirection.Horizontal;
	pair.Padding = new UDim(0, SPACING.md);
	pair.SortOrder = Enum.SortOrder.LayoutOrder;
	pair.Parent = choices;
	const sides = new Array<TextButton>();
	for (const side of ["Left", "Right"]) {
		const button = control(choices, side, sides.size());
		button.Size = new UDim2(0.5, -SPACING.md / 2, 1, 0);
		button.Activated.Connect(() => callbacks.OnSelectHand?.(side));
		sides.push(button);
	}
	const sound = row("Sound", 2, 78);
	const toggle = control(sound, "SoundEffects", 1);
	toggle.Size = new UDim2(1, -SPACING.xl, 0, 54);
	const paintSound = () => {
		toggle.Text = muted ? "Sound effects off" : "Sound effects on";
		toggle.BackgroundColor3 = muted ? Theme.TROUGH : Theme.GREEN;
		toggle.TextColor3 = muted ? Theme.TEXT_SECONDARY : Theme.DARK_OUTLINE;
	};
	paintSound();
	toggle.Activated.Connect(() => {
		muted = !muted;
		onMute(muted);
		paintSound();
	});
	const help = row("Controls", 3, 84);
	const hint = Theme.MakeText(
		help,
		"",
		new UDim2(1, -SPACING.xl, 1, -SPACING.lg),
		UDim2.fromScale(0, 0),
		FONT,
		TYPOGRAPHY.body2.size,
		Theme.TEXT_SECONDARY,
	);
	hint.TextWrapped = true;
	return (side: string, input: Enum.PreferredInput) => {
		for (const button of sides) {
			const selected = side === button.Name;
			button.BackgroundColor3 = selected ? Theme.GOLD : Theme.TROUGH;
			button.TextColor3 = selected ? Theme.DARK_OUTLINE : Theme.TEXT_SECONDARY;
			button.Text = selected ? "✓ " + button.Name : button.Name;
		}
		hint.Text =
			input === Enum.PreferredInput.Gamepad
				? "X to slap   •   Hold LT to steady\nSelect a hand below your soup meter."
				: input === Enum.PreferredInput.Touch
					? "Tap Slap to strike. Hold Steady to balance.\nUse Left or Right to switch hands."
					: "H to switch hands   •   F to slap\nHold Shift to steady your bowl.";
	};
}
