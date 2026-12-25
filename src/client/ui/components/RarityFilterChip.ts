import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, RARITY_STYLES, STROKE, TYPE } from "client/ui/theme";
import type { RarityFilter } from "client/ui/uiStore";

export interface RarityFilterChipProps {
	readonly filter: RarityFilter;
	readonly selected: Fusion.UsedAs<boolean>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

const CHIP_HEIGHT = 32;

// Inventory filter pill matching Figma Chip/RarityFilter (4:224).
// Hugs its label horizontally and switches between dark purple + rarity rim
// (unselected) and crisp silver-white + cyan selected glow (selected).
export function RarityFilterChip(scope: Fusion.Scope<typeof Fusion>, props: RarityFilterChipProps): TextButton {
	const hovered = Fusion.Value(scope, false);

	const targetScale = Fusion.Computed(scope, (use) => (use(hovered) ? 1.05 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Quad, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const defaultBorderColor = props.filter === "All" ? COLORS.outlineRimLight : RARITY_STYLES[props.filter].chipBorder;

	const strokeColor = Fusion.Computed(scope, (use) =>
		use(props.selected) ? COLORS.outlineSelected : defaultBorderColor,
	);
	const strokeThickness = Fusion.Computed(scope, (use) => (use(props.selected) ? STROKE.standard : STROKE.medium));
	const gradientColor = Fusion.Computed(scope, (use) =>
		use(props.selected) ? GRADIENTS.chipSelected : GRADIENTS.chipDefault,
	);
	const textColor = Fusion.Computed(scope, (use) => (use(props.selected) ? COLORS.textDark : COLORS.textPrimary));

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: `FilterChip_${props.filter}`,
		LayoutOrder: props.layoutOrder,
		Size: new UDim2(0, 0, 0, CHIP_HEIGHT),
		AutomaticSize: Enum.AutomaticSize.X,
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,

		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => hovered.set(false),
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
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingLeft: new UDim(0, 14),
				PaddingRight: new UDim(0, 14),
			}),
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "Label",
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.filter,
				TextColor3: textColor,
				TextSize: TYPE.buttonSm,
			}),
		],
	});
}
