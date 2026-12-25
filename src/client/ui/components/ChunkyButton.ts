import Fusion from "@rbxts/fusion-3.0";
import { BUTTON_STYLES, COLORS, FONT_FACE, RADIUS, SHADOW, STROKE, TYPE } from "client/ui/theme";
import type { ButtonVariant } from "client/ui/types";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface ChunkyButtonProps {
	readonly name?: string;
	readonly label: Fusion.UsedAs<string>;
	readonly variant?: ButtonVariant;
	readonly assetKey?: UiAssetKey;
	readonly iconSize?: number;
	readonly size?: UDim2;
	readonly fontSize?: number;
	readonly layoutOrder?: number;
	readonly disabled?: Fusion.UsedAs<boolean>;
	readonly selected?: Fusion.UsedAs<boolean>;
	readonly activeHighlight?: Fusion.UsedAs<boolean>;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

// Primary cartoon pill button matching Figma Button/Chunky (4:148).
// Implements all 6 Figma interactive states (Default, Hover, Pressed, Selected,
// Disabled, Active) with a separate bottom 3D shadow lip that the face presses
// down onto, a top specular gloss bar, heavy outline, optional left icon, and
// render-only UIScale feedback so hover/press never reflows sibling layouts.
export function ChunkyButton(scope: Fusion.Scope<typeof Fusion>, props: ChunkyButtonProps): TextButton {
	const variant = props.variant ?? "SecondaryPurple";
	const style = BUTTON_STYLES[variant];
	const iconSize = props.iconSize ?? 26;
	const fontSize = props.fontSize ?? TYPE.buttonMd;

	const hovered = Fusion.Value(scope, false);
	const pressed = Fusion.Value(scope, false);
	const gamepadFocused = Fusion.Value(scope, false);

	const isDisabled = (use: Fusion.Use): boolean => (props.disabled !== undefined ? use(props.disabled) : false);

	const isSelected = (use: Fusion.Use): boolean => (props.selected !== undefined ? use(props.selected) : false);

	const isActive = (use: Fusion.Use): boolean =>
		props.activeHighlight !== undefined ? use(props.activeHighlight) : false;

	const targetScale = Fusion.Computed(scope, (use) => {
		if (isDisabled(use)) {
			return 1;
		}
		if (use(pressed)) {
			return 0.96;
		}
		if (use(hovered) || use(gamepadFocused)) {
			return 1.04;
		}
		return 1;
	});

	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.11, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const animatedScale = Fusion.Tween(scope, targetScale, animTweenInfo);

	const gradientColor = Fusion.Computed(scope, (use) => {
		if (isDisabled(use)) {
			return style.disabledGradient;
		}
		if (use(pressed)) {
			return style.pressedGradient;
		}
		if (use(hovered) || use(gamepadFocused)) {
			return style.hoverGradient;
		}
		return style.defaultGradient;
	});

	const facePosition = Fusion.Computed(scope, (use) =>
		!isDisabled(use) && use(pressed) ? UDim2.fromOffset(0, 3) : UDim2.fromOffset(0, 0),
	);

	const lipVisibility = Fusion.Computed(scope, (use) => !isDisabled(use));
	const lipColor = Fusion.Computed(scope, (use) => (isSelected(use) ? COLORS.outlineSelected : COLORS.textOutline));

	const strokeColor = Fusion.Computed(scope, (use) => {
		if (isSelected(use) || use(gamepadFocused)) {
			return COLORS.outlineSelected;
		}
		if (isActive(use)) {
			return COLORS.outlineGold;
		}
		return COLORS.outlineHeavy;
	});

	const strokeThickness = Fusion.Computed(scope, (use) => (isSelected(use) ? STROKE.selected : STROKE.heavy));

	const contentTransparency = Fusion.Computed(scope, (use) => (isDisabled(use) ? 0.45 : 0));

	const selectedGlowVisible = Fusion.Computed(scope, (use) => !isDisabled(use) && isSelected(use));

	const iconChild =
		props.assetKey !== undefined
			? Fusion.New(
					scope,
					"ImageLabel",
				)({
					Name: "Icon",
					LayoutOrder: 1,
					Size: UDim2.fromOffset(iconSize, iconSize),
					BackgroundTransparency: 1,
					Image: UI_ASSETS[props.assetKey],
					ImageColor3: variant === "PrimaryYellow" ? COLORS.textDark : COLORS.white,
					ImageTransparency: contentTransparency,
					ResampleMode: Enum.ResamplerMode.Default,
					ScaleType: Enum.ScaleType.Fit,
					[Fusion.Children]: [
						Fusion.New(
							scope,
							"UIAspectRatioConstraint",
						)({
							AspectRatio: 1,
						}),
					],
				})
			: undefined;

	const textOutlineChild = style.hasTextOutline
		? Fusion.New(
				scope,
				"UIStroke",
			)({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
				Color: COLORS.textOutline,
				Thickness: STROKE.textOutline,
				Transparency: contentTransparency,
			})
		: undefined;

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: props.name ?? "ChunkyButton",
		LayoutOrder: props.layoutOrder ?? 0,
		Size: props.size ?? UDim2.fromOffset(216, 56),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: Fusion.Computed(scope, (use) => !isDisabled(use)),
		Active: Fusion.Computed(scope, (use) => !isDisabled(use)),

		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => {
			hovered.set(false);
			pressed.set(false);
		},
		[Fusion.OnEvent("MouseButton1Down")]: () => pressed.set(true),
		[Fusion.OnEvent("MouseButton1Up")]: () => pressed.set(false),
		[Fusion.OnEvent("SelectionGained")]: () => gamepadFocused.set(true),
		[Fusion.OnEvent("SelectionLost")]: () => gamepadFocused.set(false),
		[Fusion.OnEvent("Activated")]: () => {
			if (props.disabled !== undefined && Fusion.peek(props.disabled)) {
				return;
			}
			props.onActivated();
		},

		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: animatedScale,
			}),
			// Cyan selection halo behind the button when in Selected state
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "SelectedGlow",
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: UDim2.fromScale(0.5, 0.5),
				Size: new UDim2(1, 10, 1, 10),
				BackgroundColor3: COLORS.accentCyan,
				BackgroundTransparency: 0.62,
				BorderSizePixel: 0,
				Visible: selectedGlowVisible,
				ZIndex: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
				],
			}),
			// Chunky 3D bottom lip shadow
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "DepthLip",
				Position: UDim2.fromOffset(0, SHADOW.chunkyDepthY),
				Size: new UDim2(1, 0, 1, -SHADOW.chunkyDepthY),
				BackgroundColor3: lipColor,
				BackgroundTransparency: 0.15,
				BorderSizePixel: 0,
				Visible: lipVisibility,
				ZIndex: 2,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
				],
			}),
			// Main interactive pill face
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "Face",
				Position: facePosition,
				Size: new UDim2(1, 0, 1, -SHADOW.chunkyDepthY),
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
						Color: strokeColor,
						Thickness: strokeThickness,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: gradientColor,
						Rotation: 90,
					}),
					// Top glossy specular strip
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "Gloss",
						AnchorPoint: new Vector2(0.5, 0),
						Position: new UDim2(0.5, 0, 0, 3),
						Size: new UDim2(1, -30, 0, SHADOW.glossHeight),
						BackgroundColor3: COLORS.white,
						BackgroundTransparency: SHADOW.glossTransparency,
						BorderSizePixel: 0,
						Visible: lipVisibility,
						ZIndex: 4,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UICorner",
							)({
								CornerRadius: new UDim(0, RADIUS.pill),
							}),
						],
					}),
					// Flow-centered icon + label row
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "Content",
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						ZIndex: 5,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingLeft: new UDim(0, 16),
								PaddingRight: new UDim(0, 16),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Horizontal,
								HorizontalAlignment: Enum.HorizontalAlignment.Center,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 10),
							}),
							...(iconChild !== undefined ? [iconChild] : []),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "Label",
								LayoutOrder: 2,
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: props.label,
								TextColor3: style.textColor,
								TextSize: fontSize,
								TextTransparency: contentTransparency,
								[Fusion.Children]: textOutlineChild !== undefined ? [textOutlineChild] : [],
							}),
						],
					}),
				],
			}),
		],
	});
}
