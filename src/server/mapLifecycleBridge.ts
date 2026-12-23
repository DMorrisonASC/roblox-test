import { DEFAULT_MAP_MODEL_NAME, IN_KITCHEN_ATTRIBUTE } from "shared/constants";
import { logInfo } from "shared/logger";
import { RoundPhase } from "shared/roundPhase";
import { MapService } from "server/mapService";
import { ObstacleService } from "server/obstacleService";
import type { RoundServiceApi } from "server/roundService";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const serverScriptService = game.GetService("ServerScriptService");

const TOURNAMENT_PHASE_ATTRIBUTE = "TournamentPhase";

// Detect whether Studio's native DontSpillIt tournament stack is enabled in
// ServerScriptService. When both GameBootstrap (TournamentManager) and
// RoundService run in the same place, having mapLifecycleBridge also load and
// unload Workspace.ActiveMap causes dual-owner thrashing: RoundService's 15s
// Lobby timer spawns GiantKitchen and teleports AFK players onto it, and
// TournamentManager's waiting loop unloads ActiveMap beneath their feet.
// Deferring here pauses RoundService's placeholder timer and mirrors
// TournamentManager's replicated TournamentPhase attribute onto RoundService so
// there is a single authoritative map/round owner without modifying RoundService
// or deleting Studio scripts.
function isStudioTournamentOwnerActive(): boolean {
	const dsiFolder = serverScriptService.FindFirstChild("DontSpillIt");
	const bootstrap = dsiFolder?.FindFirstChild("GameBootstrap");
	return bootstrap !== undefined && bootstrap.IsA("BaseScript") && bootstrap.Enabled;
}

function mapTournamentPhaseToRoundPhase(tournamentPhase: unknown): RoundPhase {
	if (tournamentPhase === "ROUND_ACTIVE") {
		return "Playing";
	}
	if (tournamentPhase === "RESULTS") {
		return "PostGame";
	}
	return "Lobby";
}

// Thin integration bridge that hooks MapService and ObstacleService into the
// existing RoundService phase cycle (Lobby -> Playing -> PostGame) when no
// separate Studio tournament owner is active. Guards against duplicate phase
// starts/ends, stale async callbacks, unready map geometry, and destroying
// ActiveMap while players are still standing on it.
export function startMapLifecycleBridge(roundService: RoundServiceApi): void {
	if (isStudioTournamentOwnerActive()) {
		logInfo(
			"[MapLifecycleBridge] ServerScriptService.DontSpillIt.GameBootstrap is enabled — pausing RoundService timer and mirroring TournamentPhase to prevent dual-controller conflict",
		);
		// Freeze RoundService's placeholder 15s/120s/10s clock so it cannot
		// emit spontaneous Lobby -> Playing transitions while TournamentManager
		// owns the tournament lifecycle.
		roundService.setPaused(true);

		const syncFromTournament = (): void => {
			const mapped = mapTournamentPhaseToRoundPhase(replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE));
			if (roundService.getCurrentPhase() !== mapped) {
				roundService.setPhase(mapped);
			}
		};

		replicatedStorage.GetAttributeChangedSignal(TOURNAMENT_PHASE_ATTRIBUTE).Connect(syncFromTournament);
		syncFromTournament();
		return;
	}

	let activePhase: RoundPhase | undefined;
	let transitionToken = 0;

	const sendPlayersToLobby = (): void => {
		const lobbySpawns = MapService.getLobbySpawns();
		for (const player of players.GetPlayers()) {
			player.SetAttribute(IN_KITCHEN_ATTRIBUTE, false);
			if (!lobbySpawns.isEmpty()) {
				const spawn = lobbySpawns[math.random(0, lobbySpawns.size() - 1)];
				MapService.teleportCharacter(player, spawn);
			}
		}
	};

	const startPlayingMap = (myToken: number): void => {
		const mapModel = MapService.loadMap(DEFAULT_MAP_MODEL_NAME);
		if (mapModel === undefined) {
			return;
		}
		if (!MapService.waitForMapReady(mapModel, 2.0) || transitionToken !== myToken) {
			// A newer phase transition superseded this load or geometry never
			// became ready; abort instead of teleporting players into void.
			return;
		}

		const startSpawns = MapService.getStartSpawns();
		const playerList = players.GetPlayers();
		for (let i = 0; i < playerList.size(); i += 1) {
			const player = playerList[i];
			// Respect explicit AFK opt-out if another system sets TournamentQueued=false.
			if (player.GetAttribute("TournamentQueued") === false) {
				continue;
			}
			player.SetAttribute(IN_KITCHEN_ATTRIBUTE, true);
			if (!startSpawns.isEmpty()) {
				const rawSpawn = startSpawns[i % startSpawns.size()];
				const safeSpawn = MapService.resolveSafeSpawnCFrame(rawSpawn, mapModel);
				MapService.teleportCharacter(player, safeSpawn);
			}
		}

		if (transitionToken !== myToken) {
			return;
		}

		ObstacleService.start(mapModel, {
			onCheckpointReached: (player, checkpointName) => {
				logInfo(`[MapLifecycleBridge] ${player.Name} reached ${checkpointName}`);
			},
			onPlayerQualified: (player) => {
				logInfo(`[MapLifecycleBridge] ${player.Name} crossed FinishZone`);
			},
		});
	};

	const handlePhase = (phase: RoundPhase): void => {
		// Prevent duplicate transitions when the same phase is published twice.
		if (phase === activePhase) {
			return;
		}
		activePhase = phase;
		transitionToken += 1;
		const myToken = transitionToken;

		if (phase === "Playing") {
			startPlayingMap(myToken);
		} else if (phase === "PostGame") {
			ObstacleService.stop();
		} else {
			// Always stop obstacles and return players to Lobby BEFORE unloading
			// ActiveMap so no character ever falls through a disappearing floor.
			ObstacleService.stop();
			sendPlayersToLobby();
			MapService.unloadMap();
		}
	};

	roundService.onPhaseChanged(handlePhase);
	handlePhase(roundService.getCurrentPhase());
}
