// Placeholder. The Chunky Arcade store/inventory visual contract. This
// checkout has no chest/inventory backend, so the catalogue, odds, prices and
// owned-power sample live in this one shared module and the screens read only
// from here. Power and buff names are deliberately invented placeholders: the
// game has not chosen its real rewards yet, so these must not be treated as a
// mechanical specification. Swapping real data later means replacing this
// module rather than teaching the builders about a second source. No purchase,
// grant, equip or Robux function lives here; the UI is a visual shell over
// placeholder data.

export const RARITIES = ["common", "rare", "epic", "legendary"] as const;
export type Rarity = (typeof RARITIES)[number];

// Placeholder. Weights out of 1000, apportioned to displayed percentages by
// oddsFrom so the rows always sum to exactly 100. The Coin chest weights give
// the shipped 60% / 30% / 9% / 1% split; the Premium chest removes commons and
// renormalises over the remaining tiers to 65% / 25% / 10%.
export const RARITY_WEIGHTS: Record<Rarity, number> = {
	common: 600,
	rare: 300,
	epic: 90,
	legendary: 10,
};

export const ROBUX_CHEST_WEIGHTS: Record<Rarity, number> = {
	common: 0,
	rare: 650,
	epic: 250,
	legendary: 100,
};

// Placeholder. The ten grantable power/buff ids, grouped by the tier that can
// roll them. The names are placeholders only; no power or buff mechanic exists
// yet, so every tier keeps at least one entry purely so the preview cards have
// something to show. A tier with no entries would make the shelf look broken.
export const POWER_POOL: Record<Rarity, Array<string>> = {
	common: ["speed_boost", "shield", "lucky_charm", "steady_feet"],
	rare: ["quick_dash", "slow_field"],
	epic: ["blink", "second_wind"],
	legendary: ["time_freeze", "golden_glow"],
};

// Placeholder. Per-power token colours. The ring and the art wash still carry
// rarity; this table is only the fill of the token face so ten placeholder
// powers do not read as ten identical squares.
export const POWER_COLORS: Readonly<Record<string, Color3>> = {
	speed_boost: Color3.fromRGB(214, 64, 64),
	shield: Color3.fromRGB(86, 200, 96),
	lucky_charm: Color3.fromRGB(200, 228, 255),
	steady_feet: Color3.fromRGB(104, 224, 104),
	quick_dash: Color3.fromRGB(124, 110, 140),
	slow_field: Color3.fromRGB(240, 140, 48),
	blink: Color3.fromRGB(228, 100, 186),
	second_wind: Color3.fromRGB(250, 214, 56),
	time_freeze: Color3.fromRGB(56, 208, 216),
	golden_glow: Color3.fromRGB(88, 72, 200),
};

// Placeholder. Inventory detail copy. The game has not decided its powers or
// buffs, so every entry says plainly that the effect is undecided rather than
// inventing mechanics that could later be mistaken for a design decision.
const PLACEHOLDER_POWER_DESCRIPTION = "Placeholder power. Final effect and balance have not been designed yet.";

export const POWER_DESCRIPTIONS: Readonly<Record<string, string>> = {
	speed_boost: PLACEHOLDER_POWER_DESCRIPTION,
	shield: PLACEHOLDER_POWER_DESCRIPTION,
	lucky_charm: PLACEHOLDER_POWER_DESCRIPTION,
	steady_feet: PLACEHOLDER_POWER_DESCRIPTION,
	quick_dash: PLACEHOLDER_POWER_DESCRIPTION,
	slow_field: PLACEHOLDER_POWER_DESCRIPTION,
	blink: PLACEHOLDER_POWER_DESCRIPTION,
	second_wind: PLACEHOLDER_POWER_DESCRIPTION,
	time_freeze: PLACEHOLDER_POWER_DESCRIPTION,
	golden_glow: PLACEHOLDER_POWER_DESCRIPTION,
};

// Placeholder. The Coin chest costs coins; the Premium chest shows R$ prices
// as visual labels only. No MarketplaceService product ids exist in this
// checkout and no purchase path is wired.
export const COIN_CHEST_COST = 100;
export const MAX_BULK_OPEN = 10;
export const ROBUX_CHEST_PRICE = 30;
export const ROBUX_CHEST_BUNDLE_PRICE = 250;
export const PLACEHOLDER_COIN_BALANCE = 1250;

// Placeholder. Fusion consumes both materials; there is no backend mutation.
export const FUSION_INPUT_COUNT = 2;

export interface FusionRule {
	readonly nextRarity: Rarity;
	readonly successPercent: number;
}

// Placeholder. Same-tier fusion or failure; legendary has no tier above it and
// is refused rather than consuming two legendaries for one legendary.
export const FUSION_TABLE: Partial<Record<Rarity, FusionRule>> = {
	common: { nextRarity: "rare", successPercent: 60 },
	rare: { nextRarity: "epic", successPercent: 40 },
	epic: { nextRarity: "legendary", successPercent: 20 },
};

export interface OwnedPowerPlaceholder {
	readonly id: string;
	readonly count: number;
}

// Placeholder. Sample ownership for the Powers and Fusion tabs. The order is
// the visual order the cards render in; a later real binding replaces this
// list with the profile's owned powers/buffs.
export const INVENTORY_PLACEHOLDER_POWERS: ReadonlyArray<OwnedPowerPlaceholder> = [
	{ id: "speed_boost", count: 2 },
	{ id: "shield", count: 1 },
	{ id: "lucky_charm", count: 3 },
	{ id: "steady_feet", count: 1 },
	{ id: "quick_dash", count: 2 },
	{ id: "slow_field", count: 1 },
	{ id: "blink", count: 1 },
	{ id: "second_wind", count: 1 },
	{ id: "time_freeze", count: 1 },
	{ id: "golden_glow", count: 1 },
];

export function powerName(powerId: string): string {
	const spaced = powerId.gsub("_", " ")[0];
	return `${spaced.upper().sub(1, 1)}${spaced.sub(2)}`;
}

export function rarityLabel(rarity: Rarity): string {
	return `${rarity.upper().sub(1, 1)}${rarity.sub(2)}`;
}

export function colorForPower(powerId: string): Color3 | undefined {
	return POWER_COLORS[powerId];
}

export function rarityOfPower(powerId: string): Rarity | undefined {
	for (const rarity of RARITIES) {
		for (const candidate of POWER_POOL[rarity]) {
			if (candidate === powerId) {
				return rarity;
			}
		}
	}
	return undefined;
}

export function descriptionForPower(powerId: string): string {
	return POWER_DESCRIPTIONS[powerId] ?? PLACEHOLDER_POWER_DESCRIPTION;
}

export interface ChestOdd {
	readonly rarity: Rarity;
	readonly percent: number;
}

const TENTHS_PER_PERCENT = 10;
const TOTAL_TENTHS = 100 * TENTHS_PER_PERCENT;

function toOneDecimal(value: number): number {
	return math.round(value * TENTHS_PER_PERCENT) / TENTHS_PER_PERCENT;
}

// Largest-remainder apportionment keeps the displayed rows summing to exactly
// 100% rather than accumulating independent rounding drift.
export function oddsFrom(weights: Record<Rarity, number>): Array<ChestOdd> {
	const tiers = new Array<Rarity>();
	let total = 0;
	for (const rarity of RARITIES) {
		const weight = weights[rarity];
		if (weight > 0) {
			tiers.push(rarity);
			total += weight;
		}
	}
	if (total <= 0) {
		return [];
	}

	const tenths = new Array<number>();
	const remainders = new Array<number>();
	let assigned = 0;
	for (const rarity of tiers) {
		const exact = (weights[rarity] * TOTAL_TENTHS) / total;
		const floor = math.floor(exact);
		tenths.push(floor);
		remainders.push(exact - floor);
		assigned += floor;
	}

	let leftover = TOTAL_TENTHS - assigned;
	while (leftover > 0) {
		let bestIndex = 0;
		for (let index = 1; index < remainders.size(); index++) {
			if (remainders[index] > remainders[bestIndex]) {
				bestIndex = index;
			}
		}
		tenths[bestIndex] += 1;
		remainders[bestIndex] -= 1;
		leftover -= 1;
	}

	const rows = new Array<ChestOdd>();
	for (let index = 0; index < tiers.size(); index++) {
		rows.push({ rarity: tiers[index], percent: toOneDecimal(tenths[index] / TENTHS_PER_PERCENT) });
	}
	return rows;
}

export function coinChestOdds(): Array<ChestOdd> {
	return oddsFrom(RARITY_WEIGHTS);
}

export function premiumChestOdds(): Array<ChestOdd> {
	return oddsFrom(ROBUX_CHEST_WEIGHTS);
}

export function perPowerPercent(weights: Record<Rarity, number>, rarity: Rarity): number {
	let total = 0;
	for (const tier of RARITIES) {
		total += weights[tier];
	}
	const pool = POWER_POOL[rarity];
	if (total <= 0 || pool.size() === 0) {
		return 0;
	}
	return ((weights[rarity] / total) * 100) / pool.size();
}

export function formatPercent(value: number): string {
	const rounded = math.round(value * 10) / 10;
	return `${rounded}%`;
}

export function formatCoins(value: number): string {
	if (value < 1000) {
		return tostring(value);
	}
	const thousands = math.floor(value / 1000);
	const remainder = value % 1000;
	if (remainder < 10) {
		return `${thousands},00${remainder}`;
	}
	if (remainder < 100) {
		return `${thousands},0${remainder}`;
	}
	return `${thousands},${remainder}`;
}
