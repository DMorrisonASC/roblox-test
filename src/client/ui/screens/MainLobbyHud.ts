import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { CurrencyPill } from "client/ui/components/CurrencyPill";
import { QuickActionTile } from "client/ui/components/QuickActionTile";
import { formatIntegerWithCommas } from "client/ui/dataProvider";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { attachFullBleedHudScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SHADOW, SPACE, STROKE, TYPE } from "client/ui/theme";
import type { UiStore } from "client/ui/uiStore";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

const players = game.GetService("Players");

function createCircleIconButton(
	scope: Fusion.Scope<typeof Fusion>,
	name: string,
	assetKey: UiAssetKey,
	iconSize: number,
	layoutOrder: number,
	uiAnimations: Fusion.UsedAs<boolean>,
	onActivated: () => void,
): TextButton {
	const hovered = Fusion.Value(scope, false);
	const pressed = Fusion.Value(scope, false);
	const scale = Fusion.Computed(scope, (use) => {
		if (use(pressed)) {
			return 0.94;
		}
		if (use(hovered)) {
			return 1.07;
		}
		return 1;
	});
	const animTween = Fusion.Computed(scope, (use) =>
		use(uiAnimations) ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0),
	);

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: name,
		LayoutOrder: layoutOrder,
		Size: UDim2.fromOffset(60, 60),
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
		[Fusion.OnEvent("Activated")]: onActivated,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: Fusion.Tween(scope, scale, animTween),
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "DepthLip",
				Position: UDim2.fromOffset(0, 4),
				Size: new UDim2(1, 0, 1, -4),
				BackgroundColor3: COLORS.textOutline,
				BackgroundTransparency: 0.15,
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
				Name: "Face",
				Size: new UDim2(1, 0, 1, -4),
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
						Color: COLORS.white,
						Thickness: STROKE.standard,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: GRADIENTS.circleAction,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "TopHighlight",
						AnchorPoint: new Vector2(0.5, 0),
						Position: new UDim2(0.5, 0, 0, 3),
						Size: new UDim2(1, -18, 0, 8),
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
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(iconSize, iconSize),
						BackgroundTransparency: 1,
						Image: UI_ASSETS[assetKey],
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
		],
	});
}

// Screen 01 — Main Lobby HUD (Figma 6:2).
// Anchored into DontSpillItHudGui (CoreUISafeInsets) with attachFullBleedHudScale
// so the 1280x720 peripheral HUD stays clear of Roblox's topbar and scales
// seamlessly across 1920x1080, 1600x900, 1280x720, 1024x768, and mobile
// landscape/portrait without blocking the center 3D lobby or PLAY portal.
export function MainLobbyHud(scope: Fusion.Scope<typeof Fusion>, store: UiStore, parentGui: ScreenGui): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeScreen) === "LobbyHud");
	const uiAnims = store.settings.uiAnimations;

	// Fetch real local player avatar thumbnail asynchronously for bottom-left profile widget.
	const avatarThumb = Fusion.Value(scope, "");
	task.spawn(() => {
		const [ok, content] = pcall(() =>
			players.GetUserThumbnailAsync(
				players.LocalPlayer.UserId,
				Enum.ThumbnailType.HeadShot,
				Enum.ThumbnailSize.Size150x150,
			),
		);
		if (ok && typeIs(content, "string")) {
			avatarThumb.set(content);
		}
	});

	const coinsText = Fusion.Computed(scope, (use) => {
		const coins = use(store.coins);
		return coins === undefined ? "—" : formatIntegerWithCommas(coins);
	});

	// Main tracks achievements and wins. Reuse the profile bar for the fraction
	// of quests finished so no XP curve or second wallet is implied by the art.
	const winsText = Fusion.Computed(scope, (use) => {
		const wins = use(store.playerProfile)?.Wins;
		return wins === undefined ? "Chef" : wins === 1 ? "1 win" : `${formatIntegerWithCommas(wins)} wins`;
	});
	const total = CosmeticsCatalog.Achievements.size();
	const completed = Fusion.Computed(scope, (use) => {
		const achievements = use(store.playerProfile)?.Achievements;
		let count = 0;
		for (const [id] of CosmeticsCatalog.Achievements) if (achievements?.[id]) count++;
		return count;
	});
	const progressText = Fusion.Computed(scope, (use) => `${use(completed)} / ${total} Quests`);
	const progressFill = Fusion.Computed(scope, (use) => UDim2.fromScale(use(completed) / math.max(1, total), 1));
	const hasIncompleteQuests = Fusion.Computed(scope, (use) => use(completed) < total);
	const populationText = Fusion.Computed(
		scope,
		(use) => `${use(store.playerCount)} / ${DontSpillItConfig.MAX_PLAYERS}`,
	);

	const phaseHeading = Fusion.Computed(scope, (use) => {
		if (use(store.roundPaused)) {
			return "PAUSED";
		}
		const phase = use(store.roundPhase);
		if (phase === "Voting") {
			return "MAP VOTING";
		}
		if (phase === "Playing") {
			return "IN PROGRESS";
		}
		if (phase === "PostGame") {
			return "ROUND OVER";
		}
		return "INTERMISSION";
	});

	const phaseSubLabel = Fusion.Computed(scope, (use) => {
		const phase = use(store.roundPhase);
		if (phase === "Voting") {
			return "Voting Ends In:";
		}
		if (use(store.phase) === "COUNTDOWN") return "Race starts in";
		if (phase === "PostGame") return "Results end in";
		if (phase === "Playing") return "Round ends in";
		return use(store.countdownText) === "—" ? "Waiting for players" : "Map vote in";
	});

	const queueLabel = Fusion.Computed(scope, (use) => {
		if (use(store.rosterLocked)) return use(store.enrolled) ? "SET AFK FOR NEXT" : "AFK NEXT • RESUME";
		if (!use(store.enrolled)) return "AFK • RESUME PLAY";
		if (!use(store.inTournament) && (use(store.roundPhase) !== "Lobby" || use(store.round) > 1))
			return "NEXT UP • SET AFK";
		return "ENROLLED • SET AFK";
	});

	const root = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "MainLobbyHud",
		BackgroundTransparency: 1,
		Visible: visible,
		[Fusion.Children]: [
			// Top-Left: Brand Logo
			Fusion.New(
				scope,
				"ImageLabel",
			)({
				Name: "BrandLogo",
				Position: UDim2.fromOffset(14, 12),
				Size: UDim2.fromOffset(264, 96),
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

			// Top-Center: Server Status Panel (Players + Intermission + Countdown)
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ServerStatusPanel",
				Visible: Fusion.Computed(scope, (use) => use(store.roundPhase) !== "Voting"),
				AnchorPoint: new Vector2(0.5, 0),
				Position: new UDim2(0.5, 0, 0, 10),
				Size: UDim2.fromOffset(0, 86),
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
						Color: COLORS.outlineRimLight,
						Thickness: STROKE.heavy,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: GRADIENTS.serverStatus,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"UIPadding",
					)({
						PaddingTop: new UDim(0, 10),
						PaddingBottom: new UDim(0, 10),
						PaddingLeft: new UDim(0, 26),
						PaddingRight: new UDim(0, 26),
					}),
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 20),
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "PlayersGroup",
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
								Padding: new UDim(0, 10),
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								LayoutOrder: 1,
								Size: UDim2.fromOffset(36, 30),
								BackgroundTransparency: 1,
								Image: UI_ASSETS.lobbyPlayers,
								ScaleType: Enum.ScaleType.Fit,
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								LayoutOrder: 2,
								Size: UDim2.fromScale(0, 0),
								AutomaticSize: Enum.AutomaticSize.XY,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Vertical,
										HorizontalAlignment: Enum.HorizontalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 1,
										Size: new UDim2(0, 0, 0, 18),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: "Players",
										TextColor3: COLORS.textSecondary,
										TextSize: TYPE.bodySmall,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 2,
										Size: new UDim2(0, 0, 0, 22),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: populationText,
										TextColor3: COLORS.textPrimary,
										TextSize: 20,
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
						],
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "Divider",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(2, 46),
						BackgroundColor3: COLORS.outlineRimLight,
						BackgroundTransparency: 0.35,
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
						Name: "IntermissionColumn",
						LayoutOrder: 3,
						Size: UDim2.fromScale(0, 0),
						AutomaticSize: Enum.AutomaticSize.XY,
						BackgroundTransparency: 1,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Vertical,
								HorizontalAlignment: Enum.HorizontalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 4),
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								LayoutOrder: 1,
								Size: new UDim2(0, 0, 0, 28),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: phaseHeading,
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
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "CountdownRow",
								LayoutOrder: 2,
								Size: UDim2.fromScale(0, 0),
								AutomaticSize: Enum.AutomaticSize.XY,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Horizontal,
										VerticalAlignment: Enum.VerticalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
										Padding: new UDim(0, SPACE.sm),
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 1,
										Size: new UDim2(0, 0, 0, 18),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: phaseSubLabel,
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.bodySmall,
									}),
									Fusion.New(
										scope,
										"Frame",
									)({
										Name: "CountdownPill",
										LayoutOrder: 2,
										Size: new UDim2(0, 0, 0, 24),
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
												Thickness: STROKE.medium,
											}),
											Fusion.New(
												scope,
												"UIGradient",
											)({
												Color: GRADIENTS.countdownPill,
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
												Size: UDim2.fromScale(0, 1),
												AutomaticSize: Enum.AutomaticSize.X,
												BackgroundTransparency: 1,
												FontFace: FONT_FACE,
												Text: store.countdownText,
												TextColor3: COLORS.textPrimary,
												TextSize: TYPE.countdown,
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
								],
							}),
						],
					}),
				],
			}),

			// Top-Right: Currency Bar
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "CurrencyBar",
				AnchorPoint: new Vector2(1, 0),
				Position: new UDim2(1, -18, 0, 14),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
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
					CurrencyPill(scope, {
						name: "CoinsPill",
						assetKey: "coin",
						displayText: coinsText,
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onAddActivated: () => store.openModal("Shop"),
					}),
				],
			}),

			// Left Navigation Rail: Inventory, Shop, Fusion, Rewards
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "LeftNavigationRail",
				AnchorPoint: new Vector2(0, 0.5),
				Position: new UDim2(0, 18, 0.52, 0),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, SPACE.md),
					}),
					ChunkyButton(scope, {
						label: "Inventory",
						variant: "SecondaryPurple",
						assetKey: "inventory",
						size: UDim2.fromOffset(214, 60),
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Inventory"),
					}),
					ChunkyButton(scope, {
						label: "Shop",
						variant: "SecondaryPurple",
						assetKey: "shop",
						size: UDim2.fromOffset(214, 60),
						layoutOrder: 2,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Shop"),
					}),
					ChunkyButton(scope, {
						label: "Fusion",
						variant: "SecondaryPurple",
						assetKey: "fusion",
						size: UDim2.fromOffset(214, 60),
						layoutOrder: 3,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Fusion"),
					}),
					ChunkyButton(scope, {
						label: "Quests",
						variant: "SecondaryPurple",
						assetKey: "rewards",
						size: UDim2.fromOffset(214, 60),
						layoutOrder: 4,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Quests"),
					}),
				],
			}),

			// Right Event Widgets: Daily Rewards, Quests, Battle Pass
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "RightEventWidgets",
				AnchorPoint: new Vector2(1, 0.5),
				Position: new UDim2(1, -18, 0.48, 0),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						HorizontalAlignment: Enum.HorizontalAlignment.Right,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 14),
					}),
					QuickActionTile(scope, {
						name: "DailyRewardsTile",
						label: "Daily Rewards",
						assetKey: "rewards",
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: () => store.notifyBackendUnavailable("Daily Rewards"),
					}),
					QuickActionTile(scope, {
						name: "QuestsTile",
						label: "Quests",
						assetKey: "quests",
						showAlert: hasIncompleteQuests,
						layoutOrder: 2,
						uiAnimations: uiAnims,
						onActivated: () => store.openModal("Quests"),
					}),
					Fusion.New(
						scope,
						"TextButton",
					)({
						Name: "BattlePassTile",
						LayoutOrder: 3,
						Size: UDim2.fromScale(0, 0),
						AutomaticSize: Enum.AutomaticSize.XY,
						BackgroundColor3: COLORS.white,
						BorderSizePixel: 0,
						Text: "",
						AutoButtonColor: false,
						Selectable: true,
						[Fusion.OnEvent("Activated")]: () => store.notifyBackendUnavailable("Battle Pass"),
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
								Color: COLORS.outlineGold,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(
								scope,
								"UIGradient",
							)({
								Color: GRADIENTS.battlePass,
								Rotation: 90,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingTop: new UDim(0, 10),
								PaddingBottom: new UDim(0, 10),
								PaddingLeft: new UDim(0, 16),
								PaddingRight: new UDim(0, 20),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Horizontal,
								VerticalAlignment: Enum.VerticalAlignment.Center,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, 10),
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								LayoutOrder: 1,
								Size: UDim2.fromOffset(36, 36),
								BackgroundTransparency: 1,
								Image: UI_ASSETS.crown,
								ScaleType: Enum.ScaleType.Fit,
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								LayoutOrder: 2,
								Size: UDim2.fromScale(0, 0),
								AutomaticSize: Enum.AutomaticSize.XY,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Vertical,
										SortOrder: Enum.SortOrder.LayoutOrder,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 1,
										Size: new UDim2(0, 0, 0, 22),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: "Battle Pass",
										TextColor3: COLORS.ctaYellow,
										TextSize: TYPE.buttonMd,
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
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 2,
										Size: new UDim2(0, 0, 0, 18),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: "Coming soon",
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.buttonSm,
										TextXAlignment: Enum.TextXAlignment.Left,
									}),
								],
							}),
						],
					}),
				],
			}),

			// Bottom-left avatar, wins and quest progress
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PlayerProfileWidget",
				AnchorPoint: new Vector2(0, 1),
				Position: new UDim2(0, 18, 1, -18),
				Size: UDim2.fromOffset(356, 74),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "QuestBarTrack",
						Position: UDim2.fromOffset(50, 38),
						Size: UDim2.fromOffset(294, 28),
						BackgroundColor3: COLORS.slotSurface,
						BorderSizePixel: 0,
						ClipsDescendants: true,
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
								"Frame",
							)({
								Name: "QuestBarFill",
								Size: progressFill,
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
										"UIGradient",
									)({
										Color: GRADIENTS.xpFill,
										Rotation: 90,
									}),
								],
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "QuestText",
								Size: UDim2.fromScale(1, 1),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: progressText,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.bodySmall,
								ZIndex: 2,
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
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "WinsLabel",
						Position: UDim2.fromOffset(76, 2),
						Size: new UDim2(0, 200, 0, 26),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: winsText,
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.headingSection,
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
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "AvatarPortrait",
						Position: UDim2.fromOffset(0, 3),
						Size: UDim2.fromOffset(68, 68),
						BackgroundColor3: COLORS.panelBase,
						BorderSizePixel: 0,
						ClipsDescendants: true,
						ZIndex: 3,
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
								Color: COLORS.white,
								Thickness: STROKE.heavy,
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								Size: UDim2.fromScale(1, 1),
								BackgroundTransparency: 1,
								Image: avatarThumb,
								ScaleType: Enum.ScaleType.Crop,
							}),
						],
					}),
				],
			}),

			// Bottom-center auto-enrollment and AFK control
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PortalQueueBar",
				AnchorPoint: new Vector2(0.5, 1),
				Position: new UDim2(0.5, 0, 1, -18),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					ChunkyButton(scope, {
						label: queueLabel,
						variant: "PrimaryYellow",
						assetKey: "play",
						size: UDim2.fromOffset(288, 56),
						activeHighlight: store.enrolled,
						uiAnimations: uiAnims,
						onActivated: () => {
							store.toggleAfk();
						},
					}),
				],
			}),

			// Bottom-Right: Party/Social, Settings, MENU (opens Main Menu overlay)
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "BottomRightControls",
				AnchorPoint: new Vector2(1, 1),
				Position: new UDim2(1, -18, 1, -18),
				Size: UDim2.fromScale(0, 0),
				AutomaticSize: Enum.AutomaticSize.XY,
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
					createCircleIconButton(scope, "SocialButton", "social", 30, 1, uiAnims, () =>
						store.notifyBackendUnavailable("Party / Social"),
					),
					createCircleIconButton(scope, "SettingsButton", "settings", 32, 2, uiAnims, () =>
						store.openModal("Settings"),
					),
					ChunkyButton(scope, {
						name: "MenuButton",
						label: "MENU",
						variant: "SecondaryPurple",
						assetKey: "more",
						iconSize: 22,
						size: UDim2.fromOffset(144, 56),
						layoutOrder: 3,
						activeHighlight: Fusion.Computed(scope, (use) => use(store.activeModal) === "MainMenu"),
						uiAnimations: uiAnims,
						onActivated: () => store.toggleMainMenu(),
					}),
				],
			}),
		],
	});

	attachFullBleedHudScale(scope, root, parentGui);
	return root;
}
