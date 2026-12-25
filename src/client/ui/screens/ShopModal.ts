import Fusion from "@rbxts/fusion-3.0";
import { ShopChestCard } from "client/ui/components/ItemSlotCard";
import { ModalShell } from "client/ui/components/ModalShell";
import { SidebarTabButton } from "client/ui/components/SidebarTabButton";
import { SHOP_CATALOG } from "shared/shopCatalog";
import { COLORS, FONT_FACE, RADIUS, SPACE, STROKE, TYPE } from "client/ui/theme";
import type { ShopCategory, ShopItem } from "client/ui/types";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

const CATEGORIES: ReadonlyArray<{ readonly id: ShopCategory; readonly assetKey: UiAssetKey }> = [
	{ id: "Chests", assetKey: "chest" },
	{ id: "Powers", assetKey: "powers" },
	{ id: "Cosmetics", assetKey: "cosmetics" },
	{ id: "Gamepasses", assetKey: "gamepasses" },
];

// Screen 03 — Shop Modal (Figma 6:278).
// Houses the left category sidebar and the corresponding item cards.
// Placeholder. Show the catalog for browsing without granting or spending anything.
export function ShopModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Shop");
	const uiAnims = store.settings.uiAnimations;

	const filteredItems = Fusion.Computed(scope, (use) => {
		const category = use(store.shopCategory);
		return SHOP_CATALOG.filter((item) => item.category === category);
	});

	const filteredItemMap = Fusion.Computed(scope, (use) => {
		const map = new Map<string, { order: number; item: ShopItem }>();
		use(filteredItems).forEach((item, idx) => {
			map.set(item.id, { order: idx + 1, item });
		});
		return map;
	});

	const hasItems = Fusion.Computed(scope, (use) => !use(filteredItems).isEmpty());

	return ModalShell(scope, {
		name: "ShopModal",
		title: "Shop • Preview",
		iconKey: "shop",
		designWidth: 1040,
		designHeight: 454,
		visible,
		uiAnimations: uiAnims,
		onClose: () => store.closeModal(),
		children: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ShopBody",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 344),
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
					// Left Category Sidebar
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "CategorySidebar",
						LayoutOrder: 1,
						Size: new UDim2(0, 214, 0, 0),
						AutomaticSize: Enum.AutomaticSize.Y,
						BackgroundColor3: COLORS.slotSurface,
						BorderSizePixel: 0,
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
								Thickness: STROKE.standard,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingTop: new UDim(0, 14),
								PaddingBottom: new UDim(0, 14),
								PaddingLeft: new UDim(0, 12),
								PaddingRight: new UDim(0, 12),
							}),
							Fusion.New(
								scope,
								"UIListLayout",
							)({
								FillDirection: Enum.FillDirection.Vertical,
								SortOrder: Enum.SortOrder.LayoutOrder,
								Padding: new UDim(0, SPACE.md),
							}),
							...CATEGORIES.map((cat, idx) =>
								SidebarTabButton(scope, {
									label: cat.id,
									assetKey: cat.assetKey,
									selected: Fusion.Computed(scope, (use) => use(store.shopCategory) === cat.id),
									layoutOrder: idx + 1,
									uiAnimations: uiAnims,
									onActivated: () => {
										store.settings.playUiClick();
										store.shopCategory.set(cat.id);
									},
								}),
							),
						],
					}),
					// Right Cards Area (filled cards or honest empty/unavailable card)
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "CatalogArea",
						LayoutOrder: 2,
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
								"ScrollingFrame",
							)({
								Name: "CardsRow",
								Size: UDim2.fromScale(1, 1),
								BackgroundTransparency: 1,
								BorderSizePixel: 0,
								CanvasSize: UDim2.fromOffset(0, 0),
								AutomaticCanvasSize: Enum.AutomaticSize.X,
								ScrollingDirection: Enum.ScrollingDirection.X,
								ElasticBehavior: Enum.ElasticBehavior.Never,
								ScrollBarThickness: 6,
								ScrollBarImageColor3: COLORS.outlineRimLight,
								Visible: hasItems,
								[Fusion.Children]: [
									Fusion.New(
										scope,
										"UIPadding",
									)({
										PaddingLeft: new UDim(0, 4),
										PaddingRight: new UDim(0, 4),
										PaddingBottom: new UDim(0, 8),
									}),
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Horizontal,
										HorizontalAlignment: Enum.HorizontalAlignment.Left,
										VerticalAlignment: Enum.VerticalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
										Padding: new UDim(0, 18),
									}),
									Fusion.ForValues(scope, filteredItemMap, (_use, rawScope, entry) =>
										ShopChestCard(rawScope as Fusion.Scope<typeof Fusion>, {
											item: entry.item,
											layoutOrder: entry.order,
											uiAnimations: uiAnims,
											onPurchaseClick: () => store.notifyBackendUnavailable("Purchases"),
										}),
									),
								],
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "EmptyUnavailableState",
								Size: UDim2.fromScale(1, 1),
								BackgroundColor3: COLORS.slotSurface,
								BorderSizePixel: 0,
								Visible: Fusion.Computed(scope, (use) => !use(hasItems)),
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
										Color: COLORS.outlineHeavy,
										Thickness: STROKE.standard,
									}),
									Fusion.New(
										scope,
										"UIPadding",
									)({
										PaddingLeft: new UDim(0, 32),
										PaddingRight: new UDim(0, 32),
									}),
									Fusion.New(
										scope,
										"UIListLayout",
									)({
										FillDirection: Enum.FillDirection.Vertical,
										HorizontalAlignment: Enum.HorizontalAlignment.Center,
										VerticalAlignment: Enum.VerticalAlignment.Center,
										SortOrder: Enum.SortOrder.LayoutOrder,
										Padding: new UDim(0, 10),
									}),
									Fusion.New(
										scope,
										"ImageLabel",
									)({
										LayoutOrder: 1,
										Size: UDim2.fromOffset(48, 48),
										BackgroundTransparency: 1,
										Image: UI_ASSETS.shop,
										ScaleType: Enum.ScaleType.Fit,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 2,
										Size: new UDim2(1, 0, 0, 28),
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: Fusion.Computed(scope, (use) => `${use(store.shopCategory)} Unavailable`),
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.headingSection,
									}),
									Fusion.New(
										scope,
										"TextLabel",
									)({
										LayoutOrder: 3,
										Size: new UDim2(1, 0, 0, 44),
										BackgroundTransparency: 1,
										FontFace: FONT_FACE,
										Text: "No server shop catalog or purchase backend is connected yet.",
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
		],
	});
}
