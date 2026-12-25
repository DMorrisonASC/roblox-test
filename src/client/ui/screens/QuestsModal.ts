import Fusion from "@rbxts/fusion-3.0";
import { ModalShell } from "client/ui/components/ModalShell";
import { COLORS, FONT_FACE, RADIUS, STROKE, TYPE } from "client/ui/theme";
import type { UiStore } from "client/ui/uiStore";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";

// Quests / Achievements Modal — restores the Tasks & Achievements progression
// view backed by CosmeticsCatalog.Achievements and PlayerDataManager's
// replicated PlayerProfileUpdate payload.
export function QuestsModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Quests");
	const uiAnims = store.settings.uiAnimations;

	const statsLine = Fusion.Computed(scope, (use) => {
		const prof = use(store.playerProfile);
		const wins = prof?.Wins ?? 0;
		const quals = prof?.Qualifications ?? 0;
		const rounds = prof?.TournamentsCompleted ?? 0;
		return `Wins: ${wins}   •   Finishes: ${quals}   •   Tournaments: ${rounds}`;
	});

	const achievementEntries: Array<{
		readonly id: string;
		readonly order: number;
		readonly name: string;
		readonly description: string;
		readonly rewardText: string;
	}> = [];
	for (const [id, spec] of CosmeticsCatalog.Achievements) {
		achievementEntries.push({
			id,
			order: spec.Order,
			name: spec.Name,
			description: spec.Description,
			rewardText: spec.RewardText,
		});
	}
	achievementEntries.sort((a, b) => a.order < b.order);

	return ModalShell(scope, {
		name: "QuestsModal",
		title: "Quests & Achievements",
		iconKey: "quests",
		designWidth: 860,
		designHeight: 540,
		bodyGap: 14,
		visible,
		uiAnimations: uiAnims,
		onClose: () => store.closeModal(),
		children: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "StatsSummary",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 40),
				BackgroundColor3: COLORS.slotSurface,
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
						"TextLabel",
					)({
						Size: UDim2.fromScale(1, 1),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: statsLine,
						TextColor3: COLORS.ctaYellow,
						TextSize: TYPE.bodyDefault,
					}),
				],
			}),
			Fusion.New(
				scope,
				"ScrollingFrame",
			)({
				Name: "QuestsScroller",
				LayoutOrder: 3,
				Size: new UDim2(1, 0, 0, 360),
				BackgroundColor3: COLORS.slotSurface,
				BorderSizePixel: 0,
				CanvasSize: UDim2.fromOffset(0, 0),
				AutomaticCanvasSize: Enum.AutomaticSize.Y,
				ScrollingDirection: Enum.ScrollingDirection.Y,
				ElasticBehavior: Enum.ElasticBehavior.Never,
				ScrollBarThickness: 8,
				ScrollBarImageColor3: COLORS.outlineRimLight,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.tile),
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
						"UIPadding",
					)({
						PaddingTop: new UDim(0, 12),
						PaddingBottom: new UDim(0, 12),
						PaddingLeft: new UDim(0, 14),
						PaddingRight: new UDim(0, 18),
					}),
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Vertical,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 10),
					}),
					...achievementEntries.map((entry, idx) => {
						const completed = Fusion.Computed(
							scope,
							(use) => use(store.playerProfile)?.Achievements?.[entry.id] === true,
						);
						const borderCol = Fusion.Computed(scope, (use) =>
							use(completed) ? COLORS.ctaGreen : COLORS.outlineHeavy,
						);
						const badgeBg = Fusion.Computed(scope, (use) =>
							use(completed) ? COLORS.ctaGreen : COLORS.panelBase,
						);
						const badgeText = Fusion.Computed(scope, (use) =>
							use(completed) ? "COMPLETED" : "IN PROGRESS",
						);
						const badgeTextCol = Fusion.Computed(scope, (use) =>
							use(completed) ? COLORS.textDark : COLORS.textSecondary,
						);

						return Fusion.New(
							scope,
							"Frame",
						)({
							Name: `QuestRow_${entry.id}`,
							LayoutOrder: idx + 1,
							Size: new UDim2(1, 0, 0, 74),
							BackgroundColor3: COLORS.panelDeep,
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
									Color: borderCol,
									Thickness: STROKE.medium,
								}),
								Fusion.New(
									scope,
									"UIPadding",
								)({
									PaddingLeft: new UDim(0, 16),
									PaddingRight: new UDim(0, 16),
									PaddingTop: new UDim(0, 10),
									PaddingBottom: new UDim(0, 10),
								}),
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
									Name: "TextGroup",
									LayoutOrder: 1,
									Size: new UDim2(0, 0, 1, 0),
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
											VerticalAlignment: Enum.VerticalAlignment.Center,
											SortOrder: Enum.SortOrder.LayoutOrder,
											Padding: new UDim(0, 2),
										}),
										Fusion.New(
											scope,
											"TextLabel",
										)({
											LayoutOrder: 1,
											Size: new UDim2(1, 0, 0, 22),
											BackgroundTransparency: 1,
											FontFace: FONT_FACE,
											Text: entry.name,
											TextColor3: COLORS.textPrimary,
											TextSize: TYPE.headingCard,
											TextXAlignment: Enum.TextXAlignment.Left,
										}),
										Fusion.New(
											scope,
											"TextLabel",
										)({
											LayoutOrder: 2,
											Size: new UDim2(1, 0, 0, 18),
											BackgroundTransparency: 1,
											FontFace: FONT_FACE,
											Text: `${entry.description}  •  ${entry.rewardText}`,
											TextColor3: COLORS.textSecondary,
											TextSize: TYPE.bodySmall,
											TextXAlignment: Enum.TextXAlignment.Left,
											TextTruncate: Enum.TextTruncate.AtEnd,
										}),
									],
								}),
								Fusion.New(
									scope,
									"Frame",
								)({
									Name: "StatusPill",
									LayoutOrder: 2,
									Size: UDim2.fromOffset(124, 32),
									BackgroundColor3: badgeBg,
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
											"TextLabel",
										)({
											Size: UDim2.fromScale(1, 1),
											BackgroundTransparency: 1,
											FontFace: FONT_FACE,
											Text: badgeText,
											TextColor3: badgeTextCol,
											TextSize: TYPE.badgeLabel,
										}),
									],
								}),
							],
						});
					}),
				],
			}),
		],
	});
}
