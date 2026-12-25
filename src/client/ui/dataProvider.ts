import type {
	FusionRecipePreview,
	InventoryItem,
	PlayerCurrencySnapshot,
	PlayerXpSnapshot,
	ShopItem,
	WinnerEntry,
} from "client/ui/types";
import { ROUND_WINNERS_JSON_ATTRIBUTE } from "shared/constants";

const httpService = game.GetService("HttpService");
const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");

// Placeholder. Preview-only fixture data matching the approved Figma artboards
// so Admin/Studio QA can inspect every screen populated end-to-end. Normal
// gameplay (previewMode = false) never reads these fixtures; it reads real
// replicated data and surfaces honest empty/unavailable states where backends
// do not exist yet.
const PREVIEW_CURRENCIES: PlayerCurrencySnapshot = {
	coins: 12450,
	gems: 1250,
};

const PREVIEW_XP: PlayerXpSnapshot = {
	level: 18,
	currentXp: 4250,
	nextLevelXp: 6000,
};

const PREVIEW_SHOP_ITEMS: ReadonlyArray<ShopItem> = [
	// Chests (matches Figma Screen 03 default view)
	{
		id: "preview_chest_basic",
		name: "Basic Chest",
		category: "Chests",
		rarity: "Common",
		assetKey: "chestBasic",
		price: 100,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Starter crate containing Common & Rare power-ups.",
	},
	{
		id: "preview_chest_epic",
		name: "Epic Chest",
		category: "Chests",
		rarity: "Epic",
		assetKey: "chestEpic",
		price: 349,
		currency: "Gems",
		quantityLabel: "x1",
		description: "High-tier crate with boosted Epic drop odds.",
	},
	{
		id: "preview_chest_legendary",
		name: "Legendary Chest",
		category: "Chests",
		rarity: "Legendary",
		assetKey: "chestLegendary",
		price: 799,
		currency: "Gems",
		quantityLabel: "x1",
		description: "Guaranteed Rare or higher with Legendary jackpot chance.",
	},
	// Powers (preview)
	{
		id: "preview_shop_ice",
		name: "Ice Blast",
		category: "Powers",
		rarity: "Epic",
		assetKey: "itemIce",
		price: 450,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Freezes other players for a short time!",
	},
	{
		id: "preview_shop_lightning",
		name: "Lightning",
		category: "Powers",
		rarity: "Rare",
		assetKey: "itemLightning",
		price: 300,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Zaps a nearby rival and shakes their bowl!",
	},
	{
		id: "preview_shop_storm",
		name: "Storm Burst",
		category: "Powers",
		rarity: "Legendary",
		assetKey: "itemStormBurst",
		price: 650,
		currency: "Gems",
		quantityLabel: "x1",
		description: "Unleashes a massive shockwave around the arena.",
	},
	// Cosmetics (preview)
	{
		id: "preview_cosmetic_bubble",
		name: "Bubble Aura",
		category: "Cosmetics",
		rarity: "Common",
		assetKey: "itemBubble",
		price: 250,
		currency: "Coins",
		quantityLabel: "x1",
		description: "Playful floating bubbles trail your footsteps.",
	},
	{
		id: "preview_cosmetic_crystal",
		name: "Crystal Crown",
		category: "Cosmetics",
		rarity: "Epic",
		assetKey: "itemCrystal",
		price: 500,
		currency: "Gems",
		quantityLabel: "x1",
		description: "Sparkling prism aura for top contenders.",
	},
	// Gamepasses (preview)
	{
		id: "preview_pass_vip",
		name: "VIP Pass",
		category: "Gamepasses",
		rarity: "Legendary",
		assetKey: "crown",
		price: 399,
		currency: "Robux",
		quantityLabel: "PASS",
		description: "Golden lobby tag, bonus XP, and VIP trail.",
	},
];

const PREVIEW_INVENTORY_ITEMS: ReadonlyArray<InventoryItem> = [
	{
		id: "inv_ice_blast",
		name: "Ice Blast",
		rarity: "Epic",
		assetKey: "itemIce",
		description: "Freezes other players for a short time!",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_fire",
		name: "Fire",
		rarity: "Rare",
		assetKey: "itemFire",
		description: "Leaves a sizzling hot puddle behind you!",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_lightning",
		name: "Lightning",
		rarity: "Rare",
		assetKey: "itemLightning",
		description: "Zaps nearby rivals to make them wobble!",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_water",
		name: "Water",
		rarity: "Common",
		assetKey: "itemWater",
		description: "Refills a splash of liquid back into your bowl.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_bomb",
		name: "Bomb",
		rarity: "Common",
		assetKey: "itemBomb",
		description: "Tosses a bouncy timer bomb onto the track!",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_bubble",
		name: "Bubble",
		rarity: "Common",
		assetKey: "itemBubble",
		description: "Wraps you in a protective splash shield.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_crystal",
		name: "Crystal",
		rarity: "Epic",
		assetKey: "itemCrystal",
		description: "Stabilizes your bowl through heavy bumps.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_storm_burst",
		name: "Storm Burst",
		rarity: "Legendary",
		assetKey: "itemStormBurst",
		description: "Ultimate lightning shockwave across nearby racers!",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_bubble_2",
		name: "Splash Guard",
		rarity: "Common",
		assetKey: "itemBubble",
		description: "Reduces spill loss on hard landings.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_water_2",
		name: "Tidal Dash",
		rarity: "Rare",
		assetKey: "itemWater",
		description: "Short forward hydro burst across slippery tiles.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_crystal_2",
		name: "Prism Ward",
		rarity: "Epic",
		assetKey: "itemCrystal",
		description: "Deflects one incoming sabotage hit.",
		equipped: false,
		quantity: 1,
	},
	{
		id: "inv_lightning_2",
		name: "Volt Surge",
		rarity: "Legendary",
		assetKey: "itemLightning",
		description: "High-voltage sprint boost along straightaways.",
		equipped: false,
		quantity: 1,
	},
];

const PREVIEW_FUSION_RECIPES: ReadonlyArray<FusionRecipePreview> = [
	{
		input1Id: "inv_lightning",
		input2Id: "inv_fire",
		outputName: "Storm Burst",
		outputRarity: "Legendary",
		outputAssetKey: "itemStormBurst",
	},
	{
		input1Id: "inv_ice_blast",
		input2Id: "inv_water",
		outputName: "Crystal",
		outputRarity: "Epic",
		outputAssetKey: "itemCrystal",
	},
];

export function formatIntegerWithCommas(value: number): string {
	const rounded = math.floor(value);
	const raw = tostring(rounded);
	let formatted = "";
	let count = 0;
	for (let i = raw.size(); i >= 1; i -= 1) {
		const ch = string.sub(raw, i, i);
		if (count > 0 && count % 3 === 0) {
			formatted = `,${formatted}`;
		}
		formatted = `${ch}${formatted}`;
		count += 1;
	}
	return formatted;
}

export function getCurrencySnapshot(previewMode: boolean): PlayerCurrencySnapshot {
	return previewMode ? PREVIEW_CURRENCIES : {};
}

export function getXpSnapshot(previewMode: boolean): PlayerXpSnapshot {
	return previewMode ? PREVIEW_XP : {};
}

export function getShopCatalog(previewMode: boolean): ReadonlyArray<ShopItem> {
	return previewMode ? PREVIEW_SHOP_ITEMS : [];
}

export function getInventorySnapshot(previewMode: boolean): ReadonlyArray<InventoryItem> {
	return previewMode ? PREVIEW_INVENTORY_ITEMS : [];
}

export function getFusionRecipes(previewMode: boolean): ReadonlyArray<FusionRecipePreview> {
	return previewMode ? PREVIEW_FUSION_RECIPES : [];
}

interface RawWinnerRecord {
	userId?: unknown;
	name?: unknown;
	place?: unknown;
}

export function getWinnersSnapshot(previewMode: boolean): ReadonlyArray<WinnerEntry> {
	if (previewMode) {
		const localPlayer = players.LocalPlayer;
		return [
			{
				place: 1,
				userId: localPlayer.UserId,
				displayName: localPlayer.DisplayName,
				rewardText: "+250 Coins (Preview)",
				isPreview: true,
			},
			{
				place: 2,
				displayName: "ChefSplash",
				rewardText: "+150 Coins (Preview)",
				isPreview: true,
			},
			{
				place: 3,
				displayName: "BowlRunner",
				rewardText: "+75 Coins (Preview)",
				isPreview: true,
			},
		];
	}

	const rawAttr = replicatedStorage.GetAttribute(ROUND_WINNERS_JSON_ATTRIBUTE);
	if (!typeIs(rawAttr, "string") || rawAttr.size() === 0) {
		return [];
	}

	const [ok, decoded] = pcall(() => httpService.JSONDecode(rawAttr));
	if (!ok || !typeIs(decoded, "table")) {
		return [];
	}

	const entries: WinnerEntry[] = [];
	for (const [, rawItem] of pairs(decoded as Record<string, unknown>)) {
		if (!typeIs(rawItem, "table")) {
			continue;
		}
		const rec = rawItem as RawWinnerRecord;
		if (typeIs(rec.name, "string") && typeIs(rec.place, "number")) {
			entries.push({
				place: rec.place,
				userId: typeIs(rec.userId, "number") ? rec.userId : undefined,
				displayName: rec.name,
			});
		}
	}
	entries.sort((a, b) => a.place < b.place);
	return entries;
}
