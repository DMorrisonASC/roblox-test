import Fusion from "@rbxts/fusion-3.0";
import { BUTTON_STYLES, COLORS, FONT_FACE, GRADIENTS, RADIUS, SHADOW, STROKE, TYPE } from "client/ui/theme";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface QuickActionTileProps {
	readonly name: string;
	readonly label: string;
	readonly assetKey: UiAssetKey;
	readonly showAlert?: Fusion.UsedAs<boolean>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

const TILE_WIDTH = 116;
const TILE_HEIGHT = 108;

// Square-rounded right-rail lobby shortcut tile matching Figma Tile/DailyRewards
// (11:746) and Tile/Quests (11:764), including optional red notification badge.
export function QuickActionTile(scope: Fusion.Scope<typeof Fusion>, props: QuickActionTileProps): TextButton {
	const hovered = Fusion.Value(scope, false);
	const pressed = Fusion.Value(scope, false);

	const targetScale = Fusion.Computed(scope, (use) => {
		if (use(pressed)) {
			return 0.95;
		}
		if (use(hovered)) {
			return 1.05;
		}
		return 1;
	});

	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.11, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const alertVisible = Fusion.Computed(scope, (use) =>
		props.showAlert !== undefined ? use(props.showAlert) : false,
	);

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: props.name,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(TILE_WIDTH, TILE_HEIGHT),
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
			// Main tile face
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "TileBody",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.tile),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.heavy,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: GRADIENTS.quickTile,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "TopHighlight",
						AnchorPoint: new Vector2(0.5, 0),
						Position: new UDim2(0.5, 0, 0, 3),
						Size: new UDim2(1, -24, 0, 8),
						BackgroundColor3: COLORS.white,
						BackgroundTransparency: SHADOW.innerRimTransparency,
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
						"Frame",
					)({
						Name: "Content",
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingTop: new UDim(0, 10),
								PaddingBottom: new UDim(0, 10),
								PaddingLeft: new UDim(0, 8),
								PaddingRight: new UDim(0, 8),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Vertical,
								HorizontalAlignment: Enum.HorizontalAlignment.Center,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 6),
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								Name: "Icon",
								LayoutOrder: 1,
								Size: UDim2.fromOffset(52, 52),
								BackgroundTransparency: 1,
								Image: UI_ASSETS[props.assetKey],
								ScaleType: Enum.ScaleType.Fit,
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "Label",
								LayoutOrder: 2,
								Size: UDim2.fromScale(1, 0),
								AutomaticSize: Enum.AutomaticSize.Y,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: props.label,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.badgeLabel,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIStroke",
									)({
										ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
										Color: COLORS.textOutline,
										Thickness: STROKE.thin,
									}),
								],
							}),
						],
					}),
				],
			}),
			// Top-right alert indicator badge
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "AlertBadge",
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: new UDim2(1, -12, 0, 8),
				Size: UDim2.fromOffset(26, 26),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				Visible: alertVisible,
				ZIndex: 5,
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
						"UIGradient",
					)({
						Color: BUTTON_STYLES.DangerRed.defaultGradient,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(14, 14),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.alert,
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
		],
	});
}
