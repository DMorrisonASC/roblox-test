import Fusion from "@rbxts/fusion-3.0";
import type { GameStateData, ResultsPayload, VoteCounts } from "client/dontSpillIt/uiController";
import { createSettingsController } from "client/ui/settingsController";
import type {
	ConfirmDialogRequest,
	CosmeticEquipCategory,
	InventoryCategory,
	InventoryItem,
	LeaderboardRowEntry,
	PlayerProfileSnapshot,
	Rarity,
	ShopCategory,
	ToastKind,
	ToastMessage,
	UiModalId,
	UiScreenId,
	WinnerEntry,
} from "client/ui/types";
import {
	AFK_ATTRIBUTE,
	COINS_ATTRIBUTE,
	ELIMINATED_ATTRIBUTE,
	HELD_POWER_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	LAST_SPILL_AMOUNT_ATTRIBUTE,
	LAST_SPILL_SEQ_ATTRIBUTE,
	POWER_READY_AT_ATTRIBUTE,
	QUALIFIED_ATTRIBUTE,
	RAGDOLL_STATE_ATTRIBUTE,
	SHIELD_ACTIVE_ATTRIBUTE,
	SOUP_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
	SUPER_SPEED_ACTIVE_ATTRIBUTE,
	TOURNAMENT_PAUSED_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_PHASES,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	type TournamentPhase,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { getReplicatedCoinBalance } from "shared/economy";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const input = game.GetService("UserInputService");
const TOAST_LIFETIME_SECONDS = 3.6;
const MAX_VISIBLE_TOASTS = 3;

export type RarityFilter = "All" | Rarity;
export type UiStore = ReturnType<typeof createUiStore>;
export interface UiActions {
	readonly triggerSlap: () => void;
	readonly setSteady: (active: boolean) => void;
	readonly selectSoupHand: (side: "Left" | "Right") => void;
	readonly triggerUsePower: () => void;
	readonly setOptIn: (enabled: boolean) => void;
	readonly vote: (id: string) => void;
	readonly returnToLobby: () => void;
	readonly equipCosmetic: (category: CosmeticEquipCategory, id: string) => void;
}

const SCREEN_PHASE = {
	INTERMISSION: "Lobby",
	MAP_VOTING: "Voting",
	COUNTDOWN: "Playing",
	ROUND_ACTIVE: "Playing",
	RESULTS: "PostGame",
} as const satisfies Record<TournamentPhase, string>;

// TournamentManager orders Rows by accumulated points, which can put a timed-out
// player ahead of a finisher. Status carries the actual finish place, including
// gaps when someone leaves. Display names aren't unique, so omit the portrait
// when the payload doesn't identify one unambiguous player.
function podiumEntries(payload: ResultsPayload): WinnerEntry[] {
	const entries = new Array<WinnerEntry>();
	for (const row of payload.Rows ?? []) {
		if (!row.Qualified) continue;
		const [rank] = string.match(row.Status, "^QUALIFIED #(%d+)$");
		const place = tonumber(rank);
		if (place === undefined || place < 1 || place > 3) continue;
		const matches = players.GetPlayers().filter((player) => player.DisplayName === row.Name);
		entries.push({
			place,
			userId: matches.size() === 1 ? matches[0].UserId : undefined,
			displayName: row.Name,
			rewardText: `${row.Soup}% soup • +${row.RoundPoints} pts`,
		});
	}
	return entries;
}

export function createUiStore(scope: Fusion.Scope<typeof Fusion>, actions: UiActions) {
	const player = players.LocalPlayer;
	const settings = createSettingsController(scope);
	const activeModal = Fusion.Value<UiModalId>(scope, "None");
	const confirmDialog = Fusion.Value<ConfirmDialogRequest | undefined>(scope, undefined);
	const toasts = Fusion.Value<ReadonlyArray<ToastMessage>>(scope, []);
	const playerProfile = Fusion.Value<PlayerProfileSnapshot | undefined>(scope, undefined);
	const mapVotes = Fusion.Value<VoteCounts>(scope, {});
	const selectedVoteMapId = Fusion.Value<string | undefined>(scope, undefined);
	const winners = Fusion.Value<ReadonlyArray<WinnerEntry>>(scope, []);
	const resultsDismissed = Fusion.Value(scope, false);

	// Subscribe to each replicated fact once, with an initial read for late joins.
	// All setters stay here. A click never pretends the server accepted a power,
	// AFK request, hand change or cosmetic equip before replication arrives.
	function observe<T>(instance: Instance, name: string, read: () => T): Fusion.StateObject<T> {
		const value = Fusion.Value(scope, read());
		scope.push(instance.GetAttributeChangedSignal(name).Connect(() => value.set(read())));
		return value;
	}
	const flag = (name: string) => observe(player, name, () => player.GetAttribute(name) === true);
	const numeric = (name: string, fallback = 0) =>
		observe(player, name, () => {
			const value = player.GetAttribute(name);
			return typeIs(value, "number") ? value : fallback;
		});
	const text = (name: string, fallback = "") =>
		observe(player, name, () => {
			const value = player.GetAttribute(name);
			return typeIs(value, "string") ? value : fallback;
		});
	const roundPaused = observe(
		replicatedStorage,
		TOURNAMENT_PAUSED_ATTRIBUTE,
		() => replicatedStorage.GetAttribute(TOURNAMENT_PAUSED_ATTRIBUTE) === true,
	);
	const inKitchen = flag(IN_KITCHEN_ATTRIBUTE);
	const inTournament = flag(IN_TOURNAMENT_ATTRIBUTE);
	const queued = flag(TOURNAMENT_QUEUED_ATTRIBUTE);
	const afk = flag(AFK_ATTRIBUTE);
	const enrolled = Fusion.Computed(scope, (use) => use(queued) && !use(afk));

	// Seed from TournamentPhase as the phase music controller does. Subsequent
	// snapshots keep the timer and phase together, including pauses, direct admin
	// jumps and the waiting-for-players state where no timer is running.
	const initial = replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE);
	const phase = Fusion.Value<TournamentPhase>(scope, TOURNAMENT_PHASES.find((p) => p === initial) ?? "INTERMISSION");
	const roundPhase = Fusion.Computed(scope, (use) => SCREEN_PHASE[use(phase)]);
	const countdownText = Fusion.Value(scope, "—");
	const round = Fusion.Value(scope, 1);
	const playerCount = Fusion.Value(scope, players.GetPlayers().size());
	scope.push(players.PlayerAdded.Connect(() => playerCount.set(players.GetPlayers().size())));
	scope.push(
		players.PlayerRemoving.Connect((leaving) =>
			playerCount.set(
				players
					.GetPlayers()
					.filter((p) => p !== leaving)
					.size(),
			),
		),
	);
	const activeScreen = Fusion.Computed(scope, (use): UiScreenId => {
		if (use(roundPhase) === "PostGame" && !use(resultsDismissed)) return "WinnersPodium";
		// Spectators and eliminated racers stay in the lobby while the same
		// global clock keeps ticking for everyone still out on the course.
		if (use(roundPhase) === "Playing" && use(inKitchen)) return "GameplayHud";
		return "LobbyHud";
	});
	// TournamentManager locks the roster on first deployment. Opting out
	// during that first ballot still withdraws a racer, while later ballots
	// keep using the locked roster even if the next preference is AFK.
	const rosterLocked = Fusion.Computed(
		scope,
		(use) =>
			use(inTournament) && (use(roundPhase) === "Playing" || use(roundPhase) === "PostGame" || use(round) > 1),
	);
	const canVote = Fusion.Computed(
		scope,
		(use) => use(roundPhase) === "Voting" && use(inTournament) && (use(rosterLocked) || use(enrolled)),
	);

	const resetModal = () => {
		confirmDialog.set(undefined);
		activeModal.set("None");
	};
	scope.push(Fusion.Observer(scope, activeScreen).onChange(resetModal));
	const updateState = (state: GameStateData): void => {
		const nextPhase = TOURNAMENT_PHASES.find((p) => p === state.Phase);
		if (nextPhase === undefined) return;
		const previous = Fusion.peek(phase);
		if (previous !== nextPhase) {
			// The server sends MapVoteUpdate and ResultsUpdate BEFORE the first
			// clock tick of their phases. Clear stale data on exit, never on entry.
			if (previous === "MAP_VOTING") {
				selectedVoteMapId.set(undefined);
				mapVotes.set({});
			}
			if (previous === "RESULTS") {
				winners.set([]);
				resultsDismissed.set(false);
			}
			if (nextPhase === "MAP_VOTING" && Fusion.peek(inTournament)) resetModal();
			phase.set(nextPhase);
		}
		if (state.Round !== undefined) round.set(state.Round);
		if (state.PlayerCount !== undefined) playerCount.set(state.PlayerCount);
		const seconds = state.Timer ?? 0;
		countdownText.set(seconds > 0 ? string.format("%d:%02d", math.floor(seconds / 60), seconds % 60) : "—");
	};

	let nextToastId = 0;
	let alive = true;
	scope.push(() => {
		alive = false;
	});
	const dismissToast = (id: number): void => {
		toasts.set(Fusion.peek(toasts).filter((toast) => toast.id !== id));
	};
	const pushToast = (kind: ToastKind, title: string, subtitle: string): void => {
		const id = ++nextToastId;
		const list = [...Fusion.peek(toasts), { id, kind, title, subtitle }];
		if (list.size() > MAX_VISIBLE_TOASTS) list.shift();
		toasts.set(list);
		task.delay(TOAST_LIFETIME_SECONDS, () => {
			if (alive) dismissToast(id);
		});
	};
	// Placeholder. These controls have no fulfillment path on main. A click
	// acknowledges that limitation and sends no request to the server.
	const notifyBackendUnavailable = (feature: string) => pushToast("Info", feature, "Not wired yet.");
	const openModal = (modal: UiModalId): void => {
		settings.playUiClick();
		confirmDialog.set(undefined);
		activeModal.set(modal);
	};
	const closeModal = () => openModal("None");
	const closeConfirm = () => confirmDialog.set(undefined);
	scope.push(
		input.InputBegan.Connect((key) => {
			if (key.KeyCode !== Enum.KeyCode.Escape && key.KeyCode !== Enum.KeyCode.ButtonB) return;
			const dialog = Fusion.peek(confirmDialog);
			if (dialog !== undefined) {
				closeConfirm();
				dialog.onCancel?.();
			} else if (Fusion.peek(activeModal) !== "None") closeModal();
		}),
	);

	return {
		activeScreen,
		activeModal,
		confirmDialog,
		toasts,
		roundPhase,
		phase,
		round,
		roundPaused,
		countdownText,
		playerCount,
		enrolled,
		inTournament,
		rosterLocked,
		canVote,
		winners,
		mapVotes,
		selectedVoteMapId,
		playerProfile,
		soupPercent: numeric(SOUP_ATTRIBUTE, DontSpillItConfig.MAX_SOUP),
		soupEliminated: flag(ELIMINATED_ATTRIBUTE),
		soupQualified: flag(QUALIFIED_ATTRIBUTE),
		soupHand: text(SOUP_HAND_ATTRIBUTE, "Right"),
		steadyActive: flag(STEADY_MODE_ATTRIBUTE),
		ragdollState: text(RAGDOLL_STATE_ATTRIBUTE, "Disabled"),
		lastSpillDelta: numeric(LAST_SPILL_AMOUNT_ATTRIBUTE),
		lastSpillSeq: numeric(LAST_SPILL_SEQ_ATTRIBUTE),
		leaderboard: Fusion.Value<ReadonlyArray<LeaderboardRowEntry>>(scope, []),
		coins: observe(player, COINS_ATTRIBUTE, () => getReplicatedCoinBalance(player)),
		heldPowerId: text(HELD_POWER_ATTRIBUTE),
		powerReadyAt: numeric(POWER_READY_AT_ATTRIBUTE),
		shieldActive: flag(SHIELD_ACTIVE_ATTRIBUTE),
		superSpeedActive: flag(SUPER_SPEED_ACTIVE_ATTRIBUTE),
		slapCooldownEndsAt: Fusion.Value(scope, 0),
		serverNow: Fusion.Value(scope, game.GetService("Workspace").GetServerTimeNow()),
		shopCategory: Fusion.Value<ShopCategory>(scope, "Chests"),
		inventoryCategory: Fusion.Value<InventoryCategory>(scope, "Skills"),
		inventoryFilter: Fusion.Value<RarityFilter>(scope, "All"),
		selectedInventoryId: Fusion.Value<string | undefined>(scope, undefined),
		settings,
		updateState,
		pushToast,
		dismissToast,
		openModal,
		closeModal,
		closeConfirm,
		notifyBackendUnavailable,
		toggleMainMenu: () => openModal(Fusion.peek(activeModal) === "MainMenu" ? "None" : "MainMenu"),
		toggleAfk: () => {
			settings.playUiClick();
			actions.setOptIn(!Fusion.peek(enrolled));
		},
		castMapVote: (id: string) => {
			if (!Fusion.peek(canVote) || !DontSpillItConfig.MAP_OPTIONS.some((o) => o.Id === id && o.Available)) return;
			settings.playUiClick();
			actions.vote(id);
			// The personal choice is a local highlight. Only MapVoteUpdate changes totals.
			selectedVoteMapId.set(id);
		},
		showResults: (payload: ResultsPayload) => {
			// A fresh payload can arrive during an admin phase jump without a
			// different phase tick in between. Dismissal belongs to one result.
			resultsDismissed.set(false);
			winners.set(podiumEntries(payload));
		},
		returnToLobby: () => {
			actions.returnToLobby();
			resultsDismissed.set(true);
		},
		selectSoupHand: actions.selectSoupHand,
		triggerSlap: actions.triggerSlap,
		setSteady: actions.setSteady,
		triggerUsePower: actions.triggerUsePower,
		handleEquipInventoryClick: (item: InventoryItem) => {
			if (item.cosmeticCategory === undefined) {
				notifyBackendUnavailable("Skill equip");
			} else if (item.quantity > 0 && !item.equipped) {
				confirmDialog.set({
					title: "Equip cosmetic?",
					message: item.name,
					confirmLabel: "Equip",
					cancelLabel: "Cancel",
					onConfirm: () => {
						if (item.cosmeticCategory !== undefined) actions.equipCosmetic(item.cosmeticCategory, item.id);
					},
				});
			}
		},
	};
}
