import Fusion from "@rbxts/fusion-3.0";
import { createUiLayers } from "client/ui/layers";
import { FusionModal } from "client/ui/screens/FusionModal";
import { GameplayHud } from "client/ui/screens/GameplayHud";
import { InventoryModal } from "client/ui/screens/InventoryModal";
import { MainLobbyHud } from "client/ui/screens/MainLobbyHud";
import { MainMenuScreen } from "client/ui/screens/MainMenuScreen";
import { MapVotingOverlay } from "client/ui/screens/MapVotingOverlay";
import { NotificationsOverlay } from "client/ui/screens/NotificationsOverlay";
import { QuestsModal } from "client/ui/screens/QuestsModal";
import { SettingsModal } from "client/ui/screens/SettingsModal";
import { ShopModal } from "client/ui/screens/ShopModal";
import { WinnersPodiumScreen } from "client/ui/screens/WinnersPodiumScreen";
import { createUiStore, type UiStore, type UiActions } from "client/ui/uiStore";

const players = game.GetService("Players");

let activeStore: UiStore | undefined;
export type { UiStore };

// A single scope owns the screens and their subscriptions for the life of
// PlayerGui. Respawn keeps these layers, so an input callback is never bound
// again just because the player's character changed.
export function startGameUi(actions: UiActions): UiStore {
	if (activeStore !== undefined) return activeStore;
	const playerGui = players.LocalPlayer.WaitForChild("PlayerGui") as PlayerGui;
	const layers = createUiLayers(playerGui);
	const scope = Fusion.scoped(Fusion);
	const store = createUiStore(scope, actions);
	activeStore = store;
	scope.push(
		Fusion.Observer(scope, store.activeModal).onBind(() =>
			layers.setModalOpen(Fusion.peek(store.activeModal) !== "None"),
		),
	);

	// HUD layer (Main Lobby HUD + Gameplay HUD)
	MainLobbyHud(scope, store, layers.hudGui).Parent = layers.hudGui;
	GameplayHud(scope, store, layers.hudGui).Parent = layers.hudGui;

	// Full-screen layer (Winners Podium)
	WinnersPodiumScreen(scope, store).Parent = layers.screenGui;

	// Overlay layer (Map Voting, Main Menu overlay, Shop, Inventory, Fusion, Settings modals + Toasts & Confirm Popup)
	MapVotingOverlay(scope, store).Parent = layers.overlayGui;
	MainMenuScreen(scope, store).Parent = layers.overlayGui;
	ShopModal(scope, store).Parent = layers.overlayGui;
	InventoryModal(scope, store).Parent = layers.overlayGui;
	FusionModal(scope, store).Parent = layers.overlayGui;
	QuestsModal(scope, store).Parent = layers.overlayGui;
	SettingsModal(scope, store).Parent = layers.overlayGui;
	NotificationsOverlay(scope, store).Parent = layers.overlayGui;

	// Clean up the Fusion reactive graph when the HUD ScreenGui is destroyed.
	layers.hudGui.Destroying.Connect(() => {
		activeStore = undefined;
		Fusion.doCleanup(scope);
		layers.overlayGui.Destroy();
		layers.screenGui.Destroy();
	});

	return store;
}
