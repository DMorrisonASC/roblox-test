import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { MapPreviewViewport } from "client/ui/components/MapPreviewViewport";
import { attachUniformFitScale } from "client/ui/fitScale";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SPACE, STROKE, TYPE, verticalGradient } from "client/ui/theme";
import type { UiStore } from "client/ui/uiStore";
import { DontSpillItConfig, MapOption } from "shared/dontSpillIt/config";

const PANEL_DESIGN_WIDTH = 860;
const PANEL_DESIGN_HEIGHT_FALLBACK = 478;
const PREVIEW_HEIGHT = 166;
const CARD_GRADIENT_AVAILABLE = verticalGradient("#5D26BF", "#32116B");
const CARD_GRADIENT_LOCKED = verticalGradient("#3B2B5C", "#251A3B");

function createMapVoteCard(
	scope: Fusion.Scope<typeof Fusion>,
	store: UiStore,
	option: MapOption,
	layoutOrder: number,
	overlayVisible: Fusion.UsedAs<boolean>,
): Frame {
	const uiAnims = store.settings.uiAnimations;
	const isSelected = Fusion.Computed(
		scope,
		(use) => use(store.canVote) && use(store.selectedVoteMapId) === option.Id,
	);
	const voteCount = Fusion.Computed(scope, (use) => use(store.mapVotes)[option.Id] ?? 0);
	const totalVotes = Fusion.Computed(scope, (use) => {
		let sum = 0;
		const map = use(store.mapVotes);
		for (const opt of DontSpillItConfig.MAP_OPTIONS) {
			sum += map[opt.Id] ?? 0;
		}
		return sum;
	});
	const voteShareScale = Fusion.Computed(scope, (use) => {
		const total = use(totalVotes);
		const mine = use(voteCount);
		if (total <= 0) {
			return UDim2.fromScale(0, 1);
		}
		return UDim2.fromScale(math.clamp(mine / total, 0, 1), 1);
	});
	const voteCountLabel = Fusion.Computed(scope, (use) => {
		if (!option.Available) {
			return "UNAVAILABLE";
		}
		const count = use(voteCount);
		return count === 1 ? "1 VOTE" : `${count} VOTES`;
	});

	const borderColor = Fusion.Computed(scope, (use) => {
		if (!option.Available) {
			return COLORS.outlineHeavy;
		}
		if (use(isSelected)) {
			return COLORS.outlineSelected;
		}
		return COLORS.outlineRimLight;
	});
	const borderThickness = Fusion.Computed(scope, (use) => (use(isSelected) ? STROKE.selected : STROKE.standard));
	const cardGradient = option.Available ? CARD_GRADIENT_AVAILABLE : CARD_GRADIENT_LOCKED;

	const buttonLabel = Fusion.Computed(scope, (use) => {
		if (!option.Available) {
			return "LOCKED";
		}
		if (!use(store.canVote)) return "WATCHING";
		if (use(isSelected)) {
			return "VOTED ✓";
		}
		return "VOTE";
	});
	const buttonDisabled = Fusion.Computed(scope, (use) => !option.Available || !use(store.canVote));

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: `VoteCard_${option.Id}`,
		LayoutOrder: layoutOrder,
		Size: new UDim2(0, 0, 0, 0),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundColor3: COLORS.white,
		BorderSizePixel: 0,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UICorner",
			)({
				CornerRadius: new UDim(0, RADIUS.card),
			}),
			Fusion.New(
				scope,
				"UIStroke",
			)({
				ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
				Color: borderColor,
				Thickness: borderThickness,
			}),
			Fusion.New(
				scope,
				"UIGradient",
			)({
				Color: cardGradient,
				Rotation: 90,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingTop: new UDim(0, 10),
				PaddingBottom: new UDim(0, 12),
				PaddingLeft: new UDim(0, 10),
				PaddingRight: new UDim(0, 10),
			}),
			Fusion.New(
				scope,
				"UIListLayout",
			)({
				FillDirection: Enum.FillDirection.Vertical,
				HorizontalAlignment: Enum.HorizontalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
				Padding: new UDim(0, 8),
			}),
			// Title + Badge header
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "CardHeader",
				LayoutOrder: 1,
				Size: new UDim2(1, 0, 0, 26),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 6),
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "MapBadge",
						LayoutOrder: 1,
						Size: new UDim2(0, 0, 0, 20),
						AutomaticSize: Enum.AutomaticSize.X,
						BackgroundColor3: option.Accent,
						BorderSizePixel: 0,
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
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
								"UIPadding",
							)({
								PaddingLeft: new UDim(0, 7),
								PaddingRight: new UDim(0, 7),
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: option.Badge,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.badgeLabel,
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
						Name: "MapTitle",
						LayoutOrder: 2,
						Size: new UDim2(0, 0, 1, 0),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: option.Title,
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.bodyDefault,
						TextXAlignment: Enum.TextXAlignment.Left,
						TextTruncate: Enum.TextTruncate.AtEnd,
						[Fusion.Children]: [
							Fusion.New(scope, "UIFlexItem")({ FlexMode: Enum.UIFlexMode.Fill }),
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
			// Interactive 360-degree 3D Map Preview
			MapPreviewViewport(scope, {
				mapOption: option,
				visible: overlayVisible,
				height: PREVIEW_HEIGHT,
				layoutOrder: 2,
			}),
			// Subtitle
			Fusion.New(
				scope,
				"TextLabel",
			)({
				Name: "Subtitle",
				LayoutOrder: 3,
				Size: new UDim2(1, 0, 0, 30),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: option.Subtitle,
				TextColor3: COLORS.textSecondary,
				TextSize: TYPE.badgeLabel,
				TextWrapped: true,
			}),
			// Live Vote Progress Readout Bar
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "VoteCountBar",
				LayoutOrder: 4,
				Size: new UDim2(1, 0, 0, 26),
				BackgroundColor3: COLORS.slotSurface,
				BorderSizePixel: 0,
				ClipsDescendants: true,
				[Fusion.Children]: [
					Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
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
						"Frame",
					)({
						Name: "VoteFill",
						Size: voteShareScale,
						BackgroundColor3: option.Accent,
						BackgroundTransparency: 0.35,
						BorderSizePixel: 0,
						[Fusion.Children]: [Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) })],
					}),
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "VoteCountText",
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: voteCountLabel,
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
			// Dedicated Vote Action Button (separate from 3D drag area so touch dragging never mis-votes)
			ChunkyButton(scope, {
				name: `VoteButton_${option.Id}`,
				label: buttonLabel,
				variant: "PrimaryYellow",
				size: new UDim2(1, 0, 0, 44),
				fontSize: TYPE.buttonSm,
				layoutOrder: 5,
				disabled: buttonDisabled,
				selected: isSelected,
				activeHighlight: isSelected,
				uiAnimations: uiAnims,
				onActivated: () => store.castMapVote(option.Id),
			}),
		],
	});
}

// Phase 2 + Phase 3 — Map Voting Overlay with interactive 360-degree 3D previews.
// Appears during the server Voting phase while the player is in the lobby with
// no blocking modal open, stays uniformly scaled across desktop and mobile
// viewports, and automatically disposes 3D preview clones when hidden.
export function MapVotingOverlay(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const isVotingVisible = Fusion.Computed(scope, (use) => {
		if (use(store.activeScreen) !== "LobbyHud" || use(store.activeModal) !== "None") {
			return false;
		}
		return use(store.roundPhase) === "Voting";
	});
	const uiAnims = store.settings.uiAnimations;

	const headerSubtitle = Fusion.Computed(scope, (use) =>
		use(store.canVote)
			? "Drag any 3D map to rotate 360° • Choose the next course"
			: "Drag any 3D map to rotate 360°",
	);
	const needsQueuePrompt = Fusion.Computed(scope, (use) => !use(store.canVote));

	const composition = Fusion.New(
		scope,
		"Frame",
	)({
		Name: "MapVotingCompositionRoot",
		AnchorPoint: new Vector2(0.5, 0.5),
		Position: UDim2.fromScale(0.5, 0.49),
		Size: UDim2.fromOffset(PANEL_DESIGN_WIDTH, 0),
		AutomaticSize: Enum.AutomaticSize.Y,
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		ZIndex: 2,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "MapVotingPanel",
				Size: new UDim2(1, 0, 0, 0),
				AutomaticSize: Enum.AutomaticSize.Y,
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.modal) }),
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
						PaddingTop: new UDim(0, 16),
						PaddingBottom: new UDim(0, 18),
						PaddingLeft: new UDim(0, 20),
						PaddingRight: new UDim(0, 20),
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
					// Header row: title + subtitle left, timer pill right
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "VotingHeader",
						LayoutOrder: 1,
						Size: new UDim2(1, 0, 0, 48),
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
								Name: "TitleGroup",
								LayoutOrder: 1,
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								[Fusion.Children]: [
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
										Name: "Heading",
										LayoutOrder: 1,
										Size: new UDim2(0, 0, 0, 28),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: Fusion.Computed(scope, (use) =>
											use(store.canVote) ? "VOTE FOR THE NEXT MAP!" : "MAP VOTING",
										),
										TextColor3: COLORS.ctaYellow,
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
										"TextLabel",
									)({
										Name: "SubHeading",
										LayoutOrder: 2,
										Size: new UDim2(0, 0, 0, 18),
										AutomaticSize: Enum.AutomaticSize.X,
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: headerSubtitle,
										TextColor3: COLORS.textSecondary,
										TextSize: TYPE.bodySmall,
										TextXAlignment: Enum.TextXAlignment.Left,
									}),
								],
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "VoteTimerPill",
								LayoutOrder: 2,
								Size: new UDim2(0, 96, 0, 38),
								BackgroundColor3: COLORS.white,
								BorderSizePixel: 0,
								[Fusion.Children]: [
									Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.pill) }),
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
										"UIGradient",
									)({
										Color: GRADIENTS.countdownPill,
										Rotation: 90,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										Size: UDim2.fromScale(1, 1),
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: Fusion.Computed(scope, (use) =>
											use(store.roundPaused) ? "Paused" : use(store.countdownText),
										),
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.headingCard,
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
					// The roster is locked by voting time. Resuming only enrolls spectators for later.
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "QueueToVoteBanner",
						LayoutOrder: 2,
						Size: new UDim2(1, 0, 0, 44),
						BackgroundColor3: COLORS.slotSurface,
						BorderSizePixel: 0,
						Visible: needsQueuePrompt,
						[Fusion.Children]: [
							Fusion.New(scope, "UICorner")({ CornerRadius: new UDim(0, RADIUS.sm) }),
							Fusion.New(
								scope,
								"UIStroke",
							)({
								ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
								Color: COLORS.ctaYellow,
								Thickness: STROKE.medium,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingLeft: new UDim(0, 14),
								PaddingRight: new UDim(0, 10),
							}),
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
								LayoutOrder: 1,
								Size: new UDim2(0, 0, 1, 0),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: Fusion.Computed(scope, (use) =>
									use(store.enrolled)
										? "Watching this vote • Enrolled for the next tournament."
										: "AFK • Resume to enroll for the next tournament.",
								),
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.bodySmall,
								TextXAlignment: Enum.TextXAlignment.Left,
								[Fusion.Children]: [
									Fusion.New(scope, "UIFlexItem")({ FlexMode: Enum.UIFlexMode.Fill }),
								],
							}),
							ChunkyButton(scope, {
								name: "VotingAfkButton",
								label: Fusion.Computed(scope, (use) =>
									use(store.enrolled) ? "SET AFK" : "RESUME PLAY",
								),
								variant: "PrimaryYellow",
								assetKey: "play",
								iconSize: 18,
								size: UDim2.fromOffset(156, 34),
								fontSize: TYPE.badgeLabel,
								layoutOrder: 2,
								uiAnimations: uiAnims,
								onActivated: store.toggleAfk,
							}),
						],
					}),
					// Three equal-width map voting cards with 360-degree 3D previews
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "MapCardsRow",
						LayoutOrder: 3,
						Size: new UDim2(1, 0, 0, 0),
						AutomaticSize: Enum.AutomaticSize.Y,
						BackgroundTransparency: 1,
						[Fusion.Children]: [
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Horizontal,
								HorizontalFlex: Enum.UIFlexAlignment.Fill,
								VerticalAlignment: Enum.VerticalAlignment.Top,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, SPACE.md),
							}),
							...DontSpillItConfig.MAP_OPTIONS.map((opt, idx) =>
								createMapVoteCard(scope, store, opt, idx + 1, isVotingVisible),
							),
						],
					}),
				],
			}),
		],
	});

	attachUniformFitScale(
		scope,
		composition,
		new Vector2(PANEL_DESIGN_WIDTH, PANEL_DESIGN_HEIGHT_FALLBACK),
		new Vector2(0.94, 0.86),
		0.38,
	);

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: "MapVotingOverlayBackdrop",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Visible: isVotingVisible,
		[Fusion.Children]: [composition],
	});
}
