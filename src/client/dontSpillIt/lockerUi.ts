// Don't Spill It! 1:1 Cosmetics Window (matches Center-Bottom UI Reference)
//
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.LockerUI`
// ModuleScript. The existing HUD owns the layer: this module waits for
// `PlayerGui.DontSpillItHUD` and parents the backdrop/modal under it rather
// than creating a second ScreenGui. The Studio script burned local names into
// a few calls (`EquippedBowlSkin`, etc.); this port reads the same names
// through the shared attribute registry so the server writer and this client
// reader cannot drift apart.
//
// Layout, colors, sizes, text, badge placement, and animation are preserved
// from the Studio source. The only structural translation is roblox-ts's
// 0-based arrays (layout order still starts at 1) and typed catalog/profile
// lookups that replace Luau's dynamic string-keyed tables.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	EQUIP_COSMETIC_REMOTE_NAME,
	HUD_MODAL_ATTRIBUTE,
	LOCKER_OPEN_ATTRIBUTE,
	EQUIPPED_BOWL_SKIN_ATTRIBUTE,
	EQUIPPED_EMOTE_ATTRIBUTE,
	EQUIPPED_SOUP_STYLE_ATTRIBUTE,
	EQUIPPED_TRAIL_ATTRIBUTE,
} from "shared/constants";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { addTextSizeConstraint } from "shared/ui/text";
import { applyElevation } from "shared/ui/shadow";
import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import { attachPanelReveal, attachPressFeedback } from "shared/ui/press";

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsi = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotes = dsi.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotes.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}
const EquipCosmetic = getRemoteEvent(EQUIP_COSMETIC_REMOTE_NAME);

export interface LockerUnlockMap {
	[key: string]: boolean | undefined;
}

// The remote profile is owned by PlayerDataManager; this client view only
// describes the fields the Locker reads. Keeping them optional mirrors the
// Studio source's tolerant `prof or fallback` behavior when a partial profile
// arrives before the first full sync. The index values allow undefined so the
// UIController's shared `UIProfileData` shape can be passed straight through
// to both views without an adapter.
export interface LockerProfile {
	readonly EquippedBowlSkin?: string;
	readonly EquippedSoupStyle?: string;
	readonly EquippedTrail?: string;
	readonly EquippedEmote?: string;
	readonly UnlockedBowls?: LockerUnlockMap;
	readonly UnlockedSoups?: LockerUnlockMap;
	readonly UnlockedTrails?: LockerUnlockMap;
	readonly UnlockedEmotes?: LockerUnlockMap;
	readonly Achievements?: LockerUnlockMap;
}

export interface LockerApi {
	Open(catName?: string): void;
	Close(): void;
	IsOpen(): boolean;
	SetProfile(profile: LockerProfile | undefined): void;
	SetPhase(phase: string): void;
}

type CategoryId = "Bowls" | "Effects" | "Trails" | "Emotes";
type RemoteCategory = "Bowl" | "Soup" | "Trail" | "Emote";
type UnlockKey = "UnlockedBowls" | "UnlockedSoups" | "UnlockedTrails" | "UnlockedEmotes";
type EquipKey = "EquippedBowlSkin" | "EquippedSoupStyle" | "EquippedTrail" | "EquippedEmote";

interface LockerCategory {
	readonly id: CategoryId;
	readonly label: string;
	readonly remoteCat: RemoteCategory;
	readonly catalogKey: "BowlSkins" | "SoupStyles" | "Trails" | "Emotes";
	readonly unlockKey: UnlockKey;
	readonly equipKey: EquipKey;
}

interface LockerCatalogItem {
	readonly Name: string;
	readonly Order: number;
	readonly UnlockHint: string;
}

interface CategoryButton {
	readonly btn: TextButton;
	readonly icon: Frame;
	readonly stroke: UIStroke;
	readonly grad: UIGradient;
	readonly label: TextLabel;
}

const CATEGORIES: Array<LockerCategory> = [
	{
		id: "Bowls",
		label: "Bowls",
		remoteCat: "Bowl",
		catalogKey: "BowlSkins",
		unlockKey: "UnlockedBowls",
		equipKey: "EquippedBowlSkin",
	},
	{
		id: "Effects",
		label: "Effects",
		remoteCat: "Soup",
		catalogKey: "SoupStyles",
		unlockKey: "UnlockedSoups",
		equipKey: "EquippedSoupStyle",
	},
	{
		id: "Trails",
		label: "Trails",
		remoteCat: "Trail",
		catalogKey: "Trails",
		unlockKey: "UnlockedTrails",
		equipKey: "EquippedTrail",
	},
	{
		id: "Emotes",
		label: "Emotes",
		remoteCat: "Emote",
		catalogKey: "Emotes",
		unlockKey: "UnlockedEmotes",
		equipKey: "EquippedEmote",
	},
];

function sortedKeys<T extends { readonly Order: number }>(dict: ReadonlyMap<string, T>): Array<string> {
	const keys: Array<string> = [];
	for (const [key] of dict) keys.push(key);
	keys.sort((a, b) => {
		const orderA = dict.get(a)?.Order ?? 99;
		const orderB = dict.get(b)?.Order ?? 99;
		return orderA < orderB;
	});
	return keys;
}

function getSortedKeysForCategory(categoryId: CategoryId): Array<string> {
	if (categoryId === "Bowls") return sortedKeys(CosmeticsCatalog.BowlSkins);
	if (categoryId === "Effects") return sortedKeys(CosmeticsCatalog.SoupStyles);
	if (categoryId === "Trails") return sortedKeys(CosmeticsCatalog.Trails);
	return sortedKeys(CosmeticsCatalog.Emotes);
}

function getCategoryItem(categoryId: CategoryId, itemId: string): LockerCatalogItem | undefined {
	if (categoryId === "Bowls") return CosmeticsCatalog.BowlSkins.get(itemId);
	if (categoryId === "Effects") return CosmeticsCatalog.SoupStyles.get(itemId);
	if (categoryId === "Trails") return CosmeticsCatalog.Trails.get(itemId);
	return CosmeticsCatalog.Emotes.get(itemId);
}

function getUnlockMap(profile: LockerProfile, unlockKey: UnlockKey): LockerUnlockMap {
	return profile[unlockKey] ?? {};
}

function getEquippedId(profile: LockerProfile, equipKey: EquipKey): string | undefined {
	return profile[equipKey];
}

function readStringAttribute(player: Player, attributeName: string, fallback: string): string {
	const value = player.GetAttribute(attributeName);
	return typeIs(value, "string") ? value : fallback;
}

// The Studio module exported only `Build`, and ClientController kept the
// returned table (`locker.Open()`, `locker.SetProfile()`, etc.). The ported
// module also exposes those instance methods on `LockerUI` itself as thin
// proxies to the most recently built window, so either calling convention
// works while the returned handle remains the authoritative instance.
let activeApi: LockerApi | undefined;

function Build(onClosed?: () => void): LockerApi | undefined {
	const player = players.LocalPlayer;
	const playerGui = player.WaitForChild("PlayerGui");
	const hud = playerGui.WaitForChild("DontSpillItHUD", 10);
	if (!hud?.IsA("ScreenGui")) return undefined;

	for (const oldName of ["LockerOpenBtn", "LockerModal", "CosmeticsBackdrop"]) {
		const old = hud.FindFirstChild(oldName);
		if (old !== undefined) old.Destroy();
	}

	// Subtle dim backdrop when Cosmetics is open
	const backdrop = new Instance("Frame");
	backdrop.Name = "CosmeticsBackdrop";
	backdrop.Size = new UDim2(1, 0, 1, 0);
	backdrop.BackgroundColor3 = Theme.TROUGH;
	backdrop.BackgroundTransparency = 0.42;
	backdrop.Visible = false;
	backdrop.ZIndex = 40;
	backdrop.Active = true;
	backdrop.Parent = hud;

	// The preview, grid and category tabs scale as a single illustration.
	const outerBorder = new Instance("Frame");
	outerBorder.Name = "LockerModal";
	outerBorder.AnchorPoint = new Vector2(0.5, 0.5);
	outerBorder.Position = new UDim2(0.5, 0, 0.5, 10);
	outerBorder.Size = new UDim2(0, 710, 0, 446);
	outerBorder.BackgroundColor3 = Theme.PANEL;
	outerBorder.ZIndex = 42;
	outerBorder.Parent = backdrop;
	Theme.AddCorner(outerBorder, 26);
	Theme.AddStroke(outerBorder, 4.5, Theme.DARK_OUTLINE);
	Theme.AddGradient(outerBorder, Theme.CARD, Theme.PANEL, 125);

	applyElevation(outerBorder, "overlay");
	attachPanelReveal(outerBorder, backdrop);
	const fit = new Instance("UIScale");
	fit.Parent = outerBorder;

	const modal = new Instance("Frame");
	modal.Name = "InnerPanel";
	modal.AnchorPoint = new Vector2(0.5, 0.5);
	modal.Position = new UDim2(0.5, 0, 0.5, 0);
	modal.Size = new UDim2(1, -4, 1, -4);
	modal.BackgroundColor3 = Theme.PANEL;
	modal.ZIndex = 43;
	modal.Parent = outerBorder;
	Theme.AddCorner(modal, 22);
	Theme.AddGradient(modal, Theme.PANEL, Theme.TROUGH, 90);

	// Top-Left Overlapping COSMETICS Header
	// This is a static title, not a tab or button. The saturated red glossy
	// pill made it read as the primary action and pulled attention away from
	// the real category buttons and EQUIP control, so it now uses the same
	// matte slate heading face as the admin and store panels. The gold
	// badge icon keeps the locker's identity without implying a click target.
	const headerPill = new Instance("Frame");
	headerPill.Name = "CosmeticsHeader";
	headerPill.Position = new UDim2(0, 14, 0, -24);
	headerPill.Size = new UDim2(0, 258, 0, 56);
	headerPill.BackgroundColor3 = Theme.CARD;
	headerPill.ZIndex = 48;
	headerPill.Parent = outerBorder;
	Theme.AddCorner(headerPill, 22);
	Theme.AddStroke(headerPill, 4, Theme.DARK_OUTLINE);
	Theme.AddGradient(headerPill, Theme.CARD, Theme.PANEL, 90);

	// Gold badge inside the locker header
	const hdrBadge = new Instance("Frame");
	hdrBadge.Position = new UDim2(0, 10, 0.5, -18);
	hdrBadge.Size = new UDim2(0, 36, 0, 36);
	hdrBadge.BackgroundColor3 = Theme.GOLD;
	hdrBadge.ZIndex = 50;
	hdrBadge.Parent = headerPill;
	Theme.AddCorner(hdrBadge, 10);
	Theme.AddStroke(hdrBadge, 2.5, Theme.DARK_OUTLINE);
	Theme.BuildIcon(hdrBadge, "Bowls", 28, new UDim2(0.5, -14, 0.5, -14), 51);

	Theme.MakeText(
		headerPill,
		"COSMETICS",
		new UDim2(1, -56, 1, 0),
		new UDim2(0, 52, 0, 0),
		Enum.Font.FredokaOne,
		27,
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Left,
		3,
		Theme.DARK_OUTLINE,
		50,
	);

	// Top-Right Overlapping Red Circular X Close Button
	const closeBtn = new Instance("TextButton");
	closeBtn.Name = "CloseBtn";
	closeBtn.Position = new UDim2(1, -44, 0, -22);
	closeBtn.Size = new UDim2(0, 52, 0, 52);
	closeBtn.BackgroundColor3 = Theme.RED;
	closeBtn.Text = "";
	// The shared press scale replaces the engine's default button tint so
	// every chunky control responds with the same movement language.
	closeBtn.AutoButtonColor = false;
	closeBtn.ZIndex = 50;
	closeBtn.Parent = outerBorder;
	Theme.AddCorner(closeBtn, 999);
	Theme.AddStroke(closeBtn, 4, Theme.BORDER);
	Theme.AddGradient(closeBtn, Theme.RED_TOP, Theme.RED_BOT, 90);
	Theme.AddGloss(closeBtn, 0.34, 0.72, 18);
	attachPressFeedback(closeBtn);
	Theme.MakeText(
		closeBtn,
		"X",
		new UDim2(1, 0, 1, 0),
		new UDim2(0, 0, 0, -1),
		Enum.Font.FredokaOne,
		28,
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Center,
		3,
		Theme.DARK_OUTLINE,
		51,
	);

	// Left Sidebar Container (4 Categories: Bowls, Effects, Trails, Emotes)
	const sidebar = new Instance("Frame");
	sidebar.Name = "CategorySidebar";
	sidebar.Position = new UDim2(0, 14, 0, 44);
	sidebar.Size = new UDim2(0, 148, 1, -60);
	sidebar.BackgroundColor3 = Theme.SURFACE;
	sidebar.ZIndex = 44;
	sidebar.Parent = modal;
	Theme.AddCorner(sidebar, 16);
	Theme.AddStroke(sidebar, 2, Theme.BORDER);

	const sideLayout = new Instance("UIListLayout");
	sideLayout.Padding = new UDim(0, 10);
	sideLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	sideLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	sideLayout.Parent = sidebar;
	const sidePad = new Instance("UIPadding");
	sidePad.PaddingTop = new UDim(0, 12);
	sidePad.PaddingLeft = new UDim(0, 10);
	sidePad.PaddingRight = new UDim(0, 10);
	sidePad.Parent = sidebar;

	// Middle Item Grid Container (3 columns x 2+ rows)
	const gridScroll = new Instance("ScrollingFrame");
	gridScroll.Name = "ItemGrid";
	gridScroll.Position = new UDim2(0, 174, 0, 44);
	gridScroll.Size = new UDim2(0, 306, 1, -60);
	gridScroll.BackgroundColor3 = Theme.SURFACE;
	gridScroll.ScrollBarThickness = 5;
	gridScroll.CanvasSize = new UDim2(0, 0, 0, 0);
	gridScroll.AutomaticCanvasSize = Enum.AutomaticSize.Y;
	gridScroll.ZIndex = 44;
	gridScroll.Parent = modal;
	Theme.AddCorner(gridScroll, 16);
	Theme.AddStroke(gridScroll, 2, Theme.BORDER);

	const gridLayout = new Instance("UIGridLayout");
	gridLayout.CellSize = new UDim2(0, 88, 0, 88);
	gridLayout.CellPadding = new UDim2(0, 10, 0, 10);
	gridLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	gridLayout.Parent = gridScroll;
	const gridPad = new Instance("UIPadding");
	gridPad.PaddingTop = new UDim(0, 12);
	gridPad.PaddingLeft = new UDim(0, 12);
	gridPad.PaddingRight = new UDim(0, 10);
	gridPad.PaddingBottom = new UDim(0, 12);
	gridPad.Parent = gridScroll;

	// Right Large Preview Spotlight Pane
	const previewPane = new Instance("Frame");
	previewPane.Name = "PreviewPane";
	previewPane.Position = new UDim2(0, 492, 0, 44);
	previewPane.Size = new UDim2(0, 194, 1, -60);
	previewPane.BackgroundColor3 = Theme.CARD;
	previewPane.ClipsDescendants = true;
	previewPane.ZIndex = 44;
	previewPane.Parent = modal;
	Theme.AddCorner(previewPane, 16);
	Theme.AddStroke(previewPane, 2, Theme.BORDER);
	Theme.AddGradient(previewPane, Theme.PANEL, Theme.TROUGH, 90);

	// Soft warm golden spotlight behind the large preview item!
	const glowCircle = new Instance("Frame");
	glowCircle.AnchorPoint = new Vector2(0.5, 0.5);
	glowCircle.Position = new UDim2(0.5, 0, 0.4, 0);
	glowCircle.Size = new UDim2(0, 152, 0, 152);
	glowCircle.BackgroundColor3 = Theme.GOLD;
	glowCircle.BackgroundTransparency = 0.72;
	glowCircle.BorderSizePixel = 0;
	glowCircle.ZIndex = 45;
	glowCircle.Parent = previewPane;
	Theme.AddCorner(glowCircle, 999);

	const sparkles = [
		{ x: 0.16, y: 0.14, s: 18 },
		{ x: 0.8, y: 0.22, s: 14 },
		{ x: 0.12, y: 0.52, s: 13 },
		{ x: 0.84, y: 0.54, s: 16 },
	];
	for (const sp of sparkles) {
		Theme.MakeText(
			previewPane,
			"✦",
			new UDim2(0, sp.s, 0, sp.s),
			new UDim2(sp.x, 0, sp.y, 0),
			Enum.Font.FredokaOne,
			sp.s,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			46,
		);
	}

	const previewHolder = new Instance("Frame");
	previewHolder.Name = "PreviewHolder";
	previewHolder.AnchorPoint = new Vector2(0.5, 0.5);
	previewHolder.Position = new UDim2(0.5, 0, 0.39, 0);
	previewHolder.Size = new UDim2(0, 168, 0, 168);
	previewHolder.BackgroundTransparency = 1;
	previewHolder.ZIndex = 47;
	previewHolder.Parent = previewPane;

	const previewNameLbl = Theme.MakeText(
		previewPane,
		"Classic Ceramic",
		new UDim2(1, -14, 0, 30),
		new UDim2(0, 7, 1, -104),
		Enum.Font.FredokaOne,
		22,
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Center,
		2.5,
		Theme.DARK_OUTLINE,
		48,
	);
	previewNameLbl.TextScaled = true;
	const previewHintLbl = Theme.MakeText(
		previewPane,
		"",
		new UDim2(1, -16, 0, 20),
		new UDim2(0, 8, 1, -78),
		Enum.Font.GothamBold,
		11,
		Theme.TEXT_SECONDARY,
		Enum.TextXAlignment.Center,
		0,
		undefined,
		48,
	);
	previewHintLbl.TextWrapped = true;

	const equipBtn = new Instance("TextButton");
	equipBtn.Name = "EquipActionBtn";
	equipBtn.AnchorPoint = new Vector2(0.5, 1);
	equipBtn.Position = new UDim2(0.5, 0, 1, -14);
	equipBtn.Size = new UDim2(1, -24, 0, 48);
	equipBtn.BackgroundColor3 = Theme.GREEN;
	equipBtn.Text = "";
	equipBtn.AutoButtonColor = false;
	equipBtn.ZIndex = 48;
	equipBtn.Parent = previewPane;
	Theme.AddCorner(equipBtn, 16);
	const equipStroke = Theme.AddStroke(equipBtn, 3.5, Theme.DARK_OUTLINE);
	const equipGrad = Theme.AddGradient(equipBtn, Theme.GREEN_TOP, Theme.GREEN_BOT, 90);
	Theme.AddGloss(equipBtn, 0.36, 0.68, 12);
	attachPressFeedback(equipBtn);
	const equipLbl = Theme.MakeText(
		equipBtn,
		"Equipped",
		new UDim2(1, 0, 1, 0),
		new UDim2(0, 0, 0, 0),
		Enum.Font.FredokaOne,
		22,
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Center,
		2.5,
		Theme.DARK_OUTLINE,
		50,
	);

	let currentCatIndex = 0;
	let selectedItemId: string | undefined;
	let currentProfile: LockerProfile | undefined;
	let lastPhase = "";
	const catButtons: Array<CategoryButton> = [];

	const getProfile = (): LockerProfile => {
		return (
			currentProfile ?? {
				EquippedBowlSkin: readStringAttribute(player, EQUIPPED_BOWL_SKIN_ATTRIBUTE, "ClassicCeramic"),
				EquippedSoupStyle: readStringAttribute(player, EQUIPPED_SOUP_STYLE_ATTRIBUTE, "TomatoClassic"),
				EquippedTrail: readStringAttribute(player, EQUIPPED_TRAIL_ATTRIBUTE, "SteamRibbon"),
				EquippedEmote: readStringAttribute(player, EQUIPPED_EMOTE_ATTRIBUTE, "ChefWave"),
				UnlockedBowls: { ClassicCeramic: true },
				UnlockedSoups: { TomatoClassic: true },
				UnlockedTrails: { SteamRibbon: true },
				UnlockedEmotes: { ChefWave: true },
				Achievements: {},
			}
		);
	};

	let previewCamRef: Camera | undefined;
	let previewAngle = 0;
	const rotate = (dt: number) => {
		if (backdrop.Visible && previewCamRef !== undefined && previewCamRef.Parent !== undefined) {
			previewAngle += dt * 0.65;
			const r = 3.25;
			previewCamRef.CFrame = CFrame.lookAt(
				new Vector3(math.sin(previewAngle) * r, 2.55, math.cos(previewAngle) * r),
				new Vector3(0, 0.44, 0),
			);
		}
	};
	let spinning: RBXScriptConnection | undefined;
	let resized: RBXScriptConnection | undefined;
	const input = game.GetService("UserInputService");
	const focus = game.GetService("GuiService");
	backdrop.GetPropertyChangedSignal("Visible").Connect(() => {
		playerGui.SetAttribute(LOCKER_OPEN_ATTRIBUTE, backdrop.Visible);
		spinning?.Disconnect();
		spinning = backdrop.Visible ? runService.RenderStepped.Connect(rotate) : undefined;
		if (input.PreferredInput === Enum.PreferredInput.Gamepad && backdrop.Visible) focus.SelectedObject = closeBtn;
	});
	const priority = playerGui.GetAttributeChangedSignal(HUD_MODAL_ATTRIBUTE).Connect(() => {
		if (playerGui.GetAttribute(HUD_MODAL_ATTRIBUTE) === true) backdrop.Visible = false;
	});
	const back = input.InputBegan.Connect((key) => {
		if (backdrop.Visible && key.KeyCode === Enum.KeyCode.ButtonB) {
			backdrop.Visible = false;
			onClosed?.();
		}
	});
	backdrop.Destroying.Connect(() => {
		resized?.Disconnect();
		priority.Disconnect();
		back.Disconnect();
		spinning?.Disconnect();
		playerGui.SetAttribute(LOCKER_OPEN_ATTRIBUTE, undefined);
	});

	const renderPreview = (
		cat: LockerCategory,
		itemId: string | undefined,
		item: LockerCatalogItem | undefined,
		unlocked: boolean,
		equipped: boolean,
	): void => {
		for (const c of previewHolder.GetChildren()) {
			if (!c.IsA("UIScale")) c.Destroy();
		}
		previewCamRef = undefined;
		previewNameLbl.Text = item !== undefined ? item.Name : "";
		previewHintLbl.Text = unlocked ? "" : item !== undefined ? item.UnlockHint : "Locked";
		previewHintLbl.Visible = !unlocked;

		if (cat.id === "Bowls") {
			const prof = getProfile();
			const result = Theme.BuildBowlViewport(
				previewHolder,
				itemId,
				prof.EquippedSoupStyle ?? "TomatoClassic",
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				47,
			);
			previewCamRef = result[2];
		} else if (cat.id === "Effects") {
			const prof = getProfile();
			const result = Theme.BuildBowlViewport(
				previewHolder,
				prof.EquippedBowlSkin ?? "ClassicCeramic",
				itemId,
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				47,
			);
			previewCamRef = result[2];
		} else if (cat.id === "Trails" && item !== undefined) {
			const trail = itemId !== undefined ? CosmeticsCatalog.Trails.get(itemId) : undefined;
			const orb = new Instance("Frame");
			orb.AnchorPoint = new Vector2(0.5, 0.5);
			orb.Position = new UDim2(0.5, 0, 0.5, 0);
			orb.Size = new UDim2(0, 110, 0, 110);
			orb.BackgroundColor3 = trail !== undefined ? trail.ColorA : Theme.GOLD;
			orb.ZIndex = 47;
			orb.Parent = previewHolder;
			Theme.AddCorner(orb, 999);
			Theme.AddStroke(orb, 4, Color3.fromRGB(255, 255, 255));
			Theme.AddGradient(
				orb,
				trail !== undefined ? trail.ColorA : Theme.GOLD,
				trail !== undefined ? trail.ColorB : Theme.ORANGE,
				45,
			);
			Theme.MakeText(
				orb,
				"〰",
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				Enum.Font.FredokaOne,
				54,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				3,
				Theme.DARK_OUTLINE,
				48,
			);
		} else if (cat.id === "Emotes" && item !== undefined) {
			const badge = new Instance("Frame");
			badge.AnchorPoint = new Vector2(0.5, 0.5);
			badge.Position = new UDim2(0.5, 0, 0.5, 0);
			badge.Size = new UDim2(0, 110, 0, 110);
			const emote = itemId !== undefined ? CosmeticsCatalog.Emotes.get(itemId) : undefined;
			badge.BackgroundColor3 = emote !== undefined ? emote.IconColor : Theme.GOLD;
			badge.ZIndex = 47;
			badge.Parent = previewHolder;
			Theme.AddCorner(badge, 26);
			Theme.AddStroke(badge, 4, Theme.DARK_OUTLINE);
			Theme.AddGloss(badge, 0.38, 0.65, 20);
			Theme.MakeText(
				badge,
				"☺",
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				Enum.Font.FredokaOne,
				60,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				3,
				Theme.DARK_OUTLINE,
				49,
			);
		}

		equipBtn.Interactable = unlocked && !equipped;
		equipBtn.Selectable = unlocked && !equipped;
		equipLbl.TextColor3 = unlocked && !equipped ? Theme.TROUGH : Theme.TEXT_SECONDARY;
		if (equipped) {
			equipGrad.Color = new ColorSequence(Theme.GREEN_TOP, Theme.GREEN_BOT);
			equipStroke.Color = Theme.DARK_OUTLINE;
			equipLbl.Text = "Equipped";
			equipBtn.Active = false;
		} else if (unlocked) {
			equipGrad.Color = new ColorSequence(Theme.YELLOW_TOP, Theme.YELLOW_BOT);
			equipStroke.Color = Theme.DARK_OUTLINE;
			equipLbl.Text = "Equip";
			equipBtn.Active = true;
		} else {
			equipGrad.Color = new ColorSequence(Theme.TEXT_DISABLED, Theme.PANEL);
			equipStroke.Color = Theme.DARK_OUTLINE;
			equipLbl.Text = "Locked";
			equipBtn.Active = false;
		}
	};

	const selectionRims = new Map<string, UIStroke>();
	const render = (): void => {
		const cat = CATEGORIES[currentCatIndex];
		const prof = getProfile();
		const unlockMap = getUnlockMap(prof, cat.unlockKey);
		const equippedId = getEquippedId(prof, cat.equipKey);
		const keys = getSortedKeysForCategory(cat.id);

		const selectedItemAvailable =
			selectedItemId !== undefined && getCategoryItem(cat.id, selectedItemId) !== undefined;
		if (!selectedItemAvailable) {
			const equippedAvailable = equippedId !== undefined && getCategoryItem(cat.id, equippedId) !== undefined;
			selectedItemId = equippedAvailable ? equippedId : keys[0];
		}

		// Update left sidebar highlight (Active = Bright Yellow-Gold!)
		for (let idx = 0; idx < catButtons.size(); idx++) {
			const info = catButtons[idx];
			const active = idx === currentCatIndex;
			info.grad.Color = active
				? new ColorSequence(Theme.YELLOW_TOP, Theme.YELLOW_BOT)
				: new ColorSequence(Theme.CARD, Theme.CARD);
			info.stroke.Color = active ? Theme.GOLD : Theme.BORDER;
			info.label.TextColor3 = active ? Theme.DARK_OUTLINE : Theme.TEXT_SECONDARY;
		}

		// Preserve focus on an existing tile after an equipment/profile update.
		selectionRims.clear();
		const focusedTile = focus.SelectedObject?.Parent === gridScroll ? focus.SelectedObject.Name : undefined;
		for (const c of gridScroll.GetChildren()) {
			if (c.IsA("TextButton")) c.Destroy();
		}

		for (let orderIndex = 0; orderIndex < keys.size(); orderIndex++) {
			const itemId = keys[orderIndex];
			const item = getCategoryItem(cat.id, itemId);
			if (item === undefined) continue;
			const unlocked = unlockMap[itemId] === true;
			const equipped = equippedId === itemId;
			const selected = selectedItemId === itemId;

			const slot = new Instance("TextButton");
			slot.Name = "Slot_" + itemId;
			slot.LayoutOrder = orderIndex + 1;
			slot.BackgroundColor3 = selected ? Theme.DARK_OUTLINE : Theme.PANEL;
			slot.Text = "";
			slot.AutoButtonColor = false;
			slot.ZIndex = 45;
			slot.Parent = gridScroll;
			if (slot.Name === focusedTile && backdrop.Visible) focus.SelectedObject = slot;
			Theme.AddCorner(slot, 14);
			selectionRims.set(itemId, Theme.AddStroke(slot, selected ? 4 : 2, selected ? Theme.GOLD : Theme.BORDER));
			Theme.AddGradient(slot, Theme.PANEL, Theme.TROUGH, 90);
			// Item tiles are selectable controls: the gloss strip and press
			// scale separate them from the matte category frame and preview
			// art, so a tile reads as something the player can pick.
			Theme.AddGloss(slot, 0.32, 0.78, 12);
			attachPressFeedback(slot);

			// Slot graphic preview
			if (cat.id === "Bowls") {
				Theme.BuildBowlViewport(
					slot,
					itemId,
					prof.EquippedSoupStyle ?? "TomatoClassic",
					new UDim2(0.88, 0, 0.88, 0),
					new UDim2(0.06, 0, 0.06, 0),
					46,
				);
			} else if (cat.id === "Effects") {
				Theme.BuildBowlViewport(
					slot,
					prof.EquippedBowlSkin ?? "ClassicCeramic",
					itemId,
					new UDim2(0.88, 0, 0.88, 0),
					new UDim2(0.06, 0, 0.06, 0),
					46,
				);
			} else if (cat.id === "Trails") {
				const trail = CosmeticsCatalog.Trails.get(itemId);
				const sw = new Instance("Frame");
				sw.AnchorPoint = new Vector2(0.5, 0.5);
				sw.Position = new UDim2(0.5, 0, 0.5, 0);
				sw.Size = new UDim2(0, 52, 0, 52);
				sw.BackgroundColor3 = trail !== undefined ? trail.ColorA : Theme.GOLD;
				sw.ZIndex = 46;
				sw.Parent = slot;
				Theme.AddCorner(sw, 999);
				Theme.AddStroke(sw, 3, Color3.fromRGB(255, 255, 255));
				Theme.AddGradient(
					sw,
					trail !== undefined ? trail.ColorA : Theme.GOLD,
					trail !== undefined ? trail.ColorB : Theme.ORANGE,
					45,
				);
				Theme.MakeText(
					sw,
					"〰",
					new UDim2(1, 0, 1, 0),
					new UDim2(0, 0, 0, 0),
					Enum.Font.FredokaOne,
					28,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Center,
					2,
					Theme.DARK_OUTLINE,
					47,
				);
			} else {
				const emote = CosmeticsCatalog.Emotes.get(itemId);
				const sw = new Instance("Frame");
				sw.AnchorPoint = new Vector2(0.5, 0.5);
				sw.Position = new UDim2(0.5, 0, 0.5, 0);
				sw.Size = new UDim2(0, 52, 0, 52);
				sw.BackgroundColor3 = emote !== undefined ? emote.IconColor : Theme.GOLD;
				sw.ZIndex = 46;
				sw.Parent = slot;
				Theme.AddCorner(sw, 14);
				Theme.AddStroke(sw, 2.5, Theme.DARK_OUTLINE);
				Theme.MakeText(
					sw,
					"☺",
					new UDim2(1, 0, 1, 0),
					new UDim2(0, 0, 0, 0),
					Enum.Font.FredokaOne,
					30,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Center,
					2,
					Theme.DARK_OUTLINE,
					47,
				);
			}

			// Green checkmark badge on equipped item (exact top-right match!)
			if (equipped) {
				Theme.BuildCheckBadge(slot, 24, new UDim2(1, -20, 0, -6), 49);
			} else if (!unlocked) {
				const lockPill = Theme.MakeText(
					slot,
					"LOCK",
					new UDim2(0.76, 0, 0, 18),
					new UDim2(0.12, 0, 1, -22),
					Enum.Font.FredokaOne,
					10,
					Theme.TEXT_SECONDARY,
					Enum.TextXAlignment.Center,
					1.5,
					Theme.TROUGH,
					49,
				);
				lockPill.BackgroundTransparency = 0.25;
				lockPill.BackgroundColor3 = Theme.TROUGH;
				Theme.AddCorner(lockPill, 6);
			}

			slot.Activated.Connect(() => {
				if (selectedItemId === itemId) return;
				selectedItemId = itemId;
				for (const [id, rim] of selectionRims) {
					rim.Thickness = id === itemId ? 4 : 2;
					rim.Color = id === itemId ? Theme.GOLD : Theme.BORDER;
				}
				renderPreview(cat, itemId, item, unlocked, equipped);
			});
		}

		const selItem = selectedItemId !== undefined ? getCategoryItem(cat.id, selectedItemId) : undefined;
		renderPreview(
			cat,
			selectedItemId,
			selItem,
			selectedItemId !== undefined && unlockMap[selectedItemId] === true,
			selectedItemId === equippedId,
		);
	};

	// Build 4 Left Category Buttons
	for (let idx = 0; idx < CATEGORIES.size(); idx++) {
		const categoryIndex = idx;
		const cat = CATEGORIES[idx];
		const btn = new Instance("TextButton");
		btn.Name = "Tab_" + cat.id;
		btn.LayoutOrder = idx + 1;
		btn.Size = new UDim2(1, 0, 0, 52);
		btn.BackgroundColor3 = Theme.CARD;
		btn.Text = "";
		btn.AutoButtonColor = false;
		btn.ZIndex = 45;
		btn.Parent = sidebar;
		Theme.AddCorner(btn, 14);
		const st = Theme.AddStroke(btn, 2.5, Theme.BORDER);
		const gr = Theme.AddGradient(btn, Theme.CARD, Theme.CARD, 90);
		Theme.AddGloss(btn, 0.3, 0.8, 12);
		attachPressFeedback(btn);

		const icon = Theme.BuildIcon(btn, cat.id, 28, new UDim2(0, 10, 0.5, -14), 46);
		const lbl = Theme.MakeText(
			btn,
			cat.label,
			new UDim2(1, -46, 1, 0),
			new UDim2(0, 44, 0, 0),
			Enum.Font.FredokaOne,
			18,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Left,
			0,
			undefined,
			46,
		);

		btn.Activated.Connect(() => {
			currentCatIndex = categoryIndex;
			selectedItemId = undefined;
			render();
		});
		lbl.TextScaled = true;
		lbl.TextWrapped = false;
		addTextSizeConstraint(lbl, 12, 17);
		catButtons.push({ btn, icon, stroke: st, grad: gr, label: lbl });
	}

	// Placeholder. Stack the categories, grid and preview on narrow displays.
	// On short screens the scrollable grid gives up height before the actions.
	const previewFit = new Instance("UIScale");
	previewFit.Parent = previewHolder;
	addTextSizeConstraint(previewNameLbl, 12, 20);
	gridLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	const resize = () => {
		const area = hud.AbsoluteSize;
		if (area.X <= 40 || area.Y <= 72) return;
		const stacked = area.X < 596 && area.Y > area.X;
		const width = stacked ? 352 : 710;
		const availableHeight = area.Y - 52;
		fit.Scale = math.min(1.12, (area.X - 30) / width, availableHeight / (stacked ? 412 : 316));
		const height = math.min(stacked ? 558 : 446, availableHeight / fit.Scale);
		outerBorder.Size = UDim2.fromOffset(width, height);
		const short = !stacked && height < 410;
		sidebar.Size = stacked ? new UDim2(1, -24, 0, 70) : new UDim2(0, 148, 1, -60);
		sidebar.Position = UDim2.fromOffset(12, 44);
		sideLayout.FillDirection = stacked ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical;
		sideLayout.Padding = new UDim(0, 6);
		sidePad.PaddingTop = new UDim(0, 7);
		for (const tab of catButtons) {
			tab.btn.Size = stacked ? UDim2.fromOffset(71, 56) : new UDim2(1, 0, 0, 56);
			tab.icon.Visible = !stacked;
			tab.label.Position = UDim2.fromOffset(stacked ? 3 : 43, 0);
			tab.label.Size = new UDim2(1, stacked ? -6 : -47, 1, 0);
			tab.label.TextXAlignment = stacked ? Enum.TextXAlignment.Center : Enum.TextXAlignment.Left;
		}
		gridScroll.Position = stacked ? UDim2.fromOffset(12, 124) : UDim2.fromOffset(174, 44);
		gridScroll.Size = stacked ? new UDim2(1, -24, 1, -284) : new UDim2(0, 306, 1, -60);
		previewPane.Position = stacked ? new UDim2(0, 12, 1, -150) : UDim2.fromOffset(492, 44);
		previewPane.Size = stacked ? new UDim2(1, -24, 0, 138) : new UDim2(0, 194, 1, -60);
		previewFit.Scale = stacked ? 0.7 : short ? 0.62 : 1;
		previewHolder.Position = stacked ? UDim2.fromOffset(64, 69) : UDim2.fromScale(0.5, short ? 0.24 : 0.31);
		glowCircle.Position = previewHolder.Position;
		glowCircle.Size = UDim2.fromOffset(152 * previewFit.Scale, 152 * previewFit.Scale);
		glowCircle.Visible = !stacked;
		previewNameLbl.Size = new UDim2(1, stacked ? -144 : -16, 0, 28);
		previewNameLbl.Position = new UDim2(0, stacked ? 134 : 8, 1, -133);
		previewHintLbl.Size = new UDim2(1, stacked ? -144 : -16, 0, 34);
		previewHintLbl.Position = new UDim2(0, stacked ? 134 : 8, 1, -104);
		equipBtn.Position = new UDim2(0.5, stacked ? 62 : 0, 1, -10);
		equipBtn.Size = new UDim2(1, stacked ? -146 : -24, 0, 56);
		closeBtn.Size = UDim2.fromOffset(56, 56);
	};
	resized = hud.GetPropertyChangedSignal("AbsoluteSize").Connect(resize);
	resize();

	equipBtn.Activated.Connect(() => {
		const cat = CATEGORIES[currentCatIndex];
		const prof = getProfile();
		const unlockMap = getUnlockMap(prof, cat.unlockKey);
		if (selectedItemId !== undefined && unlockMap[selectedItemId] === true) {
			EquipCosmetic.FireServer(cat.remoteCat, selectedItemId);
		}
	});

	closeBtn.Activated.Connect(() => {
		backdrop.Visible = false;
		if (onClosed !== undefined) onClosed();
	});

	const api: LockerApi = {
		Open(catName?: string): void {
			if (playerGui.GetAttribute(HUD_MODAL_ATTRIBUTE) === true) return;
			if (catName !== undefined) {
				for (let i = 0; i < CATEGORIES.size(); i++) {
					if (CATEGORIES[i].id === catName) {
						currentCatIndex = i;
						break;
					}
				}
			}
			backdrop.Visible = true;
			render();
		},
		Close(): void {
			backdrop.Visible = false;
		},
		IsOpen(): boolean {
			return backdrop.Visible;
		},
		SetProfile(prof: LockerProfile | undefined): void {
			currentProfile = prof;
			if (backdrop.Visible) render();
		},
		SetPhase(phase: string): void {
			const inLobby = phase === "INTERMISSION" || phase === "MAP_VOTING";
			if (phase !== lastPhase) {
				lastPhase = phase;
				if (!inLobby && backdrop.Visible) {
					backdrop.Visible = false;
				}
			}
		},
	};

	activeApi = api;
	return api;
}

function Open(catName?: string): void {
	if (activeApi !== undefined) activeApi.Open(catName);
}

function Close(): void {
	if (activeApi !== undefined) activeApi.Close();
}

function IsOpen(): boolean {
	return activeApi !== undefined ? activeApi.IsOpen() : false;
}

function SetProfile(profile: LockerProfile | undefined): void {
	if (activeApi !== undefined) activeApi.SetProfile(profile);
}

function SetPhase(phase: string): void {
	if (activeApi !== undefined) activeApi.SetPhase(phase);
}

export const LockerUI = {
	Build,
	Open,
	Close,
	IsOpen,
	SetProfile,
	SetPhase,
};
