import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { InventorySlotCard } from "client/ui/components/ItemSlotCard";
import { ModalShell } from "client/ui/components/ModalShell";
import { RarityBadge } from "client/ui/components/RarityBadge";
import { RarityFilterChip } from "client/ui/components/RarityFilterChip";
import { getInventorySnapshot } from "client/ui/dataProvider";
import { COLORS, FONT_FACE, GRADIENTS, RADIUS, SPACE, STROKE, TYPE } from "client/ui/theme";
import type { InventoryCategory, InventoryItem } from "client/ui/types";
import type { RarityFilter, UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

const CATEGORY_OPTIONS: ReadonlyArray<InventoryCategory> = ["Skills", "Cosmetics", "Powers"];
const FILTER_OPTIONS: ReadonlyArray<RarityFilter> = ["All", "Common", "Rare", "Epic", "Legendary"];

// Screen 04 — Inventory Modal (Figma 7:285).
// Pairs left-side rarity filter chips + scrollable item grid with the right
// Selected Item Preview card and Equip action button.
export function InventoryModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Inventory");
	const uiAnims = store.settings.uiAnimations;

	const filteredItems = Fusion.Computed(scope, (use) => {
		const filter = use(store.inventoryFilter);
		const category = use(store.inventoryCategory);
		const all = getInventorySnapshot(category, use(store.playerProfile));
		if (filter === "All") {
			return all;
		}
		return all.filter((item) => item.rarity === filter);
	});

	const filteredItemMap = Fusion.Computed(scope, (use) => {
		const map = new Map<string, { order: number; item: InventoryItem }>();
		use(filteredItems).forEach((item, idx) => {
			map.set(item.id, { order: idx + 1, item });
		});
		return map;
	});

	const hasItems = Fusion.Computed(scope, (use) => !use(filteredItems).isEmpty());

	const selectedItem = Fusion.Computed(scope, (use) => {
		const list = use(filteredItems);
		const targetId = use(store.selectedInventoryId);
		const found = list.find((item) => item.id === targetId);
		return found ?? list[0];
	});

	const previewIcon = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		return item !== undefined ? UI_ASSETS[item.assetKey] : UI_ASSETS.inventory;
	});
	const previewName = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		return item !== undefined ? item.name : "No Item Selected";
	});
	const previewDesc = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		if (item === undefined) {
			return "No items match this filter.";
		}
		return item.kindBadge !== undefined ? `[${item.kindBadge}] ${item.description}` : item.description;
	});
	const previewRarity = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		return item !== undefined ? item.rarity : "Common";
	});
	const hasSelection = Fusion.Computed(scope, (use) => use(selectedItem) !== undefined);

	const equipLabel = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		if (item === undefined) {
			return "Unavailable";
		}
		if (item.cosmeticCategory !== undefined && item.quantity <= 0) {
			return "Locked";
		}
		if (item.powerId !== undefined) return "Equip skill";
		return item.equipped ? "Equipped" : "Equip";
	});
	const equipDisabled = Fusion.Computed(scope, (use) => {
		const item = use(selectedItem);
		return item === undefined || item.equipped || (item.cosmeticCategory !== undefined && item.quantity <= 0);
	});

	return ModalShell(scope, {
		name: "InventoryModal",
		title: "Inventory",
		iconKey: "inventory",
		designWidth: 1060,
		designHeight: 560,
		bodyGap: 16,
		visible,
		uiAnimations: uiAnims,
		onClose: () => store.closeModal(),
		children: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "InventoryBody",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 446),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						VerticalAlignment: Enum.VerticalAlignment.Top,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 22),
					}),
					// Left: Rarity Filter Chips + Scrolling Item Grid
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "LeftColumn",
						LayoutOrder: 1,
						Size: UDim2.fromScale(0, 1),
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
								Padding: new UDim(0, 10),
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "CategoryTabs",
								LayoutOrder: 1,
								Size: new UDim2(1, 0, 0, 34),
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
									...CATEGORY_OPTIONS.map((cat, idx) =>
										ChunkyButton(scope, {
											label: cat,
											variant: "SecondaryPurple",
											size: new UDim2(0, 132, 0, 34),
											layoutOrder: idx + 1,
											selected: Fusion.Computed(
												scope,
												(use) => use(store.inventoryCategory) === cat,
											),
											uiAnimations: uiAnims,
											onActivated: () => {
												store.settings.playUiClick();
												store.inventoryCategory.set(cat);
											},
										}),
									),
								],
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "RarityFilterChips",
								LayoutOrder: 2,
								Size: new UDim2(1, 0, 0, 34),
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
									...FILTER_OPTIONS.map((opt, idx) =>
										RarityFilterChip(scope, {
											filter: opt,
											selected: Fusion.Computed(
												scope,
												(use) => use(store.inventoryFilter) === opt,
											),
											layoutOrder: idx + 1,
											uiAnimations: uiAnims,
											onActivated: () => {
												store.settings.playUiClick();
												store.inventoryFilter.set(opt);
											},
										}),
									),
								],
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "GridContainer",
								LayoutOrder: 3,
								Size: new UDim2(1, 0, 0, 358),
								BackgroundColor3: COLORS.slotSurface,
								BorderSizePixel: 0,
								ClipsDescendants: true,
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
										"ScrollingFrame",
									)({
										Name: "SlotsScroller",
										Size: UDim2.fromScale(1, 1),
										BackgroundTransparency: 1,
										BorderSizePixel: 0,
										CanvasSize: UDim2.fromOffset(0, 0),
										AutomaticCanvasSize: Enum.AutomaticSize.Y,
										ScrollingDirection: Enum.ScrollingDirection.Y,
										ElasticBehavior: Enum.ElasticBehavior.Never,
										ScrollBarThickness: 8,
										ScrollBarImageColor3: COLORS.outlineRimLight,
										Visible: hasItems,
										[Fusion.Children]: [
											Fusion.New(
												scope,
												"UIPadding",
											)({
												PaddingTop: new UDim(0, 14),
												PaddingBottom: new UDim(0, 14),
												PaddingLeft: new UDim(0, 14),
												PaddingRight: new UDim(0, 18),
											}),
											Fusion.New(
												scope,
												"UIGridLayout",
											)({
												CellSize: UDim2.fromOffset(128, 114),
												CellPadding: UDim2.fromOffset(14, 14),
												SortOrder: Enum.SortOrder.LayoutOrder,
											}),
											Fusion.ForValues(scope, filteredItemMap, (_use, rawScope, entry) => {
												const innerScope = rawScope as Fusion.Scope<typeof Fusion>;
												return InventorySlotCard(innerScope, {
													item: entry.item,
													selected: Fusion.Computed(
														innerScope,
														(innerUse) => innerUse(selectedItem)?.id === entry.item.id,
													),
													equipped: entry.item.equipped,
													layoutOrder: entry.order,
													uiAnimations: uiAnims,
													onActivated: () => {
														store.settings.playUiClick();
														store.selectedInventoryId.set(entry.item.id);
													},
												});
											}),
										],
									}),
									Fusion.New(
										scope,
										"Frame",
									)({
										Name: "EmptyInventoryState",
										Size: UDim2.fromScale(1, 1),
										BackgroundTransparency: 1,
										Visible: Fusion.Computed(scope, (use) => !use(hasItems)),
										[Fusion.Children]: [
											Fusion.New(
												scope,
												"UIPadding",
											)({
												PaddingLeft: new UDim(0, 28),
												PaddingRight: new UDim(0, 28),
											}),
											Fusion.New(
												scope,
												"UIListLayout",
											)({
												FillDirection: Enum.FillDirection.Vertical,
												HorizontalAlignment: Enum.HorizontalAlignment.Center,
												VerticalAlignment: Enum.VerticalAlignment.Center,
												SortOrder: Enum.SortOrder.LayoutOrder,
												Padding: new UDim(0, 8),
											}),
											Fusion.New(
												scope,
												"TextLabel",
											)({
												LayoutOrder: 1,
												Size: new UDim2(1, 0, 0, 26),
												BackgroundTransparency: 1,
												FontFace: FONT_FACE,
												Text: "Inventory Empty",
												TextColor3: COLORS.textPrimary,
												TextSize: TYPE.headingSection,
											}),
											Fusion.New(
												scope,
												"TextLabel",
											)({
												LayoutOrder: 2,
												Size: new UDim2(1, 0, 0, 42),
												BackgroundTransparency: 1,
												FontFace: FONT_FACE,
												Text: Fusion.Computed(scope, (use) =>
													use(store.inventoryCategory) === "Powers"
														? "Power inventory isn’t wired yet."
														: "No items match this filter.",
												),
												TextColor3: COLORS.textSecondary,
												TextSize: TYPE.bodyDefault,
												TextWrapped: true,
											}),
										],
									}),
								],
							}),
						],
					}),
					// Right: Selected Item Preview Card
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "SelectedItemPreview",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(310, 446),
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
								Color: COLORS.outlineRimLight,
								Thickness: STROKE.standard,
							}),
							Fusion.New(
								scope,
								"UIGradient",
							)({
								Color: GRADIENTS.inventoryPreview,
								Rotation: 90,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingTop: new UDim(0, 22),
								PaddingBottom: new UDim(0, 20),
								PaddingLeft: new UDim(0, 20),
								PaddingRight: new UDim(0, 20),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Vertical,
								HorizontalAlignment: Enum.HorizontalAlignment.Center,
								VerticalFlex: Enum.UIFlexAlignment.SpaceBetween,
								SortOrder: Enum.SortOrder.LayoutOrder,
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "PreviewArtwork",
								LayoutOrder: 1,
								Size: UDim2.fromOffset(156, 156),
								BackgroundTransparency: 1,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"Frame",
									)({
										AnchorPoint: new Vector2(0.5, 0.5),
										Position: UDim2.fromScale(0.5, 0.5),
										Size: UDim2.fromOffset(146, 146),
										BackgroundColor3: COLORS.white,
										BackgroundTransparency: 0.85,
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
										Size: UDim2.fromOffset(124, 124),
										BackgroundTransparency: 1,
										Image: previewIcon,
										ResampleMode: Enum.ResamplerMode.Default,
										ScaleType: Enum.ScaleType.Fit,
										[Fusion.Children]: [
											Fusion.New(
												scope,
												"UIAspectRatioConstraint",
											)({
												AspectRatio: 1,
											}),
										],
									}),
								],
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "ItemTitle",
								LayoutOrder: 2,
								Size: new UDim2(1, 0, 0, 28),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: previewName,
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
								Name: "RarityWrap",
								LayoutOrder: 3,
								Size: new UDim2(0, 0, 0, 24),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								Visible: hasSelection,
								[Fusion.Children]: [RarityBadge(scope, { rarity: previewRarity })],
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Name: "Description",
								LayoutOrder: 4,
								Size: new UDim2(1, 0, 0, 48),
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: previewDesc,
								TextColor3: COLORS.textSecondary,
								TextSize: TYPE.bodyDefault,
								TextWrapped: true,
							}),
							ChunkyButton(scope, {
								label: equipLabel,
								variant: "SuccessGreen",
								size: UDim2.fromOffset(250, 56),
								layoutOrder: 5,
								disabled: equipDisabled,
								uiAnimations: uiAnims,
								onActivated: () => {
									const item = Fusion.peek(selectedItem);
									if (item !== undefined) {
										store.handleEquipInventoryClick(item);
									}
								},
							}),
						],
					}),
				],
			}),
		],
	});
}
