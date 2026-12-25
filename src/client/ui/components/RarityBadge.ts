import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, RADIUS, RARITY_STYLES, STROKE, TYPE } from "client/ui/theme";
import type { Rarity } from "client/ui/types";

export interface RarityBadgeProps {
	readonly rarity: Fusion.UsedAs<Rarity>;
	readonly layoutOrder?: number;
}

const BADGE_HEIGHT = 24;

// Compact pill badge showing an item's rarity tier (Common, Rare, Epic,
// Legendary) matching Figma Badge/Rarity (4:229).
export function RarityBadge(scope: Fusion.Scope<typeof Fusion>, props: RarityBadgeProps): Frame {
	const gradientColor = Fusion.Computed(scope, (use) => RARITY_STYLES[use(props.rarity)].badgeGradient);
	const textColor = Fusion.Computed(scope, (use) => RARITY_STYLES[use(props.rarity)].badgeTextColor);

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "RarityBadge",
		LayoutOrder: props.layoutOrder ?? 0,
		Size: new UDim2(0, 0, 0, BADGE_HEIGHT),
		AutomaticSize: Enum.AutomaticSize.X,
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
			Fusion.New(
				scope,
				"UIGradient",
			)({
				Color: gradientColor,
				Rotation: 90,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingLeft: new UDim(0, 12),
				PaddingRight: new UDim(0, 12),
			}),
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "RarityText",
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.rarity,
				TextColor3: textColor,
				TextSize: TYPE.badgeLabel,
			}),
		],
	});
}
