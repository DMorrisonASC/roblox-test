// Restrained hover/press feedback for every chunky control. UIScale is a
// render transform: it does not change the layout cell, so pressing a card
// inside a grid cannot nudge its neighbours the way a Size tween would.

const HOVER_SCALE = 1.03;
const PRESS_SCALE = 0.97;
const REST_SCALE = 1;

const HOVER_TWEEN = new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
const PRESS_TWEEN = new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
const RETURN_TWEEN = new TweenInfo(0.15, Enum.EasingStyle.Quad, Enum.EasingDirection.Out);

const tweenService = game.GetService("TweenService");

// The caller must set AutoButtonColor = false; the engine's own pressed tint
// would be a second feedback language layered over this scale.
// Placeholder. A click sound is not attached because this checkout ships no
// sound asset for it; attaching an invented asset id would be an empty click.
export function attachPressFeedback(button: GuiButton): UIScale {
	const scale = new Instance("UIScale");
	scale.Scale = REST_SCALE;
	scale.Parent = button;

	const tweenTo = (target: number, info: TweenInfo) => {
		tweenService.Create(scale, info, { Scale: target }).Play();
	};

	button.MouseEnter.Connect(() => tweenTo(HOVER_SCALE, HOVER_TWEEN));
	button.MouseLeave.Connect(() => tweenTo(REST_SCALE, RETURN_TWEEN));
	button.MouseButton1Down.Connect(() => tweenTo(PRESS_SCALE, PRESS_TWEEN));
	button.MouseButton1Up.Connect(() => tweenTo(HOVER_SCALE, RETURN_TWEEN));

	return scale;
}
