// Shared Shop, Chest, Power Token, and Fusion catalog for Don't Spill It!
// Preserves the rarity weights and fusion upgrade odds from the Chunky Arcade
// shop design (`RARITY_WEIGHTS`, `FUSION_TABLE`) while binding every purchase,
// drop, and fusion recipe strictly to Coin-earnable items and real
// CosmeticsCatalog / PowerId entries. Robux Gamepasses are marked comingSoon
// with zero MarketplaceService product IDs and zero pay-to-win power grants,
// matching `docs/instructions/economy.md`.

import type { PowerId } from "shared/dontSpillIt/powers";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import type { UiAssetKey } from "shared/uiAssets";

export type ShopItemRarity = "Common" | "Rare" | "Epic" | "Legendary";
export type ShopCatalogCategory = "Chests" | "Powers" | "Cosmetics" | "Gamepasses";
export type ShopCurrencyKind = "Coins" | "Robux";
export type CosmeticTargetCategory = "Bowl" | "Soup" | "Trail" | "Emote";

export interface ChestDropWeights {
	readonly Common: number;
	readonly Rare: number;
	readonly Epic: number;
	readonly Legendary: number;
}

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
	readonly chestWeights?: ChestDropWeights;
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

export interface FusionTierRule {
	readonly nextRarity: ShopItemRarity;
	readonly successPercent: number;
}

// Preserved from origin/improve-ui-v1's Chunky Arcade fusion odds.
export const FUSION_TABLE: Partial<Record<ShopItemRarity, FusionTierRule>> = {
	Common: { nextRarity: "Rare", successPercent: 60 },
	Rare: { nextRarity: "Epic", successPercent: 40 },
	Epic: { nextRarity: "Legendary", successPercent: 20 },
};

export const FUSION_FAIL_CONSOLATION_COINS = 25;
export const DAILY_REWARD_COINS = 150;

// Power tokens owned in Inventory (Powers tab), earned from Chests, purchased
// with Coins, and fused in the Fusion modal to upgrade rarities. Each token
// maps to a real gameplay PowerId so unlocking/equipping connects cleanly.
export const POWER_TOKEN_SPECS: ReadonlyArray<PowerTokenSpec> = [
	{
		id: "tok_super_speed",
		name: "Turbo Broth",
		rarity: "Common",
		assetKey: "itemWater",
		linkedPowerId: "super_speed",
		description: "Common token linked to Super Speed. Fuse 2 Common tokens for a 60% Rare upgrade!",
		shopPrice: 120,
	},
	{
		id: "tok_super_jump",
		name: "Spring Noodle",
		rarity: "Common",
		assetKey: "itemCrystal",
		linkedPowerId: "super_jump",
		description: "Common token linked to Super Jump. Fuse 2 Common tokens for a 60% Rare upgrade!",
		shopPrice: 120,
	},
	{
		id: "tok_bubble_shield",
		name: "Bubble Lid",
		rarity: "Rare",
		assetKey: "itemBubble",
		linkedPowerId: "shield",
		description: "Rare token linked to Shield. Fuse 2 Rare tokens for a 40% Epic upgrade!",
		shopPrice: 240,
	},
	{
		id: "tok_time_bomb",
		name: "Spice Bomb",
		rarity: "Rare",
		assetKey: "itemBomb",
		linkedPowerId: "bomb",
		description: "Rare token linked to Time Bomb. Fuse 2 Rare tokens for a 40% Epic upgrade!",
		shopPrice: 260,
	},
	{
		id: "tok_reversal_portal",
		name: "Warp Ladle",
		rarity: "Epic",
		assetKey: "itemIce",
		linkedPowerId: "reversal",
		description: "Epic token linked to Reversal. Fuse 2 Epic tokens for a 20% Legendary upgrade!",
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

export const STARTER_POWER_TOKENS: Readonly<Record<string, number>> = {
	tok_super_speed: 2,
	tok_super_jump: 1,
	tok_bubble_shield: 1,
};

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
		description: "60% Common, 30% Rare, 9% Epic, 1% Legendary power tokens or cosmetic unlocks.",
		chestWeights: { Common: 600, Rare: 300, Epic: 90, Legendary: 10 },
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
		description: "No Commons! 65% Rare, 25% Epic, 10% Legendary power tokens or cosmetic unlocks.",
		chestWeights: { Common: 0, Rare: 650, Epic: 250, Legendary: 100 },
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
		description: "High-tier chef crate: 35% Rare, 45% Epic, 20% Legendary + bonus cosmetic roll!",
		chestWeights: { Common: 0, Rare: 350, Epic: 450, Legendary: 200 },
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
			description: `Bowl Skin • ${spec.UnlockHint} or buy with Coins.`,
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
			description: `Soup Style • ${spec.UnlockHint} or buy with Coins.`,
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
			description: `Trail • ${spec.UnlockHint} or buy with Coins.`,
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

export function findShopCatalogItem(itemId: string): ShopCatalogItem | undefined {
	return SHOP_CATALOG.find((item) => item.id === itemId);
}

export function findPowerTokenSpec(tokenId: string): PowerTokenSpec | undefined {
	return POWER_TOKEN_SPECS.find((spec) => spec.id === tokenId);
}
