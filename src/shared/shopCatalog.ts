// Placeholder. Prices, rarity, token names and item descriptions are artwork
// for the Shop preview. They confer no entitlement and are never consulted by
// the server wallet or the in-round power grant loop.

import type { PowerId } from "shared/dontSpillIt/powers";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import type { UiAssetKey } from "shared/uiAssets";

export type ShopItemRarity = "Common" | "Rare" | "Epic" | "Legendary";
export type ShopCatalogCategory = "Chests" | "Powers" | "Cosmetics" | "Gamepasses";
export type ShopCurrencyKind = "Coins" | "Robux";
export type CosmeticTargetCategory = "Bowl" | "Soup" | "Trail" | "Emote";

export interface ShopCatalogItem {
	readonly id: string;
	readonly name: string;
	readonly category: ShopCatalogCategory;
	readonly rarity: ShopItemRarity;
	readonly assetKey: UiAssetKey;
	readonly price: number;
	readonly currency: ShopCurrencyKind;
	readonly quantityLabel: string;
	readonly description: string;
	readonly tokenId?: string;
	readonly cosmeticCategory?: CosmeticTargetCategory;
	readonly cosmeticId?: string;
	readonly comingSoon?: boolean;
}

export interface PowerTokenSpec {
	readonly id: string;
	readonly name: string;
	readonly rarity: ShopItemRarity;
	readonly assetKey: UiAssetKey;
	readonly linkedPowerId: PowerId;
	readonly description: string;
	readonly shopPrice: number;
}

// The preview uses the real power IDs for its artwork and descriptions.
export const POWER_TOKEN_SPECS: ReadonlyArray<PowerTokenSpec> = [
	{
		id: "tok_super_speed",
		name: "Turbo Broth",
		rarity: "Common",
		assetKey: "itemWater",
		linkedPowerId: "super_speed",
		description: "Common token linked to Super Speed.",
		shopPrice: 120,
	},
	{
		id: "tok_super_jump",
		name: "Spring Noodle",
		rarity: "Common",
		assetKey: "itemCrystal",
		linkedPowerId: "super_jump",
		description: "Common token linked to Super Jump.",
		shopPrice: 120,
	},
	{
		id: "tok_bubble_shield",
		name: "Bubble Lid",
		rarity: "Rare",
		assetKey: "itemBubble",
		linkedPowerId: "shield",
		description: "Rare token linked to Shield.",
		shopPrice: 240,
	},
	{
		id: "tok_time_bomb",
		name: "Spice Bomb",
		rarity: "Rare",
		assetKey: "itemBomb",
		linkedPowerId: "bomb",
		description: "Rare token linked to Time Bomb.",
		shopPrice: 260,
	},
	{
		id: "tok_reversal_portal",
		name: "Warp Ladle",
		rarity: "Epic",
		assetKey: "itemIce",
		linkedPowerId: "reversal",
		description: "Epic token linked to Reversal.",
		shopPrice: 450,
	},
	{
		id: "tok_storm_smite",
		name: "Storm Ladle",
		rarity: "Legendary",
		assetKey: "itemStormBurst",
		linkedPowerId: "smite",
		description: "Legendary token linked to Smite. Calls thunder down on unshielded rivals!",
		shopPrice: 800,
	},
];

export const CHEST_CATALOG_ITEMS: ReadonlyArray<ShopCatalogItem> = [
	{
		id: "chest_basic",
		name: "Basic Chest",
		category: "Chests",
		rarity: "Common",
		assetKey: "chestBasic",
		price: 100,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Chest preview. Contents are unavailable.",
	},
	{
		id: "chest_epic",
		name: "Epic Chest",
		category: "Chests",
		rarity: "Epic",
		assetKey: "chestEpic",
		price: 250,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Chest preview. Contents are unavailable.",
	},
	{
		id: "chest_legendary",
		name: "Chef Jackpot",
		category: "Chests",
		rarity: "Legendary",
		assetKey: "chestLegendary",
		price: 500,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Chest preview. Contents are unavailable.",
	},
];

function buildCosmeticShopItems(): ReadonlyArray<ShopCatalogItem> {
	const items = new Array<ShopCatalogItem>();
	for (const [id, spec] of CosmeticsCatalog.BowlSkins) {
		if (spec.DefaultUnlocked) continue;
		items.push({
			id: `cos_bowl_${id}`,
			name: spec.Name,
			category: "Cosmetics",
			rarity: spec.Order >= 4 ? "Epic" : "Rare",
			assetKey: "cosmetics",
			price: 150 + spec.Order * 60,
			currency: "Coins",
			quantityLabel: "BOWL",
			description: `Bowl Skin • ${spec.UnlockHint}`,
			cosmeticCategory: "Bowl",
			cosmeticId: id,
		});
	}
	for (const [id, spec] of CosmeticsCatalog.SoupStyles) {
		if (spec.DefaultUnlocked) continue;
		items.push({
			id: `cos_soup_${id}`,
			name: spec.Name,
			category: "Cosmetics",
			rarity: spec.Order >= 4 ? "Legendary" : "Epic",
			assetKey: "itemWater",
			price: 200 + spec.Order * 75,
			currency: "Coins",
			quantityLabel: "SOUP",
			description: `Soup Style • ${spec.UnlockHint}`,
			cosmeticCategory: "Soup",
			cosmeticId: id,
		});
	}
	for (const [id, spec] of CosmeticsCatalog.Trails) {
		if (spec.DefaultUnlocked) continue;
		items.push({
			id: `cos_trail_${id}`,
			name: spec.Name,
			category: "Cosmetics",
			rarity: spec.Order >= 4 ? "Legendary" : "Rare",
			assetKey: "itemBubble",
			price: 180 + spec.Order * 65,
			currency: "Coins",
			quantityLabel: "TRAIL",
			description: `Trail • ${spec.UnlockHint}`,
			cosmeticCategory: "Trail",
			cosmeticId: id,
		});
	}
	return items;
}

const POWER_SHOP_ITEMS: ReadonlyArray<ShopCatalogItem> = POWER_TOKEN_SPECS.map((spec) => ({
	id: `pwr_${spec.id}`,
	name: spec.name,
	category: "Powers",
	rarity: spec.rarity,
	assetKey: spec.assetKey,
	price: spec.shopPrice,
	currency: "Coins",
	quantityLabel: "x1",
	description: spec.description,
	tokenId: spec.id,
}));

// Placeholder. No Roblox GamePass IDs exist in this repository yet, and
// docs/instructions/economy.md restricts Robux strictly to cosmetics.
const GAMEPASS_PLACEHOLDER_ITEMS: ReadonlyArray<ShopCatalogItem> = [
	{
		id: "pass_vip_chef",
		name: "VIP Chef Tag",
		category: "Gamepasses",
		rarity: "Legendary",
		assetKey: "crown",
		price: 299,
		currency: "Robux",
		quantityLabel: "SOON",
		description: "Cosmetic golden lobby tag & badge (Coming Soon — not yet published to Roblox).",
		comingSoon: true,
	},
];

export const SHOP_CATALOG: ReadonlyArray<ShopCatalogItem> = [
	...CHEST_CATALOG_ITEMS,
	...POWER_SHOP_ITEMS,
	...buildCosmeticShopItems(),
	...GAMEPASS_PLACEHOLDER_ITEMS,
];
