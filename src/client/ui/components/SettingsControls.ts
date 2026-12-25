import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, STROKE, TYPE, verticalGradient } from "client/ui/theme";
import { UI_ASSETS } from "shared/uiAssets";

const userInputService = game.GetService("UserInputService");

const TOGGLE_ON_GRADIENT = verticalGradient("#7CF533", "#27B814");
const TOGGLE_OFF_GRADIENT = GRADIENTS.chipDefault;
const SLIDER_FILL_GRADIENT = verticalGradient("#22E3F4", "#0ABCE0");

export interface ToggleSwitchProps {
	readonly value: Fusion.Value<boolean>;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly layoutOrder?: number;
	readonly onChanged: (nextValue: boolean) => void;
}

// Pill toggle switch matching Figma Control/Toggle (4:241): 64x34 pill with
// green On / dark-purple Off fill and smooth sliding white circular knob.
export function ToggleSwitch(scope: Fusion.Scope<typeof Fusion>, props: ToggleSwitchProps): TextButton {
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.14, Enum.EasingStyle.Quad, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const knobPos = Fusion.Computed(scope, (use) =>
		use(props.value) ? new UDim2(1, -28, 0.5, 0) : new UDim2(0, 4, 0.5, 0),
	);

	const gradientColor = Fusion.Computed(scope, (use) =>
		use(props.value) ? TOGGLE_ON_GRADIENT : TOGGLE_OFF_GRADIENT,
	);

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: "ToggleSwitch",
		LayoutOrder: props.layoutOrder ?? 0,
		Size: UDim2.fromOffset(64, 34),
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,
		[Fusion.OnEvent("Activated")]: () => {
			props.onChanged(!Fusion.peek(props.value));
		},
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UICorner",
			)({
				CornerRadius: new UDim(0, RADIUS.pill),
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
				Name: "Knob",
				AnchorPoint: new Vector2(0, 0.5),
				Position: Fusion.Tween(scope, knobPos, animTweenInfo),
				Size: UDim2.fromOffset(24, 24),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.thin,
					}),
				],
			}),
		],
	});
}

export interface SliderControlProps {
	readonly value: Fusion.Value<number>;
	readonly layoutOrder?: number;
	readonly onChanged: (nextValue: number) => void;
}

// Interactive horizontal slider matching Figma Control/Slider (4:254): 220x28
// track with cyan fill and draggable circular knob supporting mouse, touch,
// and click-to-jump.
export function SliderControl(scope: Fusion.Scope<typeof Fusion>, props: SliderControlProps): TextButton {
	const dragging = Fusion.Value(scope, false);
	let trackRef: TextButton | undefined;

	const updateFromPointerX = (pointerX: number): void => {
		if (trackRef === undefined) {
			return;
		}
		const left = trackRef.AbsolutePosition.X;
		const width = trackRef.AbsoluteSize.X;
		if (width <= 0) {
			return;
		}
		const ratio = math.clamp((pointerX - left) / width, 0, 1);
		props.onChanged(ratio);
	};

	const changedConn = userInputService.InputChanged.Connect((input) => {
		if (!Fusion.peek(dragging)) {
			return;
		}
		if (
			input.UserInputType === Enum.UserInputType.MouseMovement ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			updateFromPointerX(input.Position.X);
		}
	});
	const endedConn = userInputService.InputEnded.Connect((input) => {
		if (
			input.UserInputType === Enum.UserInputType.MouseButton1 ||
			input.UserInputType === Enum.UserInputType.Touch
		) {
			dragging.set(false);
		}
	});
	scope.push(changedConn);
	scope.push(endedConn);

	const fillSize = Fusion.Computed(scope, (use) => UDim2.fromScale(math.clamp(use(props.value), 0, 1), 1));
	const knobPos = Fusion.Computed(scope, (use) => UDim2.fromScale(math.clamp(use(props.value), 0, 1), 0.5));

	trackRef = Fusion.New(
		scope,
		"TextButton",
	)({
		Name: "SliderControl",
		LayoutOrder: props.layoutOrder ?? 0,
		Size: UDim2.fromOffset(220, 28),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,

		[Fusion.OnEvent("InputBegan")]: (input: InputObject) => {
			if (
				input.UserInputType === Enum.UserInputType.MouseButton1 ||
				input.UserInputType === Enum.UserInputType.Touch
			) {
				dragging.set(true);
				updateFromPointerX(input.Position.X);
			}
		},
		// Gamepad / keyboard activation steps in 20% increments so non-pointer users can adjust volume.
		[Fusion.OnEvent("Activated")]: () => {
			const current = Fusion.peek(props.value);
			const nextValue = current >= 0.99 ? 0 : math.min(1, current + 0.2);
			props.onChanged(nextValue);
		},

		[Fusion.Children]: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "Track",
				AnchorPoint: new Vector2(0, 0.5),
				Position: UDim2.fromScale(0, 0.5),
				Size: new UDim2(1, 0, 0, 12),
				BackgroundColor3: COLORS.panelBase,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.medium,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "Fill",
						Size: fillSize,
						BackgroundColor3: COLORS.white,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UICorner",
							)({
								CornerRadius: new UDim(0, RADIUS.pill),
							}),
							Fusion.New(
								scope,
								"UIGradient",
							)({
								Color: SLIDER_FILL_GRADIENT,
								Rotation: 0,
							}),
						],
					}),
				],
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "Thumb",
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: knobPos,
				Size: UDim2.fromOffset(22, 22),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				ZIndex: 3,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.standard,
					}),
				],
			}),
		],
	});

	return trackRef;
}

export interface StepperControlProps<T extends string> {
	readonly options: ReadonlyArray<T>;
	readonly value: Fusion.Value<T>;
	readonly layoutOrder?: number;
	readonly onChanged: (nextValue: T) => void;
}

// Pill stepper control matching Figma Control/Stepper (4:255): 190x40 dark
// pill with #C084FC rim border and clickable left/right chevron buttons.
export function StepperControl<T extends string>(
	scope: Fusion.Scope<typeof Fusion>,
	props: StepperControlProps<T>,
): Frame {
	const stepBy = (delta: number): void => {
		const count = props.options.size();
		if (count === 0) {
			return;
		}
		const current = Fusion.peek(props.value);
		const idx = props.options.indexOf(current);
		const base = idx === -1 ? 0 : idx;
		const nextIdx = (((base + delta) % count) + count) % count;
		props.onChanged(props.options[nextIdx]);
	};

	const makeArrowButton = (name: string, asset: string, delta: number, layoutOrder: number): TextButton =>
		Fusion.New(
			scope,
			"TextButton",
		)({
			Name: name,
			LayoutOrder: layoutOrder,
			Size: UDim2.fromOffset(32, 32),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			Text: "",
			Selectable: true,
			[Fusion.OnEvent("Activated")]: () => stepBy(delta),
			[Fusion.Children]: [
				Fusion.New(
					scope,
					"ImageLabel",
				)({
					AnchorPoint: new Vector2(0.5, 0.5),
					Position: UDim2.fromScale(0.5, 0.5),
					Size: UDim2.fromOffset(20, 20),
					BackgroundTransparency: 1,
					Image: asset,
					ScaleType: Enum.ScaleType.Fit,
				}),
			],
		});

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "StepperControl",
		LayoutOrder: props.layoutOrder ?? 0,
		Size: UDim2.fromOffset(190, 40),
		BackgroundColor3: COLORS.slotSurface,
		BorderSizePixel: 0,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UICorner",
			)({
				CornerRadius: new UDim(0, RADIUS.pill),
			}),
			Fusion.New(
				scope,
				"UIStroke",
			)({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				Color: COLORS.outlineRimLight,
				Thickness: STROKE.medium,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingLeft: new UDim(0, 6),
				PaddingRight: new UDim(0, 6),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Horizontal,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				HorizontalFlex: Enum.UIFlexAlignment.SpaceBetween,
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			makeArrowButton("PrevButton", UI_ASSETS.chevronLeft, -1, 1),
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "ValueLabel",
				LayoutOrder: 2,
				Size: UDim2.fromScale(0, 1),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.value,
				TextColor3: COLORS.textPrimary,
				TextSize: TYPE.buttonSm,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIFlexItem",
					)({
						FlexMode: Enum.UIFlexMode.Fill,
					}),
				],
			}),
			makeArrowButton("NextButton", UI_ASSETS.chevronRight, 1, 3),
		],
	});
}
