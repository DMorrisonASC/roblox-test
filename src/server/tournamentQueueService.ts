import { LobbyAttractionService } from "server/lobbyAttractionService";
import type { MapLifecycleBridgeApi } from "server/mapLifecycleBridge";
import {
	REQUEST_PLAY_ENTRY_REMOTE_NAME,
	ROUND_PHASE_ATTRIBUTE,
	SET_TOURNAMENT_QUEUED_REMOTE_NAME,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	UI_REMOTES_FOLDER_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";
import { isRoundPhase, PlayEntryResult, RoundPhase } from "shared/roundPhase";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");

const PLAY_REQUEST_COOLDOWN_SECONDS = 1.5;

let started = false;
const inFlightPlayRequests = new Set<Player>();
const lastPlayRequestTime = new Map<Player, number>();

function getOrCreateUiRemotesFolder(): Folder {
	let folder = replicatedStorage.FindFirstChild(UI_REMOTES_FOLDER_NAME);
	if (folder === undefined) {
		folder = new Instance("Folder");
		folder.Name = UI_REMOTES_FOLDER_NAME;
		folder.Parent = replicatedStorage;
	}
	return folder as Folder;
}

function getOrCreateSetQueuedRemote(folder: Folder): RemoteEvent {
	const existing = folder.FindFirstChild(SET_TOURNAMENT_QUEUED_REMOTE_NAME);
	if (existing !== undefined && existing.IsA("RemoteEvent")) {
		return existing;
	}
	const remote = new Instance("RemoteEvent");
	remote.Name = SET_TOURNAMENT_QUEUED_REMOTE_NAME;
	remote.Parent = folder;
	return remote;
}

function getOrCreateRequestPlayEntryRemote(folder: Folder): RemoteFunction {
	const existing = folder.FindFirstChild(REQUEST_PLAY_ENTRY_REMOTE_NAME);
	if (existing !== undefined && existing.IsA("RemoteFunction")) {
		return existing;
	}
	const remote = new Instance("RemoteFunction");
	remote.Name = REQUEST_PLAY_ENTRY_REMOTE_NAME;
	remote.Parent = folder;
	return remote;
}

function getCurrentReplicatedPhase(): RoundPhase {
	const rawPhase = replicatedStorage.GetAttribute(ROUND_PHASE_ATTRIBUTE);
	return isRoundPhase(rawPhase) ? rawPhase : "Lobby";
}

function setPlayerQueued(player: Player, queued: boolean): void {
	if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === queued) {
		return;
	}
	player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, queued);
	logInfo(`[TournamentQueueService] ${player.Name} ${TOURNAMENT_QUEUED_ATTRIBUTE}=${tostring(queued)}`);
}

// Server-authoritative owner for player tournament queue opt-in state and
// Menu PLAY queue requests. Initializing joining players to false keeps
// players in the 3D multiplayer lobby by default, while exposing both the
// fire-and-forget queue RemoteEvent ("PLAY — JOIN QUEUE", "Play Again",
// "Lobby", and physical Lobby PLAY portal pad) and the RequestPlayEntry
// RemoteFunction (main menu PLAY button) through one validated server
// boundary. Neither entry path teleports players early: queued players remain
// in the lobby until the server starts the Playing phase after Map Voting.
function start(mapLifecycleBridge?: MapLifecycleBridgeApi): void {
	if (started) {
		return;
	}
	started = true;

	const remotesFolder = getOrCreateUiRemotesFolder();
	const setQueuedRemote = getOrCreateSetQueuedRemote(remotesFolder);
	const requestPlayEntryRemote = getOrCreateRequestPlayEntryRemote(remotesFolder);

	for (const player of players.GetPlayers()) {
		if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === undefined) {
			player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, false);
		}
	}
	players.PlayerAdded.Connect((player) => {
		if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === undefined) {
			player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, false);
		}
	});
	players.PlayerRemoving.Connect((player) => {
		inFlightPlayRequests.delete(player);
		lastPlayRequestTime.delete(player);
	});

	setQueuedRemote.OnServerEvent.Connect((player, queuedArg: unknown) => {
		// Validate payload type on the server: never trust unvalidated client
		// arguments on a RemoteEvent.
		if (!typeIs(queuedArg, "boolean")) {
			return;
		}
		setPlayerQueued(player, queuedArg);
	});

	requestPlayEntryRemote.OnServerInvoke = (player: Player): PlayEntryResult => {
		// Server-side duplicate-request guard prevents rapid double clicks or
		// malicious InvokeServer spam from running concurrent map loads or
		// multi-teleports for the same player.
		const now = os.clock();
		const lastRequest = lastPlayRequestTime.get(player);
		if (
			inFlightPlayRequests.has(player) ||
			(lastRequest !== undefined && now - lastRequest < PLAY_REQUEST_COOLDOWN_SECONDS)
		) {
			return {
				ok: false,
				status: "duplicate",
				message: "Play request already in progress.",
				phase: getCurrentReplicatedPhase(),
			};
		}

		inFlightPlayRequests.add(player);
		lastPlayRequestTime.set(player, now);
		logInfo(`[TournamentQueueService] RequestPlayEntry from ${player.Name}`);

		if (mapLifecycleBridge === undefined) {
			inFlightPlayRequests.delete(player);
			return {
				ok: false,
				status: "failed",
				message: "Game entry service is not ready yet. Please try again.",
				phase: getCurrentReplicatedPhase(),
			};
		}

		const [ok, result] = pcall(() => mapLifecycleBridge.requestPlayEntry(player));
		inFlightPlayRequests.delete(player);

		if (!ok) {
			warn(`[TournamentQueueService] RequestPlayEntry failed for ${player.Name}: ${tostring(result)}`);
			return {
				ok: false,
				status: "failed",
				message: "Failed to enter the game. Please try again.",
				phase: getCurrentReplicatedPhase(),
			};
		}

		logInfo(
			`[TournamentQueueService] RequestPlayEntry result for ${player.Name}: ok=${tostring(result.ok)} status=${result.status} phase=${result.phase}`,
		);
		return result;
	};

	LobbyAttractionService.setPortalEnteredHandler((player) => {
		// Stepping onto the physical Lobby PLAY portal opts the player into the
		// next round rather than toggling off by accident while walking across
		// the plaza.
		setPlayerQueued(player, true);
	});

	logInfo("[TournamentQueueService] started");
}

export const TournamentQueueService = {
	start,
};
