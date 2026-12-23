// The Chunky Arcade type and spacing tables. Call sites ask for a named
// variant or spacing step rather than a raw pixel literal, so retuning the
// sheet's type or rhythm is one edit instead of a search through every band.
// The table is closed on purpose: a missing variant is a compile error, not a
// default font silently taking over.

export type TextVariant =
	"h4" | "h5" | "h6" | "subtitle1" | "subtitle2" | "body1" | "body2" | "button" | "caption" | "overline";

export interface TextSpec {
	readonly size: number;
	readonly lineHeight: number;
}

export interface Spacing {
	readonly xs: number;
	readonly sm: number;
	readonly md: number;
	readonly lg: number;
	readonly xl: number;
}

// Placeholder. The sheet uses GothamMedium everywhere except the rail card
// titles, which use GothamBlack as poster lettering.
export const FONT = Enum.Font.GothamMedium;
export const RAIL_FONT = Enum.Font.GothamBlack;

// Placeholder. 4 / 8 / 12 / 16 / 24 ladder shared by every chunky band.
export const SPACING: Spacing = {
	xs: 4,
	sm: 8,
	md: 12,
	lg: 16,
	xl: 24,
};

export const TYPOGRAPHY: Record<TextVariant, TextSpec> = {
	h4: { size: 32, lineHeight: 40 },
	h5: { size: 24, lineHeight: 30 },
	h6: { size: 18, lineHeight: 22 },
	subtitle1: { size: 16, lineHeight: 20 },
	subtitle2: { size: 14, lineHeight: 18 },
	body1: { size: 16, lineHeight: 20 },
	body2: { size: 14, lineHeight: 18 },
	button: { size: 14, lineHeight: 18 },
	caption: { size: 12, lineHeight: 16 },
	overline: { size: 11, lineHeight: 14 },
};

const NEXT_TEXT_VARIANT: Record<TextVariant, TextVariant> = {
	overline: "caption",
	caption: "body2",
	body2: "body1",
	subtitle2: "body1",
	button: "body1",
	body1: "h6",
	subtitle1: "h6",
	h6: "h5",
	h5: "h4",
	h4: "h4",
};

export function typographyOneStepUp(): Record<TextVariant, TextSpec> {
	return {
		h4: TYPOGRAPHY[NEXT_TEXT_VARIANT.h4],
		h5: TYPOGRAPHY[NEXT_TEXT_VARIANT.h5],
		h6: TYPOGRAPHY[NEXT_TEXT_VARIANT.h6],
		subtitle1: TYPOGRAPHY[NEXT_TEXT_VARIANT.subtitle1],
		subtitle2: TYPOGRAPHY[NEXT_TEXT_VARIANT.subtitle2],
		body1: TYPOGRAPHY[NEXT_TEXT_VARIANT.body1],
		body2: TYPOGRAPHY[NEXT_TEXT_VARIANT.body2],
		button: TYPOGRAPHY[NEXT_TEXT_VARIANT.button],
		caption: TYPOGRAPHY[NEXT_TEXT_VARIANT.caption],
		overline: TYPOGRAPHY[NEXT_TEXT_VARIANT.overline],
	};
}

// Every sheet label is one step up the game scale: 32 / 24 / 18 / 16 / 14 /
// 12. Keeping the derived table in one place keeps the bands that read its
// line heights in step when the type is retuned.
export const PANEL_TYPE = typographyOneStepUp();
