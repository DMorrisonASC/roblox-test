import { Rarity } from "shared/shopConfig";

// The dark chunky direction: opaque charcoal surfaces, pale ink, and the
// saturated identity colours only where an object is pressable. Keeping the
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
			// Slightly cool charcoal tiers separate nested surfaces without
			// introducing a second hue: wells recede, sheets sit mid, cards lift.
			surface: opaque(Color3.fromRGB(30, 32, 39)), // #1E2027 interior of scrolling wells
			panel: opaque(Color3.fromRGB(44, 46, 55)), // #2C2E37 sheet face
			card: opaque(Color3.fromRGB(58, 61, 73)), // #3A3D49 cards and rows
			trough: opaque(Color3.fromRGB(23, 25, 31)), // #17191F recessed controls
		},
		colors: {
			textPrimary: Color3.fromRGB(255, 255, 255),
			textSecondary: Color3.fromRGB(202, 206, 220),
			textDisabled: Color3.fromRGB(126, 130, 148),
			accent: Color3.fromRGB(72, 149, 232),
			onAccent: Color3.fromRGB(255, 255, 255),
			success: Color3.fromRGB(56, 184, 122),
			warning: Color3.fromRGB(238, 180, 64),
			error: Color3.fromRGB(226, 82, 82),
			border: Color3.fromRGB(92, 96, 114),
			outline: Color3.fromRGB(8, 9, 13),
			shadow: Color3.fromRGB(0, 0, 0),
			coin: Color3.fromRGB(245, 190, 74),
			premium: Color3.fromRGB(64, 190, 128),
			red: Color3.fromRGB(232, 78, 78),
			blue: Color3.fromRGB(72, 149, 232),
			green: Color3.fromRGB(56, 184, 122),
			gold: Color3.fromRGB(245, 190, 74),
			orange: Color3.fromRGB(255, 145, 54),
			violet: Color3.fromRGB(174, 124, 255),
			cyan: Color3.fromRGB(86, 200, 240),
			rarity: {
				common: Color3.fromRGB(164, 170, 184),
				rare: Color3.fromRGB(95, 168, 245),
				epic: Color3.fromRGB(176, 133, 255),
				legendary: Color3.fromRGB(255, 200, 87),
			},
		},
	};
}
