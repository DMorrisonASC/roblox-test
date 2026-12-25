import Fusion from "@rbxts/fusion-3.0";
import { StatusPill } from "client/ui/components/StatusPill";
import { getSkillDisplayInfo } from "client/ui/dataProvider";
import { attachFullBleedHudScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SHADOW, STROKE, TYPE, verticalGradient } from "client/ui/theme";
import type { UiStore } from "client/ui/uiStore";
import { isPowerId } from "shared/dontSpillIt/powers";
import { UI_ASSETS } from "shared/uiAssets";

const SOUP_GRADIENT_HEALTHY = verticalGradient("#7CF533", "#27B814");
const SOUP_GRADIENT_CAUTION = verticalGradient("#FFF066", "#FF9900");
const SOUP_GRADIENT_CRITICAL = verticalGradient("#FF5C6C", "#E62E43");

// Screen 06 — Gameplay HUD (Figma 7:579) + live bottom-center Soup Meter.
// Keeps 100% of the viewport center unobstructed while showing authoritative
// server soup percentage, spill delta callouts, hand selection, and steady mode.
export function GameplayHud(
	scope: Fusion.Scope<typeof Fusion>,
	store: UiStore,
	parentGui: ScreenGui,
): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeScreen) === "GameplayHud");
	const uiAnims = store.settings.uiAnimations;
	const settingsHovered = Fusion.Value(scope, false);
	const settingsScale = Fusion.Computed(scope, (use) => (use(settingsHovered) ? 1.08 : 1));
	const animTween = Fusion.Computed(scope, (use) =>
		use(uiAnims) ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0),
	);
	const fillTween = Fusion.Computed(scope, (use) =>
		use(uiAnims) ? new TweenInfo(0.14, Enum.EasingStyle.Quad, Enum.EasingDirection.Out) : new TweenInfo(0),
	);

	const soupRatio = Fusion.Computed(scope, (use) => math.clamp(use(store.soupPercent) / 100, 0, 1));
	const soupFillSize = Fusion.Computed(scope, (use) => UDim2.fromScale(use(soupRatio), 1));
	const soupPctText = Fusion.Computed(scope, (use) => {
		const qualified = use(store.soupQualified);
		const eliminated = use(store.soupEliminated);
		const pct = use(store.soupPercent);
		if (qualified) {
			return "WIN!";
		}
		if (eliminated || pct <= 0) {
			return "0%";
		}
		return string.format("%d%%", math.floor(pct + 0.5));
	});
	const soupFillGradient = Fusion.Computed(scope, (use) => {
		const qualified = use(store.soupQualified);
		const eliminated = use(store.soupEliminated);
		const pct = use(store.soupPercent);
		if (qualified) {
			return SOUP_GRADIENT_HEALTHY;
		}
		if (eliminated || pct <= 25) {
			return SOUP_GRADIENT_CRITICAL;
		}
		if (pct <= 55) {
			return SOUP_GRADIENT_CAUTION;
		}
		return SOUP_GRADIENT_HEALTHY;
	});

	const spillBadgeVisible = Fusion.Value(scope, false);
	const spillBadgeText = Fusion.Value(scope, "");
	let spillHideVersion = 0;
	const spillObserver = Fusion.Observer(scope, store.lastSpillSeq).onChange(() => {
		const seq = Fusion.peek(store.lastSpillSeq);
		const delta = Fusion.peek(store.lastSpillDelta);
		if (seq <= 0 || delta < 0.5) {
			return;
		}
		spillHideVersion += 1;
		const myVersion = spillHideVersion;
		spillBadgeText.set(string.format("-%d%%", math.max(1, math.floor(delta + 0.5))));
		spillBadgeVisible.set(true);
		task.delay(0.85, () => {
			if (spillHideVersion === myVersion) {
				spillBadgeVisible.set(false);
			}
		});
	});
	scope.push(spillObserver);

	const leftHandBg = Fusion.Computed(scope, (use) =>
		use(store.soupHand) === "Left" ? COLORS.ctaYellow : COLORS.slotSurface,
	);
	const leftHandTextCol = Fusion.Computed(scope, (use) =>
		use(store.soupHand) === "Left" ? COLORS.textDark : COLORS.textSecondary,
	);
	const rightHandBg = Fusion.Computed(scope, (use) =>
		use(store.soupHand) === "Right" ? COLORS.ctaYellow : COLORS.slotSurface,
	);
	const rightHandTextCol = Fusion.Computed(scope, (use) =>
		use(store.soupHand) === "Right" ? COLORS.textDark : COLORS.textSecondary,
	);
	const steadyChipBg = Fusion.Computed(scope, (use) =>
		use(store.steadyActive) ? COLORS.ctaGreen : COLORS.slotSurface,
	);
	const steadyChipTextCol = Fusion.Computed(scope, (use) =>
		use(store.steadyActive) ? COLORS.textDark : COLORS.textMuted,
	);

	const roundText = Fusion.Computed(scope, (use) => {
		if (use(store.previewMode)) {
			return "Round 3/5";
		}
		if (use(store.roundPaused)) {
			return `Paused • ${use(store.countdownText)}`;
		}
		return `In Round • ${use(store.countdownText)}`;
	});

	const playersText = Fusion.Computed(scope, (use) => {
		const count = use(store.playerCount);
		return count === 1 ? "1 Player" : `${count} Players`;
	});

	const heldPowerInfo = Fusion.Computed(scope, (use) => {
		const id = use(store.heldPowerId);
		return isPowerId(id) ? getSkillDisplayInfo(id) : undefined;
	});

	const skillButtonTitle = Fusion.Computed(scope, (use) => {
		const held = use(heldPowerInfo);
		if (held !== undefined) {
			return held.name;
		}
		const readyAt = use(store.powerReadyAt);
		const nowServer = use(store.serverNowOffset);
		if (readyAt > nowServer) {
			const remaining = math.ceil(readyAt - nowServer);
			return `Charging ${remaining}s`;
		}
		const equipped = use(store.equippedSkillId);
		if (isPowerId(equipped)) {
			return getSkillDisplayInfo(equipped).name;
		}
		return "Skill";
	});

	const skillButtonIcon = Fusion.Computed(scope, (use) => {
		const held = use(heldPowerInfo);
		if (held !== undefined) {
			return UI_ASSETS[held.assetKey];
		}
		const equipped = use(store.equippedSkillId);
		if (isPowerId(equipped)) {
			return UI_ASSETS[getSkillDisplayInfo(equipped).assetKey];
		}
		return UI_ASSETS.powers;
	});

	const skillButtonReady = Fusion.Computed(scope, (use) => use(heldPowerInfo) !== undefined);
	const skillButtonStroke = Fusion.Computed(scope, (use) => {
		if (use(store.shieldActive) || use(store.superSpeedActive)) {
			return COLORS.accentCyan;
		}
		return use(skillButtonReady) ? COLORS.ctaYellow : COLORS.outlineHeavy;
	});

	const slapReadyLabel = Fusion.Computed(scope, (use) => {
		const endsAt = use(store.slapCooldownEndsAt);
		const remaining = endsAt - os.clock();
		// serverNowOffset updates every 0.2s so this Computed ticks while cooling down.
		void use(store.serverNowOffset);
		if (remaining > 0.05) {
			return string.format("SLAP %.1fs", remaining);
		}
		return "SLAP [F]";
	});

	const root = Fusion.New(scope, "Frame")({
		Name: "GameplayHud",
		BackgroundTransparency: 1,
		Visible: visible,
		[Fusion.Children]: [
			Fusion.New(scope, "Frame")({
				Name: "TopGameplayHud",
				Position: UDim2.fromOffset(0, 12),
				Size: new UDim2(1, 0, 0, 62),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(scope, "UIPadding")({
						PaddingLeft: new UDim(0, 24),
						PaddingRight: new UDim(0, 24),
					}),
					Fusion.New(scope, "UIListLayout")({
						FillDirection: Enum.FillDirection.Horizontal,
						HorizontalFlex: Enum.UIFlexAlignment.SpaceBetween,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
					}),
					// Left group: Round/Time pill + Pause/Settings icon button
					Fusion.New(scope, "Frame")({
						Name: "LeftHudGroup",
						LayoutOrder: 1,
						Size: UDim2.fromScale(0, 0),
						AutomaticSize: Enum.AutomaticSize.XY,
						BackgroundTransparency: 1,
						[Fusion.Children]: [
							Fusion.New(scope, "UIListLayout")({
								FillDirection: Enum.FillDirection.Horizontal,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 10),
							}),
							StatusPill(scope, {
								name: "RoundPill",
								assetKey: "trophy",
								text: roundText,
								layoutOrder: 1,
							}),
							Fusion.New(scope, "TextButton")({
								Name: "PauseSettingsButton",
								LayoutOrder: 2,
								Size: UDim2.fromOffset(42, 42),
								BackgroundColor3: COLORS.panelDeep,
								BackgroundTransparency: 0.08,
								BorderSizePixel: 0,
								Text: "",
								AutoButtonColor: false,
								Selectable: true,
								[Fusion.OnEvent("MouseEnter")]: () => settingsHovered.set(true),
								[Fusion.OnEvent("MouseLeave")]: () => settingsHovered.set(false),
								[Fusion.OnEvent("Activated")]: () => store.openModal("Settings"),
								[Fusion.Children]: [
									Fusion.New(scope, "UIScale")({
										Scale: Fusion.Tween(scope, settingsScale, animTween),
									}),
									Fusion.New(scope, "UICorner")({
										CornerRadius: new UDim(0, RADIUS.pill),
									}),
									Fusion.New(scope, "UIStroke")({
										ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
										Color: COLORS.outlineHeavy,
										Thickness: STROKE.standard,
									}),
									Fusion.New(scope, "ImageLabel")({
										AnchorPoint: new Vector2(0.5, 0.5),
										Position: UDim2.fromScale(0.5, 0.5),
										Size: UDim2.fromOffset(22, 22),
										BackgroundTransparency: 1,
										Image: UI_ASSETS.settings,
										ScaleType: Enum.ScaleType.Fit,
									}),
								],
							}),
						],
					}),
					// Center banner pill: Don't Spill It!
					Fusion.New(scope, "Frame")({
						Name: "BannerDontSpillIt",
						LayoutOrder: 2,
						Size: UDim2.fromScale(0, 0),
						AutomaticSize: Enum.AutomaticSize.XY,
						BackgroundColor3: COLORS.white,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({
								CornerRadius: new UDim(0, RADIUS.pill),
							}),
							Fusion.New(scope, "UIStroke")({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(scope, "UIGradient")({
								Color: GRADIENTS.gameplayBanner,
								Rotation: 90,
							}),
							Fusion.New(scope, "Frame")({
								Name: "TopHighlight",
								AnchorPoint: new Vector2(0.5, 0),
								Position: new UDim2(0.5, 0, 0, 3),
								Size: new UDim2(1, -28, 0, 8),
								BackgroundColor3: COLORS.white,
								BackgroundTransparency: SHADOW.innerRimTransparency,
								BorderSizePixel: 0,
								[Fusion.Children]: [
									Fusion.New(scope, "UICorner")({
										CornerRadius: new UDim(0, RADIUS.pill),
									}),
								],
							}),
							Fusion.New(scope, "UIPadding")({
								PaddingTop: new UDim(0, 10),
								PaddingBottom: new UDim(0, 10),
								PaddingLeft: new UDim(0, 28),
								PaddingRight: new UDim(0, 28),
							}),
							Fusion.New(scope, "TextLabel")({
								Size: new UDim2(0, 0, 0, 22),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: "Don't Spill It!",
								TextColor3: COLORS.ctaYellow,
								TextSize: TYPE.headingCard,
								[Fusion.Children]: [
									Fusion.New(scope, "UIStroke")({
										ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
										Color: COLORS.textOutline,
										Thickness: STROKE.textOutline,
									}),
								],
							}),
						],
					}),
					// Right group: Players pill
					StatusPill(scope, {
						name: "PlayersPill",
						assetKey: "players",
						text: playersText,
						layoutOrder: 3,
					}),
				],
			}),
			// Bottom-center live Soup Percentage Meter + Hand & Steady controls
			Fusion.New(scope, "Frame")({
				Name: "SoupMeterContainer",
				AnchorPoint: new Vector2(0.5, 1),
				Position: new UDim2(0.5, 0, 1, -18),
				Size: UDim2.fromOffset(520, 74),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					// Spill delta callout (-X%) above right shoulder on soup loss
					Fusion.New(scope, "TextLabel")({
						Name: "SpillDeltaLabel",
						AnchorPoint: new Vector2(1, 1),
						Position: new UDim2(1, -12, 0, -2),
						Size: UDim2.fromOffset(110, 26),
						BackgroundTransparency: 1,
						Visible: spillBadgeVisible,
						FontFace: FONT_FACE,
						Text: spillBadgeText,
						TextColor3: COLORS.dangerRed,
						TextSize: TYPE.headingSection,
						TextXAlignment: Enum.TextXAlignment.Right,
						ZIndex: 5,
						[Fusion.Children]: [
							Fusion.New(scope, "UIStroke")({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
								Color: COLORS.textOutline,
								Thickness: STROKE.textOutline,
							}),
						],
					}),
					// Outer glossy shell
					Fusion.New(scope, "Frame")({
						Name: "MeterShell",
						Size: UDim2.fromScale(1, 1),
						BackgroundColor3: COLORS.panelBase,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({
								CornerRadius: new UDim(0, RADIUS.card),
							}),
							Fusion.New(scope, "UIStroke")({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(scope, "UIGradient")({
								Color: GRADIENTS.modalPanel,
								Rotation: 90,
							}),
							Fusion.New(scope, "UIPadding")({
								PaddingLeft: new UDim(0, 14),
								PaddingRight: new UDim(0, 14),
								PaddingTop: new UDim(0, 10),
								PaddingBottom: new UDim(0, 10),
							}),
							Fusion.New(scope, "UIListLayout")({
								FillDirection: Enum.FillDirection.Horizontal,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 12),
							}),
							// Left: Hand switch (L / R) + Steady chip
							Fusion.New(scope, "Frame")({
								Name: "ControlsGroup",
								LayoutOrder: 1,
								Size: new UDim2(0, 0, 1, 0),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(scope, "UIListLayout")({
										FillDirection: Enum.FillDirection.Vertical,
										VerticalAlignment: Enum.VerticalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
										Padding: new UDim(0, 4),
									}),
									Fusion.New(scope, "Frame")({
										Name: "HandRow",
										LayoutOrder: 1,
										Size: UDim2.fromScale(0, 0),
										AutomaticSize: Enum.AutomaticSize.XY,
										BackgroundTransparency: 1,
										[Fusion.Children]: [
											Fusion.New(scope, "UIListLayout")({
												FillDirection: Enum.FillDirection.Horizontal,
												VerticalAlignment: Enum.VerticalAlignment.Center,
												SortOrder: Enum.SortOrder.LayoutOrder,
												Padding: new UDim(0, 4),
											}),
											Fusion.New(scope, "TextButton")({
												Name: "LeftHandButton",
												LayoutOrder: 1,
												Size: UDim2.fromOffset(32, 26),
												BackgroundColor3: leftHandBg,
												BorderSizePixel: 0,
												FontFace: FONT_FACE,
												Text: "L",
												TextColor3: leftHandTextCol,
												TextSize: TYPE.bodySmall,
												AutoButtonColor: false,
												[Fusion.OnEvent("Activated")]: () => store.selectSoupHand("Left"),
												[Fusion.Children]: [
													Fusion.New(scope, "UICorner")({
														CornerRadius: new UDim(0, 8),
													}),
													Fusion.New(scope, "UIStroke")({
														ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
														Color: COLORS.outlineHeavy,
														Thickness: STROKE.thin,
													}),
												],
											}),
											Fusion.New(scope, "TextButton")({
												Name: "RightHandButton",
												LayoutOrder: 2,
												Size: UDim2.fromOffset(32, 26),
												BackgroundColor3: rightHandBg,
												BorderSizePixel: 0,
												FontFace: FONT_FACE,
												Text: "R",
												TextColor3: rightHandTextCol,
												TextSize: TYPE.bodySmall,
												AutoButtonColor: false,
												[Fusion.OnEvent("Activated")]: () => store.selectSoupHand("Right"),
												[Fusion.Children]: [
													Fusion.New(scope, "UICorner")({
														CornerRadius: new UDim(0, 8),
													}),
													Fusion.New(scope, "UIStroke")({
														ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
														Color: COLORS.outlineHeavy,
														Thickness: STROKE.thin,
													}),
												],
											}),
											Fusion.New(scope, "TextLabel")({
												Name: "HandHint",
												LayoutOrder: 3,
												Size: UDim2.fromOffset(24, 26),
												BackgroundTransparency: 1,
												FontFace: FONT_FACE,
												Text: "[H]",
												TextColor3: COLORS.textMuted,
												TextSize: TYPE.badgeLabel,
											}),
										],
									}),
									Fusion.New(scope, "TextButton")({
										Name: "SteadyChip",
										LayoutOrder: 2,
										Size: UDim2.fromOffset(108, 22),
										BackgroundColor3: steadyChipBg,
										BorderSizePixel: 0,
										Text: "",
										AutoButtonColor: false,
										[Fusion.OnEvent("MouseButton1Down")]: () => store.setSteady(true),
										[Fusion.OnEvent("MouseButton1Up")]: () => store.setSteady(false),
										[Fusion.OnEvent("MouseLeave")]: () => store.setSteady(false),
										[Fusion.Children]: [
											Fusion.New(scope, "UICorner")({
												CornerRadius: new UDim(0, RADIUS.pill),
											}),
											Fusion.New(scope, "UIStroke")({
												ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
												Color: COLORS.outlineHeavy,
												Thickness: STROKE.thin,
											}),
											Fusion.New(scope, "TextLabel")({
												Size: UDim2.fromScale(1, 1),
												BackgroundTransparency: 1,
												FontFace: FONT_FACE,
												Text: "STEADY [SHF/G]",
												TextColor3: steadyChipTextCol,
												TextSize: TYPE.badgeLabel,
											}),
										],
									}),
								],
							}),
							// Center: SOUP progress trough + fill bar
							Fusion.New(scope, "Frame")({
								Name: "BarSection",
								LayoutOrder: 2,
								Size: new UDim2(0, 290, 1, 0),
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(scope, "UIFlexItem")({
										FlexMode: Enum.UIFlexMode.Fill,
									}),
									Fusion.New(scope, "TextLabel")({
										Name: "SoupTitle",
										Position: UDim2.fromOffset(2, 0),
										Size: new UDim2(1, 0, 0, 18),
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: "SOUP",
										TextColor3: COLORS.ctaYellow,
										TextSize: TYPE.bodyDefault,
										TextXAlignment: Enum.TextXAlignment.Left,
										[Fusion.Children]: [
											Fusion.New(scope, "UIStroke")({
												ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
												Color: COLORS.textOutline,
												Thickness: STROKE.thin,
											}),
										],
									}),
									Fusion.New(scope, "Frame")({
										Name: "BarTrough",
										Position: UDim2.fromOffset(0, 20),
										Size: new UDim2(1, 0, 1, -22),
										BackgroundColor3: COLORS.slotSurface,
										BorderSizePixel: 0,
										ClipsDescendants: true,
										[Fusion.Children]: [
											Fusion.New(scope, "UICorner")({
												CornerRadius: new UDim(0, RADIUS.sm),
											}),
											Fusion.New(scope, "UIStroke")({
												ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
												Color: COLORS.outlineHeavy,
												Thickness: STROKE.standard,
											}),
											Fusion.New(scope, "Frame")({
												Name: "BarFill",
												Size: Fusion.Tween(scope, soupFillSize, fillTween),
												BackgroundColor3: COLORS.white,
												BorderSizePixel: 0,
												[Fusion.Children]: [
													Fusion.New(scope, "UICorner")({
														CornerRadius: new UDim(0, RADIUS.sm),
													}),
													Fusion.New(scope, "UIGradient")({
														Color: soupFillGradient,
														Rotation: 90,
													}),
												],
											}),
										],
									}),
								],
							}),
							// Right: Live Percentage Readout
							Fusion.New(scope, "TextLabel")({
								Name: "SoupPercentLabel",
								LayoutOrder: 3,
								Size: UDim2.fromOffset(88, 52),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: soupPctText,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.headingModal,
								TextXAlignment: Enum.TextXAlignment.Right,
								[Fusion.Children]: [
									Fusion.New(scope, "UIStroke")({
										ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
										Color: COLORS.textOutline,
										Thickness: STROKE.textOutline,
									}),
								],
							}),
						],
					}),
				],
			}),
			// Bottom-right Action Dock: [F] Slap + [E] Skill
			Fusion.New(scope, "Frame")({
				Name: "ActionDock",
				AnchorPoint: new Vector2(1, 1),
				Position: new UDim2(1, -24, 1, -18),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(scope, "UIListLayout")({
						FillDirection: Enum.FillDirection.Horizontal,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 12),
					}),
					Fusion.New(scope, "TextButton")({
						Name: "SlapActionButton",
						LayoutOrder: 1,
						Size: UDim2.fromOffset(116, 74),
						BackgroundColor3: COLORS.panelBase,
						BorderSizePixel: 0,
						Text: "",
						AutoButtonColor: false,
						[Fusion.OnEvent("Activated")]: () => store.triggerSlap(),
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({
								CornerRadius: new UDim(0, RADIUS.card),
							}),
							Fusion.New(scope, "UIStroke")({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(scope, "UIGradient")({
								Color: GRADIENTS.modalPanel,
								Rotation: 90,
							}),
							Fusion.New(scope, "TextLabel")({
								AnchorPoint: new Vector2(0.5, 0.5),
								Position: UDim2.fromScale(0.5, 0.5),
								Size: new UDim2(1, -12, 0, 32),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: slapReadyLabel,
								TextColor3: COLORS.ctaYellow,
								TextSize: TYPE.bodyDefault,
								[Fusion.Children]: [
									Fusion.New(scope, "UIStroke")({
										ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
										Color: COLORS.textOutline,
										Thickness: STROKE.textOutline,
									}),
								],
							}),
						],
					}),
					Fusion.New(scope, "TextButton")({
						Name: "SkillActionButton",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(138, 74),
						BackgroundColor3: COLORS.panelBase,
						BorderSizePixel: 0,
						Text: "",
						AutoButtonColor: false,
						[Fusion.OnEvent("Activated")]: () => store.triggerUsePower(),
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({
								CornerRadius: new UDim(0, RADIUS.card),
							}),
							Fusion.New(scope, "UIStroke")({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: skillButtonStroke,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(scope, "UIGradient")({
								Color: GRADIENTS.modalPanel,
								Rotation: 90,
							}),
							Fusion.New(scope, "ImageLabel")({
								AnchorPoint: new Vector2(0.5, 0),
								Position: new UDim2(0.5, 0, 0, 8),
								Size: UDim2.fromOffset(32, 32),
								BackgroundTransparency: 1,
								Image: skillButtonIcon,
								ImageTransparency: Fusion.Computed(scope, (use) =>
									use(skillButtonReady) ? 0 : 0.45,
								),
								ScaleType: Enum.ScaleType.Fit,
							}),
							Fusion.New(scope, "TextLabel")({
								AnchorPoint: new Vector2(0.5, 1),
								Position: new UDim2(0.5, 0, 1, -6),
								Size: new UDim2(1, -12, 0, 22),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: Fusion.Computed(scope, (use) => `[E] ${use(skillButtonTitle)}`),
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.badgeLabel,
								TextTruncate: Enum.TextTruncate.AtEnd,
								[Fusion.Children]: [
									Fusion.New(scope, "UIStroke")({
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
		],
	});

	attachFullBleedHudScale(scope, root, parentGui);
	return root;
}
