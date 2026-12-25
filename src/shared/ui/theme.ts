import { Rarity } from "shared/shopConfig";

// Placeholder. Cool charcoal surfaces, milk-white type and warm food colours.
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
			// Related slate tiers separate nested surfaces without
			// introducing a second hue: wells recede, sheets sit mid, cards lift.
			surface: opaque(Color3.fromRGB(21, 27, 44)), // interior of scrolling wells
			panel: opaque(Color3.fromRGB(33, 42, 65)), // sheet face
			card: opaque(Color3.fromRGB(49, 63, 92)), // cards and rows
			trough: opaque(Color3.fromRGB(12, 17, 32)), // recessed controls
		},
		colors: {
			textPrimary: Color3.fromRGB(252, 253, 255),
			textSecondary: Color3.fromRGB(209, 222, 245),
			textDisabled: Color3.fromRGB(155, 171, 197),
			accent: Color3.fromRGB(38, 116, 238),
			onAccent: Color3.fromRGB(252, 253, 255),
			success: Color3.fromRGB(73, 235, 171),
			warning: Color3.fromRGB(255, 179, 59),
			error: Color3.fromRGB(255, 132, 130),
			border: Color3.fromRGB(99, 120, 156),
			outline: Color3.fromRGB(9, 13, 26),
			shadow: Color3.fromRGB(4, 7, 18),
			coin: Color3.fromRGB(255, 202, 68),
			premium: Color3.fromRGB(139, 76, 218),
			red: Color3.fromRGB(237, 67, 82),
			blue: Color3.fromRGB(38, 116, 238),
			green: Color3.fromRGB(73, 235, 171),
			gold: Color3.fromRGB(255, 202, 68),
			orange: Color3.fromRGB(255, 121, 53),
			violet: Color3.fromRGB(163, 106, 255),
			cyan: Color3.fromRGB(100, 227, 255),
			rarity: {
				common: Color3.fromRGB(164, 170, 184),
				rare: Color3.fromRGB(95, 168, 245),
				epic: Color3.fromRGB(176, 133, 255),
				legendary: Color3.fromRGB(255, 200, 87),
			},
		},
	};
}
