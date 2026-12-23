import { DEFAULT_MAP_MODEL_NAME, IN_KITCHEN_ATTRIBUTE } from "shared/constants";
import { logInfo } from "shared/logger";
import { RoundPhase } from "shared/roundPhase";
import { MapService } from "server/mapService";
import { ObstacleService } from "server/obstacleService";
import type { RoundServiceApi } from "server/roundService";

const players = game.GetService("Players");

// Thin integration bridge that hooks MapService and ObstacleService into the
// existing RoundService phase cycle (Lobby -> Playing -> PostGame) without
// modifying RoundService or duplicating round-timer ownership.
export function startMapLifecycleBridge(roundService: RoundServiceApi): void {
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

	const startPlayingMap = (): void => {
		const mapModel = MapService.loadMap(DEFAULT_MAP_MODEL_NAME);
		if (mapModel === undefined) {
			// MapService already logged the exact missing ServerStorage asset
			// path; do not teleport players into empty space.
			return;
		}

		const startSpawns = MapService.getStartSpawns();
		const playerList = players.GetPlayers();
		for (let i = 0; i < playerList.size(); i += 1) {
			const player = playerList[i];
			player.SetAttribute(IN_KITCHEN_ATTRIBUTE, true);
			if (!startSpawns.isEmpty()) {
				const spawn = startSpawns[i % startSpawns.size()];
				MapService.teleportCharacter(player, spawn);
			}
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
		if (phase === "Playing") {
			startPlayingMap();
		} else if (phase === "PostGame") {
			ObstacleService.stop();
		} else {
			ObstacleService.stop();
			MapService.unloadMap();
			sendPlayersToLobby();
		}
	};

	roundService.onPhaseChanged(handlePhase);
	handlePhase(roundService.getCurrentPhase());
}
