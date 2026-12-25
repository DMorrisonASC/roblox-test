import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SHADOW, STROKE, TYPE } from "client/ui/theme";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface SidebarTabButtonProps {
	readonly label: string;
	readonly assetKey: UiAssetKey;
	readonly selected: Fusion.UsedAs<boolean>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

const TAB_WIDTH = 188;
const TAB_HEIGHT = 50;

// Category sidebar tab matching Figma Button/SidebarTab (4:202).
// Selected state swaps to the chunky yellow gradient pill with dark text and
// bottom depth lip; unselected tabs use translucent purple with rim border.
export function SidebarTabButton(scope: Fusion.Scope<typeof Fusion>, props: SidebarTabButtonProps): TextButton {
	const hovered = Fusion.Value(scope, false);
	const pressed = Fusion.Value(scope, false);

	const targetScale = Fusion.Computed(scope, (use) => {
		if (use(pressed)) {
			return 0.97;
		}
		if (use(hovered)) {
			return 1.03;
		}
		return 1;
	});

	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const gradientColor = Fusion.Computed(scope, (use) => {
		if (use(props.selected)) {
			return GRADIENTS.sidebarSelected;
		}
		if (use(hovered)) {
			return GRADIENTS.sidebarHover;
		}
		return GRADIENTS.sidebarDefault;
	});

	const borderColor = Fusion.Computed(scope, (use) =>
		use(props.selected) ? COLORS.outlineHeavy : COLORS.outlineRimLight,
	);
	const borderThickness = Fusion.Computed(scope, (use) => (use(props.selected) ? STROKE.standard : STROKE.thin));
	const textColor = Fusion.Computed(scope, (use) => (use(props.selected) ? COLORS.textDark : COLORS.textPrimary));
	const iconColor = Fusion.Computed(scope, (use) => (use(props.selected) ? COLORS.textDark : COLORS.white));
	const depthVisible = Fusion.Computed(scope, (use) => use(props.selected));

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: `SidebarTab_${props.label}`,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(TAB_WIDTH, TAB_HEIGHT),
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
				BackgroundTransparency: 0.18,
				BorderSizePixel: 0,
				Visible: depthVisible,
				ZIndex: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.tab),
					}),
				],
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "Face",
				Size: new UDim2(1, 0, 1, -4),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				ZIndex: 2,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.tab),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: borderColor,
						Thickness: borderThickness,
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
						Size: new UDim2(1, -18, 0, 6),
						BackgroundColor3: COLORS.white,
						BackgroundTransparency: SHADOW.glossTransparency,
						BorderSizePixel: 0,
						Visible: depthVisible,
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
						"Frame",
					)({
						Name: "Row",
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingLeft: new UDim(0, 14),
								PaddingRight: new UDim(0, 14),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Horizontal,
								HorizontalAlignment: Enum.HorizontalAlignment.Left,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 10),
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								Name: "Icon",
								LayoutOrder: 1,
								Size: UDim2.fromOffset(24, 24),
								BackgroundTransparency: 1,
								Image: UI_ASSETS[props.assetKey],
								ImageColor3: iconColor,
								ScaleType: Enum.ScaleType.Fit,
							}),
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
								TextColor3: textColor,
								TextSize: TYPE.buttonSm,
								TextXAlignment: Enum.TextXAlignment.Left,
							}),
						],
					}),
				],
			}),
		],
	});
}
