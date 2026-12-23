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
	readonly shadow: Color3;
	readonly coin: Color3;
	readonly premium: Color3;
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
			surface: opaque(Color3.fromRGB(42, 42, 49)), // #2A2A31 interior of scrolling wells
			panel: opaque(Color3.fromRGB(52, 52, 58)), // #34343A sheet face
			card: opaque(Color3.fromRGB(62, 62, 71)), // #3E3E47 cards and rows
			trough: opaque(Color3.fromRGB(35, 35, 41)), // #232329 recessed controls
		},
		colors: {
			textPrimary: Color3.fromRGB(255, 255, 255),
			textSecondary: Color3.fromRGB(198, 198, 208),
			textDisabled: Color3.fromRGB(124, 124, 136),
			accent: Color3.fromRGB(63, 130, 201),
			onAccent: Color3.fromRGB(255, 255, 255),
			success: Color3.fromRGB(47, 163, 107),
			warning: Color3.fromRGB(224, 169, 59),
			error: Color3.fromRGB(210, 74, 74),
			border: Color3.fromRGB(78, 78, 90),
			shadow: Color3.fromRGB(0, 0, 0),
			coin: Color3.fromRGB(233, 185, 73),
			premium: Color3.fromRGB(47, 163, 107),
			rarity: {
				common: Color3.fromRGB(154, 160, 166),
				rare: Color3.fromRGB(76, 147, 214),
				epic: Color3.fromRGB(155, 114, 245),
				legendary: Color3.fromRGB(224, 169, 59),
			},
		},
	};
}
