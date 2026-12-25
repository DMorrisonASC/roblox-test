import Fusion from "@rbxts/fusion-3.0";
import { onSlapTriggered, setSteadyUiInput, triggerSlap as invokeGameplaySlap, triggerUsePower as invokeGameplayUsePower } from "client/dontSpillIt/gameplayInput";
import { getWinnersSnapshot } from "client/ui/dataProvider";
import { createSettingsController, SettingsController } from "client/ui/settingsController";
import type {
	ConfirmDialogRequest,
	FusionRecipePreview,
	InventoryCategory,
	InventoryItem,
	LeaderboardRowEntry,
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
	CAST_VOTE_REMOTE_NAME,
	CLAIM_DAILY_REWARD_REMOTE_NAME,
	COINS_ATTRIBUTE,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	EQUIP_COSMETIC_REMOTE_NAME,
	EQUIP_SKILL_REMOTE_NAME,
	EQUIPPED_SKILL_ATTRIBUTE,
	FUSE_ITEMS_REMOTE_NAME,
	GET_SHOP_INVENTORY_REMOTE_NAME,
	HELD_POWER_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	LAST_SPILL_AMOUNT_ATTRIBUTE,
	LAST_SPILL_SEQ_ATTRIBUTE,
	MAP_VOTE_STATE_JSON_ATTRIBUTE,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	PLAYER_VOTED_MAP_ATTRIBUTE,
	POWER_READY_AT_ATTRIBUTE,
	QUALIFIED_ATTRIBUTE,
	RAGDOLL_STATE_ATTRIBUTE,
	REQUEST_PLAY_ENTRY_REMOTE_NAME,
	RETURN_TO_LOBBY_REMOTE_NAME,
	ROUND_PHASE_ATTRIBUTE,
	ROUND_PHASE_ENDS_AT_ATTRIBUTE,
	ROUND_PHASE_PAUSED_ATTRIBUTE,
	ROUND_PHASE_REMAINING_ATTRIBUTE,
	ROUND_WINNERS_JSON_ATTRIBUTE,
	SELECTED_MAP_ID_ATTRIBUTE,
	SELECTED_MAP_TITLE_ATTRIBUTE,
	SET_SOUP_HAND_REMOTE_NAME,
	SET_TOURNAMENT_QUEUED_REMOTE_NAME,
	SHIELD_ACTIVE_ATTRIBUTE,
	SHOP_INVENTORY_UPDATED_REMOTE_NAME,
	SHOP_PURCHASE_REMOTE_NAME,
	SOUP_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	SOUP_UPDATE_REMOTE_NAME,
	STEADY_MODE_ATTRIBUTE,
	SUPER_SPEED_ACTIVE_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	UI_REMOTES_FOLDER_NAME,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { getReplicatedRoundPhaseSnapshot, isPlayEntryResult, parseMapVoteSnapshot, RoundPhase } from "shared/roundPhase";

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

	// Map voting state (server-authoritative via MapVoteUpdate & replicated attributes)
	readonly mapVotes: Fusion.Value<Readonly<Record<string, number>>>;
	readonly mapAvailability: Fusion.Value<Readonly<Record<string, boolean>>>;
	readonly selectedVoteMapId: Fusion.Value<string | undefined>;
	readonly winningMapId: Fusion.Value<string | undefined>;
	readonly winningMapTitle: Fusion.Value<string | undefined>;
	readonly voteTieBroken: Fusion.Value<boolean>;
	readonly qaMapVotingOpen: Fusion.Value<boolean>;

	// Live soup & carry state (server-authoritative via SoupUpdate + Player attributes)
	readonly soupPercent: Fusion.Value<number>;
	readonly soupEliminated: Fusion.Value<boolean>;
	readonly soupQualified: Fusion.Value<boolean>;
	readonly soupHand: Fusion.Value<"Left" | "Right">;
	readonly steadyActive: Fusion.Value<boolean>;
	readonly ragdollState: Fusion.Value<string>;
	readonly lastSpillDelta: Fusion.Value<number>;
	readonly lastSpillSeq: Fusion.Value<number>;
	readonly leaderboard: Fusion.Value<ReadonlyArray<LeaderboardRowEntry>>;

	// Live skills, powers, currency & profile state
	readonly coins: Fusion.Value<number | undefined>;
	readonly shopTokens: Fusion.Value<Readonly<Record<string, number>>>;
	readonly dailyClaimed: Fusion.Value<boolean>;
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
	readonly castMapVote: (mapId: string) => void;
	readonly returnToLobby: () => void;
	readonly selectSoupHand: (hand: "Left" | "Right") => void;
	readonly triggerSlap: () => void;
	readonly setSteady: (active: boolean) => void;
	readonly triggerUsePower: () => void;
	readonly handleShopPurchaseClick: (item: ShopItem) => void;
	readonly handleEquipInventoryClick: (item: InventoryItem) => void;
	readonly handleFuseClick: (recipe: FusionRecipePreview | undefined) => void;
	readonly claimDailyReward: () => void;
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

	const initialVotes: Record<string, number> = {};
	const initialAvailability: Record<string, boolean> = {};
	for (const opt of DontSpillItConfig.MAP_OPTIONS) {
		initialVotes[opt.Id] = 0;
		initialAvailability[opt.Id] = opt.Available;
	}
	const mapVotes = Fusion.Value<Readonly<Record<string, number>>>(scope, initialVotes);
	const mapAvailability = Fusion.Value<Readonly<Record<string, boolean>>>(scope, initialAvailability);
	const initialVotedAttr = localPlayer.GetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE);
	const selectedVoteMapId = Fusion.Value<string | undefined>(
		scope,
		typeIs(initialVotedAttr, "string") && initialVotedAttr !== "" ? initialVotedAttr : undefined,
	);
	const initialSelectedMapId = replicatedStorage.GetAttribute(SELECTED_MAP_ID_ATTRIBUTE);
	const initialSelectedMapTitle = replicatedStorage.GetAttribute(SELECTED_MAP_TITLE_ATTRIBUTE);
	const winningMapId = Fusion.Value<string | undefined>(
		scope,
		typeIs(initialSelectedMapId, "string") && initialSelectedMapId !== "" ? initialSelectedMapId : undefined,
	);
	const winningMapTitle = Fusion.Value<string | undefined>(
		scope,
		typeIs(initialSelectedMapTitle, "string") && initialSelectedMapTitle !== "" ? initialSelectedMapTitle : undefined,
	);
	const voteTieBroken = Fusion.Value<boolean>(scope, false);
	const qaMapVotingOpen = Fusion.Value<boolean>(scope, false);

	const initialSoupAttr = localPlayer.GetAttribute(SOUP_ATTRIBUTE);
	const initialHandAttr = localPlayer.GetAttribute(SOUP_HAND_ATTRIBUTE);
	const initialSpillAmtAttr = localPlayer.GetAttribute(LAST_SPILL_AMOUNT_ATTRIBUTE);
	const initialSpillSeqAttr = localPlayer.GetAttribute(LAST_SPILL_SEQ_ATTRIBUTE);
	const soupPercent = Fusion.Value<number>(scope, typeIs(initialSoupAttr, "number") ? initialSoupAttr : 100);
	const soupEliminated = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(ELIMINATED_ATTRIBUTE) === true);
	const soupQualified = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(QUALIFIED_ATTRIBUTE) === true);
	const soupHand = Fusion.Value<"Left" | "Right">(scope, initialHandAttr === "Left" ? "Left" : "Right");
	const steadyActive = Fusion.Value<boolean>(scope, localPlayer.GetAttribute(STEADY_MODE_ATTRIBUTE) === true);
	const initialRagdollAttr = localPlayer.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
	const ragdollState = Fusion.Value<string>(
		scope,
		typeIs(initialRagdollAttr, "string") ? initialRagdollAttr : "Disabled",
	);
	const lastSpillDelta = Fusion.Value<number>(scope, typeIs(initialSpillAmtAttr, "number") ? initialSpillAmtAttr : 0);
	const lastSpillSeq = Fusion.Value<number>(scope, typeIs(initialSpillSeqAttr, "number") ? initialSpillSeqAttr : 0);
	const leaderboard = Fusion.Value<ReadonlyArray<LeaderboardRowEntry>>(scope, []);

	const initialCoinsAttr = localPlayer.GetAttribute(COINS_ATTRIBUTE);
	const initialEquippedSkillAttr = localPlayer.GetAttribute(EQUIPPED_SKILL_ATTRIBUTE);
	const initialHeldPowerAttr = localPlayer.GetAttribute(HELD_POWER_ATTRIBUTE);
	const initialPowerReadyAttr = localPlayer.GetAttribute(POWER_READY_AT_ATTRIBUTE);
	const coins = Fusion.Value<number | undefined>(scope, typeIs(initialCoinsAttr, "number") ? initialCoinsAttr : undefined);
	const shopTokens = Fusion.Value<Readonly<Record<string, number>>>(scope, {});
	const dailyClaimed = Fusion.Value<boolean>(scope, false);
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
	let shopPurchaseRemote: RemoteFunction | undefined;
	let fuseItemsRemote: RemoteFunction | undefined;
	let claimDailyRewardRemote: RemoteFunction | undefined;
	let getShopInventoryRemote: RemoteFunction | undefined;
	let setSoupHandRemote: RemoteEvent | undefined;
	let equipSkillRemote: RemoteEvent | undefined;
	let equipCosmeticRemote: RemoteEvent | undefined;
	let castVoteRemote: RemoteEvent | undefined;
	let returnToLobbyRemote: RemoteEvent | undefined;
	let qaIndex = 0;

	const applyShopInventoryPayload = (raw: unknown): void => {
		if (!typeIs(raw, "table")) return;
		const tbl = raw as { tokens?: unknown; dailyClaimed?: unknown };
		if (typeIs(tbl.tokens, "table")) {
			shopTokens.set(tbl.tokens as Readonly<Record<string, number>>);
		}
		if (typeIs(tbl.dailyClaimed, "boolean")) {
			dailyClaimed.set(tbl.dailyClaimed);
		}
	};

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
		const purchaseRemote = folder?.WaitForChild(SHOP_PURCHASE_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (purchaseRemote !== undefined && purchaseRemote.IsA("RemoteFunction")) {
			shopPurchaseRemote = purchaseRemote;
		}
		const fuseRemote = folder?.WaitForChild(FUSE_ITEMS_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (fuseRemote !== undefined && fuseRemote.IsA("RemoteFunction")) {
			fuseItemsRemote = fuseRemote;
		}
		const dailyRemote = folder?.WaitForChild(CLAIM_DAILY_REWARD_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (dailyRemote !== undefined && dailyRemote.IsA("RemoteFunction")) {
			claimDailyRewardRemote = dailyRemote;
		}
		const invUpdated = folder?.WaitForChild(SHOP_INVENTORY_UPDATED_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (invUpdated !== undefined && invUpdated.IsA("RemoteEvent")) {
			const conn = invUpdated.OnClientEvent.Connect((payload?: unknown) => {
				applyShopInventoryPayload(payload);
			});
			scope.push(conn);
		}
		const getInvRemote = folder?.WaitForChild(GET_SHOP_INVENTORY_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (getInvRemote !== undefined && getInvRemote.IsA("RemoteFunction")) {
			getShopInventoryRemote = getInvRemote;
			const [ok, invPayload] = pcall(() => getInvRemote.InvokeServer());
			if (ok) {
				applyShopInventoryPayload(invPayload);
			}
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
		const voteRemote = dsiRemotes?.WaitForChild(CAST_VOTE_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (voteRemote !== undefined && voteRemote.IsA("RemoteEvent")) {
			castVoteRemote = voteRemote;
		}
		const lobbyRemote = dsiRemotes?.WaitForChild(RETURN_TO_LOBBY_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (lobbyRemote !== undefined && lobbyRemote.IsA("RemoteEvent")) {
			returnToLobbyRemote = lobbyRemote;
		}
		const voteUpdateRemote = dsiRemotes?.WaitForChild(MAP_VOTE_UPDATE_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (voteUpdateRemote !== undefined && voteUpdateRemote.IsA("RemoteEvent")) {
			const voteConn = voteUpdateRemote.OnClientEvent.Connect((countsRaw?: unknown) => {
				if (!typeIs(countsRaw, "table")) {
					return;
				}
				const nextCounts: Record<string, number> = {};
				for (const opt of DontSpillItConfig.MAP_OPTIONS) {
					const raw = (countsRaw as Record<string, unknown>)[opt.Id];
					nextCounts[opt.Id] = typeIs(raw, "number") ? math.max(0, math.floor(raw)) : 0;
				}
				mapVotes.set(nextCounts);
			});
			scope.push(voteConn);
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
		const notifRemote = dsiRemotes?.WaitForChild(NOTIFICATION_REMOTE_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
		if (notifRemote !== undefined && notifRemote.IsA("RemoteEvent")) {
			const notifConn = notifRemote.OnClientEvent.Connect((msg?: unknown, kind?: unknown) => {
				if (!typeIs(msg, "string") || msg === "") return;
				const toastKind: ToastKind =
					kind === "Eliminated" || kind === "Warning"
						? "Warning"
						: kind === "Checkpoint"
							? "Success"
							: "Info";
				const title =
					kind === "Checkpoint"
						? "Milestone!"
						: kind === "Eliminated"
							? "Spilled Out!"
							: kind === "Warning"
								? "Watch Out!"
								: "Notice";
				pushToast(toastKind, title, msg);
			});
			scope.push(notifConn);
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

	const syncMapVoteState = (): void => {
		const snapshot = parseMapVoteSnapshot(replicatedStorage.GetAttribute(MAP_VOTE_STATE_JSON_ATTRIBUTE));
		if (snapshot === undefined) {
			return;
		}
		const nextCounts: Record<string, number> = {};
		const nextAvailability: Record<string, boolean> = {};
		for (const opt of snapshot.options) {
			nextCounts[opt.id] = opt.votes;
			nextAvailability[opt.id] = opt.available;
		}
		mapVotes.set(nextCounts);
		mapAvailability.set(nextAvailability);
		winningMapId.set(snapshot.winningMapId);
		voteTieBroken.set(snapshot.tieBroken);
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
			if (snapshot.phase === "Voting") {
				selectedVoteMapId.set(undefined);
				winningMapId.set(undefined);
				winningMapTitle.set(undefined);
				voteTieBroken.set(false);
				if (Fusion.peek(activeScreen) === "GameplayHud" || Fusion.peek(activeScreen) === "WinnersPodium") {
					activeScreen.set("LobbyHud");
				}
				pushToast("Info", "Map Voting!", "Spin the 3D previews and vote for the next course!");
			} else if (snapshot.phase === "Playing") {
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
				selectedVoteMapId.set(undefined);
				winningMapId.set(undefined);
				winningMapTitle.set(undefined);
				voteTieBroken.set(false);
				if (Fusion.peek(activeScreen) === "GameplayHud" || Fusion.peek(activeScreen) === "WinnersPodium") {
					pushToast("Info", "Intermission", "Back in the lobby — join the queue anytime!");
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
		replicatedStorage.GetAttributeChangedSignal(MAP_VOTE_STATE_JSON_ATTRIBUTE).Connect(syncMapVoteState),
		replicatedStorage.GetAttributeChangedSignal(SELECTED_MAP_ID_ATTRIBUTE).Connect(() => {
			const val = replicatedStorage.GetAttribute(SELECTED_MAP_ID_ATTRIBUTE);
			winningMapId.set(typeIs(val, "string") && val !== "" ? val : undefined);
		}),
		replicatedStorage.GetAttributeChangedSignal(SELECTED_MAP_TITLE_ATTRIBUTE).Connect(() => {
			const val = replicatedStorage.GetAttribute(SELECTED_MAP_TITLE_ATTRIBUTE);
			winningMapTitle.set(typeIs(val, "string") && val !== "" ? val : undefined);
		}),
		localPlayer.GetAttributeChangedSignal(PLAYER_VOTED_MAP_ATTRIBUTE).Connect(() => {
			const val = localPlayer.GetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE);
			selectedVoteMapId.set(typeIs(val, "string") && val !== "" ? val : undefined);
		}),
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
		localPlayer.GetAttributeChangedSignal(RAGDOLL_STATE_ATTRIBUTE).Connect(() => {
			const raw = localPlayer.GetAttribute(RAGDOLL_STATE_ATTRIBUTE);
			ragdollState.set(typeIs(raw, "string") ? raw : "Disabled");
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

	const refreshLeaderboard = (): void => {
		const rows: LeaderboardRowEntry[] = [];
		for (const plr of players.GetPlayers()) {
			if (plr.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true) continue;
			const soupVal = plr.GetAttribute(SOUP_ATTRIBUTE);
			rows.push({
				userId: plr.UserId,
				name: plr.DisplayName,
				soup: typeIs(soupVal, "number") ? math.floor(soupVal + 0.5) : 100,
				qualified: plr.GetAttribute(QUALIFIED_ATTRIBUTE) === true,
				eliminated: plr.GetAttribute(ELIMINATED_ATTRIBUTE) === true,
			});
		}
		rows.sort((a, b) => {
			if (a.qualified !== b.qualified) return a.qualified;
			if (a.eliminated !== b.eliminated) return !a.eliminated;
			return a.soup > b.soup;
		});
		const top3: LeaderboardRowEntry[] = [];
		for (let i = 0; i < math.min(3, rows.size()); i++) {
			top3.push(rows[i]);
		}
		leaderboard.set(top3);
	};

	let alive = true;
	const ws = game.GetService("Workspace");
	const timerThread = task.spawn(() => {
		while (alive) {
			syncRoundSnapshot();
	syncMapVoteState();
			serverNowOffset.set(ws.GetServerTimeNow());
			if (Fusion.peek(activeScreen) === "GameplayHud") {
				refreshLeaderboard();
			}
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
	syncMapVoteState();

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
		playEntryStatusText.set("Joining the round queue...");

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
				const msg = "Queue service is not ready yet. Please try again.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Queue Unavailable", msg);
				return;
			}

			const [invokeOk, rawResult] = pcall(() => remote.InvokeServer());
			playEntryPending.set(false);

			if (!invokeOk) {
				const msg = "Could not reach the server to join the queue. Please try again.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Queue Failed", msg);
				return;
			}

			if (!isPlayEntryResult(rawResult)) {
				const msg = "Received an invalid queue response from the server.";
				playEntryStatusText.set(msg);
				pushToast("Warning", "Queue Failed", msg);
				return;
			}

			if (rawResult.status === "already_in_game" || rawResult.status === "teleported") {
				playEntryStatusText.set(undefined);
				activeModal.set("None");
				confirmDialog.set(undefined);
				restorePlayerControls();
				activeScreen.set("GameplayHud");
				pushToast("Info", "Already In Round", rawResult.message);
				return;
			}

			if (rawResult.status === "queued") {
				playEntryStatusText.set(undefined);
				activeModal.set("None");
				confirmDialog.set(undefined);
				restorePlayerControls();
				pushToast("Success", "Queued for Next Round!", rawResult.message);
				return;
			}

			if (rawResult.status === "duplicate") {
				playEntryStatusText.set(rawResult.message);
				pushToast("Info", "Already Processing", rawResult.message);
				return;
			}

			playEntryStatusText.set(rawResult.message);
			pushToast("Warning", "Queue Failed", rawResult.message);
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
				pushToast("Success", "Queued for Round!", "Wait in the lobby — map voting & round entry start soon.");
			} else {
				pushToast("Info", "Left Queue", "You are resting in the lobby.");
			}
		} else {
			pushToast("Warning", "Queue Unavailable", "Server queue remote is not ready yet.");
		}
	};

	const castMapVote = (mapId: string): void => {
		settings.playUiClick();
		if (Fusion.peek(qaMapVotingOpen) && Fusion.peek(roundPhase) !== "Voting") {
			selectedVoteMapId.set(mapId);
			return;
		}
		if (Fusion.peek(roundPhase) !== "Voting") {
			pushToast("Info", "Voting Closed", "Map voting is only active during the Voting phase.");
			return;
		}
		if (!Fusion.peek(tournamentQueued)) {
			pushToast("Info", "Join Queue First", "Click JOIN QUEUE to vote and enter the next round.");
			return;
		}
		if (castVoteRemote === undefined) {
			pushToast("Warning", "Voting Unavailable", "Server voting remote is not ready yet.");
			return;
		}
		selectedVoteMapId.set(mapId);
		castVoteRemote.FireServer(mapId);
	};

	const returnToLobby = (): void => {
		settings.playUiClick();
		returnToLobbyRemote?.FireServer();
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
		if (item.comingSoon === true || item.currency === "Robux") {
			pushToast(
				"Info",
				"Coming Soon",
				"Gamepasses are cosmetic-only and are not yet published to Roblox.",
			);
			return;
		}
		openConfirm({
			title: `Buy ${item.name}?`,
			message: `Spend ${item.price} ${item.currency} to unlock ${item.name}?`,
			confirmLabel: "Confirm",
			cancelLabel: "Cancel",
			onConfirm: () => {
				if (Fusion.peek(previewMode)) {
					pushToast("Info", "Preview Mode", "Switch off QA Preview to make live server purchases.");
					return;
				}
				const remote = shopPurchaseRemote;
				if (remote === undefined) {
					notifyBackendUnavailable("Shop Purchase");
					return;
				}
				task.spawn(() => {
					const [ok, rawRes] = pcall(() => remote.InvokeServer(item.id));
					if (!ok || !typeIs(rawRes, "table")) {
						pushToast("Warning", "Purchase Failed", "Could not reach shop service.");
						return;
					}
					const res = rawRes as { ok?: unknown; message?: unknown };
					const msg = typeIs(res.message, "string") ? res.message : "Purchase processed.";
					if (res.ok === true) {
						pushToast("Success", item.name, msg);
						if (getShopInventoryRemote !== undefined) {
							const [invOk, invPayload] = pcall(() => getShopInventoryRemote!.InvokeServer());
							if (invOk) applyShopInventoryPayload(invPayload);
						}
					} else {
						pushToast("Warning", "Cannot Purchase", msg);
					}
				});
			},
		});
	};

	const handleEquipInventoryClick = (item: InventoryItem): void => {
		settings.playUiClick();
		if (item.cosmeticCategory !== undefined) {
			if (item.quantity <= 0) {
				pushToast("Info", `${item.name} Locked`, item.description);
				return;
			}
			if (equipCosmeticRemote === undefined) {
				pushToast("Warning", "Cosmetics Unavailable", "Server cosmetic equip remote is not ready yet.");
				return;
			}
			equipCosmeticRemote.FireServer(item.cosmeticCategory, item.id);
			pushToast("Success", `Equipped ${item.name}!`, `${item.cosmeticCategory} cosmetic updated.`);
			return;
		}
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
		if (Fusion.peek(previewMode)) {
			const alreadyEquipped = Fusion.peek(previewEquippedId) === item.id;
			previewEquippedId.set(alreadyEquipped ? undefined : item.id);
			pushToast(
				alreadyEquipped ? "Info" : "Success",
				alreadyEquipped ? `Unequipped ${item.name}` : `Equipped ${item.name}!`,
				"Preview selection updated.",
			);
			return;
		}
		notifyBackendUnavailable("Inventory Equip");
	};

	const handleFuseClick = (recipe: FusionRecipePreview | undefined): void => {
		if (recipe === undefined) {
			pushToast("Warning", "Cannot Fuse", "Collect 2 matching Common, Rare, or Epic tokens to fuse.");
			return;
		}
		openConfirm({
			title: "Confirm Fusion?",
			message: `Fuse 2 tokens for a chance at ${recipe.outputName} (${recipe.outputRarity})?`,
			confirmLabel: "Confirm",
			cancelLabel: "Cancel",
			onConfirm: () => {
				if (Fusion.peek(previewMode)) {
					pushToast("Info", "Preview Mode", "Turn off QA Preview to fuse live tokens.");
					return;
				}
				const remote = fuseItemsRemote;
				if (remote === undefined) {
					notifyBackendUnavailable("Fusion");
					return;
				}
				task.spawn(() => {
					const [ok, rawRes] = pcall(() => remote.InvokeServer(recipe.input1Id, recipe.input2Id));
					if (!ok || !typeIs(rawRes, "table")) {
						pushToast("Warning", "Fusion Failed", "Could not reach fusion service.");
						return;
					}
					const res = rawRes as { ok?: unknown; succeeded?: unknown; message?: unknown };
					const msg = typeIs(res.message, "string") ? res.message : "Fusion complete.";
					pushToast(
						res.succeeded === true ? "Success" : res.ok === true ? "Info" : "Warning",
						res.succeeded === true ? "Fusion Success!" : "Fusion Result",
						msg,
					);
				});
			},
		});
	};

	const claimDailyReward = (): void => {
		settings.playUiClick();
		if (Fusion.peek(previewMode)) {
			pushToast("Info", "Preview Mode", "Turn off QA Preview to claim your live Daily Reward.");
			return;
		}
		const remote = claimDailyRewardRemote;
		if (remote === undefined) {
			notifyBackendUnavailable("Daily Rewards");
			return;
		}
		task.spawn(() => {
			const [ok, rawRes] = pcall(() => remote.InvokeServer());
			if (!ok || !typeIs(rawRes, "table")) {
				pushToast("Warning", "Daily Reward Error", "Could not reach reward service.");
				return;
			}
			const res = rawRes as { ok?: unknown; message?: unknown };
			const msg = typeIs(res.message, "string") ? res.message : "Processed.";
			pushToast(res.ok === true ? "Success" : "Info", "Daily Reward", msg);
			if (res.ok === true) {
				dailyClaimed.set(true);
			}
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
		{
			label: "10 Map Voting",
			run: () => {
				confirmDialog.set(undefined);
				activeModal.set("None");
				activeScreen.set("LobbyHud");
				qaMapVotingOpen.set(true);
			},
		},
	];

	const cycleQaScreen = (): string => {
		const step = qaSteps[qaIndex % qaSteps.size()];
		qaIndex += 1;
		if (step.label !== "10 Map Voting") {
			qaMapVotingOpen.set(false);
		}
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
		mapVotes,
		mapAvailability,
		selectedVoteMapId,
		winningMapId,
		winningMapTitle,
		voteTieBroken,
		qaMapVotingOpen,
		soupPercent,
		soupEliminated,
		soupQualified,
		soupHand,
		steadyActive,
		ragdollState,
		lastSpillDelta,
		lastSpillSeq,
		leaderboard,
		coins,
		shopTokens,
		dailyClaimed,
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
		castMapVote,
		returnToLobby,
		selectSoupHand,
		triggerSlap,
		setSteady,
		triggerUsePower,
		handleShopPurchaseClick,
		handleEquipInventoryClick,
		handleFuseClick,
		claimDailyReward,
		notifyBackendUnavailable,
		cycleQaScreen,
	};
}
