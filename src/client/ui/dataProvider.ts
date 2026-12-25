import type {
	FusionRecipePreview,
	InventoryCategory,
	InventoryItem,
	PlayerCurrencySnapshot,
	PlayerProfileSnapshot,
	PlayerXpSnapshot,
	Rarity,
	ShopItem,
	WinnerEntry,
} from "client/ui/types";
import { ROUND_WINNERS_JSON_ATTRIBUTE } from "shared/constants";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { POWER_IDS, POWER_METADATA, PowerId } from "shared/dontSpillIt/powers";
import { FUSION_TABLE, POWER_TOKEN_SPECS, SHOP_CATALOG, ShopItemRarity } from "shared/shopCatalog";
import type { UiAssetKey } from "shared/uiAssets";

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

interface SkillDisplaySpec {
	readonly rarity: Rarity;
	readonly assetKey: UiAssetKey;
	readonly description: string;
}

const SKILL_DISPLAY_SPECS: Record<PowerId, SkillDisplaySpec> = {
	shield: {
		rarity: "Rare",
		assetKey: "itemBubble",
		description: "Protective aura for 10s that blocks spills, slaps, bombs, and smites.",
	},
	super_speed: {
		rarity: "Common",
		assetKey: "itemWater",
		description: "Boosts walk speed for 10s with a speeding wind trail.",
	},
	super_jump: {
		rarity: "Common",
		assetKey: "itemCrystal",
		description: "Increases jump boost for 10s with wind bursts on every jump.",
	},
	reversal: {
		rarity: "Epic",
		assetKey: "itemIce",
		description: "Opens twin portals to swap positions and checkpoint progress with a racer ahead.",
	},
	bomb: {
		rarity: "Rare",
		assetKey: "itemBomb",
		description: "Launches a homing TimeBomb at the nearest racer to blast them off course.",
	},
	smite: {
		rarity: "Legendary",
		assetKey: "itemStormBurst",
		description: "Calls down thunderous lightning strikes that ragdoll unshielded rivals.",
	},
};

export function getSkillDisplayInfo(powerId: PowerId): {
	readonly name: string;
	readonly assetKey: UiAssetKey;
	readonly rarity: Rarity;
	readonly kindBadge: string;
} {
	const meta = POWER_METADATA[powerId];
	const spec = SKILL_DISPLAY_SPECS[powerId];
	return {
		name: meta.displayName,
		assetKey: spec.assetKey,
		rarity: spec.rarity,
		kindBadge: meta.kind === "passive" ? `Passive • ${meta.durationSeconds}s` : "Active",
	};
}

export function getSkillInventoryItems(equippedSkillId: string): ReadonlyArray<InventoryItem> {
	return POWER_IDS.map((id) => {
		const meta = POWER_METADATA[id];
		const spec = SKILL_DISPLAY_SPECS[id];
		return {
			id: `skill_${id}`,
			name: meta.displayName,
			rarity: spec.rarity,
			assetKey: spec.assetKey,
			description: spec.description,
			equipped: equippedSkillId === id,
			quantity: 1,
			category: "Skills",
			powerId: id,
			kindBadge: meta.kind === "passive" ? `Passive • ${meta.durationSeconds}s` : "Active",
		};
	});
}

export function getCosmeticInventoryItems(profile: PlayerProfileSnapshot | undefined): ReadonlyArray<InventoryItem> {
	const items = new Array<InventoryItem>();
	const eqBowl = profile?.EquippedBowlSkin ?? "ClassicCeramic";
	const eqSoup = profile?.EquippedSoupStyle ?? "TomatoClassic";
	const eqTrail = profile?.EquippedTrail ?? "SteamRibbon";
	const eqEmote = profile?.EquippedEmote ?? "ChefWave";

	for (const [id, spec] of CosmeticsCatalog.BowlSkins) {
		const unlocked = profile?.UnlockedBowls !== undefined ? profile.UnlockedBowls[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Epic" : spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "cosmetics",
			description: unlocked ? `Bowl Skin — ${spec.UnlockHint}` : `LOCKED — ${spec.UnlockHint} or buy in Shop.`,
			equipped: unlocked && eqBowl === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Bowl",
			kindBadge: unlocked ? "Bowl Skin" : "Locked Bowl",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.SoupStyles) {
		const unlocked = profile?.UnlockedSoups !== undefined ? profile.UnlockedSoups[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Legendary" : spec.DefaultUnlocked ? "Common" : "Epic",
			assetKey: "itemWater",
			description: unlocked ? `Soup Style — ${spec.UnlockHint}` : `LOCKED — ${spec.UnlockHint} or buy in Shop.`,
			equipped: unlocked && eqSoup === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Soup",
			kindBadge: unlocked ? "Soup Style" : "Locked Soup",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.Trails) {
		const unlocked = profile?.UnlockedTrails !== undefined ? profile.UnlockedTrails[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Legendary" : spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "itemBubble",
			description: unlocked ? `Trail — ${spec.UnlockHint}` : `LOCKED — ${spec.UnlockHint} or buy in Shop.`,
			equipped: unlocked && eqTrail === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Trail",
			kindBadge: unlocked ? "Trail" : "Locked Trail",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.Emotes) {
		const unlocked = profile?.UnlockedEmotes !== undefined ? profile.UnlockedEmotes[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "crown",
			description: unlocked ? `Emote — ${spec.UnlockHint}` : `LOCKED — ${spec.UnlockHint}`,
			equipped: unlocked && eqEmote === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Emote",
			kindBadge: unlocked ? "Emote" : "Locked Emote",
		});
	}

	return items;
}

export function getPowerTokenInventoryItems(
	tokens: Readonly<Record<string, number>> | undefined,
	equippedSkillId: string,
): ReadonlyArray<InventoryItem> {
	const items = new Array<InventoryItem>();
	for (const spec of POWER_TOKEN_SPECS) {
		const count = tokens?.[spec.id] ?? 0;
		if (count <= 0) continue;
		items.push({
			id: spec.id,
			name: `${spec.name} (x${count})`,
			rarity: spec.rarity,
			assetKey: spec.assetKey,
			description: spec.description,
			equipped: equippedSkillId === spec.linkedPowerId,
			quantity: count,
			category: "Powers",
			powerId: spec.linkedPowerId,
			tokenId: spec.id,
			kindBadge: `Token x${count}`,
		});
	}
	return items;
}

export function getCurrencySnapshot(previewMode: boolean, liveCoins?: number): PlayerCurrencySnapshot {
	if (previewMode) {
		return PREVIEW_CURRENCIES;
	}
	return liveCoins !== undefined ? { coins: liveCoins } : {};
}

export function getXpSnapshot(previewMode: boolean, profile?: PlayerProfileSnapshot): PlayerXpSnapshot {
	if (previewMode) {
		return PREVIEW_XP;
	}
	const wins = profile?.Wins ?? 0;
	const quals = profile?.Qualifications ?? 0;
	const rounds = profile?.TournamentsCompleted ?? 0;
	const totalRankXp = wins * 250 + quals * 100 + rounds * 50;
	const level = 1 + math.floor(totalRankXp / 300);
	const currentXp = totalRankXp % 300;
	return {
		level,
		currentXp,
		nextLevelXp: 300,
	};
}

export function getShopCatalog(previewMode: boolean): ReadonlyArray<ShopItem> {
	if (previewMode) {
		return PREVIEW_SHOP_ITEMS;
	}
	return SHOP_CATALOG.map((entry) => ({
		id: entry.id,
		name: entry.name,
		category: entry.category,
		rarity: entry.rarity,
		assetKey: entry.assetKey,
		price: entry.price,
		currency: entry.currency,
		quantityLabel: entry.quantityLabel,
		description: entry.description,
		comingSoon: entry.comingSoon,
	}));
}

export function getInventorySnapshot(
	previewMode: boolean,
	category: InventoryCategory = "Skills",
	equippedSkillId = "",
	profile?: PlayerProfileSnapshot,
	shopTokens?: Readonly<Record<string, number>>,
): ReadonlyArray<InventoryItem> {
	if (category === "Skills") {
		return getSkillInventoryItems(equippedSkillId);
	}
	if (category === "Cosmetics") {
		return getCosmeticInventoryItems(profile);
	}
	if (category === "Powers") {
		const live = getPowerTokenInventoryItems(shopTokens, equippedSkillId);
		if (!live.isEmpty()) {
			return live;
		}
		return previewMode ? PREVIEW_INVENTORY_ITEMS : [];
	}
	return previewMode ? PREVIEW_INVENTORY_ITEMS : getSkillInventoryItems(equippedSkillId);
}

export function getFusionRecipes(
	previewMode: boolean,
	shopTokens?: Readonly<Record<string, number>>,
): ReadonlyArray<FusionRecipePreview> {
	if (previewMode) {
		return PREVIEW_FUSION_RECIPES;
	}
	const recipes = new Array<FusionRecipePreview>();
	const byRarity = new Map<ShopItemRarity, Array<(typeof POWER_TOKEN_SPECS)[number]>>();
	for (const spec of POWER_TOKEN_SPECS) {
		const count = shopTokens?.[spec.id] ?? 0;
		if (count <= 0 || FUSION_TABLE[spec.rarity] === undefined) continue;
		const list = byRarity.get(spec.rarity) ?? [];
		list.push(spec);
		if (count >= 2) {
			list.push(spec);
		}
		byRarity.set(spec.rarity, list);
	}
	for (const [rarity, list] of byRarity) {
		const rule = FUSION_TABLE[rarity];
		if (rule === undefined || list.size() < 2) continue;
		const outSpec = POWER_TOKEN_SPECS.find((s) => s.rarity === rule.nextRarity);
		if (outSpec === undefined) continue;
		recipes.push({
			input1Id: list[0].id,
			input2Id: list[1].id,
			outputName: `${rule.nextRarity} Token (${rule.successPercent}%)`,
			outputRarity: rule.nextRarity,
			outputAssetKey: outSpec.assetKey,
			successPercent: rule.successPercent,
		});
	}
	return recipes;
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
