// Shared cosmetics/achievement catalog ported from the Studio-only
// `ReplicatedStorage.DontSpillIt.CosmeticsCatalog` ModuleScript. The server
// validates unlocks/equips against this catalog and the client renders the
// same entries in the Locker and Shop/Tasks views, so it must stay shared
// rather than being copied into either side.
//
// The Studio source used string-keyed Luau tables. roblox-ts maps are used
// here so dynamic ids (loaded profiles, equip remotes, UI rows) remain typed
// and iteration has a single supported representation; the public ids and
// every display/value field are unchanged.

export interface BowlSkinSpec {
	readonly Name: string;
	readonly Order: number;
	readonly DefaultUnlocked: boolean;
	readonly UnlockHint: string;
	readonly WallColor: Color3;
	readonly RimColor: Color3;
	readonly BandColor: Color3;
	readonly FloorColor: Color3;
	readonly Material: Enum.Material;
}

export interface SoupStyleSpec {
	readonly Name: string;
	readonly Order: number;
	readonly DefaultUnlocked: boolean;
	readonly UnlockHint: string;
	readonly CoreColor: Color3;
	readonly UpperColor: Color3;
	readonly SurfaceColor: Color3;
	readonly SheenColor: Color3;
}

export interface TrailSpec {
	readonly Name: string;
	readonly Order: number;
	readonly DefaultUnlocked: boolean;
	readonly UnlockHint: string;
	readonly ColorA: Color3;
	readonly ColorB: Color3;
}

export interface EmoteSpec {
	readonly Name: string;
	readonly Order: number;
	readonly DefaultUnlocked: boolean;
	readonly UnlockHint: string;
	readonly IconColor: Color3;
	readonly ActionTag: string;
}

export interface AchievementSpec {
	readonly Name: string;
	readonly Order: number;
	readonly Description: string;
	readonly RewardText: string;
	readonly RewardBowls: readonly string[];
	readonly RewardSoups: readonly string[];
	readonly RewardTrails: readonly string[];
	readonly RewardEmotes: readonly string[];
}

export interface CosmeticsCatalogShape {
	readonly BowlSkins: ReadonlyMap<string, BowlSkinSpec>;
	readonly SoupStyles: ReadonlyMap<string, SoupStyleSpec>;
	readonly Trails: ReadonlyMap<string, TrailSpec>;
	readonly Emotes: ReadonlyMap<string, EmoteSpec>;
	readonly Achievements: ReadonlyMap<string, AchievementSpec>;
}

function buildBowlSkins(): ReadonlyMap<string, BowlSkinSpec> {
	const skins = new Map<string, BowlSkinSpec>();
	skins.set("ClassicCeramic", {
		Name: "Classic Ceramic",
		Order: 1,
		DefaultUnlocked: true,
		UnlockHint: "Starter Bowl",
		WallColor: Color3.fromRGB(250, 246, 238),
		RimColor: Color3.fromRGB(255, 253, 248),
		BandColor: Color3.fromRGB(224, 92, 32),
		FloorColor: Color3.fromRGB(230, 222, 210),
		Material: Enum.Material.SmoothPlastic,
	});
	skins.set("BlueRamen", {
		Name: "Blue Ramen",
		Order: 2,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Kitchen Survivor",
		WallColor: Color3.fromRGB(48, 108, 188),
		RimColor: Color3.fromRGB(236, 244, 255),
		BandColor: Color3.fromRGB(246, 248, 252),
		FloorColor: Color3.fromRGB(218, 230, 244),
		Material: Enum.Material.SmoothPlastic,
	});
	skins.set("MintKitchen", {
		Name: "Mint Kitchen",
		Order: 3,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Food Fighter",
		WallColor: Color3.fromRGB(116, 214, 178),
		RimColor: Color3.fromRGB(244, 255, 248),
		BandColor: Color3.fromRGB(255, 208, 48),
		FloorColor: Color3.fromRGB(214, 242, 230),
		Material: Enum.Material.SmoothPlastic,
	});
	skins.set("GoldenChef", {
		Name: "Golden Chef",
		Order: 4,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Not a Drop Spilled",
		WallColor: Color3.fromRGB(244, 194, 46),
		RimColor: Color3.fromRGB(255, 228, 112),
		BandColor: Color3.fromRGB(214, 44, 38),
		FloorColor: Color3.fromRGB(226, 176, 48),
		Material: Enum.Material.Metal,
	});
	skins.set("MidnightPorcelain", {
		Name: "Midnight Royal",
		Order: 5,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Head Chef",
		WallColor: Color3.fromRGB(42, 46, 58),
		RimColor: Color3.fromRGB(255, 198, 56),
		BandColor: Color3.fromRGB(255, 146, 28),
		FloorColor: Color3.fromRGB(64, 68, 82),
		Material: Enum.Material.SmoothPlastic,
	});
	skins.set("BerryCeramic", {
		Name: "Berry Ceramic",
		Order: 6,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Three-Course Meal",
		WallColor: Color3.fromRGB(246, 86, 108),
		RimColor: Color3.fromRGB(255, 246, 248),
		BandColor: Color3.fromRGB(72, 196, 78),
		FloorColor: Color3.fromRGB(255, 224, 230),
		Material: Enum.Material.SmoothPlastic,
	});
	return skins;
}

function buildSoupStyles(): ReadonlyMap<string, SoupStyleSpec> {
	const styles = new Map<string, SoupStyleSpec>();
	styles.set("TomatoClassic", {
		Name: "Classic Tomato",
		Order: 1,
		DefaultUnlocked: true,
		UnlockHint: "Starter Soup",
		CoreColor: Color3.fromRGB(206, 74, 8),
		UpperColor: Color3.fromRGB(232, 102, 12),
		SurfaceColor: Color3.fromRGB(246, 132, 22),
		SheenColor: Color3.fromRGB(255, 204, 86),
	});
	styles.set("GoldenChicken", {
		Name: "Golden Chicken",
		Order: 2,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Kitchen Survivor",
		CoreColor: Color3.fromRGB(218, 152, 16),
		UpperColor: Color3.fromRGB(238, 174, 26),
		SurfaceColor: Color3.fromRGB(252, 196, 42),
		SheenColor: Color3.fromRGB(255, 232, 128),
	});
	styles.set("GardenBroccoli", {
		Name: "Creamy Broccoli",
		Order: 3,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Not a Drop Spilled",
		CoreColor: Color3.fromRGB(76, 148, 38),
		UpperColor: Color3.fromRGB(98, 176, 48),
		SurfaceColor: Color3.fromRGB(124, 198, 62),
		SheenColor: Color3.fromRGB(186, 232, 114),
	});
	styles.set("SpicyRamen", {
		Name: "Spicy Chili",
		Order: 4,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Head Chef",
		CoreColor: Color3.fromRGB(168, 20, 12),
		UpperColor: Color3.fromRGB(196, 30, 14),
		SurfaceColor: Color3.fromRGB(224, 44, 18),
		SheenColor: Color3.fromRGB(255, 112, 48),
	});
	return styles;
}

function buildTrails(): ReadonlyMap<string, TrailSpec> {
	const trails = new Map<string, TrailSpec>();
	trails.set("SteamRibbon", {
		Name: "Chef Steam",
		Order: 1,
		DefaultUnlocked: true,
		UnlockHint: "Starter Trail",
		ColorA: Color3.fromRGB(255, 250, 236),
		ColorB: Color3.fromRGB(255, 204, 112),
	});
	trails.set("GoldenBroth", {
		Name: "Golden Broth",
		Order: 2,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Kitchen Survivor",
		ColorA: Color3.fromRGB(255, 224, 56),
		ColorB: Color3.fromRGB(255, 138, 18),
	});
	trails.set("SpicyEmber", {
		Name: "Spicy Ember",
		Order: 3,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Food Fighter",
		ColorA: Color3.fromRGB(255, 76, 36),
		ColorB: Color3.fromRGB(255, 194, 46),
	});
	trails.set("RainbowKitchen", {
		Name: "Rainbow Whisk",
		Order: 4,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Head Chef",
		ColorA: Color3.fromRGB(76, 224, 255),
		ColorB: Color3.fromRGB(255, 96, 214),
	});
	return trails;
}

function buildEmotes(): ReadonlyMap<string, EmoteSpec> {
	const emotes = new Map<string, EmoteSpec>();
	emotes.set("ChefWave", {
		Name: "Chef Salute",
		Order: 1,
		DefaultUnlocked: true,
		UnlockHint: "Starter Emote",
		IconColor: Color3.fromRGB(255, 214, 64),
		ActionTag: "Wave",
	});
	emotes.set("SoupSpin", {
		Name: "Bowl Spin",
		Order: 2,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Kitchen Survivor",
		IconColor: Color3.fromRGB(78, 198, 255),
		ActionTag: "Spin",
	});
	emotes.set("VictoryHop", {
		Name: "Victory Hop",
		Order: 3,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Not a Drop Spilled",
		IconColor: Color3.fromRGB(92, 232, 108),
		ActionTag: "Hop",
	});
	emotes.set("HeadChefBow", {
		Name: "Grand Chef Bow",
		Order: 4,
		DefaultUnlocked: false,
		UnlockHint: "Unlock: Head Chef",
		IconColor: Color3.fromRGB(255, 118, 192),
		ActionTag: "Bow",
	});
	return emotes;
}

function buildAchievements(): ReadonlyMap<string, AchievementSpec> {
	const achievements = new Map<string, AchievementSpec>();
	achievements.set("FirstFinish", {
		Name: "Kitchen Survivor",
		Order: 1,
		Description: "Qualify at the Finish line in any round.",
		RewardText: "Unlocks Blue Ramen Bowl + Golden Chicken Soup",
		RewardBowls: ["BlueRamen"],
		RewardSoups: ["GoldenChicken"],
		RewardTrails: ["GoldenBroth"],
		RewardEmotes: ["SoupSpin"],
	});
	achievements.set("SteadyHands", {
		Name: "Not a Drop Spilled",
		Order: 2,
		Description: "Qualify with at least 85% soup remaining.",
		RewardText: "Unlocks Golden Chef Bowl + Creamy Broccoli Soup",
		RewardBowls: ["GoldenChef"],
		RewardSoups: ["GardenBroccoli"],
		RewardTrails: [],
		RewardEmotes: ["VictoryHop"],
	});
	achievements.set("SoupBrawler", {
		Name: "Food Fighter",
		Order: 3,
		Description: "Hit an opponent with a Punch or Tomato Throw.",
		RewardText: "Unlocks Mint Kitchen Bowl + Spicy Ember Trail",
		RewardBowls: ["MintKitchen"],
		RewardSoups: [],
		RewardTrails: ["SpicyEmber"],
		RewardEmotes: [],
	});
	achievements.set("ThreeRounds", {
		Name: "Three-Course Meal",
		Order: 4,
		Description: "Complete a full 3-round tournament.",
		RewardText: "Unlocks Berry Ceramic Bowl",
		RewardBowls: ["BerryCeramic"],
		RewardSoups: [],
		RewardTrails: [],
		RewardEmotes: [],
	});
	achievements.set("TournamentChamp", {
		Name: "Head Chef",
		Order: 5,
		Description: "Win a 3-round tournament in 1st place.",
		RewardText: "Unlocks Midnight Royal Bowl + Spicy Chili + Rainbow Whisk",
		RewardBowls: ["MidnightPorcelain"],
		RewardSoups: ["SpicyRamen"],
		RewardTrails: ["RainbowKitchen"],
		RewardEmotes: ["HeadChefBow"],
	});
	return achievements;
}

export const CosmeticsCatalog: CosmeticsCatalogShape = {
	BowlSkins: buildBowlSkins(),
	SoupStyles: buildSoupStyles(),
	Trails: buildTrails(),
	Emotes: buildEmotes(),
	Achievements: buildAchievements(),
};

// Explicit fallback lookups mirror the Studio source's `catalog[id] or
// catalog.ClassicCeramic` patterns. They return the fallback when an old saved
// profile references a removed id, rather than letting a renderer index nil.
export function getBowlSkinSpec(skinId: string | undefined): BowlSkinSpec {
	const explicit = skinId !== undefined ? CosmeticsCatalog.BowlSkins.get(skinId) : undefined;
	const fallback = CosmeticsCatalog.BowlSkins.get("ClassicCeramic");
	assert(fallback !== undefined, "ClassicCeramic bowl skin missing from catalog");
	return explicit ?? fallback;
}

export function getSoupStyleSpec(styleId: string | undefined): SoupStyleSpec {
	const explicit = styleId !== undefined ? CosmeticsCatalog.SoupStyles.get(styleId) : undefined;
	const fallback = CosmeticsCatalog.SoupStyles.get("TomatoClassic");
	assert(fallback !== undefined, "TomatoClassic soup style missing from catalog");
	return explicit ?? fallback;
}
