import { Rarity } from "shared/shopConfig";

// The diner palette uses plum surfaces, cream ink and warm food colours.
// Mint confirms a choice and mango marks time or a reward. Keeping the
// palette in job-named slots stops one screen inventing a local colour that
// drifts from the rest of the arcade UI.

export interface Paint {
	readonly color: Color3;
	readonly transparency: number;
}

export interface ChunkyColors {
	readonly textPrimary: Color3;
	readonly textSecondary: Color3;
	readonly textDisabled: Color3;
	readonly accent: Color3;
	readonly onAccent: Color3;
	readonly success: Color3;
	readonly warning: Color3;
	readonly error: Color3;
	readonly border: Color3;
	readonly outline: Color3;
	readonly shadow: Color3;
	readonly coin: Color3;
	readonly premium: Color3;
	// Named accent families keep every controller painting the same chunky
	// vocabulary. Surfaces live in `paint`; these saturated colours are only
	// for pressable/identity elements and small semantic highlights, so two
	// screens cannot drift into slightly different reds or greens.
	readonly red: Color3;
	readonly blue: Color3;
	readonly green: Color3;
	readonly gold: Color3;
	readonly orange: Color3;
	readonly violet: Color3;
	readonly cyan: Color3;
	readonly rarity: Record<Rarity, Color3>;
}

export interface Theme {
	readonly paint: {
		readonly surface: Paint;
		readonly panel: Paint;
		readonly card: Paint;
		readonly trough: Paint;
	};
	readonly colors: ChunkyColors;
}

export function chunkyDarkTheme(): Theme {
	const opaque = (color: Color3): Paint => ({ color, transparency: 0 });

	return {
		paint: {
			// Related plum tiers separate nested surfaces without
			// introducing a second hue: wells recede, sheets sit mid, cards lift.
			surface: opaque(Color3.fromRGB(43, 30, 49)), // interior of scrolling wells
			panel: opaque(Color3.fromRGB(59, 38, 64)), // sheet face
			card: opaque(Color3.fromRGB(86, 58, 85)), // cards and rows
			trough: opaque(Color3.fromRGB(34, 23, 42)), // recessed controls
		},
		colors: {
			textPrimary: Color3.fromRGB(255, 248, 225),
			textSecondary: Color3.fromRGB(243, 219, 229),
			textDisabled: Color3.fromRGB(184, 158, 180),
			accent: Color3.fromRGB(18, 132, 135),
			onAccent: Color3.fromRGB(255, 248, 225),
			success: Color3.fromRGB(83, 228, 176),
			warning: Color3.fromRGB(255, 181, 66),
			error: Color3.fromRGB(255, 134, 123),
			border: Color3.fromRGB(151, 110, 142),
			outline: Color3.fromRGB(38, 21, 42),
			shadow: Color3.fromRGB(25, 12, 30),
			coin: Color3.fromRGB(255, 203, 82),
			premium: Color3.fromRGB(157, 70, 166),
			red: Color3.fromRGB(236, 78, 85),
			blue: Color3.fromRGB(18, 132, 135),
			green: Color3.fromRGB(83, 228, 176),
			gold: Color3.fromRGB(255, 203, 82),
			orange: Color3.fromRGB(227, 91, 54),
			violet: Color3.fromRGB(167, 94, 207),
			cyan: Color3.fromRGB(108, 228, 242),
			rarity: {
				common: Color3.fromRGB(164, 170, 184),
				rare: Color3.fromRGB(95, 168, 245),
				epic: Color3.fromRGB(176, 133, 255),
				legendary: Color3.fromRGB(255, 200, 87),
			},
		},
	};
}
