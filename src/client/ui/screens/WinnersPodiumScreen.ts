import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { attachUniformFitScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, STROKE, TYPE, verticalGradient } from "client/ui/theme";
import type { WinnerEntry } from "client/ui/types";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

const players = game.GetService("Players");

interface PodiumTierSpec {
	readonly place: number;
	readonly layoutOrder: number;
	readonly width: number;
	readonly blockHeight: number;
	readonly avatarSize: number;
	readonly numberSize: number;
	readonly blockGradient: ColorSequence;
	readonly capColor: Color3;
}

const PODIUM_TIERS: ReadonlyArray<PodiumTierSpec> = [
	{
		place: 2,
		layoutOrder: 1,
		width: 226,
		blockHeight: 190,
		avatarSize: 78,
		numberSize: 78,
		blockGradient: verticalGradient("#C8C4DC", "#9B96B8"),
		capColor: COLORS.podiumSilverTop,
	},
	{
		place: 1,
		layoutOrder: 2,
		width: 244,
		blockHeight: 242,
		avatarSize: 92,
		numberSize: 96,
		blockGradient: verticalGradient("#FFD426", "#F59800"),
		capColor: COLORS.podiumGoldTop,
	},
	{
		place: 3,
		layoutOrder: 3,
		width: 226,
		blockHeight: 164,
		avatarSize: 74,
		numberSize: 74,
		blockGradient: verticalGradient("#F59549", "#C85B1C"),
		capColor: COLORS.podiumBronzeTop,
	},
];

// Build one podium column (avatar portrait + display name + optional reward
// line above the numbered pedestal block).
function createPodiumColumn(
	scope: Fusion.Scope<typeof Fusion>,
	tier: PodiumTierSpec,
	winnersState: Fusion.Value<ReadonlyArray<WinnerEntry>>,
): Frame {
	const entry = Fusion.Computed(scope, (use) => use(winnersState).find((w) => w.place === tier.place));
	const displayName = Fusion.Computed(scope, (use) => use(entry)?.displayName ?? "—");
	const rewardText = Fusion.Computed(scope, (use) => use(entry)?.rewardText ?? "");
	const hasReward = Fusion.Computed(scope, (use) => use(rewardText).size() > 0);
	const hasWinner = Fusion.Computed(scope, (use) => use(entry) !== undefined);

	const avatarUrl = Fusion.Value(scope, "");
	let lastFetchedUserId: number | undefined;

	const syncAvatar = (): void => {
		const current = Fusion.peek(entry);
		const uid = current?.userId;
		if (uid === undefined) {
			lastFetchedUserId = undefined;
			avatarUrl.set("");
			return;
		}
		if (uid === lastFetchedUserId) {
			return;
		}
		lastFetchedUserId = uid;
		avatarUrl.set("");
		task.spawn(() => {
			const [ok, url] = pcall(() =>
				players.GetUserThumbnailAsync(uid, Enum.ThumbnailType.HeadShot, Enum.ThumbnailSize.Size150x150),
			);
			if (ok && typeIs(url, "string") && lastFetchedUserId === uid) {
				avatarUrl.set(url);
			}
		});
	};

	const observer = Fusion.Observer(scope, entry);
	scope.push(observer.onBind(syncAvatar));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: `PodiumPlace_${tier.place}`,
		LayoutOrder: tier.layoutOrder,
		Size: new UDim2(0, tier.width, 0, 0),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Vertical,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalAlignment: Enum.VerticalAlignment.Bottom,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 8),
			}),
			// Player Avatar Circle
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PlayerAvatar",
				LayoutOrder: 1,
				Size: UDim2.fromOffset(tier.avatarSize, tier.avatarSize),
				BackgroundColor3: COLORS.panelBase,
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
						Color: tier.place === 1 ? COLORS.ctaYellow : COLORS.white,
						Thickness: STROKE.heavy,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						Image: avatarUrl,
						Visible: Fusion.Computed(scope, (use) => use(avatarUrl).size() > 0),
						ScaleType: Enum.ScaleType.Crop,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(math.floor(tier.avatarSize * 0.52), math.floor(tier.avatarSize * 0.52)),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.players,
						Visible: Fusion.Computed(scope, (use) => use(avatarUrl).size() === 0),
						ScaleType: Enum.ScaleType.Fit,
					}),
				],
			}),
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "WinnerName",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 24),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: displayName,
				TextColor3: Fusion.Computed(scope, (use) => (use(hasWinner) ? COLORS.textPrimary : COLORS.textMuted)),
				TextSize: TYPE.headingCard,
				TextTruncate: Enum.TextTruncate.AtEnd,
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
				Name: "RewardText",
				LayoutOrder: 3,
				Size: new UDim2(1, 0, 0, 18),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: rewardText,
				TextColor3: COLORS.ctaYellow,
				TextSize: TYPE.bodySmall,
				Visible: hasReward,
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
			// Numbered Pedestal Block
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PedestalBlock",
				LayoutOrder: 4,
				Size: UDim2.fromOffset(tier.width, tier.blockHeight),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				ClipsDescendants: true,
				[Fusion.Children]: [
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
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.modal,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: tier.blockGradient,
						Rotation: 90,
					}),
					// Top rim highlight strip matching Figma podium blocks
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "TopCap",
						Size: new UDim2(1, 0, 0, 18),
						BackgroundColor3: tier.capColor,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.medium,
							}),
						],
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "PlaceNumber",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.56),
						Size: UDim2.fromOffset(120, tier.numberSize + 10),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: tostring(tier.place),
						TextColor3: COLORS.textPrimary,
						TextSize: tier.numberSize,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
								Color: COLORS.textOutline,
								Thickness: STROKE.heavy,
							}),
						],
					}),
				],
			}),
		],
	});
}

// Screen 07 — Winners Podium (Figma 8:454).
// Finish order comes from ResultsUpdate. Returning to the lobby is independent
// from enrollment, so dismissing the podium leaves the AFK preference alone.
export function WinnersPodiumScreen(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeScreen) === "WinnersPodium");
	const uiAnims = store.settings.uiAnimations;
	const hasAnyWinners = Fusion.Computed(scope, (use) => !use(store.winners).isEmpty());

	const stageComposition = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "PodiumComposition",
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.5),
		Size: UDim2.fromOffset(1020, 660),
		BackgroundTransparency: 1,
		ZIndex: 2,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Vertical,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				VerticalFlex: Enum.UIFlexAlignment.SpaceBetween,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 12),
			}),
			// Crown + WINNERS! Header
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "WinnersHeader",
				LayoutOrder: 1,
				Size: new UDim2(1, 0, 0, 118),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 2),
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "CrownIcon",
						LayoutOrder: 1,
						Size: UDim2.fromOffset(52, 52),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.crown,
						ScaleType: Enum.ScaleType.Fit,
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "WinnersTitle",
						LayoutOrder: 2,
						Size: new UDim2(0, 500, 0, 62),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: Fusion.Computed(scope, (use) => (use(hasAnyWinners) ? "WINNERS!" : "RESULTS")),
						TextColor3: COLORS.white,
						TextSize: TYPE.displayWinners,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIGradient",
							)({
								Color: GRADIENTS.winnersText,
								Rotation: 90,
							}),
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
								Color: COLORS.textOutline,
								Thickness: STROKE.heavy,
							}),
						],
					}),
				],
			}),
			// Honest status line when real round ended with no recorded finishers
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "NoFinishersNotice",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 22),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: "No finishers recorded this round.",
				TextColor3: COLORS.textSecondary,
				TextSize: TYPE.bodyDefault,
				Visible: Fusion.Computed(scope, (use) => !use(hasAnyWinners)),
			}),
			// 2 - 1 - 3 Podium Columns
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PodiumStageRow",
				LayoutOrder: 3,
				Size: new UDim2(1, 0, 0, 388),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						VerticalAlignment: Enum.VerticalAlignment.Bottom,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 20),
					}),
					...PODIUM_TIERS.map((tier) => createPodiumColumn(scope, tier, store.winners)),
				],
			}),
			// AFK preference and lobby return are separate actions.
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PodiumActions",
				LayoutOrder: 4,
				Size: new UDim2(1, 0, 0, 62),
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
						Padding: new UDim(0, 18),
					}),
					ChunkyButton(scope, {
						label: Fusion.Computed(scope, (use) => (use(store.enrolled) ? "Set AFK" : "Resume Play")),
						variant: "PrimaryYellow",
						assetKey: "play",
						size: UDim2.fromOffset(216, 56),
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: store.toggleAfk,
					}),
					ChunkyButton(scope, {
						label: "Lobby",
						variant: "SecondaryPurple",
						size: UDim2.fromOffset(216, 56),
						layoutOrder: 2,
						uiAnimations: uiAnims,
						onActivated: store.returnToLobby,
					}),
				],
			}),
		],
	});

	attachUniformFitScale(scope, stageComposition, new Vector2(1020, 660));

	const confettiChips: ReadonlyArray<{ x: number; y: number; rot: number; color: Color3; w: number; h: number }> = [
		{ x: 0.14, y: 0.18, rot: 22, color: COLORS.accentPink, w: 18, h: 10 },
		{ x: 0.28, y: 0.26, rot: -18, color: COLORS.accentCyan, w: 14, h: 10 },
		{ x: 0.21, y: 0.43, rot: 35, color: COLORS.ctaYellow, w: 12, h: 12 },
		{ x: 0.18, y: 0.64, rot: -28, color: COLORS.accentCyan, w: 16, h: 9 },
		{ x: 0.74, y: 0.16, rot: -24, color: COLORS.ctaYellow, w: 18, h: 10 },
		{ x: 0.86, y: 0.34, rot: 19, color: COLORS.ctaGreen, w: 14, h: 10 },
		{ x: 0.8, y: 0.44, rot: -14, color: COLORS.accentPink, w: 13, h: 13 },
		{ x: 0.85, y: 0.66, rot: 28, color: COLORS.ctaYellow, w: 15, h: 9 },
	];

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "WinnersPodiumScreen",
		Size: UDim2.fromScale(1, 1),
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		ClipsDescendants: true,
		Visible: visible,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIGradient",
			)({
				Color: GRADIENTS.podiumBg,
				Rotation: 90,
			}),
			...confettiChips.map((chip, idx) =>
				Fusion.New(
					scope,
					"Frame",
				)({
					Name: `Confetti_${idx + 1}`,
					AnchorPoint: new Vector2(0.5, 0.5),
					Position: UDim2.fromScale(chip.x, chip.y),
					Size: UDim2.fromOffset(chip.w, chip.h),
					Rotation: chip.rot,
					BackgroundColor3: chip.color,
					BorderSizePixel: 0,
					ZIndex: 1,
					[Fusion.Children]: [
						Fusion.New(
							scope,
							"UICorner",
						)({
							CornerRadius: new UDim(0, 4),
						}),
					],
				}),
			),
			// Radial floor ellipse shadow beneath the podium
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "PodiumFloorShadow",
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: UDim2.fromScale(0.5, 0.78),
				Size: UDim2.fromScale(0.72, 0.18),
				BackgroundColor3: COLORS.dimScrim,
				BackgroundTransparency: 0.55,
				BorderSizePixel: 0,
				ZIndex: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.pill),
					}),
				],
			}),
			stageComposition,
		],
	});
}
