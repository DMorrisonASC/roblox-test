import { IN_KITCHEN_ATTRIBUTE } from "shared/constants";
import { buildChunkyButton, ChunkyButton } from "shared/ui/chunky-button";
import { getSheetScreenGui } from "shared/ui/layers";
import { SPACING } from "shared/ui/scale";
import { logInfo } from "shared/logger";
import { buildInventoryPanel } from "client/shop/inventoryPanel";
import { buildStorePanel, StorePanelHandle } from "client/shop/storePanel";

type PanelId = "shop" | "inventory" | "none";

interface RailTabSpec {
	readonly id: "shop" | "inventory";
	readonly title: string;
	readonly iconGlyph: string;
	readonly color: Color3;
	readonly shadow: Color3;
}

// Placeholder. Rail identity colours from the shipped Chunky Arcade store:
// STORE is red and INVENTORY is blue. The shadows are hand-picked darker
// shades of each face so the three-value ladder holds.
const RAIL_TABS: Array<RailTabSpec> = [
	{
		id: "shop",
		title: "STORE",
		iconGlyph: "$",
		color: Color3.fromRGB(232, 68, 68),
		shadow: Color3.fromRGB(170, 34, 34),
	},
	{
		id: "inventory",
		title: "INVENTORY",
		iconGlyph: "I",
		color: Color3.fromRGB(64, 140, 240),
		shadow: Color3.fromRGB(26, 82, 160),
	},
];

const RAIL_TAB_SIZE = UDim2.fromOffset(84, 84);
const RAIL_INSET = SPACING.sm;
const RAIL_GAP = SPACING.sm;
const RAIL_Z_INDEX = 4;

export function startShopUi(): void {
	const sheetGui = getSheetScreenGui();
	const localPlayer = game.GetService("Players").LocalPlayer;

	let storePanel: StorePanelHandle | undefined;
	let inventoryFrame: Frame | undefined;
	let open: PanelId = "none";
	let shopVisible = true;
	const railButtons = new Map<PanelId, ChunkyButton>();

	function setOpen(target: PanelId): void {
		// A hidden rail must never leave a sheet latent in the visible state:
		// if the player enters the active course while either panel is open,
		// refreshShopVisibility calls setOpen("none"), and this guard makes
		// any late callback agree with that hidden state.
		const resolvedTarget = shopVisible ? target : "none";
		open = resolvedTarget;
		if (storePanel !== undefined) {
			storePanel.frame.Visible = resolvedTarget === "shop";
		}
		if (inventoryFrame !== undefined) {
			inventoryFrame.Visible = resolvedTarget === "inventory";
		}
		for (const [id, button] of railButtons) {
			// Selection is depth, not colour: the open tab is drawn pressed
			// while the other keeps its visible shadow strip.
			button.setRaised(open !== id);
		}
	}

	function toggle(id: "shop" | "inventory"): void {
		if (!shopVisible) {
			return;
		}
		setOpen(open === id ? "none" : id);
	}

	storePanel = buildStorePanel(sheetGui, () => setOpen("none"));
	inventoryFrame = buildInventoryPanel(sheetGui, () => setOpen("none"));

	const rail = new Instance("Frame");
	rail.Name = "PanelTabs";
	rail.AnchorPoint = new Vector2(0, 0.5);
	rail.Position = UDim2.fromScale(0, 0.5);
	rail.Size = new UDim2(0, 0, 0, 0);
	rail.AutomaticSize = Enum.AutomaticSize.XY;
	rail.BackgroundTransparency = 1;
	rail.BorderSizePixel = 0;
	rail.ZIndex = RAIL_Z_INDEX;
	rail.Parent = sheetGui;

	const railPadding = new Instance("UIPadding");
	railPadding.PaddingLeft = new UDim(0, RAIL_INSET);
	railPadding.Parent = rail;

	const railLayout = new Instance("UIListLayout");
	railLayout.FillDirection = Enum.FillDirection.Vertical;
	railLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	railLayout.Padding = new UDim(0, RAIL_GAP);
	railLayout.HorizontalAlignment = Enum.HorizontalAlignment.Left;
	railLayout.Parent = rail;

	for (let index = 0; index < RAIL_TABS.size(); index++) {
		const tab = RAIL_TABS[index];
		const button = buildChunkyButton({
			name: `${tab.title}Tab`,
			size: RAIL_TAB_SIZE,
			title: tab.title,
			iconGlyph: tab.iconGlyph,
			color: tab.color,
			shadowColor: tab.shadow,
			layoutOrder: index + 1,
			zIndex: RAIL_Z_INDEX,
			onActivated: () => toggle(tab.id),
			parent: rail,
		});
		railButtons.set(tab.id, button);
	}

	warn("[Shop] rail tab icons are placeholder glyphs until tab art assets are imported");

	// The retired RoundService used to replicate `RoundPhase` ("Playing"), but
	// the ported DontSpillIt stack is now authoritative: it puts a player on
	// the active course with IN_KITCHEN_ATTRIBUTE true and clears it when
	// sendToLobby returns them. Gating on that player attribute therefore
	// hides both rail and any open sheet while the player is in active play
	// (countdown/round, plus the brief deployed/results limbo before return)
	// and brings the rail back as soon as they return to lobby, even while
	// the tournament round continues for everyone else. AFK lobby players
	// keep the shop because their InKitchen flag is false. Reading the
	// replicated attribute also covers a client that joins mid-round already
	// deployed, since initial replication supplies the current value before
	// the first refresh below runs.
	function refreshShopVisibility(): void {
		const visible = localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true;
		if (visible === shopVisible) {
			return;
		}
		shopVisible = visible;
		rail.Visible = visible;
		if (!visible) {
			setOpen("none");
		}
	}

	const kitchenChanged = localPlayer.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(refreshShopVisibility);
	refreshShopVisibility();

	const runService = game.GetService("RunService");
	const renderConnection = runService.RenderStepped.Connect((dt) => {
		if (shopVisible && storePanel !== undefined) {
			storePanel.update(dt);
		}
	});
	sheetGui.Destroying.Connect(() => {
		kitchenChanged.Disconnect();
		renderConnection.Disconnect();
	});

	// Start with every sheet closed, and keep them closed whenever the player
	// returns from a round: a panel that was open before active play must not
	// pop back over the lobby as a stale modal. The left rail is available for
	// explicit STORE/INVENTORY opens only while the player is out of active
	// play (refreshShopVisibility owns that gate), and starting in "none" also
	// keeps the selection state (both tabs raised) truthful on frame one.
	setOpen("none");
	logInfo("shop inventory ui ready");
}
