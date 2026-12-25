import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { CloseButton } from "client/ui/components/CloseButton";
import { attachUniformFitScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SPACE, STROKE, TYPE } from "client/ui/theme";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

const MENU_ANIM_DURATION = 0.16;

// Screen 02 — Main Menu Overlay (Figma 6:201).
// Non-destructive modal overlay opened from the Lobby HUD MENU button: keeps
// the live 3D multiplayer lobby visible behind a semi-transparent dimmed scrim,
// and uses the same AFK intent as the lobby. Only InTournament confirms a
// place on the current roster once voting has begun.
export function MainMenuScreen(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const isOpen = Fusion.Computed(scope, (use) => use(store.activeModal) === "MainMenu");
	const uiAnims = store.settings.uiAnimations;
	const renderedVisible = Fusion.Value(scope, Fusion.peek(isOpen));

	let animToken = 0;
	const openObserver = Fusion.Observer(scope, isOpen);
	scope.push(
		openObserver.onBind(() => {
			animToken += 1;
			const myToken = animToken;
			if (Fusion.peek(isOpen)) {
				renderedVisible.set(true);
				return;
			}
			if (!Fusion.peek(uiAnims)) {
				renderedVisible.set(false);
				return;
			}
			// Keep the backdrop mounted long enough for the scale-down and
			// scrim fade-out tweens to finish before hiding the layer.
			task.delay(MENU_ANIM_DURATION, () => {
				if (myToken === animToken && !Fusion.peek(isOpen)) {
					renderedVisible.set(false);
				}
			});
		}),
	);

	const popTarget = Fusion.Computed(scope, (use) => (use(isOpen) ? 1 : 0.92));
	const scrimAlphaTarget = Fusion.Computed(scope, (use) => (use(isOpen) ? 0.45 : 1));
	const popTweenInfo = Fusion.Computed(scope, (use) =>
		use(uiAnims)
			? new TweenInfo(MENU_ANIM_DURATION, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
			: new TweenInfo(0),
	);
	const scrimTweenInfo = Fusion.Computed(scope, (use) =>
		use(uiAnims)
			? new TweenInfo(MENU_ANIM_DURATION, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
			: new TweenInfo(0),
	);

	const playLabel = Fusion.Computed(scope, (use) => (use(store.enrolled) ? "SET AFK" : "RESUME PLAY"));
	const statusMessage = Fusion.Computed(scope, (use) => {
		if (use(store.rosterLocked)) return "Your AFK choice applies to the next tournament.";
		if (!use(store.enrolled)) return "AFK is on. Resume to enter the next tournament automatically.";
		if (!use(store.inTournament) && (use(store.roundPhase) !== "Lobby" || use(store.round) > 1))
			return "Enrolled for the next tournament.";
		return "Automatically enrolled. Set AFK to stay in the lobby.";
	});

	const menuComposition = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "MainMenuCompositionRoot",
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		Size: UDim2.fromOffset(460, 0),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 2,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "MainMenuPanel",
				Size: new UDim2(1, 0, 0, 0),
				AutomaticSize: Enum.AutomaticSize.Y,
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIScale",
					)({
						Scale: Fusion.Tween(scope, popTarget, popTweenInfo),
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
						PaddingTop: new UDim(0, 18),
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
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 12),
					}),
					// Header row: MENU title left, CloseButton right
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "MenuHeader",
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
								"TextLabel",
							)({
								Name: "MenuTitle",
								LayoutOrder: 1,
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: "MENU",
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
							CloseButton(scope, {
								layoutOrder: 2,
								uiAnimations: uiAnims,
								onActivated: () => store.closeModal(),
							}),
						],
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "BrandLogo",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(340, 124),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.brandLogo,
						ResampleMode: Enum.ResamplerMode.Default,
						ScaleType: Enum.ScaleType.Fit,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIAspectRatioConstraint",
							)({
								AspectRatio: 1024 / 374,
							}),
						],
					}),
					ChunkyButton(scope, {
						name: "PlayButton",
						label: playLabel,
						variant: "PrimaryYellow",
						assetKey: "play",
						size: UDim2.fromOffset(276, 66),
						fontSize: TYPE.buttonLg,
						layoutOrder: 3,
						uiAnimations: uiAnims,
						onActivated: store.toggleAfk,
					}),
					ChunkyButton(scope, {
						name: "ShopButton",
						label: "SHOP",
						variant: "SecondaryPurple",
						assetKey: "shop",
						size: UDim2.fromOffset(252, 54),
						layoutOrder: 4,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Shop"),
					}),
					ChunkyButton(scope, {
						name: "InventoryButton",
						label: "INVENTORY",
						variant: "SecondaryPurple",
						assetKey: "inventory",
						size: UDim2.fromOffset(252, 54),
						layoutOrder: 5,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Inventory"),
					}),
					ChunkyButton(scope, {
						name: "SettingsButton",
						label: "SETTINGS",
						variant: "SecondaryPurple",
						assetKey: "settings",
						size: UDim2.fromOffset(252, 54),
						layoutOrder: 6,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Settings"),
					}),
					// Explain whether AFK affects the current or next tournament.
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "PlayStatusBox",
						LayoutOrder: 7,
						Size: new UDim2(1, 0, 0, 0),
						AutomaticSize: Enum.AutomaticSize.Y,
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
								Color: COLORS.accentCyan,
								Thickness: STROKE.medium,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingTop: new UDim(0, SPACE.sm),
								PaddingBottom: new UDim(0, SPACE.sm),
								PaddingLeft: new UDim(0, SPACE.md),
								PaddingRight: new UDim(0, SPACE.md),
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "PlayStatusLabel",
								Size: new UDim2(1, 0, 0, 0),
								AutomaticSize: Enum.AutomaticSize.Y,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: statusMessage,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.bodySmall,
								TextWrapped: true,
							}),
						],
					}),
				],
			}),
		],
	});

	attachUniformFitScale(scope, menuComposition, new Vector2(460, 560));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "MainMenuScreenBackdrop",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: renderedVisible,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"TextButton",
			)({
				Name: "DimScrim",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: COLORS.dimScrim,
				BackgroundTransparency: Fusion.Tween(scope, scrimAlphaTarget, scrimTweenInfo),
				BorderSizePixel: 0,
				Text: "",
				AutoButtonColor: false,
				Active: isOpen,
				Modal: isOpen,
				ZIndex: 1,
				[Fusion.OnEvent("Activated")]: () => store.closeModal(),
			}),
			menuComposition,
		],
	});
}
