// Central registry of uploaded Roblox image asset IDs exported from the approved
// "DON'T SPILL IT!" Chunky Arcade design system. Every icon is authored as a
// crisp high-resolution vector asset (256x256 for UI/item icons, 512x512 for
// chest art, 1024x374 for the brand logo) so ImageLabels stay sharp across
// 1920x1080, 1280x720, and HiDPI mobile screens without raster upscaling blur.

export const UI_ASSETS = {
	// Brand (1024x374)
	brandLogo: "rbxassetid://81360147296523",

	// UI Icons (256x256 unless noted)
	play: "rbxassetid://85071730508332",
	inventory: "rbxassetid://106064687500437",
	shop: "rbxassetid://128763710544405",
	fusion: "rbxassetid://103062800343506",
	rewards: "rbxassetid://113080693921507",
	quests: "rbxassetid://87496079118048",
	crown: "rbxassetid://129878084847665",
	settings: "rbxassetid://91717691201878",
	close: "rbxassetid://124377024797614",
	coin: "rbxassetid://77436301562029",
	gem: "rbxassetid://87341058505533",
	plus: "rbxassetid://126609428439662",
	check: "rbxassetid://107070107823453",
	alert: "rbxassetid://107951487844748",
	info: "rbxassetid://133850987921910",
	speaker: "rbxassetid://140724786700797",
	chevronLeft: "rbxassetid://124072668483184",
	chevronRight: "rbxassetid://107562612628437",
	chest: "rbxassetid://117458692629436",
	powers: "rbxassetid://71870435133967",
	cosmetics: "rbxassetid://106529232638563",
	gamepasses: "rbxassetid://78306262598550",
	players: "rbxassetid://107160175314483",
	lobbyPlayers: "rbxassetid://103552243512699", // 256x214
	trophy: "rbxassetid://79622321862508",
	social: "rbxassetid://74369260576643",
	more: "rbxassetid://95886643456462",

	// Fusion stage connectors
	fusionPlus: "rbxassetid://106432889764602",
	fusionArrow: "rbxassetid://70977075373910", // 256x176

	// Item artwork (256x256)
	itemIce: "rbxassetid://76152754201629",
	itemFire: "rbxassetid://70702252828152",
	itemLightning: "rbxassetid://111605365187423",
	itemWater: "rbxassetid://91064192529136",
	itemBomb: "rbxassetid://129757342039654",
	itemBubble: "rbxassetid://85339446136940",
	itemCrystal: "rbxassetid://85025062841213",
	itemStormBurst: "rbxassetid://129919816343029",

	// Chest artwork (512x512)
	chestBasic: "rbxassetid://115242898308838",
	chestEpic: "rbxassetid://79810100929481",
	chestLegendary: "rbxassetid://71523665579462",
} as const;

export type UiAssetKey = keyof typeof UI_ASSETS;
