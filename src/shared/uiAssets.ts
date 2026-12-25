// Central registry of uploaded Roblox image asset IDs exported from the approved
// "DON'T SPILL IT!" Figma design system. Keeping every rbxassetid:// string
// in one typed table ensures UI components never embed temporary Figma CDN URLs
// or duplicate asset IDs across screens.

export const UI_ASSETS = {
	// Brand
	brandLogo: "rbxassetid://125562972041980",

	// UI Icons
	play: "rbxassetid://131341256455343",
	inventory: "rbxassetid://125399234514429",
	shop: "rbxassetid://134121699676053",
	fusion: "rbxassetid://115709330900597",
	rewards: "rbxassetid://137334655858292",
	quests: "rbxassetid://90217939264267",
	crown: "rbxassetid://113192048871581",
	settings: "rbxassetid://95529524258779",
	close: "rbxassetid://99169660737546",
	coin: "rbxassetid://126978495976002",
	gem: "rbxassetid://85211473485130",
	plus: "rbxassetid://119072001059500",
	check: "rbxassetid://90481336339971",
	alert: "rbxassetid://107026213799519",
	info: "rbxassetid://136778160216679",
	speaker: "rbxassetid://91700944379343",
	chevronLeft: "rbxassetid://86431661463186",
	chevronRight: "rbxassetid://76741867548761",
	chest: "rbxassetid://74683829314852",
	powers: "rbxassetid://135291996185645",
	cosmetics: "rbxassetid://102953297743369",
	gamepasses: "rbxassetid://133671501930312",
	players: "rbxassetid://74298095571215",
	lobbyPlayers: "rbxassetid://118781972300634",
	trophy: "rbxassetid://114065988975385",
	social: "rbxassetid://70975027911184",
	more: "rbxassetid://131045676484846",

	// Fusion stage connectors
	fusionPlus: "rbxassetid://122163306687256",
	fusionArrow: "rbxassetid://135292089990013",

	// Item artwork
	itemIce: "rbxassetid://75511967340582",
	itemFire: "rbxassetid://135702748770576",
	itemLightning: "rbxassetid://133667380860708",
	itemWater: "rbxassetid://113496311622979",
	itemBomb: "rbxassetid://87278172296398",
	itemBubble: "rbxassetid://131027560255016",
	itemCrystal: "rbxassetid://84325574375227",
	itemStormBurst: "rbxassetid://98590603289793",

	// Chest artwork
	chestBasic: "rbxassetid://109807836864503",
	chestEpic: "rbxassetid://120119155082633",
	chestLegendary: "rbxassetid://130774929688348",
} as const;

export type UiAssetKey = keyof typeof UI_ASSETS;
