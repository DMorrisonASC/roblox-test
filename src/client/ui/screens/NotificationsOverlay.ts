import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { CloseButton } from "client/ui/components/CloseButton";
import { ToastCard } from "client/ui/components/ToastCard";
import { attachUniformFitScale } from "client/ui/fitScale";
import { BUTTON_STYLES, COLORS, FONT_FACE, GRADIENTS, RADIUS, STROKE, TYPE } from "client/ui/theme";
import type { ToastMessage } from "client/ui/types";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

// Screen 09 — Notifications & Confirmation Popup Overlay (Figma 8:597 & 8:669).
// Hosted in DontSpillItOverlayGui above all screens/modals:
// - Top-center Toast Stack renders up to 3 semantic toasts without blocking clicks
//   to underlying screens. During active gameplay it collapses to the latest
//   toast only and moves to the upper-left edge so checkpoint/respawn banners
//   never sit over the racer and crosshair. The Figma top-center stack still
//   serves lobby, voting, results, and modal states.
// - Confirmation Popup renders a dimmed scrim + centered 540x275 uniform-scaled
//   modal whenever confirmDialog is active.
const GAMEPLAY_TOAST_SIDE_MARGIN = 16;
const GAMEPLAY_TOAST_TOP_FRACTION = 0.3;

export function NotificationsOverlay(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const uiAnims = store.settings.uiAnimations;
	const confirmVisible = Fusion.Computed(scope, (use) => use(store.confirmDialog) !== undefined);
	const confirmTitle = Fusion.Computed(scope, (use) => use(store.confirmDialog)?.title ?? "Confirm Action?");
	const confirmMessage = Fusion.Computed(
		scope,
		(use) => use(store.confirmDialog)?.message ?? "Are you sure you want to proceed?",
	);
	const cancelLabel = Fusion.Computed(scope, (use) => use(store.confirmDialog)?.cancelLabel ?? "Cancel");
	const confirmLabel = Fusion.Computed(scope, (use) => use(store.confirmDialog)?.confirmLabel ?? "Confirm");

	const compactGameplayToasts = Fusion.Computed(scope, (use) => {
		return use(store.activeModal) === "None" && use(store.activeScreen) === "GameplayHud";
	});

	const toastMap = Fusion.Computed(scope, (use) => {
		const map = new Map<number, { order: number; toast: ToastMessage }>();
		const toasts = use(store.toasts);
		const compact = use(compactGameplayToasts);
		// Gameplay checkpoints and respawn warnings can arrive in the same
		// second. Showing only the latest keeps the racer and center view clear
		// while the older toast's lifetime still expires normally.
		const firstIndex = compact ? math.max(0, toasts.size() - 1) : 0;
		for (let idx = firstIndex; idx < toasts.size(); idx++) {
			const toast = toasts[idx];
			map.set(toast.id, { order: idx - firstIndex + 1, toast });
		}
		return map;
	});

	const toastStackY = Fusion.Computed(scope, (use) => {
		const isConfirmOpen = use(confirmVisible);
		if (isConfirmOpen) {
			return 16;
		}
		const screen = use(store.activeScreen);
		const modal = use(store.activeModal);
		// Offset toasts below the CoreUISafeInsets top HUD pills so active
		// notifications never cover Server Status Panel or the Gameplay HUD banner,
		// while keeping toasts clear of the Map Voting header during Voting.
		if (modal === "None" && use(store.roundPhase) !== "Voting") {
			if (screen === "LobbyHud") {
				return 168;
			}
			if (screen === "GameplayHud") {
				return 136;
			}
		}
		return 18;
	});

	const confirmCenterY = Fusion.Computed(scope, (use) => (use(store.toasts).size() >= 2 ? 0.64 : 0.5));

	const toastStack = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "ToastNotificationsStack",
		AnchorPoint: Fusion.Computed(scope, (use) =>
			use(compactGameplayToasts) ? new Vector2(0, 0) : new Vector2(0.5, 0),
		),
		Position: Fusion.Computed(scope, (use) => {
			if (use(compactGameplayToasts)) {
				return new UDim2(0, GAMEPLAY_TOAST_SIDE_MARGIN, GAMEPLAY_TOAST_TOP_FRACTION, 0);
			}
			return new UDim2(0.5, 0, 0, use(toastStackY));
		}),
		Size: UDim2.fromOffset(464, 240),
		BackgroundTransparency: 1,
		ZIndex: 30,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Vertical,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 10),
			}),
			Fusion.ForValues(scope, toastMap, (_use, rawScope, entry) =>
				ToastCard(rawScope as Fusion.Scope<typeof Fusion>, {
					toast: entry.toast,
					layoutOrder: entry.order,
					uiAnimations: uiAnims,
					onDismiss: () => store.dismissToast(entry.toast.id),
				}),
			),
		],
	});

	attachUniformFitScale(scope, toastStack, new Vector2(464, 240), new Vector2(0.92, 0.45));

	const confirmPopupCard = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "ConfirmationPopup",
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: Fusion.Computed(scope, (use) => UDim2.fromScale(0.5, use(confirmCenterY))),
		Size: UDim2.fromOffset(540, 275),
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		ZIndex: 22,
		[Fusion.Children]: [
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
				PaddingTop: new UDim(0, 22),
				PaddingBottom: new UDim(0, 24),
				PaddingLeft: new UDim(0, 26),
				PaddingRight: new UDim(0, 26),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Vertical,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalFlex: Enum.UIFlexAlignment.SpaceBetween,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 16),
			}),
			// Header
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ModalHeader",
				LayoutOrder: 1,
				Size: new UDim2(1, 0, 0, 42),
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
								Padding: new UDim(0, 12),
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "AlertBadge",
								LayoutOrder: 1,
								Size: UDim2.fromOffset(36, 36),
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
										Color: BUTTON_STYLES.PrimaryYellow.defaultGradient,
										Rotation: 90,
									}),
									Fusion.New(
										scope,
										"ImageLabel",
									)({
										AnchorPoint: new Vector2(0.5, 0.5),
										Position: UDim2.fromScale(0.5, 0.5),
										Size: UDim2.fromOffset(20, 20),
										BackgroundTransparency: 1,
										Image: UI_ASSETS.alert,
										ImageColor3: COLORS.textDark,
										ScaleType: Enum.ScaleType.Fit,
									}),
								],
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								LayoutOrder: 2,
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: confirmTitle,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.headingSection,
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
						uiAnimations: uiAnims,
						onActivated: () => {
							const req = Fusion.peek(store.confirmDialog);
							store.closeConfirm();
							req?.onCancel?.();
						},
					}),
				],
			}),
			// Dark message box
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "MessageBox",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 84),
				BackgroundColor3: COLORS.slotSurface,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.messageBox),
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
						"UIPadding",
					)({
						PaddingTop: new UDim(0, 12),
						PaddingBottom: new UDim(0, 12),
						PaddingLeft: new UDim(0, 20),
						PaddingRight: new UDim(0, 20),
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: confirmMessage,
						TextColor3: COLORS.textSecondary,
						TextSize: TYPE.bodyDefault,
						TextWrapped: true,
					}),
				],
			}),
			// Footer action buttons
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PopupFooter",
				LayoutOrder: 3,
				Size: new UDim2(1, 0, 0, 56),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 16),
					}),
					ChunkyButton(scope, {
						label: cancelLabel,
						variant: "SecondaryPurple",
						size: UDim2.fromOffset(196, 52),
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: () => {
							const req = Fusion.peek(store.confirmDialog);
							store.closeConfirm();
							req?.onCancel?.();
						},
					}),
					ChunkyButton(scope, {
						label: confirmLabel,
						variant: "SuccessGreen",
						size: UDim2.fromOffset(196, 52),
						layoutOrder: 2,
						uiAnimations: uiAnims,
						onActivated: () => {
							const req = Fusion.peek(store.confirmDialog);
							store.closeConfirm();
							req?.onConfirm();
						},
					}),
				],
			}),
		],
	});

	attachUniformFitScale(scope, confirmPopupCard, new Vector2(540, 275));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "NotificationsAndPopupsOverlay",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		[Fusion.Children]: [
			toastStack,
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ConfirmationBackdrop",
				Size: UDim2.fromScale(1, 1),
				BackgroundTransparency: 1,
				Visible: confirmVisible,
				ZIndex: 20,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"TextButton",
					)({
						Name: "ConfirmDimScrim",
						Size: UDim2.fromScale(1, 1),
						BackgroundColor3: COLORS.dimScrim,
						BackgroundTransparency: 0.35,
						BorderSizePixel: 0,
						Text: "",
						AutoButtonColor: false,
						ZIndex: 21,
						[Fusion.OnEvent("Activated")]: () => {
							const req = Fusion.peek(store.confirmDialog);
							store.closeConfirm();
							req?.onCancel?.();
						},
					}),
					confirmPopupCard,
				],
			}),
		],
	});
}
