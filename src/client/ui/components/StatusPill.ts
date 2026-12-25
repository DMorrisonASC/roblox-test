import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, RADIUS, STROKE, TYPE } from "client/ui/theme";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface StatusPillProps {
	readonly name: string;
	readonly assetKey: UiAssetKey;
	readonly text: Fusion.UsedAs<string>;
	readonly layoutOrder: number;
}

const STATUS_PILL_HEIGHT = 42;

// Gameplay HUD status pill matching Figma HUD/StatusPill (5:115): height 42
// translucent deep-purple pill that hugs its icon and text label.
export function StatusPill(scope: Fusion.Scope<typeof Fusion>, props: StatusPillProps): Frame {
	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: props.name,
		LayoutOrder: props.layoutOrder,
		Size: new UDim2(0, 0, 0, STATUS_PILL_HEIGHT),
		AutomaticSize: Enum.AutomaticSize.X,
		BackgroundColor3: COLORS.panelDeep,
		BackgroundTransparency: 0.12,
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
				PaddingLeft: new UDim(0, 14),
				PaddingRight: new UDim(0, 16),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Horizontal,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 8),
			}),
			Fusion.New(
				scope,
				"ImageLabel",
			)({
				Name: "Icon",
				LayoutOrder: 1,
				Size: UDim2.fromOffset(22, 22),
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
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.text,
				TextColor3: COLORS.textPrimary,
				TextSize: TYPE.buttonSm,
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
	});
}
