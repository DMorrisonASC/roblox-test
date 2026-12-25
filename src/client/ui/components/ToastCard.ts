import Fusion from "@rbxts/fusion-3.0";
import { COLORS, FONT_FACE, RADIUS, STROKE, TOAST_STYLES, TYPE } from "client/ui/theme";
import type { ToastMessage } from "client/ui/types";
import { UI_ASSETS } from "shared/uiAssets";

export interface ToastCardProps {
	readonly toast: ToastMessage;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onDismiss: () => void;
}

const TOAST_WIDTH = 456;
const TOAST_HEIGHT = 68;

// Toast notification banner matching Figma Feedback/Toast (5:291, 5:299, 5:308):
// semantic border (green Success, cyan Info, gold Warning), 40x40 gradient icon
// badge, bold title + secondary subtitle, click-to-dismiss.
export function ToastCard(scope: Fusion.Scope<typeof Fusion>, props: ToastCardProps): TextButton {
	const style = TOAST_STYLES[props.toast.kind];
	const hovered = Fusion.Value(scope, false);

	const scale = Fusion.Computed(scope, (use) => (use(hovered) ? 1.02 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.12, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: `Toast_${props.toast.id}`,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(TOAST_WIDTH, TOAST_HEIGHT),
		BackgroundColor3: COLORS.panelDeep,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,
		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => hovered.set(false),
		[Fusion.OnEvent("Activated")]: props.onDismiss,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: Fusion.Tween(scope, scale, animTweenInfo),
			}),
			Fusion.New(
				scope,
				"UICorner",
			)({
				CornerRadius: new UDim(0, RADIUS.slot),
			}),
			Fusion.New(
				scope,
				"UIStroke",
			)({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				Color: style.borderColor,
				Thickness: STROKE.standard,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingLeft: new UDim(0, 14),
				PaddingRight: new UDim(0, 18),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Horizontal,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 14),
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "IconBadge",
				LayoutOrder: 1,
				Size: UDim2.fromOffset(40, 40),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.sm),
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
						Color: style.badgeGradient,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(22, 22),
						BackgroundTransparency: 1,
						Image: UI_ASSETS[style.assetKey],
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "TextCol",
				LayoutOrder: 2,
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.Y,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIFlexItem",
					)({
						FlexMode: Enum.UIFlexMode.Fill,
					}),
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 2),
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "Title",
						LayoutOrder: 1,
						Size: new UDim2(1, 0, 0, 18),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: props.toast.title,
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.buttonSm,
						TextXAlignment: Enum.TextXAlignment.Left,
						TextTruncate: Enum.TextTruncate.AtEnd,
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "Subtitle",
						LayoutOrder: 2,
						Size: new UDim2(1, 0, 0, 18),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: props.toast.subtitle,
						TextColor3: COLORS.textSecondary,
						TextSize: TYPE.bodySmall,
						TextXAlignment: Enum.TextXAlignment.Left,
						TextTruncate: Enum.TextTruncate.AtEnd,
					}),
				],
			}),
		],
	});
}
