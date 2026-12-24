// Server-owned profile persistence ported from the Studio-only
// `ServerScriptService.DontSpillIt.PlayerDataManager` ModuleScript. The server
// bootstrap ensures the code-owned DontSpillIt remotes before managers load;
// this module only references those instances and never creates or renames
// them. Profiles hold cosmetics and lifetime counters only: no gameplay power,
// coins, or client-writable balances exist here, and EquipCosmetic is validated
// server-side against owned items.
//
// Persistence keeps the exact production store name `DSI_PlayerData_v1`, the
// `User_<UserId>` key, and every saved field name so existing production data
// remains readable. The one deliberate addition required by this port is the
// environment split: Studio uses `DSI_PlayerData_v1_Studio`, just as
// EconomyService uses `PlayerCoins_Studio`, so a playtest with API access
// enabled cannot read or overwrite live player profiles. Existing Studio test
// data under the old production name is intentionally invisible in Studio
// after this change; no production record is migrated, rewritten, or wiped.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	EQUIP_COSMETIC_REMOTE_NAME,
	EQUIPPED_BOWL_SKIN_ATTRIBUTE,
	EQUIPPED_EMOTE_ATTRIBUTE,
	EQUIPPED_SOUP_STYLE_ATTRIBUTE,
	EQUIPPED_TRAIL_ATTRIBUTE,
	NOTIFICATION_REMOTE_NAME,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	WINS_ATTRIBUTE,
} from "shared/constants";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { makePlayerDataKey, selectPlayerDataStoreName } from "shared/dontSpillIt/playerDataStore";

// The port keeps the Studio schema exactly: booleans are keyed by catalog id
// in plain tables (not arrays) because existing DataStore records already use
// string keys. `Record` is expressed as an index signature so roblox-ts emits
// a plain Lua table that DataStore can serialize directly.
export interface UnlockMap {
	[key: string]: boolean;
}

export interface PlayerProfile {
	EquippedBowlSkin: string;
	EquippedSoupStyle: string;
	EquippedTrail: string;
	EquippedEmote: string;
	UnlockedBowls: UnlockMap;
	UnlockedSoups: UnlockMap;
	UnlockedTrails: UnlockMap;
	UnlockedEmotes: UnlockMap;
	Achievements: UnlockMap;
	Wins: number;
	Qualifications: number;
	TournamentsCompleted: number;
}

// This snapshot is the exact shape saved by the Studio source's SavePlayer.
// Keep the fields explicit instead of saving the live profile table: future
// in-memory-only fields must not leak into DataStore records unexpectedly.
interface SavedPlayerProfile {
	EquippedBowlSkin: string;
	EquippedSoupStyle: string;
	EquippedTrail: string;
	EquippedEmote: string;
	UnlockedBowls: UnlockMap;
	UnlockedSoups: UnlockMap;
	UnlockedTrails: UnlockMap;
	UnlockedEmotes: UnlockMap;
	Achievements: UnlockMap;
	Wins: number;
	Qualifications: number;
	TournamentsCompleted: number;
}

interface SavedPlayerProfileUnknown {
	readonly EquippedBowlSkin?: unknown;
	readonly EquippedSoupStyle?: unknown;
	readonly EquippedTrail?: unknown;
	readonly EquippedEmote?: unknown;
	readonly UnlockedBowls?: unknown;
	readonly UnlockedSoups?: unknown;
	readonly UnlockedTrails?: unknown;
	readonly UnlockedEmotes?: unknown;
	readonly Achievements?: unknown;
	readonly Wins?: unknown;
	readonly Qualifications?: unknown;
	readonly TournamentsCompleted?: unknown;
}

const players = game.GetService("Players");
const dataStoreService = game.GetService("DataStoreService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const runService = game.GetService("RunService");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const PlayerProfileUpdate = getRemoteEvent(PLAYER_PROFILE_UPDATE_REMOTE_NAME);
const EquipCosmetic = getRemoteEvent(EQUIP_COSMETIC_REMOTE_NAME);
const Notification = getRemoteEvent(NOTIFICATION_REMOTE_NAME);

const [dataStoreOk, loadedDataStore] = pcall(() =>
	dataStoreService.GetDataStore(selectPlayerDataStoreName(runService.IsStudio())),
);
const dataStore: DataStore | undefined = dataStoreOk ? loadedDataStore : undefined;

// `profiles` is the in-memory authority for each connected player. It is only
// written after load completes and deleted on leave; a player with no entry
// behaves as zero wins, matching the Studio `prof or 0` query semantics.
const profiles = new Map<Player, PlayerProfile>();

function newUnlockMap(): UnlockMap {
	return {};
}

function newDefaultProfile(): PlayerProfile {
	const bowls = newUnlockMap();
	const soups = newUnlockMap();
	const trails = newUnlockMap();
	const emotes = newUnlockMap();

	for (const [id, spec] of CosmeticsCatalog.BowlSkins) {
		if (spec.DefaultUnlocked) bowls[id] = true;
	}
	for (const [id, spec] of CosmeticsCatalog.SoupStyles) {
		if (spec.DefaultUnlocked) soups[id] = true;
	}
	for (const [id, spec] of CosmeticsCatalog.Trails) {
		if (spec.DefaultUnlocked) trails[id] = true;
	}
	for (const [id, spec] of CosmeticsCatalog.Emotes) {
		if (spec.DefaultUnlocked) emotes[id] = true;
	}

	return {
		EquippedBowlSkin: "ClassicCeramic",
		EquippedSoupStyle: "TomatoClassic",
		EquippedTrail: "SteamRibbon",
		EquippedEmote: "ChefWave",
		UnlockedBowls: bowls,
		UnlockedSoups: soups,
		UnlockedTrails: trails,
		UnlockedEmotes: emotes,
		Achievements: newUnlockMap(),
		Wins: 0,
		Qualifications: 0,
		TournamentsCompleted: 0,
	};
}

function applyAttributesAndSync(player: Player, profile: PlayerProfile): void {
	player.SetAttribute(EQUIPPED_BOWL_SKIN_ATTRIBUTE, profile.EquippedBowlSkin);
	player.SetAttribute(EQUIPPED_SOUP_STYLE_ATTRIBUTE, profile.EquippedSoupStyle);
	player.SetAttribute(EQUIPPED_TRAIL_ATTRIBUTE, profile.EquippedTrail ?? "SteamRibbon");
	player.SetAttribute(EQUIPPED_EMOTE_ATTRIBUTE, profile.EquippedEmote ?? "ChefWave");
	player.SetAttribute(WINS_ATTRIBUTE, profile.Wins ?? 0);
	PlayerProfileUpdate.FireClient(player, profile);
}

function getWins(player: Player): number {
	const profile = profiles.get(player);
	return profile !== undefined ? profile.Wins : 0;
}

function isTableValue(value: unknown): value is { [key: string]: unknown } {
	return typeIs(value, "table");
}

function readNumberOrZero(value: unknown): number {
	if (typeIs(value, "number")) return value;
	if (typeIs(value, "string")) {
		const parsed = tonumber(value);
		return parsed ?? 0;
	}
	return 0;
}

// Copy only catalog-valid truthy ids from a saved unlock table. This mirrors
// the Studio loader's re-validation: a renamed/removed catalog id or a
// corrupted record cannot grant a phantom item into the live profile.
function restoreUnlockMap(savedValue: unknown, saved: UnlockMap, catalog: ReadonlyMap<string, unknown>): void {
	if (!isTableValue(savedValue)) return;
	for (const [id] of catalog) {
		const value = savedValue[id];
		// Luau truthiness treats only nil and false as falsy; avoid plain JS
		// truthiness so a legacy saved 0/empty-string value is not silently
		// reinterpreted differently from the Studio loader.
		if (value !== undefined && value !== false) {
			saved[id] = true;
		}
	}
}

// Load is intentionally tolerant of malformed optional fields, as the Studio
// code was: a bad saved field falls back rather than preventing login. It does
// not write defaults back immediately, so a transient read failure cannot
// overwrite a live production record with a blank profile.
function loadPlayer(player: Player): PlayerProfile {
	const profile = newDefaultProfile();
	if (dataStore !== undefined && player.UserId > 0) {
		const [ok, savedValue] = pcall(() => dataStore.GetAsync<unknown>(makePlayerDataKey(player.UserId)));
		if (ok && typeIs(savedValue, "table")) {
			const saved = savedValue as SavedPlayerProfileUnknown;
			restoreUnlockMap(saved.UnlockedBowls, profile.UnlockedBowls, CosmeticsCatalog.BowlSkins);
			restoreUnlockMap(saved.UnlockedSoups, profile.UnlockedSoups, CosmeticsCatalog.SoupStyles);
			restoreUnlockMap(saved.UnlockedTrails, profile.UnlockedTrails, CosmeticsCatalog.Trails);
			restoreUnlockMap(saved.UnlockedEmotes, profile.UnlockedEmotes, CosmeticsCatalog.Emotes);
			restoreUnlockMap(saved.Achievements, profile.Achievements, CosmeticsCatalog.Achievements);
			if (typeIs(saved.EquippedBowlSkin, "string") && profile.UnlockedBowls[saved.EquippedBowlSkin]) {
				profile.EquippedBowlSkin = saved.EquippedBowlSkin;
			}
			if (typeIs(saved.EquippedSoupStyle, "string") && profile.UnlockedSoups[saved.EquippedSoupStyle]) {
				profile.EquippedSoupStyle = saved.EquippedSoupStyle;
			}
			if (typeIs(saved.EquippedTrail, "string") && profile.UnlockedTrails[saved.EquippedTrail]) {
				profile.EquippedTrail = saved.EquippedTrail;
			}
			if (typeIs(saved.EquippedEmote, "string") && profile.UnlockedEmotes[saved.EquippedEmote]) {
				profile.EquippedEmote = saved.EquippedEmote;
			}
			profile.Wins = readNumberOrZero(saved.Wins);
			profile.Qualifications = readNumberOrZero(saved.Qualifications);
			profile.TournamentsCompleted = readNumberOrZero(saved.TournamentsCompleted);
		}
	}
	profiles.set(player, profile);
	applyAttributesAndSync(player, profile);
	return profile;
}

function savePlayer(player: Player): void {
	const profile = profiles.get(player);
	if (profile === undefined || dataStore === undefined || player.UserId <= 0) return;
	const snapshot: SavedPlayerProfile = {
		EquippedBowlSkin: profile.EquippedBowlSkin,
		EquippedSoupStyle: profile.EquippedSoupStyle,
		EquippedTrail: profile.EquippedTrail,
		EquippedEmote: profile.EquippedEmote,
		UnlockedBowls: profile.UnlockedBowls,
		UnlockedSoups: profile.UnlockedSoups,
		UnlockedTrails: profile.UnlockedTrails,
		UnlockedEmotes: profile.UnlockedEmotes,
		Achievements: profile.Achievements,
		Wins: profile.Wins,
		Qualifications: profile.Qualifications,
		TournamentsCompleted: profile.TournamentsCompleted,
	};
	// Preserve the Studio error containment: a DataStore failure must not break
	// PlayerRemoving/BindToClose. The second UpdateAsync return value attaches
	// the numeric UserId for right-to-be-forgotten metadata compliance.
	pcall(() =>
		dataStore.UpdateAsync<unknown, SavedPlayerProfile>(makePlayerDataKey(player.UserId), () =>
			// The compiler macro is required because the installed DataStore typing
			// models UpdateAsync's callback as a LuaTuple; a plain array literal
			// does not satisfy that nominal type.
			// eslint-disable-next-line roblox-ts/no-user-defined-lua-tuple
			$tuple(snapshot, [player.UserId]),
		),
	);
}

function awardAchievement(player: Player, achievementId: string): boolean {
	const profile = profiles.get(player);
	const spec = CosmeticsCatalog.Achievements.get(achievementId);
	if (profile === undefined || spec === undefined) return false;
	if (profile.Achievements[achievementId]) return false;

	profile.Achievements[achievementId] = true;
	for (const bowlId of spec.RewardBowls) profile.UnlockedBowls[bowlId] = true;
	for (const soupId of spec.RewardSoups) profile.UnlockedSoups[soupId] = true;
	for (const trailId of spec.RewardTrails) profile.UnlockedTrails[trailId] = true;
	for (const emoteId of spec.RewardEmotes) profile.UnlockedEmotes[emoteId] = true;

	applyAttributesAndSync(player, profile);
	Notification.FireClient(player, `ACHIEVEMENT: ${spec.Name}! ${spec.RewardText}`, "Checkpoint");
	return true;
}

function recordQualify(player: Player, soupPct?: number): void {
	const profile = profiles.get(player);
	if (profile === undefined) return;
	profile.Qualifications += 1;
	awardAchievement(player, "FirstFinish");
	if ((soupPct ?? 0) >= 85) {
		awardAchievement(player, "SteadyHands");
	}
	applyAttributesAndSync(player, profile);
}

function recordTournamentEnd(player: Player, isWinner: boolean): void {
	const profile = profiles.get(player);
	if (profile === undefined) return;
	profile.TournamentsCompleted += 1;
	awardAchievement(player, "ThreeRounds");
	if (isWinner) {
		profile.Wins += 1;
		awardAchievement(player, "TournamentChamp");
	}
	applyAttributesAndSync(player, profile);
}

// Server-validated Cosmetic Equip (Cosmetic-only; zero gameplay advantage).
EquipCosmetic.OnServerEvent.Connect((player, ...args) => {
	const category = args[0];
	const itemId = args[1];
	if (!typeIs(category, "string") || !typeIs(itemId, "string")) return;
	const profile = profiles.get(player);
	if (profile === undefined) return;

	if (category === "Bowl" && profile.UnlockedBowls[itemId] && CosmeticsCatalog.BowlSkins.has(itemId)) {
		profile.EquippedBowlSkin = itemId;
		applyAttributesAndSync(player, profile);
	} else if (category === "Soup" && profile.UnlockedSoups[itemId] && CosmeticsCatalog.SoupStyles.has(itemId)) {
		profile.EquippedSoupStyle = itemId;
		applyAttributesAndSync(player, profile);
	} else if (category === "Trail" && profile.UnlockedTrails[itemId] && CosmeticsCatalog.Trails.has(itemId)) {
		profile.EquippedTrail = itemId;
		applyAttributesAndSync(player, profile);
	} else if (category === "Emote" && profile.UnlockedEmotes[itemId] && CosmeticsCatalog.Emotes.has(itemId)) {
		profile.EquippedEmote = itemId;
		applyAttributesAndSync(player, profile);
	}
});

function init(): void {
	for (const player of players.GetPlayers()) {
		if (!profiles.has(player)) {
			task.spawn(() => loadPlayer(player));
		}
	}
	players.PlayerAdded.Connect((player) => {
		loadPlayer(player);
	});
	players.PlayerRemoving.Connect((player) => {
		savePlayer(player);
		profiles.delete(player);
	});
	game.BindToClose(() => {
		for (const player of players.GetPlayers()) {
			savePlayer(player);
		}
	});
}

export const PlayerDataManager = {
	getWins,
	loadPlayer,
	savePlayer,
	awardAchievement,
	recordQualify,
	recordTournamentEnd,
	init,
};
