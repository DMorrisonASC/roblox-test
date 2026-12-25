import Fusion from "@rbxts/fusion-3.0";
import { BUTTON_STYLES, COLORS, RADIUS, SHADOW, STROKE } from "client/ui/theme";
import { UI_ASSETS } from "shared/uiAssets";

export interface CloseButtonProps {
	readonly layoutOrder?: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

const CLOSE_BUTTON_ATOM_SIZE = 42;

// Square-rounded red modal close button matching Figma Button/Close (4:150).
export function CloseButton(scope: Fusion.Scope<typeof Fusion>, props: CloseButtonProps): TextButton {
	const style = BUTTON_STYLES.DangerRed;
	const hovered = Fusion.Value(scope, false);
	const pressed = Fusion.Value(scope, false);

	const targetScale = Fusion.Computed(scope, (use) => {
		if (use(pressed)) {
			return 0.94;
		}
		if (use(hovered)) {
			return 1.06;
		}
		return 1;
	});

	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const gradientColor = Fusion.Computed(scope, (use) => {
		if (use(pressed)) {
			return style.pressedGradient;
		}
		if (use(hovered)) {
			return style.hoverGradient;
		}
		return style.defaultGradient;
	});

	const facePosition = Fusion.Computed(scope, (use) =>
		use(pressed) ? UDim2.fromOffset(0, 3) : UDim2.fromOffset(0, 0),
	);

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: "CloseButton",
		LayoutOrder: props.layoutOrder ?? 99,
		Size: UDim2.fromOffset(CLOSE_BUTTON_ATOM_SIZE, CLOSE_BUTTON_ATOM_SIZE),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,

		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => {
			hovered.set(false);
			pressed.set(false);
		},
		[Fusion.OnEvent("MouseButton1Down")]: () => pressed.set(true),
		[Fusion.OnEvent("MouseButton1Up")]: () => pressed.set(false),
		[Fusion.OnEvent("Activated")]: props.onActivated,

		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: Fusion.Tween(scope, targetScale, animTweenInfo),
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "DepthLip",
				Position: UDim2.fromOffset(0, 4),
				Size: new UDim2(1, 0, 1, -4),
				BackgroundColor3: COLORS.textOutline,
				BackgroundTransparency: 0.15,
				BorderSizePixel: 0,
				ZIndex: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.closeBtn),
					}),
				],
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "Face",
				Position: facePosition,
				Size: new UDim2(1, 0, 1, -4),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				ZIndex: 2,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.closeBtn),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.standard,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: gradientColor,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "TopHighlight",
						AnchorPoint: new Vector2(0.5, 0),
						Position: new UDim2(0.5, 0, 0, 2),
						Size: new UDim2(1, -10, 0, 6),
						BackgroundColor3: COLORS.white,
						BackgroundTransparency: SHADOW.glossTransparency,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UICorner",
							)({
								CornerRadius: new UDim(0, RADIUS.pill),
							}),
						],
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "CloseIcon",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(20, 20),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.close,
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
		],
	});
}
