import type { ButtonVariant, Rarity, ToastKind } from "client/ui/types";

// Design system foundations for "DON'T SPILL IT!" mirroring the Figma
// Foundations & Design System page (1:97) and semantic variable tokens.
// Centralizing every color, gradient, typography size, spacing, radius, and
// stroke weight here ensures zero magic literals at component call sites and
// lets every screen share one cohesive cartoon party-game look.
//
// Why custom Fusion 3 primitives instead of @rbxts/big-ui widgets:
// big-ui's built-in Bootstrap styling uses flat neutral tones and single-layer
// borders that cannot faithfully reproduce the multi-layered 3D bottom lip
// shadows, top gloss bars, heavy dark cartoon outlines, and gradient rarity
// cards approved in Figma. Using Fusion 3 directly keeps the stack fixed
// while achieving visual fidelity.

export const COLORS = {
	// Surfaces
	panelBase: Color3.fromHex("#3B1678"),
	panelDeep: Color3.fromHex("#260F4F"),
	panelTop: Color3.fromHex("#4F1F9E"),
	panelInnerBottom: Color3.fromHex("#220D47"),
	slotSurface: Color3.fromHex("#1A0938"),
	dimScrim: Color3.fromHex("#120526"),

	// Outlines & glows
	outlineHeavy: Color3.fromHex("#1A0938"),
	outlineRimLight: Color3.fromHex("#C084FC"),
	outlineGold: Color3.fromHex("#FFD426"),
	outlineSelected: Color3.fromHex("#22E3F4"),
	textOutline: Color3.fromHex("#140826"),
	white: Color3.fromHex("#FFFFFF"),

	// Brand & accents
	primaryPurple: Color3.fromHex("#8B3DFF"),
	ctaYellow: Color3.fromHex("#FFD426"),
	ctaGreen: Color3.fromHex("#57E21F"),
	accentCyan: Color3.fromHex("#22E3F4"),
	accentPink: Color3.fromHex("#F43FA0"),
	dangerRed: Color3.fromHex("#E62E43"),

	// Text
	textPrimary: Color3.fromHex("#FFFFFF"),
	textSecondary: Color3.fromHex("#D8D6EB"),
	textMuted: Color3.fromHex("#A89BC9"),
	textDark: Color3.fromHex("#1A0938"),

	// Rarity
	rarityCommon: Color3.fromHex("#6EC8FF"),
	rarityCommonBorder: Color3.fromHex("#8EE0FF"),
	rarityRare: Color3.fromHex("#2574F5"),
	rarityRareBorder: Color3.fromHex("#4D9BFF"),
	rarityEpic: Color3.fromHex("#F43FA0"),
	rarityEpicBorder: Color3.fromHex("#FF6EC7"),
	rarityLegendary: Color3.fromHex("#FFD426"),
	rarityLegendaryBorder: Color3.fromHex("#FFF066"),

	// Podium tiers
	podiumGoldTop: Color3.fromHex("#FFF066"),
	podiumGoldBody: Color3.fromHex("#FFB800"),
	podiumSilverTop: Color3.fromHex("#E8E6F5"),
	podiumSilverBody: Color3.fromHex("#C4C0DA"),
	podiumBronzeTop: Color3.fromHex("#FFA45B"),
	podiumBronzeBody: Color3.fromHex("#E67E35"),
} as const;

export function verticalGradient(topHex: string, bottomHex: string): ColorSequence {
	return new ColorSequence(Color3.fromHex(topHex), Color3.fromHex(bottomHex));
}

export const GRADIENTS = {
	modalPanel: verticalGradient("#4F1F9E", "#260F4F"),
	serverStatus: verticalGradient("#742DF0", "#411396"),
	countdownPill: verticalGradient("#FFE24A", "#FF9900"),
	xpFill: verticalGradient("#FF6EC7", "#B822D9"),
	gameplayBanner: verticalGradient("#FF6EC7", "#7224E0"),
	quickTile: verticalGradient("#7224E0", "#3B1678"),
	battlePass: verticalGradient("#8B3DFF", "#5018B3"),
	circleAction: verticalGradient("#6B34CC", "#3E1587"),
	addCurrency: verticalGradient("#A855F7", "#7224E0"),
	inventoryPreview: verticalGradient("#3B1678", "#220D47"),
	sidebarSelected: verticalGradient("#FFF066", "#FFB000"),
	sidebarDefault: verticalGradient("#4D1E99", "#3B1678"),
	sidebarHover: verticalGradient("#6B2FD1", "#4A1B99"),
	sidebarDisabled: verticalGradient("#3B2B5C", "#2A1F42"),
	chipSelected: verticalGradient("#FFFFFF", "#D8D6EB"),
	chipDefault: verticalGradient("#3B1678", "#260F4F"),
	mainMenuBg: verticalGradient("#67D5FF", "#6B2CF5"),
	podiumBg: verticalGradient("#3B1678", "#1F0947"),
	winnersText: verticalGradient("#FFF066", "#FF8800"),
} as const;

export interface ButtonStyleSpec {
	readonly defaultGradient: ColorSequence;
	readonly hoverGradient: ColorSequence;
	readonly pressedGradient: ColorSequence;
	readonly disabledGradient: ColorSequence;
	readonly textColor: Color3;
	readonly hasTextOutline: boolean;
}

export const BUTTON_STYLES: Record<ButtonVariant, ButtonStyleSpec> = {
	PrimaryYellow: {
		defaultGradient: verticalGradient("#FFF066", "#FFB000"),
		hoverGradient: verticalGradient("#FFF799", "#FFC933"),
		pressedGradient: verticalGradient("#E0A800", "#B87400"),
		disabledGradient: verticalGradient("#5A4978", "#3C2F54"),
		textColor: COLORS.textDark,
		hasTextOutline: false,
	},
	SecondaryPurple: {
		defaultGradient: verticalGradient("#7D3CF8", "#461B93"),
		hoverGradient: verticalGradient("#9B64FF", "#5B27B8"),
		pressedGradient: verticalGradient("#4B1F96", "#290D5E"),
		disabledGradient: verticalGradient("#5A4978", "#3C2F54"),
		textColor: COLORS.textPrimary,
		hasTextOutline: true,
	},
	SuccessGreen: {
		defaultGradient: verticalGradient("#7CF533", "#27B814"),
		hoverGradient: verticalGradient("#99FF5C", "#39D622"),
		pressedGradient: verticalGradient("#289916", "#16630B"),
		disabledGradient: verticalGradient("#5A4978", "#3C2F54"),
		textColor: COLORS.textPrimary,
		hasTextOutline: true,
	},
	DangerRed: {
		defaultGradient: verticalGradient("#FF5C6C", "#E62E43"),
		hoverGradient: verticalGradient("#FF808D", "#F0475A"),
		pressedGradient: verticalGradient("#B51B2D", "#7D0D1A"),
		disabledGradient: verticalGradient("#5A4978", "#3C2F54"),
		textColor: COLORS.textPrimary,
		hasTextOutline: true,
	},
};

export interface RarityStyleSpec {
	readonly slotGradient: ColorSequence;
	readonly chestCardGradient: ColorSequence;
	readonly chestBorder: Color3;
	readonly chipBorder: Color3;
	readonly badgeGradient: ColorSequence;
	readonly badgeTextColor: Color3;
	readonly slotBorder: Color3;
}

export const RARITY_STYLES: Record<Rarity, RarityStyleSpec> = {
	Common: {
		slotGradient: verticalGradient("#6EC8FF", "#2574F5"),
		chestCardGradient: verticalGradient("#80DCFF", "#1B6AE0"),
		chestBorder: Color3.fromHex("#B8ECFF"),
		chipBorder: Color3.fromHex("#8EE0FF"),
		badgeGradient: verticalGradient("#6EC8FF", "#2574F5"),
		badgeTextColor: COLORS.textPrimary,
		slotBorder: Color3.fromHex("#6EC8FF"),
	},
	Rare: {
		slotGradient: verticalGradient("#38A8FF", "#1A4ED8"),
		chestCardGradient: verticalGradient("#38A8FF", "#1A4ED8"),
		chestBorder: Color3.fromHex("#82C4FF"),
		chipBorder: Color3.fromHex("#4D9BFF"),
		badgeGradient: verticalGradient("#38A8FF", "#1A4ED8"),
		badgeTextColor: COLORS.textPrimary,
		slotBorder: Color3.fromHex("#2574F5"),
	},
	Epic: {
		slotGradient: verticalGradient("#D85BFF", "#7224E0"),
		chestCardGradient: verticalGradient("#C77DFF", "#5D18C7"),
		chestBorder: Color3.fromHex("#E9C4FF"),
		chipBorder: Color3.fromHex("#FF6EC7"),
		badgeGradient: verticalGradient("#FF6EC7", "#C8237D"),
		badgeTextColor: COLORS.textPrimary,
		slotBorder: Color3.fromHex("#F43FA0"),
	},
	Legendary: {
		slotGradient: verticalGradient("#FFF066", "#F57C0A"),
		chestCardGradient: verticalGradient("#FFF066", "#F57C0A"),
		chestBorder: Color3.fromHex("#FFF8B8"),
		chipBorder: Color3.fromHex("#FFF066"),
		badgeGradient: verticalGradient("#FFF066", "#FFB000"),
		badgeTextColor: COLORS.textDark,
		slotBorder: Color3.fromHex("#FFD426"),
	},
};

export interface ToastStyleSpec {
	readonly borderColor: Color3;
	readonly badgeGradient: ColorSequence;
	readonly assetKey: import("shared/uiAssets").UiAssetKey;
}

export const TOAST_STYLES: Record<ToastKind, ToastStyleSpec> = {
	Success: {
		borderColor: COLORS.ctaGreen,
		badgeGradient: verticalGradient("#7CF533", "#27B814"),
		assetKey: "check",
	},
	Info: {
		borderColor: COLORS.accentCyan,
		badgeGradient: verticalGradient("#6CF0FF", "#0ABCE0"),
		assetKey: "info",
	},
	Warning: {
		borderColor: COLORS.ctaYellow,
		badgeGradient: verticalGradient("#FFD426", "#E62E43"),
		assetKey: "alert",
	},
};

// FredokaOne is Roblox's built-in display font matching the Figma Fredoka
// Bold visual treatment without external font-loading latency.
export const FONT_FACE = Font.fromEnum(Enum.Font.FredokaOne);

export const TYPE = {
	displayWinners: 56,
	displayLogo: 52,
	headingModal: 30,
	buttonLg: 24,
	headingSection: 22,
	buttonMd: 18,
	headingCard: 18,
	countdown: 16,
	bodyDefault: 15,
	buttonSm: 14,
	bodySmall: 13,
	badgeLabel: 12,
} as const;

export const SPACE = {
	xxs: 4,
	xs: 6,
	sm: 8,
	md: 12,
	lg: 16,
	xl: 20,
	xxl: 24,
	modalGap: 18,
} as const;

export const RADIUS = {
	sm: 12,
	closeBtn: 14,
	tab: 16,
	messageBox: 18,
	slot: 20,
	tile: 22,
	card: 24,
	modal: 28,
	pill: 999,
} as const;

export const STROKE = {
	thin: 2,
	medium: 2.5,
	standard: 3,
	heavy: 3.5,
	modal: 4,
	selected: 4.5,
	textOutline: 2.2,
} as const;

export const SHADOW = {
	chunkyDepthY: 5,
	chunkyPressedY: 1,
	cardDepthY: 5,
	glossHeight: 12,
	glossTransparency: 0.72,
	innerRimTransparency: 0.75,
} as const;
