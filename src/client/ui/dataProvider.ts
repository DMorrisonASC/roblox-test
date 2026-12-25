import type { InventoryCategory, InventoryItem, PlayerProfileSnapshot, Rarity } from "client/ui/types";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { POWER_IDS, POWER_METADATA, PowerId } from "shared/dontSpillIt/powers";
import type { UiAssetKey } from "shared/uiAssets";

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

// Placeholder. Rarity and icon choices are only for browsing the reference
// cards. Power names and active durations come from the gameplay catalog.
const SKILL_DISPLAY_SPECS: Record<PowerId, SkillDisplaySpec> = {
	shield: {
		rarity: "Rare",
		assetKey: "itemBubble",
		description: "Helps protect your bowl from spills and hostile powers.",
	},
	super_speed: {
		rarity: "Common",
		assetKey: "itemWater",
		description: "Boosts walk speed with a speeding wind trail.",
	},
	super_jump: {
		rarity: "Common",
		assetKey: "itemCrystal",
		description: "Boosts your jump with a burst of wind.",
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

function getSkillInventoryItems(): ReadonlyArray<InventoryItem> {
	return POWER_IDS.map((id) => {
		const meta = POWER_METADATA[id];
		const spec = SKILL_DISPLAY_SPECS[id];
		return {
			id: `skill_${id}`,
			name: meta.displayName,
			rarity: spec.rarity,
			assetKey: spec.assetKey,
			description: spec.description,
			equipped: false,
			quantity: 0,
			category: "Skills",
			powerId: id,
			kindBadge: meta.kind === "passive" ? `Passive • ${meta.durationSeconds}s` : "Active",
		};
	});
}

function getCosmeticInventoryItems(profile: PlayerProfileSnapshot | undefined): ReadonlyArray<InventoryItem> {
	if (profile === undefined) return [];
	const items = new Array<InventoryItem>();
	const eqBowl = profile.EquippedBowlSkin;
	const eqSoup = profile.EquippedSoupStyle;
	const eqTrail = profile.EquippedTrail;
	const eqEmote = profile.EquippedEmote;

	for (const [id, spec] of CosmeticsCatalog.BowlSkins) {
		const unlocked =
			profile.UnlockedBowls !== undefined ? profile.UnlockedBowls[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Epic" : spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "cosmetics",
			description: spec.UnlockHint,
			equipped: unlocked && eqBowl === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Bowl",
			kindBadge: unlocked ? "Bowl Skin" : "Locked Bowl",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.SoupStyles) {
		const unlocked =
			profile.UnlockedSoups !== undefined ? profile.UnlockedSoups[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Legendary" : spec.DefaultUnlocked ? "Common" : "Epic",
			assetKey: "itemWater",
			description: spec.UnlockHint,
			equipped: unlocked && eqSoup === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Soup",
			kindBadge: unlocked ? "Soup Style" : "Locked Soup",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.Trails) {
		const unlocked =
			profile.UnlockedTrails !== undefined ? profile.UnlockedTrails[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.Order >= 4 ? "Legendary" : spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "itemBubble",
			description: spec.UnlockHint,
			equipped: unlocked && eqTrail === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Trail",
			kindBadge: unlocked ? "Trail" : "Locked Trail",
		});
	}

	for (const [id, spec] of CosmeticsCatalog.Emotes) {
		const unlocked =
			profile.UnlockedEmotes !== undefined ? profile.UnlockedEmotes[id] === true : spec.DefaultUnlocked;
		items.push({
			id,
			name: spec.Name,
			rarity: spec.DefaultUnlocked ? "Common" : "Rare",
			assetKey: "crown",
			description: spec.UnlockHint,
			equipped: unlocked && eqEmote === id,
			quantity: unlocked ? 1 : 0,
			category: "Cosmetics",
			cosmeticCategory: "Emote",
			kindBadge: unlocked ? "Emote" : "Locked Emote",
		});
	}

	return items;
}

// Placeholder. The skills are a reference list for round powers. Main has
// no permanent token inventory, so a missing grant must never appear as stock.
export function getInventorySnapshot(
	category: InventoryCategory,
	profile?: PlayerProfileSnapshot,
): ReadonlyArray<InventoryItem> {
	if (category === "Skills") return getSkillInventoryItems();
	if (category === "Cosmetics") return getCosmeticInventoryItems(profile);
	return [];
}
