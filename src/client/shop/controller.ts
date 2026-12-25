import {
	IN_KITCHEN_ATTRIBUTE,
	HUD_MODAL_ATTRIBUTE,
	LOCKER_OPEN_ATTRIBUTE,
	SHEET_OPEN_ATTRIBUTE,
} from "shared/constants";
import { buildChunkyButton, ChunkyButton } from "shared/ui/chunky-button";
import { getSheetScreenGui } from "shared/ui/layers";
import { attachPanelReveal } from "shared/ui/press";
import { shadowOf } from "shared/ui/chunky-chrome";
import { chunkyDarkTheme } from "shared/ui/theme";
import { SPACING } from "shared/ui/scale";
import { logInfo } from "shared/logger";
import { buildInventoryPanel } from "client/shop/inventoryPanel";
import { buildStorePanel, StorePanelHandle } from "client/shop/storePanel";

type PanelId = "shop" | "inventory" | "none";

interface RailTabSpec {
	readonly id: "shop" | "inventory";
	readonly title: string;
	readonly color: Color3;
	readonly shadow: Color3;
}

const colors = chunkyDarkTheme().colors;
const RAIL_TABS: Array<RailTabSpec> = [
	{
		id: "shop",
		title: "STORE",
		color: colors.red,
		shadow: shadowOf(colors.red),
	},
	{
		id: "inventory",
		title: "INVENTORY",
		color: colors.blue,
		shadow: shadowOf(colors.blue),
	},
];

const RAIL_TAB_SIZE = UDim2.fromOffset(94, 80);
const RAIL_INSET = SPACING.sm;
const RAIL_GAP = SPACING.sm;
const RAIL_Z_INDEX = 4;

export function startShopUi(): void {
	const sheetGui = getSheetScreenGui();
	const localPlayer = game.GetService("Players").LocalPlayer;
	const playerGui = localPlayer.WaitForChild("PlayerGui");
	const input = game.GetService("UserInputService");
	const focus = game.GetService("GuiService");
	let renderConnection: RBXScriptConnection | undefined;

	const shade = new Instance("TextButton");
	shade.Name = "DismissSheet";
	shade.Text = "";
	shade.Selectable = false;
	shade.AutoButtonColor = false;
	shade.BackgroundColor3 = colors.shadow;
	shade.BackgroundTransparency = 0.36;
	shade.BorderSizePixel = 0;
	shade.Size = UDim2.fromScale(1, 1);
	shade.Visible = false;
	shade.ZIndex = 1;
	shade.Parent = sheetGui;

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
		const previous = open;
		open = resolvedTarget;
		shade.Visible = open !== "none";
		playerGui.SetAttribute(SHEET_OPEN_ATTRIBUTE, shade.Visible);
		if (open === "shop" && renderConnection === undefined) {
			renderConnection = game.GetService("RunService").RenderStepped.Connect((dt) => storePanel?.update(dt));
		} else if (open !== "shop" && renderConnection !== undefined) {
			renderConnection.Disconnect();
			renderConnection = undefined;
		}
		if (storePanel !== undefined) {
			storePanel.frame.Visible = resolvedTarget === "shop";
		}
		if (inventoryFrame !== undefined) {
			inventoryFrame.Visible = resolvedTarget === "inventory";
		}
		for (const [id, button] of railButtons) {
			// A gold rim and pressed face identify the current sheet.
			button.setRaised(open !== id);
		}
		fitRail();
		if (input.PreferredInput === Enum.PreferredInput.Gamepad && previous !== open) {
			const panel = open === "shop" ? storePanel?.frame : inventoryFrame;
			const close = panel?.FindFirstChild("Close", true);
			if (open !== "none" && close?.IsA("GuiButton")) {
				focus.SelectedObject = close;
			} else if (shopVisible) {
				focus.SelectedObject = railButtons.get(previous)?.root;
			}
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
	attachPanelReveal(storePanel.frame);
	attachPanelReveal(inventoryFrame);
	storePanel.frame.ZIndex = 2;
	inventoryFrame.ZIndex = 2;
	shade.Activated.Connect(() => setOpen("none"));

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

	// A centred sheet reserves a gutter on each side. Scale the entire rail
	// to its own gutter so its hit targets cannot cover the prize list when
	// DeviceSafeInsets take space from both sides of a landscape phone.
	const railScale = new Instance("UIScale");
	railScale.Parent = rail;
	function fitRail(): void {
		const portrait = sheetGui.AbsoluteSize.Y > sheetGui.AbsoluteSize.X;
		railLayout.FillDirection = portrait ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical;
		rail.AnchorPoint = portrait ? new Vector2(0.5, 1) : new Vector2(0, 0.5);
		rail.Position = portrait ? new UDim2(0.5, 0, 1, -4) : UDim2.fromScale(0, 0.5);
		const gutter = (sheetGui.AbsoluteSize.X * 0.085) / (RAIL_TAB_SIZE.X.Offset + RAIL_INSET);
		railScale.Scale = portrait
			? math.min(1, sheetGui.AbsoluteSize.Y / 766)
			: math.min(1, open === "none" ? math.max(0.8, gutter) : gutter);
	}
	const resized = sheetGui.GetPropertyChangedSignal("AbsoluteSize").Connect(fitRail);
	rail.Destroying.Connect(() => resized.Disconnect());
	fitRail();

	for (let index = 0; index < RAIL_TABS.size(); index++) {
		const tab = RAIL_TABS[index];
		const button = buildChunkyButton({
			name: `${tab.title}Tab`,
			size: RAIL_TAB_SIZE,
			title: tab.title,
			color: tab.color,
			shadowColor: tab.shadow,
			layoutOrder: index + 1,
			zIndex: RAIL_Z_INDEX,
			onActivated: () => toggle(tab.id),
			parent: rail,
		});
		railButtons.set(tab.id, button);
	}

	// A lobby spectator can use the shop. Mandatory HUD surfaces take
	// priority even before the deployment attribute reaches this client.
	function refreshShopVisibility(): void {
		const visible =
			localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true &&
			playerGui.GetAttribute(HUD_MODAL_ATTRIBUTE) !== true &&
			playerGui.GetAttribute(LOCKER_OPEN_ATTRIBUTE) !== true;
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
	const hudChanged = playerGui.GetAttributeChangedSignal(HUD_MODAL_ATTRIBUTE).Connect(refreshShopVisibility);
	const lockerChanged = playerGui.GetAttributeChangedSignal(LOCKER_OPEN_ATTRIBUTE).Connect(refreshShopVisibility);
	const back = input.InputBegan.Connect((key) => {
		if (open !== "none" && key.KeyCode === Enum.KeyCode.ButtonB) setOpen("none");
	});
	refreshShopVisibility();
	sheetGui.Destroying.Connect(() => {
		kitchenChanged.Disconnect();
		hudChanged.Disconnect();
		lockerChanged.Disconnect();
		back.Disconnect();
		renderConnection?.Disconnect();
		playerGui.SetAttribute(SHEET_OPEN_ATTRIBUTE, undefined);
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
