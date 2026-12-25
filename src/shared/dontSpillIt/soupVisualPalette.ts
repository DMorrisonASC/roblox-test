// Shared soup liquid color progression for both the 3D bowl liquid model
// (SoupBuilder / SoupVisualController) and the 2D Soup Percentage HUD
// (GameplayHud). Keeping the percentage-to-color curve in one shared module
// guarantees that the 3D soup in the player's hand and the HUD meter bar
// communicate the exact same remaining-soup state without drifting apart.
//
// Color progression design:
// - High (70% - 100%): Fresh, vibrant cyan-blue broth.
// - Medium (35% - 70%): Smooth transition through turquoise into warm golden.
// - Low (0% - 35%): Rich, deeper amber-orange warning tone.

export interface SoupCosmeticTint {
	readonly CoreColor: Color3;
	readonly UpperColor: Color3;
	readonly SurfaceColor: Color3;
	readonly SheenColor: Color3;
}

export interface SoupLiquidColors {
	readonly core: Color3;
	readonly upper: Color3;
	readonly surface: Color3;
	readonly sheen: Color3;
	readonly waveB: Color3;
	readonly meniscus: Color3;
	readonly dropletStart: Color3;
	readonly dropletEnd: Color3;
	readonly hudTop: Color3;
	readonly hudBottom: Color3;
	readonly hudGlow: Color3;
}

// High (100%): Fresh vibrant cyan-blue
const HIGH_CORE = Color3.fromHex("#0284C7");
const HIGH_UPPER = Color3.fromHex("#0EA5C6");
const HIGH_SURFACE = Color3.fromHex("#22E3F4");
const HIGH_SHEEN = Color3.fromHex("#B8F8FF");
const HIGH_HUD_TOP = Color3.fromHex("#6CF0FF");
const HIGH_HUD_BOTTOM = Color3.fromHex("#0284C7");

// Mid-upper (60%): Fresh turquoise bridge
const TURQ_CORE = Color3.fromHex("#0D9488");
const TURQ_UPPER = Color3.fromHex("#14B8A6");
const TURQ_SURFACE = Color3.fromHex("#2DD4BF");
const TURQ_SHEEN = Color3.fromHex("#A7F3D0");
const TURQ_HUD_TOP = Color3.fromHex("#5EEAD4");
const TURQ_HUD_BOTTOM = Color3.fromHex("#0F766E");

// Mid-lower (38%): Warm golden transition
const GOLD_CORE = Color3.fromHex("#D97706");
const GOLD_UPPER = Color3.fromHex("#EAB308");
const GOLD_SURFACE = Color3.fromHex("#FACC15");
const GOLD_SHEEN = Color3.fromHex("#FEF08A");
const GOLD_HUD_TOP = Color3.fromHex("#FDE047");
const GOLD_HUD_BOTTOM = Color3.fromHex("#CA8A04");

// Low (0%): Deeper amber / orange
const LOW_CORE = Color3.fromHex("#9A3412");
const LOW_UPPER = Color3.fromHex("#C2410C");
const LOW_SURFACE = Color3.fromHex("#EA580C");
const LOW_SHEEN = Color3.fromHex("#FDBA74");
const LOW_HUD_TOP = Color3.fromHex("#FB923C");
const LOW_HUD_BOTTOM = Color3.fromHex("#C2410C");

function smoothStep01(t: number): number {
	const c = math.clamp(t, 0, 1);
	return c * c * (3 - 2 * c);
}

function sampleStops(
	ratio: number,
	low: Color3,
	gold: Color3,
	turq: Color3,
	high: Color3,
): Color3 {
	if (ratio >= 0.62) {
		const t = smoothStep01((ratio - 0.62) / 0.38);
		return turq.Lerp(high, t);
	}
	if (ratio >= 0.36) {
		const t = smoothStep01((ratio - 0.36) / 0.26);
		return gold.Lerp(turq, t);
	}
	const t = smoothStep01(ratio / 0.36);
	return low.Lerp(gold, t);
}

/**
 * Computes synchronized 3D and HUD liquid colors for a given soup percentage
 * (0..100). When a non-default cosmetic soup style tint is active, softly
 * blends a small cosmetic signature so percentage color communication stays
 * clear across all equipped styles.
 */
export function sampleSoupVisualColors(soupPct: number, cosmeticTint?: SoupCosmeticTint): SoupLiquidColors {
	const ratio = math.clamp(soupPct / 100, 0, 1);
	let core = sampleStops(ratio, LOW_CORE, GOLD_CORE, TURQ_CORE, HIGH_CORE);
	let upper = sampleStops(ratio, LOW_UPPER, GOLD_UPPER, TURQ_UPPER, HIGH_UPPER);
	let surface = sampleStops(ratio, LOW_SURFACE, GOLD_SURFACE, TURQ_SURFACE, HIGH_SURFACE);
	let sheen = sampleStops(ratio, LOW_SHEEN, GOLD_SHEEN, TURQ_SHEEN, HIGH_SHEEN);

	if (cosmeticTint !== undefined) {
		const tintWeight = 0.24;
		core = core.Lerp(cosmeticTint.CoreColor, tintWeight);
		upper = upper.Lerp(cosmeticTint.UpperColor, tintWeight);
		surface = surface.Lerp(cosmeticTint.SurfaceColor, tintWeight);
		sheen = sheen.Lerp(cosmeticTint.SheenColor, tintWeight);
	}

	const hudTop = sampleStops(ratio, LOW_HUD_TOP, GOLD_HUD_TOP, TURQ_HUD_TOP, HIGH_HUD_TOP);
	const hudBottom = sampleStops(ratio, LOW_HUD_BOTTOM, GOLD_HUD_BOTTOM, TURQ_HUD_BOTTOM, HIGH_HUD_BOTTOM);

	return {
		core,
		upper,
		surface,
		sheen,
		waveB: sheen.Lerp(Color3.fromRGB(255, 255, 255), 0.35),
		meniscus: upper.Lerp(surface, 0.55),
		dropletStart: sheen,
		dropletEnd: surface,
		hudTop,
		hudBottom,
		hudGlow: surface,
	};
}

export function getSoupHudGradient(soupPct: number): ColorSequence {
	const colors = sampleSoupVisualColors(soupPct);
	return new ColorSequence(colors.hudTop, colors.hudBottom);
}
