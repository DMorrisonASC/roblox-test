import Fusion from "@rbxts/fusion-3.0";
import { RarityBadge } from "client/ui/components/RarityBadge";
import { BUTTON_STYLES, COLORS, FONT_FACE, RADIUS, RARITY_STYLES, SHADOW, STROKE, TYPE } from "client/ui/theme";
import type { InventoryItem, Rarity, ShopItem } from "client/ui/types";
import { UI_ASSETS, UiAssetKey } from "shared/uiAssets";

export interface ShopChestCardProps {
	readonly item: ShopItem;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onPurchaseClick: () => void;
}

const SHOP_CARD_WIDTH = 232;
const SHOP_CARD_HEIGHT = 332;

// Shop item/chest card matching Figma Card/ShopChest (5:212) and Screen 03
// (6:375, 6:409, 6:441). Uses rarity chest gradient, radial stage circle,
// quantity pill, and green PriceBtn.
export function ShopChestCard(scope: Fusion.Scope<typeof Fusion>, props: ShopChestCardProps): Frame {
	const rarityStyle = RARITY_STYLES[props.item.rarity];
	const titleColor = props.item.rarity === "Legendary" ? COLORS.textDark : COLORS.textPrimary;

	const priceHovered = Fusion.Value(scope, false);
	const pricePressed = Fusion.Value(scope, false);
	const priceScale = Fusion.Computed(scope, (use) => {
		if (use(pricePressed)) {
			return 0.95;
		}
		if (use(priceHovered)) {
			return 1.04;
		}
		return 1;
	});
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const priceGrad = Fusion.Computed(scope, (use) => {
		if (use(pricePressed)) {
			return BUTTON_STYLES.SuccessGreen.pressedGradient;
		}
		if (use(priceHovered)) {
			return BUTTON_STYLES.SuccessGreen.hoverGradient;
		}
		return BUTTON_STYLES.SuccessGreen.defaultGradient;
	});

	const titleOutline =
		props.item.rarity !== "Legendary"
			? [
					Fusion.New(
						scope,
						"UIStroke",
					)({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Contextual,
						Color: COLORS.textOutline,
						Thickness: STROKE.textOutline,
					}),
				]
			: [];

	return Fusion.New(
		scope,
		"Frame",
	)({
		Name: `ShopCard_${props.item.id}`,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(SHOP_CARD_WIDTH, SHOP_CARD_HEIGHT),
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
				Color: rarityStyle.chestBorder,
				Thickness: STROKE.modal,
			}),
			Fusion.New(
				scope,
				"UIGradient",
			)({
				Color: rarityStyle.chestCardGradient,
				Rotation: 90,
			}),
			Fusion.New(
				scope,
				"UIPadding",
			)({
				PaddingTop: new UDim(0, 18),
				PaddingBottom: new UDim(0, 16),
				PaddingLeft: new UDim(0, 16),
				PaddingRight: new UDim(0, 16),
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
				"TextLabel",
			)({
				Name: "CardTitle",
				LayoutOrder: 1,
				Size: new UDim2(1, 0, 0, 24),
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: props.item.name,
				TextColor3: titleColor,
				TextSize: TYPE.headingCard,
				[Fusion.Children]: titleOutline,
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "ArtStage",
				LayoutOrder: 2,
				Size: UDim2.fromOffset(180, 170),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "GlowDisc",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(148, 148),
						BackgroundColor3: COLORS.white,
						BackgroundTransparency: 0.78,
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
						Name: "ChestArt",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: UDim2.fromScale(0.5, 0.5),
						Size: UDim2.fromOffset(144, 144),
						BackgroundTransparency: 1,
						Image: UI_ASSETS[props.item.assetKey],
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
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "QtyBadge",
						AnchorPoint: new Vector2(1, 1),
						Position: new UDim2(1, -4, 1, -6),
						Size: new UDim2(0, 0, 0, 22),
						AutomaticSize: Enum.AutomaticSize.X,
						BackgroundColor3: COLORS.slotSurface,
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
								Thickness: STROKE.thin,
							}),
							Fusion.New(
								scope,
								"UIPadding",
							)({
								PaddingLeft: new UDim(0, 8),
								PaddingRight: new UDim(0, 8),
							}),
							Fusion.New(
								scope,
								"TextLabel",
							)({
								Size: UDim2.fromScale(0, 1),
								AutomaticSize: Enum.AutomaticSize.X,
								BackgroundTransparency: 1,
								FontFace: FONT_FACE,
								Text: props.item.quantityLabel,
								TextColor3: COLORS.textPrimary,
								TextSize: TYPE.badgeLabel,
							}),
						],
					}),
				],
			}),
			Fusion.New(
				scope,
				"TextButton",
			)({
				Name: "PriceButton",
				LayoutOrder: 3,
				Size: UDim2.fromOffset(184, 52),
				BackgroundTransparency: 1,
				BorderSizePixel: 0,
				Text: "",
				AutoButtonColor: false,
				Selectable: true,
				[Fusion.OnEvent("MouseEnter")]: () => priceHovered.set(true),
				[Fusion.OnEvent("MouseLeave")]: () => {
					priceHovered.set(false);
					pricePressed.set(false);
				},
				[Fusion.OnEvent("MouseButton1Down")]: () => pricePressed.set(true),
				[Fusion.OnEvent("MouseButton1Up")]: () => pricePressed.set(false),
				[Fusion.OnEvent("Activated")]: props.onPurchaseClick,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIScale",
					)({
						Scale: Fusion.Tween(scope, priceScale, animTweenInfo),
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
								Color: COLORS.outlineHeavy,
								Thickness: STROKE.standard,
							}),
							Fusion.New(
								scope,
								"UIGradient",
							)({
								Color: priceGrad,
								Rotation: 90,
							}),
							Fusion.New(
								scope,
								"Frame",
							)({
								Name: "TopGloss",
								AnchorPoint: new Vector2(0.5, 0),
								Position: new UDim2(0.5, 0, 0, 3),
								Size: new UDim2(1, -24, 0, 10),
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
								"Frame",
							)({
								Name: "Row",
								Size: UDim2.fromScale(1, 1),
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
										Padding: new UDim(0, 8),
									}),
									Fusion.New(
										scope,
										"ImageLabel",
									)({
										LayoutOrder: 1,
										Size: UDim2.fromOffset(26, 26),
										BackgroundTransparency: 1,
										Image: UI_ASSETS.coin,
										Visible: props.item.currency === "Coins",
										ScaleType: Enum.ScaleType.Fit,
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
										Text: props.item.comingSoon ? "Soon" : tostring(props.item.price),
										TextColor3: COLORS.textPrimary,
										TextSize: TYPE.buttonMd,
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
	});
}

export interface InventorySlotCardProps {
	readonly item: InventoryItem;
	readonly selected: Fusion.UsedAs<boolean>;
	readonly equipped: Fusion.UsedAs<boolean>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated: () => void;
}

// Grid cell item card matching Figma Card/InventorySlot (7:323). Fills the
// UIGridLayout cell (128x114) and renders the rarity gradient, item artwork,
// equipped badge, and glowing cyan selection outline.
export function InventorySlotCard(scope: Fusion.Scope<typeof Fusion>, props: InventorySlotCardProps): TextButton {
	const rarityStyle = RARITY_STYLES[props.item.rarity];
	const hovered = Fusion.Value(scope, false);

	const scale = Fusion.Computed(scope, (use) => (use(hovered) ? 1.05 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const strokeColor = Fusion.Computed(scope, (use) =>
		use(props.selected) ? COLORS.outlineSelected : COLORS.outlineHeavy,
	);
	const strokeThickness = Fusion.Computed(scope, (use) => (use(props.selected) ? STROKE.selected : STROKE.standard));

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: `InventorySlot_${props.item.id}`,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: true,
		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => hovered.set(false),
		[Fusion.OnEvent("Activated")]: props.onActivated,
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: Fusion.Tween(scope, scale, animTweenInfo),
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "SelectedGlow",
				AnchorPoint: new Vector2(0.5, 0.5),
				Position: UDim2.fromScale(0.5, 0.5),
				Size: new UDim2(1, 8, 1, 8),
				BackgroundColor3: COLORS.accentCyan,
				BackgroundTransparency: 0.58,
				BorderSizePixel: 0,
				Visible: props.selected,
				ZIndex: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UICorner",
					)({
						CornerRadius: new UDim(0, RADIUS.card),
					}),
				],
			}),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "CardFace",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: COLORS.white,
				BorderSizePixel: 0,
				ZIndex: 2,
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
						Color: strokeColor,
						Thickness: strokeThickness,
					}),
					Fusion.New(
						scope,
						"UIGradient",
					)({
						Color: rarityStyle.slotGradient,
						Rotation: 90,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "ItemIcon",
						AnchorPoint: new Vector2(0.5, 0.5),
						Position: new UDim2(0.5, 0, 0.44, 0),
						Size: UDim2.fromOffset(58, 58),
						BackgroundTransparency: 1,
						Image: UI_ASSETS[props.item.assetKey],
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
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "ItemName",
						AnchorPoint: new Vector2(0.5, 1),
						Position: new UDim2(0.5, 0, 1, -6),
						Size: new UDim2(1, -12, 0, 20),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: props.item.name,
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.badgeLabel,
						TextTruncate: Enum.TextTruncate.AtEnd,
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
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "EquippedBadge",
						AnchorPoint: new Vector2(1, 0),
						Position: new UDim2(1, -6, 0, 6),
						Size: UDim2.fromOffset(22, 22),
						BackgroundColor3: COLORS.ctaGreen,
						BorderSizePixel: 0,
						Visible: props.equipped,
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
								Thickness: STROKE.thin,
							}),
							Fusion.New(
								scope,
								"ImageLabel",
							)({
								AnchorPoint: new Vector2(0.5, 0.5),
								Position: UDim2.fromScale(0.5, 0.5),
								Size: UDim2.fromOffset(14, 14),
								BackgroundTransparency: 1,
								Image: UI_ASSETS.check,
								ScaleType: Enum.ScaleType.Fit,
							}),
						],
					}),
				],
			}),
		],
	});
}

export interface FusionSlotCardProps {
	readonly name: string;
	readonly isOutput?: boolean;
	readonly itemName: Fusion.UsedAs<string>;
	readonly rarity: Fusion.UsedAs<Rarity | undefined>;
	readonly assetKey: Fusion.UsedAs<UiAssetKey | undefined>;
	readonly layoutOrder: number;
	readonly uiAnimations?: Fusion.UsedAs<boolean>;
	readonly onActivated?: () => void;
}

// Fusion slot matching Figma Card/FusionSlot (7:526, 7:543, 7:557):
// 172x188 for input ingredients, 200x216 with gold rim for the output card.
export function FusionSlotCard(scope: Fusion.Scope<typeof Fusion>, props: FusionSlotCardProps): TextButton {
	const isOutput = props.isOutput === true;
	const width = isOutput ? 200 : 172;
	const height = isOutput ? 216 : 188;
	const iconSize = isOutput ? 84 : 72;

	const hovered = Fusion.Value(scope, false);
	const scale = Fusion.Computed(scope, (use) => (props.onActivated !== undefined && use(hovered) ? 1.04 : 1));
	const animTweenInfo = Fusion.Computed(scope, (use) => {
		const enabled = props.uiAnimations !== undefined ? use(props.uiAnimations) : true;
		return enabled ? new TweenInfo(0.11, Enum.EasingStyle.Back, Enum.EasingDirection.Out) : new TweenInfo(0);
	});

	const borderColor = Fusion.Computed(scope, (use) => {
		if (isOutput) {
			return COLORS.outlineGold;
		}
		const r = use(props.rarity);
		return r !== undefined ? RARITY_STYLES[r].slotBorder : COLORS.outlineRimLight;
	});

	const iconImage = Fusion.Computed(scope, (use) => {
		const key = use(props.assetKey);
		return key !== undefined ? UI_ASSETS[key] : "";
	});
	const iconVisible = Fusion.Computed(scope, (use) => use(props.assetKey) !== undefined);

	const badgeRarity = Fusion.Computed(scope, (use) => use(props.rarity) ?? "Common");
	const badgeVisible = Fusion.Computed(scope, (use) => use(props.rarity) !== undefined);

	return Fusion.New(
		scope,
		"TextButton",
	)({
		Name: props.name,
		LayoutOrder: props.layoutOrder,
		Size: UDim2.fromOffset(width, height),
		BackgroundTransparency: 1,
		BorderSizePixel: 0,
		Text: "",
		AutoButtonColor: false,
		Selectable: props.onActivated !== undefined,
		[Fusion.OnEvent("MouseEnter")]: () => hovered.set(true),
		[Fusion.OnEvent("MouseLeave")]: () => hovered.set(false),
		[Fusion.OnEvent("Activated")]: () => {
			props.onActivated?.();
		},
		[Fusion.Children]: [
			Fusion.New(
				scope,
				"UIScale",
			)({
				Scale: Fusion.Tween(scope, scale, animTweenInfo),
			}),
			// Cyan halo behind gold Output slot
			...(isOutput
				? [
						Fusion.New(
							scope,
							"Frame",
						)({
							Name: "OutputGlow",
							AnchorPoint: new Vector2(0.5, 0.5),
							Position: UDim2.fromScale(0.5, 0.5),
							Size: new UDim2(1, 10, 1, 10),
							BackgroundColor3: COLORS.accentCyan,
							BackgroundTransparency: 0.72,
							BorderSizePixel: 0,
							ZIndex: 1,
							[Fusion.Children]: [
								Fusion.New(
									scope,
									"UICorner",
								)({
									CornerRadius: new UDim(0, RADIUS.modal),
								}),
							],
						}),
					]
				: []),
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "SlotCard",
				Size: UDim2.fromScale(1, 1),
				BackgroundColor3: COLORS.slotSurface,
				BorderSizePixel: 0,
				ZIndex: 2,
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
						Thickness: isOutput ? STROKE.modal : STROKE.standard,
					}),
					Fusion.New(
						scope,
						"UIPadding",
					)({
						PaddingTop: new UDim(0, 16),
						PaddingBottom: new UDim(0, 14),
						PaddingLeft: new UDim(0, 12),
						PaddingRight: new UDim(0, 12),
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
						"ImageLabel",
					)({
						Name: "ItemIcon",
						LayoutOrder: 1,
						Size: UDim2.fromOffset(iconSize, iconSize),
						BackgroundTransparency: 1,
						Image: iconImage,
						Visible: iconVisible,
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
					Fusion.New(
						scope,
						"TextLabel",
					)({
						Name: "ItemName",
						LayoutOrder: 2,
						Size: new UDim2(1, 0, 0, 22),
						BackgroundTransparency: 1,
						FontFace: FONT_FACE,
						Text: props.itemName,
						TextColor3: COLORS.textPrimary,
						TextSize: TYPE.headingCard,
						TextTruncate: Enum.TextTruncate.AtEnd,
					}),
					Fusion.New(
						scope,
						"Frame",
					)({
						Name: "BadgeWrap",
						LayoutOrder: 3,
						Size: new UDim2(0, 0, 0, 24),
						AutomaticSize: Enum.AutomaticSize.X,
						BackgroundTransparency: 1,
						Visible: badgeVisible,
						[Fusion.Children]: [RarityBadge(scope, { rarity: badgeRarity })],
					}),
				],
			}),
		],
	});
}
