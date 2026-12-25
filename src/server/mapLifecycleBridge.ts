import { CombatManager } from "server/dontSpillIt/combatManager";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { PowerManager } from "server/dontSpillIt/powerManager";
import { setMovementBase } from "server/dontSpillIt/powerModifiers";
import { SoupManager } from "server/dontSpillIt/soupManager";
import {
	ACTIVE_MAP_THEME_ATTRIBUTE,
	DEFAULT_MAP_MODEL_NAME,
	FALL_ZONES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	MAP_FALL_OUT_Y_ATTRIBUTE,
	ROUND_WINNERS_JSON_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	TournamentPhase,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";
import { PlayEntryResult, RoundPhase } from "shared/roundPhase";
import { MapService } from "server/mapService";
import { ObstacleService } from "server/obstacleService";
import type { RoundServiceApi } from "server/roundService";

const httpService = game.GetService("HttpService");
const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const serverScriptService = game.GetService("ServerScriptService");
const workspace = game.GetService("Workspace");

const MAX_PODIUM_WINNERS = 3;
const MIN_ON_DEMAND_PLAY_TIME_SECONDS = 25;
const CONCURRENT_LOAD_WAIT_SECONDS = 2.5;

export interface MapLifecycleBridgeApi {
	readonly requestPlayEntry: (player: Player) => PlayEntryResult;
}

interface QualifiedWinnerRecord {
	userId: number;
	name: string;
	place: number;
}

type EnsureMapLoadedResult =
	| { readonly ok: true; readonly mapModel: Model; readonly startSpawns: CFrame[] }
	| { readonly ok: false; readonly reason: string };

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

function mapRoundPhaseToTournamentPhase(phase: RoundPhase): TournamentPhase {
	if (phase === "Playing") {
		return "ROUND_ACTIVE";
	}
	if (phase === "PostGame") {
		return "RESULTS";
	}
	return "INTERMISSION";
}

function hasLivingCharacter(player: Player): boolean {
	const character = player.Character;
	const humanoid = character?.FindFirstChildOfClass("Humanoid");
	const rootPart = character?.FindFirstChild("HumanoidRootPart");
	return (
		character !== undefined &&
		humanoid !== undefined &&
		humanoid.Health > 0 &&
		rootPart !== undefined &&
		rootPart.IsA("BasePart")
	);
}

// Thin integration bridge that hooks MapService and ObstacleService into the
// existing RoundService phase cycle (Lobby -> Playing -> PostGame) when no
// separate Studio tournament owner is active. Guards against duplicate phase
// starts/ends, stale async callbacks, unready map geometry, and destroying
// ActiveMap while players are still standing on it, while exposing an
// authoritative on-demand PLAY entry command for players joining from the menu.
export function startMapLifecycleBridge(roundService: RoundServiceApi): MapLifecycleBridgeApi {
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
		return {
			requestPlayEntry: (player: Player): PlayEntryResult => {
				player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, true);
				return {
					ok: true,
					status: "queued",
					message: "Queued for the next tournament round!",
					phase: roundService.getCurrentPhase(),
				};
			},
		};
	}

	let activePhase: RoundPhase | undefined;
	let transitionToken = 0;
	let mapLoadingInProgress = false;
	let nextStartSpawnIndex = 0;
	let qualifiedWinners: QualifiedWinnerRecord[] = [];

	const publishWinners = (): void => {
		// Replicate podium finishers as JSON on ReplicatedStorage so both current
		// and late-joining clients read the exact server-authoritative placements
		// without needing a separate snapshot handshake.
		replicatedStorage.SetAttribute(ROUND_WINNERS_JSON_ATTRIBUTE, httpService.JSONEncode(qualifiedWinners));
	};

	const cleanupPlayerForLobby = (player: Player): void => {
		player.SetAttribute(IN_KITCHEN_ATTRIBUTE, false);
		player.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
		player.SetAttribute(STEADY_MODE_ATTRIBUTE, false);
		player.SetAttribute(FROZEN_ATTRIBUTE, false);
		PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
		SoupManager.ClearPlayer(player);
		const hum = player.Character?.FindFirstChildOfClass("Humanoid");
		if (hum !== undefined) {
			setMovementBase(hum, "WalkSpeed", DontSpillItConfig.NORMAL_WALK_SPEED);
		}
	};

	const activatePlayerForKitchen = (player: Player, spawnCFrame: CFrame, myToken: number): void => {
		player.SetAttribute(IN_KITCHEN_ATTRIBUTE, true);
		player.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, true);
		player.SetAttribute(FROZEN_ATTRIBUTE, false);
		player.SetAttribute(STEADY_MODE_ATTRIBUTE, false);
		const hum = player.Character?.FindFirstChildOfClass("Humanoid");
		if (hum !== undefined) {
			hum.UseJumpPower = true;
			setMovementBase(hum, "WalkSpeed", DontSpillItConfig.NORMAL_WALK_SPEED);
			setMovementBase(hum, "JumpPower", DontSpillItConfig.JUMP_POWER);
		}
		SoupManager.ResetPlayer(player, spawnCFrame);
		// Defer active-ragdoll joint unlock briefly after the 11,000+ stud
		// Lobby -> Kitchen PivotTo so the network-owning client receives the
		// teleported rig CFrame while AnimationConstraints are still kinematic.
		// Flipping IsKinematic = false on the same frame as a long PivotTo
		// leaves UpperTorso/Legs at the old Lobby coordinates for one physics
		// step and catapults the character apart.
		task.delay(0.25, () => {
			if (
				transitionToken !== myToken ||
				player.Parent === undefined ||
				player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true ||
				!hasLivingCharacter(player)
			) {
				return;
			}
			const root = player.Character?.FindFirstChild("HumanoidRootPart");
			if (root !== undefined && root.IsA("BasePart")) {
				root.AssemblyLinearVelocity = Vector3.zero;
				root.AssemblyAngularVelocity = Vector3.zero;
			}
			PhysicsCharacterManager.SetGameplayPhysicsActive(player, true);
		});
	};

	const sendPlayersToLobby = (): void => {
		const lobbySpawns = MapService.getLobbySpawns();
		for (const player of players.GetPlayers()) {
			const wasInKitchen = player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
			cleanupPlayerForLobby(player);
			// Only teleport players who actually entered the kitchen course back
			// to the lobby. Teleporting everyone unconditionally would yank
			// players who chose to stay and explore the multiplayer lobby back
			// to a spawn pad whenever a round finishes.
			if (wasInKitchen && !lobbySpawns.isEmpty()) {
				const spawn = lobbySpawns[math.random(0, lobbySpawns.size() - 1)];
				MapService.teleportCharacter(player, spawn);
			}
		}
	};

	const deploySinglePlayerToMap = (
		player: Player,
		mapModel: Model,
		startSpawns: CFrame[],
		myToken: number,
	): boolean => {
		if (
			player.Parent === undefined ||
			!hasLivingCharacter(player) ||
			startSpawns.isEmpty() ||
			!mapModel.IsDescendantOf(workspace)
		) {
			return false;
		}
		PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
		const rawSpawn = startSpawns[nextStartSpawnIndex % startSpawns.size()];
		nextStartSpawnIndex += 1;
		const safeSpawn = MapService.resolveSafeSpawnCFrame(rawSpawn, mapModel);
		MapService.teleportCharacter(player, safeSpawn);

		const rootPart = player.Character?.FindFirstChild("HumanoidRootPart");
		if (rootPart === undefined || !rootPart.IsA("BasePart")) {
			return false;
		}
		activatePlayerForKitchen(player, safeSpawn, myToken);
		return true;
	};

	const bindObstaclesForMap = (mapModel: Model): void => {
		SoupManager.RoundActive = true;
		SoupManager.SpillMultiplier = 1.0;
		const fallOutY = mapModel.GetAttribute(MAP_FALL_OUT_Y_ATTRIBUTE);
		SoupManager.FallOutY = typeIs(fallOutY, "number") ? fallOutY : 55;
		const fallZones = mapModel.FindFirstChild(FALL_ZONES_FOLDER_NAME);
		SoupManager.FallZones = fallZones !== undefined && fallZones.IsA("Folder") ? fallZones : undefined;
		SoupManager.FallReason = "Fell off the counter!";
		CombatManager.CombatEnabled = true;
		CombatManager.OnCombatHit = (attacker) => {
			PlayerDataManager.awardAchievement(attacker, "SoupBrawler");
		};
		PowerManager.BeginRound();
		replicatedStorage.SetAttribute(ACTIVE_MAP_THEME_ATTRIBUTE, "");

		ObstacleService.start(mapModel, {
			onHazardHit: (event) => {
				const spillAmt = DontSpillItConfig.HAZARD_SPILL[event.kind];
				const spilled = SoupManager.SpillSoup(event.player, spillAmt, event.reason, event.partName, 0.9);
				if (spilled && event.knockSpeed > 0) {
					const hrp = event.character.FindFirstChild("HumanoidRootPart");
					if (hrp !== undefined && hrp.IsA("BasePart")) {
						const delta = new Vector3(
							hrp.Position.X - event.awayFromPos.X,
							0,
							hrp.Position.Z - event.awayFromPos.Z,
						);
						const unit = delta.Magnitude < 0.01 ? new Vector3(1, 0, 0) : delta.Unit;
						const impulse = unit.mul(event.knockSpeed).add(new Vector3(0, event.upSpeed, 0));
						const angular = new Vector3(-unit.Z, 0.4, unit.X).mul(
							math.clamp(event.knockSpeed * 0.22, 4, 11),
						);
						const severity = math.clamp(event.knockSpeed / 42, 0.45, 1.35);
						PhysicsCharacterManager.ApplyImpact(event.player, impulse, angular, severity, event.reason);
					}
				} else if (spilled && event.kind === "BananaPeel") {
					const hrp = event.character.FindFirstChild("HumanoidRootPart");
					if (hrp !== undefined && hrp.IsA("BasePart")) {
						const look = hrp.CFrame.LookVector;
						const impulse = new Vector3(look.X * 14, 10, look.Z * 14);
						const angular = new Vector3(look.Z * 7, 1.5, -look.X * 7);
						PhysicsCharacterManager.ApplyImpact(event.player, impulse, angular, 0.95, event.reason);
					}
				}
			},
			onCheckpointReached: (player, checkpointName, respawnCFrame) => {
				SoupManager.SetCheckpoint(player, respawnCFrame);
				logInfo(`[MapLifecycleBridge] ${player.Name} reached ${checkpointName}`);
			},
			onPlayerQualified: (player) => {
				if (!SoupManager.MarkQualified(player)) {
					return;
				}
				PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
				const soupState = SoupManager.GetState(player);
				PlayerDataManager.recordQualify(player, soupState?.soup);
				logInfo(`[MapLifecycleBridge] ${player.Name} crossed FinishZone`);
				if (qualifiedWinners.size() >= MAX_PODIUM_WINNERS) {
					return;
				}
				const alreadyRecorded = qualifiedWinners.some((entry) => entry.userId === player.UserId);
				if (alreadyRecorded) {
					return;
				}
				qualifiedWinners.push({
					userId: player.UserId,
					name: player.DisplayName,
					place: qualifiedWinners.size() + 1,
				});
				publishWinners();
			},
		});
	};

	SoupManager.OnPlayerEliminated = (player: Player) => {
		const elimToken = transitionToken;
		PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
		task.delay(2.5, () => {
			if (player.Parent === undefined || transitionToken !== elimToken) {
				return;
			}
			const st = SoupManager.GetState(player);
			if (st === undefined || !st.eliminated) {
				return;
			}
			cleanupPlayerForLobby(player);
			const lobbySpawns = MapService.getLobbySpawns();
			if (!lobbySpawns.isEmpty() && player.Character !== undefined) {
				const spawn = lobbySpawns[math.random(0, lobbySpawns.size() - 1)];
				MapService.teleportCharacter(player, spawn);
			}
		});
	};

	const hookedPlayers = new Set<Player>();
	const bindPlayerRespawn = (player: Player): void => {
		if (hookedPlayers.has(player)) {
			return;
		}
		hookedPlayers.add(player);
		player.CharacterAdded.Connect(() => {
			task.defer(() => {
				if (player.Parent === undefined) {
					return;
				}
				// Respawning after a mid-round death or Reset Character must clear
				// active kitchen/bowl/physics state so the fresh lobby character
				// keeps standard movement and can cleanly re-enter via PLAY.
				if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
					cleanupPlayerForLobby(player);
				}
			});
		});
	};
	for (const existingPlayer of players.GetPlayers()) {
		bindPlayerRespawn(existingPlayer);
	}
	players.PlayerAdded.Connect(bindPlayerRespawn);
	players.PlayerRemoving.Connect((player) => {
		hookedPlayers.delete(player);
	});

	const ensureActiveMapLoaded = (myToken: number): EnsureMapLoadedResult => {
		// Serialize concurrent PLAY requests or phase callbacks while
		// waitForMapReady yields so two callers cannot clone duplicate
		// GiantKitchen instances into Workspace.ActiveMap.
		if (mapLoadingInProgress) {
			const waitDeadline = os.clock() + CONCURRENT_LOAD_WAIT_SECONDS;
			while (mapLoadingInProgress && transitionToken === myToken && os.clock() < waitDeadline) {
				task.wait(0.05);
			}
		}

		if (transitionToken !== myToken) {
			return {
				ok: false,
				reason: "Round phase changed while loading the course. Please try again.",
			};
		}

		const existingMap = MapService.getCurrentMap();
		if (existingMap !== undefined && existingMap.IsDescendantOf(workspace)) {
			if (MapService.waitForMapReady(existingMap, 2.0) && transitionToken === myToken) {
				const existingSpawns = MapService.getStartSpawns();
				if (!existingSpawns.isEmpty()) {
					return {
						ok: true,
						mapModel: existingMap,
						startSpawns: existingSpawns,
					};
				}
			}
		}

		if (mapLoadingInProgress) {
			return {
				ok: false,
				reason: "Course is still loading. Please try again in a moment.",
			};
		}

		mapLoadingInProgress = true;
		const [ok, result] = pcall((): EnsureMapLoadedResult => {
			qualifiedWinners = [];
			publishWinners();
			nextStartSpawnIndex = 0;

			const mapModel = MapService.loadMap(DEFAULT_MAP_MODEL_NAME);
			if (mapModel === undefined) {
				return {
					ok: false,
					reason: `Course template '${DEFAULT_MAP_MODEL_NAME}' is missing from ServerStorage.Maps.`,
				};
			}
			if (!MapService.waitForMapReady(mapModel, 2.0) || transitionToken !== myToken) {
				// A newer phase transition superseded this load or geometry never
				// became ready; abort instead of teleporting players into void.
				if (transitionToken === myToken) {
					MapService.unloadMap();
				}
				return {
					ok: false,
					reason: "Course geometry was not ready in time. Please try again.",
				};
			}

			const startSpawns = MapService.getStartSpawns();
			if (startSpawns.isEmpty()) {
				MapService.unloadMap();
				return {
					ok: false,
					reason: "Course start spawns are missing. Please try again.",
				};
			}

			bindObstaclesForMap(mapModel);
			return {
				ok: true,
				mapModel,
				startSpawns,
			};
		});
		mapLoadingInProgress = false;

		if (!ok) {
			warn(`[MapLifecycleBridge] ensureActiveMapLoaded failed: ${tostring(result)}`);
			return {
				ok: false,
				reason: "Unexpected server error while loading the course. Please try again.",
			};
		}
		return result;
	};

	const startPlayingMap = (myToken: number): void => {
		qualifiedWinners = [];
		publishWinners();
		nextStartSpawnIndex = 0;

		// Server-authoritative opt-in gate: only players explicitly queued
		// (TournamentQueued === true) may enter a round. Checking === true
		// instead of !== false ensures newly connected players with an unset
		// (undefined) attribute default safely to AFK in the lobby rather than
		// being auto-enrolled.
		const eligiblePlayers = players
			.GetPlayers()
			.filter((player) => player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true);
		if (eligiblePlayers.isEmpty()) {
			return;
		}

		const loaded = ensureActiveMapLoaded(myToken);
		if (!loaded.ok || transitionToken !== myToken) {
			return;
		}

		let deployedCount = 0;
		for (const player of eligiblePlayers) {
			// Re-verify opt-in after the async waitForMapReady yield so a player
			// who switched to AFK while the map loaded is never teleported.
			if (player.Parent === undefined || player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) !== true) {
				continue;
			}
			if (deploySinglePlayerToMap(player, loaded.mapModel, loaded.startSpawns, myToken)) {
				deployedCount += 1;
			}
		}

		if (deployedCount === 0) {
			ObstacleService.stop();
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			PowerManager.EndRound();
			MapService.unloadMap();
		}
	};

	const handlePhase = (phase: RoundPhase): void => {
		// Prevent duplicate transitions when the same phase is published twice.
		if (phase === activePhase) {
			return;
		}
		activePhase = phase;
		transitionToken += 1;
		const myToken = transitionToken;
		// Mirror RoundService phase onto TournamentPhase so PhaseMusicController
		// and PowerManager stay aligned with RoundService when RoundService owns
		// the authoritative phase cycle.
		replicatedStorage.SetAttribute(TOURNAMENT_PHASE_ATTRIBUTE, mapRoundPhaseToTournamentPhase(phase));

		if (phase === "Playing") {
			startPlayingMap(myToken);
		} else if (phase === "PostGame") {
			ObstacleService.stop();
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			PowerManager.EndRound();
			for (const player of players.GetPlayers()) {
				PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
			}
		} else {
			// Always stop obstacles and return players to Lobby BEFORE unloading
			// ActiveMap so no character ever falls through a disappearing floor.
			ObstacleService.stop();
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			PowerManager.EndRound();
			sendPlayersToLobby();
			MapService.unloadMap();
		}
	};

	const requestPlayEntry = (player: Player): PlayEntryResult => {
		const initialPhase = roundService.getCurrentPhase();

		if (!hasLivingCharacter(player)) {
			return {
				ok: false,
				status: "failed",
				message: "Your character is still spawning. Please try again in a moment.",
				phase: initialPhase,
			};
		}

		if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true && MapService.getCurrentMap() !== undefined) {
			return {
				ok: true,
				status: "already_in_game",
				message: "You are already in the active round!",
				phase: initialPhase,
			};
		}

		player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, true);

		if (initialPhase === "PostGame") {
			return {
				ok: true,
				status: "queued",
				message: "Round just finished — you are queued for the next round!",
				phase: initialPhase,
			};
		}

		if (initialPhase === "Lobby") {
			if (roundService.isPaused()) {
				return {
					ok: false,
					status: "failed",
					message: "Rounds are currently paused. You are queued for when play resumes.",
					phase: initialPhase,
				};
			}

			// Transitioning from Lobby -> Playing drives startPlayingMap via
			// onPhaseChanged so RoundService stays the single owner of phase
			// timers and replicated attributes while immediately entering play.
			roundService.setPhase("Playing");

			const postPhase = roundService.getCurrentPhase();
			if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true && MapService.getCurrentMap() !== undefined) {
				return {
					ok: true,
					status: "teleported",
					message: "Teleported to Giant Kitchen!",
					phase: postPhase,
				};
			}

			return {
				ok: false,
				status: "failed",
				message: "Could not load Giant Kitchen or teleport your character. Please try again.",
				phase: postPhase,
			};
		}

		// initialPhase === "Playing":
		// Previously, RoundService's 15s Lobby timer advanced into an empty
		// 120s "Playing" phase with no ActiveMap loaded when nobody was queued
		// at boot, leaving subsequent players stuck in the lobby. Handle both
		// an unloaded Playing phase (load map on demand + deploy queued players)
		// and a live Playing phase (deploy late-joining player safely).
		if (MapService.getCurrentMap() === undefined) {
			if (roundService.isPaused()) {
				return {
					ok: false,
					status: "failed",
					message: "Rounds are currently paused. You are queued for when play resumes.",
					phase: initialPhase,
				};
			}

			// Reset a nearly-expired empty Playing timer so a player clicking PLAY
			// near the end of an empty cycle gets a real round instead of being
			// yanked to PostGame seconds after spawning. Calling setPhase("Playing")
			// here does not re-enter startPlayingMap because handlePhase guards
			// against activePhase === phase.
			if (roundService.getPhaseTimeRemaining() < MIN_ON_DEMAND_PLAY_TIME_SECONDS) {
				roundService.setPhase("Playing");
			}

			const loaded = ensureActiveMapLoaded(transitionToken);
			if (!loaded.ok) {
				return {
					ok: false,
					status: "failed",
					message: loaded.reason,
					phase: roundService.getCurrentPhase(),
				};
			}

			for (const queuedPlayer of players.GetPlayers()) {
				if (
					queuedPlayer.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true &&
					queuedPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true
				) {
					deploySinglePlayerToMap(queuedPlayer, loaded.mapModel, loaded.startSpawns, transitionToken);
				}
			}
		} else {
			const loaded = ensureActiveMapLoaded(transitionToken);
			if (!loaded.ok) {
				return {
					ok: false,
					status: "failed",
					message: loaded.reason,
					phase: roundService.getCurrentPhase(),
				};
			}
			if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true) {
				deploySinglePlayerToMap(player, loaded.mapModel, loaded.startSpawns, transitionToken);
			}
		}

		const finalPhase = roundService.getCurrentPhase();
		if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
			return {
				ok: true,
				status: "teleported",
				message: "Teleported to Giant Kitchen!",
				phase: finalPhase,
			};
		}

		return {
			ok: false,
			status: "failed",
			message: "Could not teleport your character into Giant Kitchen. Please try again.",
			phase: finalPhase,
		};
	};

	roundService.onPhaseChanged(handlePhase);
	handlePhase(roundService.getCurrentPhase());

	return {
		requestPlayEntry,
	};
}
