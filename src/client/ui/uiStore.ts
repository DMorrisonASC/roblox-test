import Fusion from "@rbxts/fusion-3.0";
import { onSlapTriggered, setSteadyUiInput, triggerSlap as invokeGameplaySlap, triggerUsePower as invokeGameplayUsePower } from "client/dontSpillIt/gameplayInput";
import { getWinnersSnapshot } from "client/ui/dataProvider";
import { createSettingsController, SettingsController } from "client/ui/settingsController";
import type {
	ConfirmDialogRequest,
	FusionRecipePreview,
	InventoryCategory,
	InventoryItem,
	PlayerProfileSnapshot,
	Rarity,
	ShopCategory,
	ShopItem,
	ToastKind,
	ToastMessage,
	UiModalId,
	UiScreenId,
	WinnerEntry,
} from "client/ui/types";
import {
	COINS_ATTRIBUTE,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	EQUIP_COSMETIC_REMOTE_NAME,
	EQUIP_SKILL_REMOTE_NAME,
	EQUIPPED_SKILL_ATTRIBUTE,
	HELD_POWER_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	LAST_SPILL_AMOUNT_ATTRIBUTE,
	LAST_SPILL_SEQ_ATTRIBUTE,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	POWER_READY_AT_ATTRIBUTE,
	QUALIFIED_ATTRIBUTE,
	REQUEST_PLAY_ENTRY_REMOTE_NAME,
	ROUND_PHASE_ATTRIBUTE,
	ROUND_PHASE_ENDS_AT_ATTRIBUTE,
	ROUND_PHASE_PAUSED_ATTRIBUTE,
	ROUND_PHASE_REMAINING_ATTRIBUTE,
	ROUND_WINNERS_JSON_ATTRIBUTE,
	SET_SOUP_HAND_REMOTE_NAME,
	SET_TOURNAMENT_QUEUED_REMOTE_NAME,
	SHIELD_ACTIVE_ATTRIBUTE,
	SOUP_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	SOUP_UPDATE_REMOTE_NAME,
	STEADY_MODE_ATTRIBUTE,
	SUPER_SPEED_ACTIVE_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	UI_REMOTES_FOLDER_NAME,
} from "shared/constants";
import { getReplicatedRoundPhaseSnapshot, isPlayEntryResult, RoundPhase } from "shared/roundPhase";

const guiService = game.GetService("GuiService");
const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const userInputService = game.GetService("UserInputService");

const TOAST_LIFETIME_SECONDS = 3.6;
const MAX_VISIBLE_TOASTS = 3;
const REMOTE_WAIT_TIMEOUT_SECONDS = 10;

export type RarityFilter = "All" | Rarity;

export interface UiStore {
	readonly activeScreen: Fusion.Value<UiScreenId>;
	readonly activeModal: Fusion.Value<UiModalId>;
	readonly confirmDialog: Fusion.Value<ConfirmDialogRequest | undefined>;
	readonly toasts: Fusion.Value<ReadonlyArray<ToastMessage>>;
	readonly previewMode: Fusion.Value<boolean>;

	// Live replicated game state
	readonly roundPhase: Fusion.Value<RoundPhase>;
	readonly roundPaused: Fusion.Value<boolean>;
	readonly countdownText: Fusion.Value<string>;
	readonly playerCount: Fusion.Value<number>;
	readonly maxPlayers: Fusion.Value<number>;
	readonly tournamentQueued: Fusion.Value<boolean>;
	readonly inKitchen: Fusion.Value<boolean>;
	readonly playEntryPending: Fusion.Value<boolean>;
	readonly playEntryStatusText: Fusion.Value<string | undefined>;
	readonly winners: Fusion.Value<ReadonlyArray<WinnerEntry>>;

	// Live soup & carry state (server-authoritative via SoupUpdate + Player attributes)
	readonly soupPercent: Fusion.Value<number>;
	readonly soupEliminated: Fusion.Value<boolean>;
	readonly soupQualified: Fusion.Value<boolean>;
	readonly soupHand: Fusion.Value<"Left" | "Right">;
	readonly steadyActive: Fusion.Value<boolean>;
	readonly lastSpillDelta: Fusion.Value<number>;
	readonly lastSpillSeq: Fusion.Value<number>;

	// Live skills, powers, currency & profile state
	readonly coins: Fusion.Value<number | undefined>;
	readonly equippedSkillId: Fusion.Value<string>;
	readonly heldPowerId: Fusion.Value<string>;
	readonly powerReadyAt: Fusion.Value<number>;
	readonly shieldActive: Fusion.Value<boolean>;
	readonly superSpeedActive: Fusion.Value<boolean>;
	readonly slapCooldownEndsAt: Fusion.Value<number>;
	readonly serverNowOffset: Fusion.Value<number>;
	readonly playerProfile: Fusion.Value<PlayerProfileSnapshot | undefined>;

	// Modal UI selection state
	readonly shopCategory: Fusion.Value<ShopCategory>;
	readonly inventoryCategory: Fusion.Value<InventoryCategory>;
	readonly inventoryFilter: Fusion.Value<RarityFilter>;
	readonly selectedInventoryId: Fusion.Value<string | undefined>;
	readonly previewEquippedId: Fusion.Value<string | undefined>;
	readonly fusionSlot1Id: Fusion.Value<string | undefined>;
	readonly fusionSlot2Id: Fusion.Value<string | undefined>;

	// Settings
	readonly settings: SettingsController;

	// Commands
	readonly openScreen: (screen: UiScreenId) => void;
	readonly openModal: (modal: UiModalId) => void;
	readonly closeModal: () => void;
	readonly toggleMainMenu: () => void;
	readonly requestPlayEntry: () => void;
	readonly togglePreviewMode: () => boolean;
	readonly pushToast: (kind: ToastKind, title: string, subtitle: string) => void;
	readonly dismissToast: (id: number) => void;
	readonly openConfirm: (request: ConfirmDialogRequest) => void;
	readonly closeConfirm: () => void;
	readonly setTournamentQueued: (queued: boolean) => void;
	readonly selectSoupHand: (hand: "Left" | "Right") => void;
	readonly triggerSlap: () => void;
	readonly setSteady: (active: boolean) => void;
	readonly triggerUsePower: () => void;
	readonly handleShopPurchaseClick: (item: ShopItem) => void;
	readonly handleEquipInventoryClick: (item: InventoryItem) => void;
	readonly handleFuseClick: (recipe: FusionRecipePreview | undefined) => void;
	readonly notifyBackendUnavailable: (featureName: string) => void;
	readonly cycleQaScreen: () => string;
}

function formatClockSeconds(seconds: number): string {
	const clamped = math.max(0, math.ceil(seconds));
	const mins = math.floor(clamped / 60);
	const secs = clamped % 60;
	return string.format("%02d:%02d", mins, secs);
}

// Single reactive owner for all client UI state: active screen/modal routing,
// live replicated RoundService/Players/Queue subscriptions, Admin QA Preview
// mode, toast notifications, and confirmation overlays. Keeping all transitions
// here prevents screens from reaching into each other's internals or leaving
// competing phase/visibility flags out of sync.
export function createUiStore(scope: Fusion.Scope<typeof Fusion>): UiStore {
	const localPlayer = players.LocalPlayer;
	const settings = createSettingsController(scope);

	const initialInKitchen = localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;

	// Players enter directly into the 3D multiplayer lobby (LobbyHud) rather
	// than an opaque full-screen menu; the Main Menu opens on demand as an
	// overlay via the Lobby HUD MENU button.
	const activeScreen = Fusion.Value<UiScreenId>(scope, initialInKitchen ? "GameplayHud" : "LobbyHud");
	const activeModal = Fusion.Value<UiModalId>(scope, "None");
	const confirmDialog = Fusion.Value<ConfirmDialogRequest | undefined>(scope, undefined);
	const toasts = Fusion.Value<ReadonlyArray<ToastMessage>>(scope, []);
	const previewMode = Fusion.Value(scope, false);

	const roundPhase = Fusion.Value<RoundPhase>(scope, "Lobby");
	const roundPaused = Fusion.Value(scope, false);
	const countdownText = Fusion.Value(scope, "00:00");
	const playerCount = Fusion.Value(scope, players.GetPlayers().size());
	const maxPlayers = Fusion.Value(scope, players.MaxPlayers);
	const tournamentQueued = Fusion.Value(scope, localPlayer.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true);
	const inKitchen = Fusion.Value(scope, initialInKitchen);
	const playEntryPending = Fusion.Value(scope, false);
	const playEntryStatusText = Fusion.Value<string | undefined>(scope, undefined);
	const winners = Fusion.Value<ReadonlyArray<WinnerEntry>>(scope, getWinnersSnapshot(false));

	const initialSoupAttr = localPlayer.GetAttribute(SOUP_ATTRIBUTE);
	const initialHandAttr = localPlayer.GetAttribute(SOUP_HAND_ATTRIBUTE);
	const initialSpillAmtAttr = localPlayer.GetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE);
	const initialSpillSeqAttr = localPlayer.GetAttribute(LAST_SPILL_SEQ_ATTRIBUTE);
	const soupPercent = Fusion.Value<number>(scope, typeIs(initialSoupAttr, "number") ? initialSoupAttr : 100);
	const soupEliminated = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(ELIMINATED_ATTRIBUTE) === true);
	const soupQualified = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(QUALIFIED_ATTRIBUTE) === true);
	const soupHand = Fusion.Value<"Left" | "Right">(scope, initialHandAttr === "Left" ? "Left" : "Right");
	const steadyActive = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(STEADY_MODE_ATTRIBUTE) === true);
	const lastSpillDelta = Fusion.Value<number>(scope, typeIs(initialSpillAmtAttr, "number") ? initialSpillAmtAttr : 0);
	const lastSpillSeq = Fusion.Value<number>(scope, typeIs(initialSpillSeqAttr, "number") ? initialSpillSeqAttr : 0);

	const initialCoinsAttr = localPlayer.GetAttribute(COINS_ATTRIBUTE);
	const initialEquippedSkillAttr = localPlayer.GetAttribute(EQUIPPED_SKILL_ATTRIBUTE);
	const initialHeldPowerAttr = localPlayer.GetAttribute(HELD_POWER_ATTRIBUTE);
	const initialPowerReadyAttr = localPlayer.GetAttribute(POWER_READY_AT_ATTRIBUTE);
	const coins = Fusion.Value<number | undefined>(scope, typeIs(initialCoinsAttr, "number") ? initialCoinsAttr : undefined);
	const equippedSkillId = Fusion.Value<string>(scope, typeIs(initialEquippedSkillAttr, "string") ? initialEquippedSkillAttr : "");
	const heldPowerId = Fusion.Value<string>(scope, typeIs(initialHeldPowerAttr, "string") ? initialHeldPowerAttr : "");
	const powerReadyAt = Fusion.Value<number>(scope, typeIs(initialPowerReadyAttr, "number") ? initialPowerReadyAttr : 0);
	const shieldActive = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(SHIELD_ACTIVE_ATTRIBUTE) === true);
	const superSpeedActive = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(SUPER_SPEED_ACTIVE_ATTRIBUTE) === true);
	const slapCooldownEndsAt = Fusion.Value<number>(scope, 0);
	const serverNowOffset = Fusion.Value<number>(scope, game.GetService("Workspace").GetServerTimeNow());
	const playerProfile = Fusion.Value<PlayerProfileSnapshot | undefined>(scope, undefined);

	const shopCategory = Fusion.Value<ShopCategory>(scope, "Chests");
	const inventoryCategory = Fusion.Value<InventoryCategory>(scope, "Skills");
	const inventoryFilter = Fusion.Value<RarityFilter>(scope, "All");
	const selectedInventoryId = Fusion.Value<string | undefined>(scope, "skill_shield");
	const previewEquippedId = Fusion.Value<string | undefined>(scope, undefined);
	const fusionSlot1Id = Fusion.Value<string | undefined>(scope, "inv_lightning");
	const fusionSlot2Id = Fusion.Value<string | undefined>(scope, "inv_fire");

	let nextToastId = 0;
	let setQueuedRemote: RemoteEvent | undefined;
	let requestPlayEntryRemote: RemoteFunction | undefined;
	let setSoupHandRemote: RemoteEvent | undefined;
	let equipSkillRemote: RemoteEvent | undefined;
	let equipCosmeticRemote: RemoteEvent | undefined;
	let qaIndex = 0;

	const restorePlayerControls = (): void => {
		// Clear gamepad/keyboard UI focus so closing an overlay immediately
		// returns character movement and camera controls to the player.
		guiService.SelectedObject = undefined;
	};

	task.spawn(() => {
		const folder = replicatedStorage.WaitForChild(UI_REMOTES_FOLDER_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		const queuedRemote = folder?.WaitForChild(SET_TOURNAMENT_QUEUED_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (queuedRemote !== undefined && queuedRemote.IsA("RemoteEvent")) {
			setQueuedRemote = queuedRemote;
		}
		const playRemote = folder?.WaitForChild(REQUEST_PLAY_ENTRY_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (playRemote !== undefined && playRemote.IsA("RemoteFunction")) {
			requestPlayEntryRemote = playRemote;
		}
	});

	task.spawn(() => {
		const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		const dsiRemotes = dsiFolder?.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		const handRemote = dsiRemotes?.WaitForChild(SET_SOUP_HAND_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (handRemote !== undefined && handRemote.IsA("RemoteEvent")) {
			setSoupHandRemote = handRemote;
		}
		const skillRemote = dsiRemotes?.WaitForChild(EQUIP_SKILL_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (skillRemote !== undefined && skillRemote.IsA("RemoteEvent")) {
			equipSkillRemote = skillRemote;
		}
		const cosmeticRemote = dsiRemotes?.WaitForChild(EQUIP_COSMETIC_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (cosmeticRemote !== undefined && cosmeticRemote.IsA("RemoteEvent")) {
			equipCosmeticRemote = cosmeticRemote;
		}
		const profileRemote = dsiRemotes?.WaitForChild(PLAYER_PROFILE_UPDATE_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (profileRemote !== undefined && profileRemote.IsA("RemoteEvent")) {
			const profConn = profileRemote.OnClientEvent.Connect((payload?: unknown) => {
				if (typeIs(payload, "table")) {
					playerProfile.set(payload as PlayerProfileSnapshot);
				}
			});
			scope.push(profConn);
		}
		const soupRemote = dsiRemotes?.WaitForChild(SOUP_UPDATE_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (soupRemote !== undefined && soupRemote.IsA("RemoteEvent")) {
			const conn = soupRemote.OnClientEvent.Connect(
				(pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean) => {
					if (typeIs(pct, "number")) {
						soupPercent.set(math.clamp(pct, 0, 100));
					}
					if (typeIs(eliminated, "boolean")) {
						soupEliminated.set(eliminated);
					}
					if (typeIs(qualified, "boolean")) {
						soupQualified.set(qualified);
					}
					if (typeIs(spillDelta, "number") && spillDelta > 0) {
						lastSpillDelta.set(spillDelta);
						lastSpillSeq.set(Fusion.peek(lastSpillSeq) + 1);
					}
					if (qualified === true) {
						pushToast("Success", "Qualified!", "You brought your soup to the finish!");
					} else if (eliminated === true) {
						pushToast("Warning", "Spilled Out!", "Your bowl reached 0% soup!");
					}
				},
			);
			scope.push(conn);
		}
	});

	const dismissToast = (id: number): void => {
		const current = Fusion.peek(toasts);
		const remaining = current.filter((item) => item.id !== id);
		if (remaining.size() !== current.size()) {
			toasts.set(remaining);
		}
	};

	const pushToast = (kind: ToastKind, title: string, subtitle: string): void => {
		const id = ++nextToastId;
		const nextList = [...Fusion.peek(toasts), { id, kind, title, subtitle }];
		while (nextList.size() > MAX_VISIBLE_TOASTS) {
			nextList.remove(0);
		}
		toasts.set(nextList);

		task.delay(TOAST_LIFETIME_SECONDS, () => {
			dismissToast(id);
		});
	};

	const refreshWinners = (): void => {
		winners.set(getWinnersSnapshot(Fusion.peek(previewMode)));
	};

	let lastReportedPhase: RoundPhase | undefined;
	const syncRoundSnapshot = (): void => {
		const snapshot = getReplicatedRoundPhaseSnapshot();
		if (snapshot === undefined) {
			return;
		}
		const prevPhase = lastReportedPhase;
		lastReportedPhase = snapshot.phase;

		roundPhase.set(snapshot.phase);
		roundPaused.set(snapshot.paused);

		const formatted = formatClockSeconds(snapshot.timeRemaining);
		if (Fusion.peek(countdownText) !== formatted) {
			countdownText.set(formatted);
		}

		if (prevPhase !== undefined && prevPhase !== snapshot.phase) {
			if (snapshot.phase === "Playing") {
				// Only racers actually deployed into the kitchen switch to
				// GameplayHud; players exploring the 3D lobby keep LobbyHud.
				if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
					pushToast("Info", "Round Started!", "Keep your bowl steady and reach the finish!");
					activeModal.set("None");
					confirmDialog.set(undefined);
					restorePlayerControls();
					activeScreen.set("GameplayHud");
				}
			} else if (snapshot.phase === "PostGame") {
				refreshWinners();
				if (
					Fusion.peek(activeScreen) === "GameplayHud" ||
					localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true
				) {
					pushToast("Info", "Round Complete!", "Checking winners on the podium.");
					activeModal.set("None");
					confirmDialog.set(undefined);
					restorePlayerControls();
					activeScreen.set("WinnersPodium");
				}
			} else {
				if (Fusion.peek(activeScreen) === "GameplayHud" || Fusion.peek(activeScreen) === "WinnersPodium") {
					pushToast("Info", "Intermission", "Back in the lobby — open MENU or step onto PLAY anytime!");
					activeScreen.set("LobbyHud");
				}
			}
		}
	};

	// Subscribe to replicated round-state attributes + 200ms timer refresh loop
	// (only writes countdownText when the MM:SS string actually changes).
	const attrConnections = [
		replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_ATTRIBUTE).Connect(syncRoundSnapshot),
		replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_ENDS_AT_ATTRIBUTE).Connect(syncRoundSnapshot),
		replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_PAUSED_ATTRIBUTE).Connect(syncRoundSnapshot),
		replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_REMAINING_ATTRIBUTE).Connect(syncRoundSnapshot),
		replicatedStorage.GetAttributeChangedSignal(ROUND_WINNERS_JSON_ATTRIBUTE).Connect(refreshWinners),
		localPlayer.GetAttributeChangedSignal(TOURNAMENT_QUEUED_ATTRIBUTE).Connect(() => {
			const queued = localPlayer.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
			tournamentQueued.set(queued);
		}),
		localPlayer.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(() => {
			const nowInKitchen = localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
			inKitchen.set(nowInKitchen);
			if (nowInKitchen) {
				activeModal.set("None");
				confirmDialog.set(undefined);
				restorePlayerControls();
				activeScreen.set("GameplayHud");
			} else if (Fusion.peek(roundPhase) !== "PostGame" && Fusion.peek(activeScreen) === "GameplayHud") {
				activeScreen.set("LobbyHud");
			}
		}),
		localPlayer.GetAttributeChangedSignal(SOUP_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(SOUP_ATTRIBUTE);
			if (typeIs(val, "number")) {
				soupPercent.set(math.clamp(val, 0, 100));
			}
		}),
		localPlayer.GetAttributeChangedSignal(ELIMINATED_ATTRIBUTE).Connect(() => {
			soupEliminated.set(localPlayer.GetAttribute(ELIMINATED_ATTRIBUTE) === true);
		}),
		localPlayer.GetAttributeChangedSignal(QUALIFIED_ATTRIBUTE).Connect(() => {
			soupQualified.set(localPlayer.GetAttribute(QUALIFIED_ATTRIBUTE) === true);
		}),
		localPlayer.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(() => {
			const h = localPlayer.GetAttribute(SOUP_HAND_ATTRIBUTE);
			soupHand.set(h === "Left" ? "Left" : "Right");
		}),
		localPlayer.GetAttributeChangedSignal(STEADY_MODE_ATTRIBUTE).Connect(() => {
			steadyActive.set(localPlayer.GetAttribute(STEADY_MODE_ATTRIBUTE) === true);
		}),
		localPlayer.GetAttributeChangedSignal(LAST_SPILL_SEQ_ATTRIBUTE).Connect(() => {
			const seq = localPlayer.GetAttribute(LAST_SPILL_SEQ_ATTRIBUTE);
			const amt = localPlayer.GetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE);
			if (typeIs(amt, "number")) {
				lastSpillDelta.set(amt);
			}
			if (typeIs(seq, "number")) {
				lastSpillSeq.set(seq);
			}
		}),
		localPlayer.GetAttributeChangedSignal(COINS_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(COINS_ATTRIBUTE);
			coins.set(typeIs(val, "number") ? val : undefined);
		}),
		localPlayer.GetAttributeChangedSignal(EQUIPPED_SKILL_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(EQUIPPED_SKILL_ATTRIBUTE);
			equippedSkillId.set(typeIs(val, "string") ? val : "");
		}),
		localPlayer.GetAttributeChangedSignal(HELD_POWER_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(HELD_POWER_ATTRIBUTE);
			heldPowerId.set(typeIs(val, "string") ? val : "");
		}),
		localPlayer.GetAttributeChangedSignal(POWER_READY_AT_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(POWER_READY_AT_ATTRIBUTE);
			powerReadyAt.set(typeIs(val, "number") ? val : 0);
		}),
		localPlayer.GetAttributeChangedSignal(SHIELD_ACTIVE_ATTRIBUTE).Connect(() => {
			shieldActive.set(localPlayer.GetAttribute(SHIELD_ACTIVE_ATTRIBUTE) === true);
		}),
		localPlayer.GetAttributeChangedSignal(SUPER_SPEED_ACTIVE_ATTRIBUTE).Connect(() => {
			superSpeedActive.set(localPlayer.GetAttribute(SUPER_SPEED_ACTIVE_ATTRIBUTE) === true);
		}),
		players.PlayerAdded.Connect(() => playerCount.set(players.GetPlayers().size())),
		players.PlayerRemoving.Connect(() => {
			// Defer one heartbeat so Removing player is excluded from GetPlayers().
			task.defer(() => playerCount.set(players.GetPlayers().size()));
		}),
	];

	for (const conn of attrConnections) {
		scope.push(conn);
	}

	let alive = true;
	const ws = game.GetService("Workspace");
	const timerThread = task.spawn(() => {
		while (alive) {
			syncRoundSnapshot();
			serverNowOffset.set(ws.GetServerTimeNow());
			task.wait(0.2);
		}
	});
	scope.push(() => {
		alive = false;
		task.cancel(timerThread);
	});
	scope.push(
		onSlapTriggered((cooldownSeconds) => {
			slapCooldownEndsAt.set(os.clock() + cooldownSeconds);
		}),
	);

	// Support Escape / Gamepad B to close confirmation popup or active modal cleanly.
	const backConn = userInputService.InputBegan.Connect((input, processed) => {
		if (processed) {
			return;
		}
		if (input.KeyCode === Enum.KeyCode.Escape || input.KeyCode === Enum.KeyCode.ButtonB) {
			if (Fusion.peek(confirmDialog) !== undefined) {
				confirmDialog.set(undefined);
				return;
			}
			if (Fusion.peek(activeModal) !== "None") {
				activeModal.set("None");
				restorePlayerControls();
			}
		}
	});
	scope.push(backConn);

	syncRoundSnapshot();

	const openScreen = (screen: UiScreenId): void => {
		settings.playUiClick();
		activeModal.set("None");
		confirmDialog.set(undefined);
		restorePlayerControls();
		activeScreen.set(screen);
	};

	const openModal = (modal: UiModalId): void => {
		settings.playUiClick();
		confirmDialog.set(undefined);
		if (modal === "MainMenu") {
			playEntryStatusText.set(undefined);
		}
		activeModal.set(modal);
		if (modal === "None") {
			restorePlayerControls();
		}
	};

	const closeModal = (): void => {
		settings.playUiClick();
		activeModal.set("None");
		restorePlayerControls();
	};

	const toggleMainMenu = (): void => {
		if (Fusion.peek(activeModal) === "MainMenu") {
			closeModal();
		} else {
			openModal("MainMenu");
		}
	};

	const requestPlayEntry = (): void => {
		if (Fusion.peek(playEntryPending)) {
			return;
		}
		settings.playUiClick();
		playEntryPending.set(true);
		playEntryStatusText.set("Loading Giant Kitchen and preparing your spawn...");
		pushToast("Info", "Entering Game...", "Preparing Giant Kitchen and teleporting your character.");

		task.spawn(() => {
			let remote = requestPlayEntryRemote;
			if (remote === undefined) {
				const folder = replicatedStorage.WaitForChild(UI_REMOTES_FOLDER_NAME, 3);
				const found = folder?.WaitForChild(REQUEST_PLAY_ENTRY_REMOTE_NAME, 3);
				if (found !== undefined && found.IsA("RemoteFunction")) {
					remote = found;
					requestPlayEntryRemote = found;
				}
			}

			if (remote === undefined) {
				playEntryPending.set(false);
				const msg = "Game entry service is not ready yet. Please try again.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Teleport Failed", msg);
				return;
			}

			const [invokeOk, rawResult] = pcall(() => remote.InvokeServer());
			playEntryPending.set(false);

			if (!invokeOk) {
				const msg = "Could not reach the server to enter the game. Please try again.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Teleport Failed", msg);
				return;
			}

			if (!isPlayEntryResult(rawResult)) {
				const msg = "Received an invalid game-entry response from the server.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Teleport Failed", msg);
				return;
			}

			if (rawResult.status === "teleported" || rawResult.status === "already_in_game") {
				playEntryStatusText.set(undefined);
				activeModal.set("None");
				confirmDialog.set(undefined);
				restorePlayerControls();
				activeScreen.set("GameplayHud");
				pushToast(
					"Success",
					rawResult.status === "already_in_game" ? "Already In Round" : "Entering Game!",
					rawResult.message,
				);
				return;
			}

			if (rawResult.status === "queued") {
				playEntryStatusText.set(undefined);
				activeModal.set("None");
				confirmDialog.set(undefined);
				restorePlayerControls();
				pushToast("Info", "Queued for Round!", rawResult.message);
				return;
			}

			if (rawResult.status === "duplicate") {
				playEntryStatusText.set(rawResult.message);
				pushToast("Info", "Already Processing", rawResult.message);
				return;
			}

			playEntryStatusText.set(rawResult.message);
			pushToast("Warning", "Teleport Failed", rawResult.message);
		});
	};

	const openConfirm = (request: ConfirmDialogRequest): void => {
		settings.playUiClick();
		confirmDialog.set(request);
	};

	const closeConfirm = (): void => {
		settings.playUiClick();
		confirmDialog.set(undefined);
	};

	const setTournamentQueued = (queued: boolean): void => {
		settings.playUiClick();
		if (setQueuedRemote !== undefined) {
			setQueuedRemote.FireServer(queued);
			if (queued) {
				pushToast("Success", "Queued for Round!", "You will spawn on the kitchen course next round.");
			} else {
				pushToast("Info", "Left Queue", "You are resting in the lobby.");
			}
		} else {
			pushToast("Warning", "Queue Unavailable", "Server queue remote is not ready yet.");
		}
	};

	const selectSoupHand = (hand: "Left" | "Right"): void => {
		settings.playUiClick();
		if (setSoupHandRemote !== undefined) {
			setSoupHandRemote.FireServer(hand);
		}
	};

	const triggerSlap = (): void => {
		invokeGameplaySlap();
	};

	const setSteady = (active: boolean): void => {
		setSteadyUiInput(active);
	};

	const triggerUsePower = (): void => {
		invokeGameplayUsePower();
	};

	const notifyBackendUnavailable = (featureName: string): void => {
		settings.playUiClick();
		pushToast("Warning", `${featureName} Unavailable`, "Server progression backend is not implemented yet.");
	};

	const handleShopPurchaseClick = (item: ShopItem): void => {
		openConfirm({
			title: `Buy ${item.name}?`,
			message: `Spend ${item.price} ${item.currency} to unlock ${item.name}?`,
			confirmLabel: "Confirm",
			cancelLabel: "Cancel",
			onConfirm: () => {
				if (Fusion.peek(previewMode)) {
					pushToast(
						"Warning",
						"Preview Mode Only",
						"Purchases require a server shop backend (not implemented yet).",
					);
				} else {
					notifyBackendUnavailable("Shop Purchase");
				}
			},
		});
	};

	const handleEquipInventoryClick = (item: InventoryItem): void => {
		settings.playUiClick();
		if (item.powerId !== undefined) {
			if (equipSkillRemote === undefined) {
				pushToast("Warning", "Skills Unavailable", "Server skill equip remote is not ready yet.");
				return;
			}
			const alreadyEquipped = Fusion.peek(equippedSkillId) === item.powerId;
			equipSkillRemote.FireServer(alreadyEquipped ? "" : item.powerId);
			pushToast(
				alreadyEquipped ? "Info" : "Success",
				alreadyEquipped ? `Unequipped ${item.name}` : `Equipped ${item.name}!`,
				alreadyEquipped
					? "Your race skill slot will roll randomly."
					: "This skill will be granted when you enter a race!",
			);
			return;
		}
		if (item.cosmeticCategory !== undefined) {
			if (equipCosmeticRemote === undefined) {
				pushToast("Warning", "Cosmetics Unavailable", "Server cosmetic equip remote is not ready yet.");
				return;
			}
			equipCosmeticRemote.FireServer(item.cosmeticCategory, item.id);
			pushToast("Success", `Equipped ${item.name}!`, `${item.cosmeticCategory} cosmetic updated.`);
			return;
		}
		if (Fusion.peek(previewMode)) {
			const alreadyEquipped = Fusion.peek(previewEquippedId) === item.id;
			previewEquippedId.set(alreadyEquipped ? undefined : item.id);
			pushToast(
				alreadyEquipped ? "Info" : "Success",
				alreadyEquipped ? `Unequipped ${item.name}` : `Equipped ${item.name}!`,
				"Preview selection updated (server inventory backend not implemented yet).",
			);
			return;
		}
		notifyBackendUnavailable("Inventory Equip");
	};

	const handleFuseClick = (recipe: FusionRecipePreview | undefined): void => {
		if (recipe === undefined) {
			notifyBackendUnavailable("Fusion");
			return;
		}
		openConfirm({
			title: "Confirm Fusion?",
			message: `Fuse selected items into ${recipe.outputName} (${recipe.outputRarity})?`,
			confirmLabel: "Confirm",
			cancelLabel: "Cancel",
			onConfirm: () => {
				pushToast(
					"Warning",
					"Fusion Backend Unavailable",
					"Server fusion validation & inventory mutation are not implemented yet.",
				);
			},
		});
	};

	const togglePreviewMode = (): boolean => {
		const enabled = !Fusion.peek(previewMode);
		previewMode.set(enabled);
		refreshWinners();
		pushToast(
			"Info",
			enabled ? "QA Preview Mode ON" : "QA Preview Mode OFF",
			enabled ? "Showing Figma preview fixtures for visual QA." : "Showing live game state & empty backends.",
		);
		return enabled;
	};

	// Cycles through all 9 Figma screens + Confirmation Popup for Admin/Studio QA.
	const qaSteps: Array<{ label: string; run: () => void }> = [
		{
			label: "01 Main Lobby HUD",
			run: () => {
				confirmDialog.set(undefined);
				activeModal.set("None");
				activeScreen.set("LobbyHud");
			},
		},
		{
			label: "02 Main Menu",
			run: () => {
				confirmDialog.set(undefined);
				activeScreen.set("LobbyHud");
				activeModal.set("MainMenu");
			},
		},
		{
			label: "03 Shop",
			run: () => {
				confirmDialog.set(undefined);
				activeScreen.set("LobbyHud");
				activeModal.set("Shop");
			},
		},
		{
			label: "04 Inventory",
			run: () => {
				confirmDialog.set(undefined);
				activeScreen.set("LobbyHud");
				activeModal.set("Inventory");
			},
		},
		{
			label: "05 Fusion",
			run: () => {
				confirmDialog.set(undefined);
				activeScreen.set("LobbyHud");
				activeModal.set("Fusion");
			},
		},
		{
			label: "06 Gameplay HUD",
			run: () => {
				confirmDialog.set(undefined);
				activeModal.set("None");
				activeScreen.set("GameplayHud");
			},
		},
		{
			label: "07 Winners Podium",
			run: () => {
				confirmDialog.set(undefined);
				activeModal.set("None");
				activeScreen.set("WinnersPodium");
			},
		},
		{
			label: "08 Settings",
			run: () => {
				confirmDialog.set(undefined);
				activeScreen.set("LobbyHud");
				activeModal.set("Settings");
			},
		},
		{
			label: "09 Notifications & Popup",
			run: () => {
				activeScreen.set("LobbyHud");
				activeModal.set("None");
				toasts.set([
					{ id: ++nextToastId, kind: "Success", title: "Action Complete!", subtitle: "Sample success notification." },
					{ id: ++nextToastId, kind: "Info", title: "Round Update", subtitle: "Sample status notification." },
					{ id: ++nextToastId, kind: "Warning", title: "Action Unavailable", subtitle: "Sample warning notice." },
				]);
				confirmDialog.set({
					title: "Confirm Action?",
					message: "Are you sure you want to proceed with this action?",
					confirmLabel: "Confirm",
					cancelLabel: "Cancel",
					onConfirm: () => confirmDialog.set(undefined),
				});
			},
		},
	];

	const cycleQaScreen = (): string => {
		const step = qaSteps[qaIndex % qaSteps.size()];
		qaIndex += 1;
		step.run();
		return step.label;
	};

	return {
		activeScreen,
		activeModal,
		confirmDialog,
		toasts,
		previewMode,
		roundPhase,
		roundPaused,
		countdownText,
		playerCount,
		maxPlayers,
		tournamentQueued,
		inKitchen,
		playEntryPending,
		playEntryStatusText,
		winners,
		soupPercent,
		soupEliminated,
		soupQualified,
		soupHand,
		steadyActive,
		lastSpillDelta,
		lastSpillSeq,
		coins,
		equippedSkillId,
		heldPowerId,
		powerReadyAt,
		shieldActive,
		superSpeedActive,
		slapCooldownEndsAt,
		serverNowOffset,
		playerProfile,
		shopCategory,
		inventoryCategory,
		inventoryFilter,
		selectedInventoryId,
		previewEquippedId,
		fusionSlot1Id,
		fusionSlot2Id,
		settings,
		openScreen,
		openModal,
		closeModal,
		toggleMainMenu,
		requestPlayEntry,
		togglePreviewMode,
		pushToast,
		dismissToast,
		openConfirm,
		closeConfirm,
		setTournamentQueued,
		selectSoupHand,
		triggerSlap,
		setSteady,
		triggerUsePower,
		handleShopPurchaseClick,
		handleEquipInventoryClick,
		handleFuseClick,
		notifyBackendUnavailable,
		cycleQaScreen,
	};
}
