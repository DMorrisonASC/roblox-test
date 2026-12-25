import Fusion from "@rbxts/fusion-3.0";
import { CloseButton } from "client/ui/components/CloseButton";
import { attachUniformFitScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SPACE, STROKE, TYPE } from "client/ui/theme";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface ModalShellProps {
	readonly name: string;
	readonly title: string;
	readonly iconKey: UiAssetKey;
	readonly designWidth: number;
	readonly designHeight?: number;
	readonly paddingHorizontal?: number;
	readonly paddingTop?: number;
	readonly paddingBottom?: number;
	readonly bodyGap?: number;
	readonly visible: Fusion.UsedAs<boolean>;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onClose: () => void;
	readonly children: Array<Fusion.Child>;
}

// Shared centered modal frame used by Shop, Inventory, Fusion, Settings, and
// Confirmation Popups. Keeps uniform viewport scaling (attachUniformFitScale)
// on the outer composition wrapper and pop-in animation UIScale on the inner
// card so screen-fit scaling and motion never fight over one UIScale instance.
export function ModalShell(scope: Fusion.Scope<typeof Fusion>, props: ModalShellProps): Frame {
	const designHeight = props.designHeight ?? 0;
	const autoHeight = designHeight === 0;

	const popTarget = Fusion.Computed(scope, (use) => (use(props.visible) ? 1 : 0.92));
	const scrimAlphaTarget = Fusion.Computed(scope, (use) => (use(props.visible) ? 0.38 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.16, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const modalRoot = Fusion.New(
		scope,
		"Frame",
	)({
		Name: `${props.name}CompositionRoot`,
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		Size: UDim2.fromOffset(props.designWidth, designHeight),
		AutomaticSize: autoHeight ? Enum.AutomaticSize.Y : Enum.AutomaticSize.None,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 2,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: props.name,
				Size: autoHeight ? new UDim2(1, 0, 0, 0) : UDim2.fromScale(1, 1),
				AutomaticSize: autoHeight ? Enum.AutomaticSize.Y : Enum.AutomaticSize.None,
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIScale",
					)({
						Scale: Fusion.Tween(scope, popTarget, animTweenInfo),
					}),
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.modal),
					}),
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineRimLight,
						Thickness: STROKE.modal,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: GRADIENTS.modalPanel,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"UIPadding",
					)({
						PaddingTop: new UDim(0, props.paddingTop ?? 22),
						PaddingBottom: new UDim(0, props.paddingBottom ?? 24),
						PaddingLeft: new UDim(0, props.paddingHorizontal ?? 24),
						PaddingRight: new UDim(0, props.paddingHorizontal ?? 24),
					}),
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, props.bodyGap ?? SPACE.modalGap),
					}),
					// Standard modal header row: icon + title left, CloseButton right
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "ModalHeader",
						LayoutOrder: 1,
						Size: new UDim2(1, 0, 0, 44),
						BackgroundTransparency: 1,
						[Fusion.Children]: [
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
								"Frame",
							)({
								Name: "TitleRow",
								LayoutOrder: 1,
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Horizontal,
										VerticalAlignment: Enum.VerticalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
										Padding: new UDim(0, SPACE.md),
									}),
									Fusion.New(
										scope,
										"ImageLabel",
									)({
										Name: "TitleIcon",
										LayoutOrder: 1,
										Size: UDim2.fromOffset(36, 36),
										BackgroundTransparency: 1,
										Image: UI_ASSETS[props.iconKey],
										ScaleType: Enum.ScaleType.Fit,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										Name: "TitleLabel",
										LayoutOrder: 2,
										Size: UDim2.fromScale(0, 1),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: props.title,
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.headingModal,
										TextXAlignment: Enum.TextXAlignment.Left,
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
								],
							}),
							CloseButton(scope, {
								layoutOrder: 2,
								uiAnimations: props.uiAnimations,
								onActivated: props.onClose,
							}),
						],
					}),
					...props.children,
				],
			}),
		],
	});

	attachUniformFitScale(scope, modalRoot, new Vector2(props.designWidth, math.max(designHeight, 440)));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: `${props.name}Backdrop`,
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: props.visible,
		[Fusion.Children]: [
			// Dimmed backdrop blocks pointer clicks behind the open modal.
			Fusion.New(
				scope,
				"TextButton",
			)({
				Name: "DimScrim",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: COLORS.dimScrim,
				BackgroundTransparency: Fusion.Tween(scope, scrimAlphaTarget, animTweenInfo),
				BorderSizePixel: 0,
				Text: "",
				AutoButtonColor: false,
				Modal: props.visible,
				ZIndex: 1,
				[Fusion.OnEvent("Activated")]: props.onClose,
			}),
			modalRoot,
		],
	});
}
