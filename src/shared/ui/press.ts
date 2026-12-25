// Restrained hover/press feedback for every chunky control. UIScale is a
// render transform: it does not change the layout cell, so pressing a card
// inside a grid cannot nudge its neighbours the way a Size tween would.

const HOVER_SCALE = 1.03;
const PRESS_SCALE = 0.97;
const REST_SCALE = 1;

const HOVER_TWEEN = new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
const PRESS_TWEEN = new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
const RETURN_TWEEN = new TweenInfo(0.15, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);

const guiService = game.GetService("GuiService");
const tweenService = game.GetService("TweenService");

// The caller must set AutoButtonColor = false; the engine's own pressed tint
// would be a second feedback language layered over this scale.
// Placeholder. A click sound is not attached because this checkout ships no
// sound asset for it; attaching an invented asset id would be an empty click.
export function attachPressFeedback(button: GuiButton): UIScale {
	const scale = new Instance("UIScale");
	scale.Scale = REST_SCALE;
	scale.Parent = button;

	// Touch may synthesize MouseEnter without a matching MouseLeave. Only
	// retain hover for a pointer, and keep keyboard/gamepad focus independent.
	const input = game.GetService("UserInputService");
	let hovered = false;
	let focused = false;
	let down = false;
	let target = REST_SCALE;
	const refresh = () => {
		const nextScale = down ? PRESS_SCALE : focused || hovered ? HOVER_SCALE : REST_SCALE;
		if (nextScale === target) return;
		target = nextScale;
		if (guiService.ReducedMotionEnabled) {
			scale.Scale = REST_SCALE;
			return;
		}
		const info = down ? PRESS_TWEEN : nextScale === REST_SCALE ? RETURN_TWEEN : HOVER_TWEEN;
		tweenService.Create(scale, info, { Scale: nextScale }).Play();
	};
	button.MouseEnter.Connect(() => {
		hovered = input.PreferredInput === Enum.PreferredInput.KeyboardAndMouse;
		refresh();
	});
	button.MouseLeave.Connect(() => {
		hovered = false;
		down = false;
		refresh();
	});
	button.SelectionGained.Connect(() => {
		focused = true;
		refresh();
	});
	button.SelectionLost.Connect(() => {
		focused = false;
		down = false;
		refresh();
	});
	button.MouseButton1Down.Connect(() => {
		down = true;
		refresh();
	});
	button.MouseButton1Up.Connect(() => {
		down = false;
		if (input.PreferredInput !== Enum.PreferredInput.KeyboardAndMouse) hovered = false;
		refresh();
	});
	return scale;
}

// Position is local to the centred sheet. Preserve its scale, layout and
// hit targets on a resize. Hiding is immediate so the next phase can take
// focus without waiting for an exit animation.
export function attachPanelReveal(panel: Frame, visibility: Frame = panel): void {
	const home = panel.Position;
	let motion: Tween | undefined;
	visibility.GetPropertyChangedSignal("Visible").Connect(() => {
		motion?.Cancel();
		panel.Position = home;
		if (!visibility.Visible || guiService.ReducedMotionEnabled) return;
		panel.Position = home.add(UDim2.fromOffset(0, 10));
		motion = tweenService.Create(panel, RETURN_TWEEN, { Position: home });
		motion.Play();
	});
}
