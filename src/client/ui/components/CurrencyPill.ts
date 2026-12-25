import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SHADOW, STROKE, TYPE } from "client/ui/theme";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface CurrencyPillProps {
	readonly name: string;
	readonly assetKey: UiAssetKey;
	readonly displayText: Fusion.UsedAs<string>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onAddActivated: () => void;
}

const PILL_WIDTH = 196;
const PILL_HEIGHT = 46;

// The Figma currency pill presents the replicated coin balance. Its shortcut
// opens the Shop preview and never grants currency. Keeping the display value
// reactive also lets the HUD show the loading state until the wallet arrives.
export function CurrencyPill(scope: Fusion.Scope<typeof Fusion>, props: CurrencyPillProps): Frame {
	const addHovered = Fusion.Value(scope, false);
	const addScale = Fusion.Computed(scope, (use) => (use(addHovered) ? 1.08 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: props.name,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(PILL_WIDTH, PILL_HEIGHT),
		BackgroundColor3: COLORS.panelDeep,
		BackgroundTransparency: 0.05,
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
				Thickness: STROKE.standard,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingLeft: new UDim(0, 10),
				PaddingRight: new UDim(0, 6),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalFlex: Enum.UIFlexAlignment.SpaceBetween,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			Fusion.New(
				scope,
				"ImageLabel",
			)({
				Name: "CurrencyIcon",
				LayoutOrder: 1,
				Size: UDim2.fromOffset(32, 32),
				BackgroundTransparency: 1,
				Image: UI_ASSETS[props.assetKey],
				ScaleType: Enum.ScaleType.Fit,
			}),
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "ValueLabel",
				LayoutOrder: 2,
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.displayText,
				TextColor3: COLORS.textPrimary,
				TextSize: TYPE.buttonMd,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
						Color: COLORS.textOutline,
						Thickness: STROKE.textOutline,
					}),
				],
			}),
			Fusion.New(
				scope,
				"TextButton",
			)({
				Name: "AddButton",
				LayoutOrder: 3,
				Size: UDim2.fromOffset(32, 32),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				Text: "",
				AutoButtonColor: false,
				Selectable: true,
				[Fusion.OnEvent("MouseEnter")]: () => addHovered.set(true),
				[Fusion.OnEvent("MouseLeave")]: () => addHovered.set(false),
				[Fusion.OnEvent("Activated")]: props.onAddActivated,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIScale",
					)({
						Scale: Fusion.Tween(scope, addScale, animTweenInfo),
					}),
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
						Color: GRADIENTS.addCurrency,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "TopHighlight",
						AnchorPoint: new Vector2(0.5, 0),
						Position: new UDim2(0.5, 0, 0, 2),
						Size: new UDim2(1, -10, 0, 5),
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
						Name: "PlusIcon",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(16, 16),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.plus,
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
		],
	});
}
