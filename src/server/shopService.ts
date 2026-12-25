// Server-authoritative Shop, Chest Opening, Power Token Inventory, Fusion, and
// Daily Reward service. Keeps ownership of per-player power tokens and reward
// transactions in one place, delegating coin spending/awards exclusively to
// EconomyService and cosmetic ownership exclusively to PlayerDataManager.
//
// Zero pay-to-win enforcement: all chests, power tokens, and cosmetics use Coins
// earned in play; Gamepasses are explicitly rejected as coming-soon placeholders
// with no MarketplaceService IDs invented.

import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { EconomyService } from "server/economyService";
import {
	CLAIM_DAILY_REWARD_REMOTE_NAME,
	FUSE_ITEMS_REMOTE_NAME,
	GET_SHOP_INVENTORY_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	SHOP_INVENTORY_UPDATED_REMOTE_NAME,
	SHOP_PURCHASE_REMOTE_NAME,
	UI_REMOTES_FOLDER_NAME,
} from "shared/constants";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { logInfo } from "shared/logger";
import {
	ChestDropWeights,
	DAILY_REWARD_COINS,
	findPowerTokenSpec,
	findShopCatalogItem,
	FUSION_FAIL_CONSOLATION_COINS,
	FUSION_TABLE,
	POWER_TOKEN_SPECS,
	PowerTokenSpec,
	ShopItemRarity,
	STARTER_POWER_TOKENS,
} from "shared/shopCatalog";

export interface ShopInventoryPayload {
	readonly tokens: Readonly<Record<string, number>>;
	readonly dailyClaimed: boolean;
}

export interface ShopPurchaseResult {
	readonly ok: boolean;
	readonly message: string;
	readonly rewardName?: string;
	readonly rewardRarity?: ShopItemRarity;
}

export interface FusionResult {
	readonly ok: boolean;
	readonly succeeded: boolean;
	readonly message: string;
	readonly outputName?: string;
	readonly outputRarity?: ShopItemRarity;
	readonly consolationCoins?: number;
}

export interface DailyRewardResult {
	readonly ok: boolean;
	readonly coinsAwarded: number;
	readonly message: string;
}

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");

const tokenInventory = new Map<Player, Map<string, number>>();
const dailyClaimedPlayers = new Set<Player>();
const purchaseCooldown = new Map<Player, number>();

let started = false;
let inventoryUpdatedRemote: RemoteEvent | undefined;
let notificationRemote: RemoteEvent | undefined;

function getOrCreateUiRemotesFolder(): Folder {
	let folder = replicatedStorage.FindFirstChild(UI_REMOTES_FOLDER_NAME);
	if (folder === undefined) {
		folder = new Instance("Folder");
		folder.Name = UI_REMOTES_FOLDER_NAME;
		folder.Parent = replicatedStorage;
	}
	return folder as Folder;
}

function ensureRemoteFunction(parent: Folder, name: string): RemoteFunction {
	const existing = parent.FindFirstChild(name);
	if (existing !== undefined && existing.IsA("RemoteFunction")) {
		return existing;
	}
	const rf = new Instance("RemoteFunction");
	rf.Name = name;
	rf.Parent = parent;
	return rf;
}

function ensureRemoteEvent(parent: Folder, name: string): RemoteEvent {
	const existing = parent.FindFirstChild(name);
	if (existing !== undefined && existing.IsA("RemoteEvent")) {
		return existing;
	}
	const re = new Instance("RemoteEvent");
	re.Name = name;
	re.Parent = parent;
	return re;
}

function getOrInitTokens(player: Player): Map<string, number> {
	const existing = tokenInventory.get(player);
	if (existing !== undefined) {
		return existing;
	}
	const map = new Map<string, number>();
	for (const [tokenId, count] of pairs(STARTER_POWER_TOKENS)) {
		if (count > 0) {
			map.set(tokenId, count);
		}
	}
	tokenInventory.set(player, map);
	return map;
}

function buildPayload(player: Player): ShopInventoryPayload {
	const map = getOrInitTokens(player);
	const tokens: Record<string, number> = {};
	for (const [id, count] of map) {
		if (count > 0) {
			tokens[id] = count;
		}
	}
	return {
		tokens,
		dailyClaimed: dailyClaimedPlayers.has(player),
	};
}

function syncInventory(player: Player): void {
	if (inventoryUpdatedRemote !== undefined && player.Parent === players) {
		inventoryUpdatedRemote.FireClient(player, buildPayload(player));
	}
}

function rollWeightedRarity(weights: ChestDropWeights): ShopItemRarity {
	const total = weights.Common + weights.Rare + weights.Epic + weights.Legendary;
	if (total <= 0) {
		return "Common";
	}
	const roll = math.random() * total;
	let acc = weights.Common;
	if (roll < acc) return "Common";
	acc += weights.Rare;
	if (roll < acc) return "Rare";
	acc += weights.Epic;
	if (roll < acc) return "Epic";
	return "Legendary";
}

function pickRandomTokenOfRarity(rarity: ShopItemRarity): PowerTokenSpec {
	const pool = POWER_TOKEN_SPECS.filter((spec) => spec.rarity === rarity);
	if (!pool.isEmpty()) {
		return pool[math.random(0, pool.size() - 1)];
	}
	return POWER_TOKEN_SPECS[0];
}

function addToken(player: Player, tokenId: string, delta: number): void {
	const map = getOrInitTokens(player);
	const nextCount = math.max(0, (map.get(tokenId) ?? 0) + delta);
	if (nextCount <= 0) {
		map.delete(tokenId);
	} else {
		map.set(tokenId, nextCount);
	}
}

function tryUnlockRandomCosmetic(player: Player, rarity: ShopItemRarity): string | undefined {
	if (rarity === "Common") {
		return undefined;
	}
	const candidates: Array<{ category: "Bowl" | "Soup" | "Trail"; id: string; name: string }> = [];
	for (const [id, spec] of CosmeticsCatalog.BowlSkins) {
		if (!PlayerDataManager.hasUnlockedCosmetic(player, "Bowl", id)) {
			candidates.push({ category: "Bowl", id, name: spec.Name });
		}
	}
	for (const [id, spec] of CosmeticsCatalog.SoupStyles) {
		if (!PlayerDataManager.hasUnlockedCosmetic(player, "Soup", id)) {
			candidates.push({ category: "Soup", id, name: spec.Name });
		}
	}
	for (const [id, spec] of CosmeticsCatalog.Trails) {
		if (!PlayerDataManager.hasUnlockedCosmetic(player, "Trail", id)) {
			candidates.push({ category: "Trail", id, name: spec.Name });
		}
	}
	if (candidates.isEmpty()) {
		return undefined;
	}
	// Higher-rarity chests have a higher chance of also unlocking a locked cosmetic.
	const cosmeticChance = rarity === "Legendary" ? 0.75 : rarity === "Epic" ? 0.45 : 0.25;
	if (math.random() > cosmeticChance) {
		return undefined;
	}
	const picked = candidates[math.random(0, candidates.size() - 1)];
	if (PlayerDataManager.unlockCosmetic(player, picked.category, picked.id, false)) {
		return picked.name;
	}
	return undefined;
}

function handleShopPurchase(player: Player, rawItemId: unknown): ShopPurchaseResult {
	if (!typeIs(rawItemId, "string")) {
		return { ok: false, message: "Invalid shop item id." };
	}
	const now = os.clock();
	const last = purchaseCooldown.get(player);
	if (last !== undefined && now - last < 0.25) {
		return { ok: false, message: "Please wait a moment before purchasing again." };
	}
	purchaseCooldown.set(player, now);

	const item = findShopCatalogItem(rawItemId);
	if (item === undefined) {
		return { ok: false, message: "Shop item not found." };
	}
	if (item.comingSoon === true || item.currency === "Robux") {
		return {
			ok: false,
			message: "Gamepasses are cosmetic-only and coming soon (not yet published to Roblox).",
		};
	}

	ActivityTracker.RecordActivity(player);

	if (item.category === "Chests" && item.chestWeights !== undefined) {
		if (!EconomyService.spend(player, item.price, "Placeholder.ChestPurchase")) {
			return { ok: false, message: `Need ${item.price} Coins to open ${item.name}.` };
		}
		const rolledRarity = rollWeightedRarity(item.chestWeights);
		const token = pickRandomTokenOfRarity(rolledRarity);
		addToken(player, token.id, 1);
		const unlockedCosmetic = tryUnlockRandomCosmetic(player, rolledRarity);
		syncInventory(player);

		const msg =
			unlockedCosmetic !== undefined
				? `Opened ${item.name}: ${token.name} (${rolledRarity}) + unlocked ${unlockedCosmetic}!`
				: `Opened ${item.name}: received ${token.name} (${rolledRarity})!`;
		notificationRemote?.FireClient(player, msg, "Checkpoint");
		logInfo(`[ShopService] chest_open userId=${player.UserId} chest=${item.id} reward=${token.id} rarity=${rolledRarity}`);
		return {
			ok: true,
			message: msg,
			rewardName: token.name,
			rewardRarity: rolledRarity,
		};
	}

	if (item.category === "Powers" && item.tokenId !== undefined) {
		const spec = findPowerTokenSpec(item.tokenId);
		if (spec === undefined) {
			return { ok: false, message: "Power token not found." };
		}
		if (!EconomyService.spend(player, item.price, "Placeholder.PowerPurchase")) {
			return { ok: false, message: `Need ${item.price} Coins to buy ${spec.name}.` };
		}
		addToken(player, spec.id, 1);
		syncInventory(player);
		const msg = `Purchased ${spec.name} (${spec.rarity}) token!`;
		logInfo(`[ShopService] power_buy userId=${player.UserId} token=${spec.id}`);
		return {
			ok: true,
			message: msg,
			rewardName: spec.name,
			rewardRarity: spec.rarity,
		};
	}

	if (item.category === "Cosmetics" && item.cosmeticCategory !== undefined && item.cosmeticId !== undefined) {
		if (PlayerDataManager.hasUnlockedCosmetic(player, item.cosmeticCategory, item.cosmeticId)) {
			return { ok: false, message: `You already own ${item.name}! Equip it in Inventory.` };
		}
		if (!EconomyService.spend(player, item.price, "Placeholder.CosmeticPurchase")) {
			return { ok: false, message: `Need ${item.price} Coins to unlock ${item.name}.` };
		}
		const unlocked = PlayerDataManager.unlockCosmetic(player, item.cosmeticCategory, item.cosmeticId, true);
		if (!unlocked) {
			return { ok: false, message: `Could not unlock ${item.name}.` };
		}
		const msg = `Unlocked and equipped ${item.name}!`;
		notificationRemote?.FireClient(player, msg, "Checkpoint");
		logInfo(`[ShopService] cosmetic_buy userId=${player.UserId} cosmetic=${item.cosmeticId}`);
		return {
			ok: true,
			message: msg,
			rewardName: item.name,
			rewardRarity: item.rarity,
		};
	}

	return { ok: false, message: "Unsupported shop item." };
}

function handleFuseItems(player: Player, rawId1: unknown, rawId2: unknown): FusionResult {
	if (!typeIs(rawId1, "string") || !typeIs(rawId2, "string")) {
		return { ok: false, succeeded: false, message: "Select two valid power tokens to fuse." };
	}
	const spec1 = findPowerTokenSpec(rawId1);
	const spec2 = findPowerTokenSpec(rawId2);
	if (spec1 === undefined || spec2 === undefined) {
		return { ok: false, succeeded: false, message: "Selected fusion tokens are invalid." };
	}
	if (spec1.rarity !== spec2.rarity) {
		return { ok: false, succeeded: false, message: "Both fusion tokens must share the same rarity." };
	}
	const rule = FUSION_TABLE[spec1.rarity];
	if (rule === undefined) {
		return { ok: false, succeeded: false, message: `${spec1.rarity} tokens are already max rarity.` };
	}

	const map = getOrInitTokens(player);
	if (rawId1 === rawId2) {
		if ((map.get(rawId1) ?? 0) < 2) {
			return { ok: false, succeeded: false, message: `Need at least 2x ${spec1.name} to fuse.` };
		}
	} else {
		if ((map.get(rawId1) ?? 0) < 1 || (map.get(rawId2) ?? 0) < 1) {
			return { ok: false, succeeded: false, message: "You no longer own both selected tokens." };
		}
	}

	ActivityTracker.RecordActivity(player);
	addToken(player, rawId1, -1);
	addToken(player, rawId2, -1);

	const roll = math.random() * 100;
	if (roll < rule.successPercent) {
		const output = pickRandomTokenOfRarity(rule.nextRarity);
		addToken(player, output.id, 1);
		syncInventory(player);
		const msg = `Fusion succeeded! Crafted ${output.name} (${output.rarity})!`;
		notificationRemote?.FireClient(player, msg, "Checkpoint");
		logInfo(`[ShopService] fuse_success userId=${player.UserId} in=${rawId1}+${rawId2} out=${output.id}`);
		return {
			ok: true,
			succeeded: true,
			message: msg,
			outputName: output.name,
			outputRarity: output.rarity,
		};
	}

	EconomyService.award(player, FUSION_FAIL_CONSOLATION_COINS, "Placeholder.FusionRefund");
	syncInventory(player);
	const msg = `Fusion fizzled (${rule.successPercent}% odds) — refunded +${FUSION_FAIL_CONSOLATION_COINS} Coins!`;
	logInfo(`[ShopService] fuse_fail userId=${player.UserId} in=${rawId1}+${rawId2}`);
	return {
		ok: true,
		succeeded: false,
		message: msg,
		consolationCoins: FUSION_FAIL_CONSOLATION_COINS,
	};
}

function handleClaimDailyReward(player: Player): DailyRewardResult {
	if (dailyClaimedPlayers.has(player)) {
		return {
			ok: false,
			coinsAwarded: 0,
			message: "Daily Reward already claimed for this session!",
		};
	}
	const awarded = EconomyService.award(player, DAILY_REWARD_COINS, "Placeholder.DailyReward");
	if (!awarded) {
		return {
			ok: false,
			coinsAwarded: 0,
			message: "Wallet is still loading — please try again in a moment.",
		};
	}
	dailyClaimedPlayers.add(player);
	ActivityTracker.RecordActivity(player);
	syncInventory(player);
	logInfo(`[ShopService] daily_reward userId=${player.UserId} coins=${DAILY_REWARD_COINS}`);
	return {
		ok: true,
		coinsAwarded: DAILY_REWARD_COINS,
		message: `Claimed +${DAILY_REWARD_COINS} Coins!`,
	};
}

function start(): void {
	if (started) {
		return;
	}
	started = true;

	const uiRemotes = getOrCreateUiRemotesFolder();
	const shopPurchase = ensureRemoteFunction(uiRemotes, SHOP_PURCHASE_REMOTE_NAME);
	const fuseItems = ensureRemoteFunction(uiRemotes, FUSE_ITEMS_REMOTE_NAME);
	const claimDaily = ensureRemoteFunction(uiRemotes, CLAIM_DAILY_REWARD_REMOTE_NAME);
	const getShopInv = ensureRemoteFunction(uiRemotes, GET_SHOP_INVENTORY_REMOTE_NAME);
	inventoryUpdatedRemote = ensureRemoteEvent(uiRemotes, SHOP_INVENTORY_UPDATED_REMOTE_NAME);

	const dsi = replicatedStorage.FindFirstChild(DONT_SPILL_IT_FOLDER_NAME);
	const dsiRemotes = dsi?.FindFirstChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
	const notif = dsiRemotes?.FindFirstChild(NOTIFICATION_REMOTE_NAME);
	if (notif !== undefined && notif.IsA("RemoteEvent")) {
		notificationRemote = notif;
	}

	shopPurchase.OnServerInvoke = (player, itemId) => handleShopPurchase(player, itemId);
	fuseItems.OnServerInvoke = (player, id1, id2) => handleFuseItems(player, id1, id2);
	claimDaily.OnServerInvoke = (player) => handleClaimDailyReward(player);
	getShopInv.OnServerInvoke = (player) => buildPayload(player);

	for (const player of players.GetPlayers()) {
		getOrInitTokens(player);
		syncInventory(player);
	}
	players.PlayerAdded.Connect((player) => {
		getOrInitTokens(player);
		task.defer(() => syncInventory(player));
	});
	players.PlayerRemoving.Connect((player) => {
		tokenInventory.delete(player);
		dailyClaimedPlayers.delete(player);
		purchaseCooldown.delete(player);
	});

	logInfo("[ShopService] started");
}

export const ShopService = {
	start,
	grantToken: (player: Player, tokenId: string, count = 1): void => {
		if (findPowerTokenSpec(tokenId) === undefined) return;
		addToken(player, tokenId, count);
		syncInventory(player);
	},
};
