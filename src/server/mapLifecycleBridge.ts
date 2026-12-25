import { EconomyService } from "server/economyService";
import { ShopService } from "server/shopService";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { CombatManager } from "server/dontSpillIt/combatManager";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { PowerManager } from "server/dontSpillIt/powerManager";
import { setMovementBase } from "server/dontSpillIt/powerModifiers";
import { SoupManager } from "server/dontSpillIt/soupManager";
import {
	ACTIVE_MAP_THEME_ATTRIBUTE,
	CAST_VOTE_REMOTE_NAME,
	DEFAULT_MAP_MODEL_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	FALL_ZONES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	MAPS_STORAGE_FOLDER_NAME,
	MAP_FALL_OUT_Y_ATTRIBUTE,
	MAP_VOTE_STATE_JSON_ATTRIBUTE,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	PLAYER_VOTED_MAP_ATTRIBUTE,
	QUALIFIED_ATTRIBUTE,
	RETURN_TO_LOBBY_REMOTE_NAME,
	ROUND_WINNERS_JSON_ATTRIBUTE,
	SELECTED_MAP_ID_ATTRIBUTE,
	SELECTED_MAP_TITLE_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	TournamentPhase,
} from "shared/constants";
import { DontSpillItConfig, MapOption } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";
import { MapVoteOptionState, MapVoteSnapshot, PlayEntryResult, RoundPhase } from "shared/roundPhase";
import { MapService } from "server/mapService";
import { ObstacleService } from "server/obstacleService";
import type { RoundServiceApi } from "server/roundService";

const httpService = game.GetService("HttpService");
const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const serverScriptService = game.GetService("ServerScriptService");
const serverStorage = game.GetService("ServerStorage");
const workspace = game.GetService("Workspace");

const MAX_PODIUM_WINNERS = 3;
const CONCURRENT_LOAD_WAIT_SECONDS = 2.5;
const PLACE_COIN_REWARDS: readonly number[] = [150, 100, 75];
const FINISH_CONSOLATION_COINS = 50;

export interface MapLifecycleBridgeApi {
	readonly requestPlayEntry: (player: Player) => PlayEntryResult;
}

interface QualifiedWinnerRecord {
	userId: number;
	name: string;
	place: number;
	rewardText?: string;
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
	if (tournamentPhase === "MAP_VOTING") {
		return "Voting";
	}
	if (tournamentPhase === "ROUND_ACTIVE") {
		return "Playing";
	}
	if (tournamentPhase === "RESULTS") {
		return "PostGame";
	}
	return "Lobby";
}

function mapRoundPhaseToTournamentPhase(phase: RoundPhase): TournamentPhase {
	if (phase === "Voting") {
		return "MAP_VOTING";
	}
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

// Thin integration bridge that hooks MapService, ObstacleService, and
// server-authoritative Map Voting into the RoundService phase cycle
// (Lobby -> Voting -> Playing -> PostGame) when no separate Studio tournament
// owner is active. Guards against duplicate phase starts/ends, stale async
// callbacks, unready map geometry, and destroying ActiveMap while players are
// still standing on it. requestPlayEntry only enrolls the player in the queue
// while keeping them in the lobby until Playing starts.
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
	let mapRotationIndex = 0;
	let currentMapOption: MapOption = DontSpillItConfig.MAP_OPTIONS[0];
	let pendingVotedMapOption: MapOption | undefined;
	const roundParticipants = new Set<Player>();
	const votes = new Map<Player, string>();

	const dsiRemotesFolder = replicatedStorage
		.FindFirstChild(DONT_SPILL_IT_FOLDER_NAME)
		?.FindFirstChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
	const getDsiRemote = (name: string): RemoteEvent | undefined => {
		const inst = dsiRemotesFolder?.FindFirstChild(name);
		return inst !== undefined && inst.IsA("RemoteEvent") ? inst : undefined;
	};
	const notificationRemote = getDsiRemote(NOTIFICATION_REMOTE_NAME);
	const mapVoteUpdateRemote = getDsiRemote(MAP_VOTE_UPDATE_REMOTE_NAME);
	const castVoteRemote = getDsiRemote(CAST_VOTE_REMOTE_NAME);
	const returnToLobbyRemote = getDsiRemote(RETURN_TO_LOBBY_REMOTE_NAME);

	const isMapOptionAvailable = (option: MapOption): boolean => {
		if (!option.Available) {
			return false;
		}
		const mapsFolder = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME);
		const model = mapsFolder?.FindFirstChild(option.MapModelName);
		return model !== undefined && model.IsA("Model");
	};

	const isPlayerVoteEligible = (player: Player): boolean => {
		return player.Parent !== undefined && player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
	};

	const getVoteCounts = (): Record<string, number> => {
		const counts: Record<string, number> = {};
		const availableIds = new Set<string>();
		for (const opt of DontSpillItConfig.MAP_OPTIONS) {
			counts[opt.Id] = 0;
			if (isMapOptionAvailable(opt)) {
				availableIds.add(opt.Id);
			}
		}
		for (const [voter, optId] of votes) {
			if (isPlayerVoteEligible(voter) && availableIds.has(optId)) {
				counts[optId] = (counts[optId] ?? 0) + 1;
			}
		}
		return counts;
	};

	const broadcastVotes = (lockedWinnerId?: string, wasTie = false): void => {
		const counts = getVoteCounts();
		mapVoteUpdateRemote?.FireAllClients(counts);

		const optionsState: MapVoteOptionState[] = [];
		for (const opt of DontSpillItConfig.MAP_OPTIONS) {
			optionsState.push({
				id: opt.Id,
				available: isMapOptionAvailable(opt),
				votes: counts[opt.Id] ?? 0,
			});
		}
		const snapshot: MapVoteSnapshot = {
			active: activePhase === "Voting",
			options: optionsState,
			winningMapId: lockedWinnerId,
			tieBroken: wasTie,
		};
		replicatedStorage.SetAttribute(MAP_VOTE_STATE_JSON_ATTRIBUTE, httpService.JSONEncode(snapshot));
	};

	const resetVotes = (): void => {
		votes.clear();
		for (const player of players.GetPlayers()) {
			player.SetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE, "");
		}
		broadcastVotes();
	};

	const pickWinningMap = (): { option: MapOption; tieBroken: boolean } => {
		const availableOptions = DontSpillItConfig.MAP_OPTIONS.filter((opt) => isMapOptionAvailable(opt));
		if (availableOptions.isEmpty()) {
			warn("[MapLifecycleBridge] No available maps found in ServerStorage.Maps — falling back to default option");
			return { option: DontSpillItConfig.MAP_OPTIONS[0], tieBroken: false };
		}

		const counts = getVoteCounts();
		let bestCount = -1;
		let tied: MapOption[] = [];
		for (const opt of availableOptions) {
			const count = counts[opt.Id] ?? 0;
			if (count > bestCount) {
				bestCount = count;
				tied = [opt];
			} else if (count === bestCount) {
				tied.push(opt);
			}
		}

		const tieBroken = tied.size() > 1;
		const chosen = tieBroken ? tied[math.random(0, tied.size() - 1)] : tied[0];
		return { option: chosen, tieBroken };
	};

	const selectNextAvailableMapOption = (): MapOption => {
		const options = DontSpillItConfig.MAP_OPTIONS;
		const mapsFolder = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME);
		for (let offset = 0; offset < options.size(); offset++) {
			const candidate = options[(mapRotationIndex + offset) % options.size()];
			if (candidate.Available && mapsFolder?.FindFirstChild(candidate.MapModelName) !== undefined) {
				mapRotationIndex = (mapRotationIndex + offset + 1) % options.size();
				return candidate;
			}
		}
		return options[0];
	};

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
		roundParticipants.add(player);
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

	const bindObstaclesForMap = (mapModel: Model, mapOption: MapOption): void => {
		SoupManager.RoundActive = true;
		SoupManager.SpillMultiplier = mapOption.SpillMultiplier;
		const fallOutY = mapModel.GetAttribute(MAP_FALL_OUT_Y_ATTRIBUTE);
		SoupManager.FallOutY = typeIs(fallOutY, "number") ? fallOutY : 55;
		const fallZones = mapModel.FindFirstChild(FALL_ZONES_FOLDER_NAME);
		SoupManager.FallZones = fallZones !== undefined && fallZones.IsA("Folder") ? fallZones : undefined;
		SoupManager.FallReason = mapOption.FallReason ?? "Fell off the counter!";
		CombatManager.CombatEnabled = true;
		CombatManager.OnCombatHit = (attacker) => {
			PlayerDataManager.awardAchievement(attacker, "SoupBrawler");
		};
		PowerManager.BeginRound();
		replicatedStorage.SetAttribute(ACTIVE_MAP_THEME_ATTRIBUTE, mapOption.Theme ?? "");

		ObstacleService.start(mapModel, {
			speedMultiplier: mapOption.ObstacleSpeed,
			onHazardHit: (event) => {
				const spillAmt = event.spillOverride ?? DontSpillItConfig.HAZARD_SPILL[event.kind];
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
				notificationRemote?.FireClient(player, "CHECKPOINT REACHED!", "Checkpoint");
				logInfo(`[MapLifecycleBridge] ${player.Name} reached ${checkpointName}`);
			},
			onPlayerQualified: (player) => {
				if (!SoupManager.MarkQualified(player)) {
					return;
				}
				PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
				const soupState = SoupManager.GetState(player);
				PlayerDataManager.recordQualify(player, soupState?.soup);
				const place = qualifiedWinners.size() + 1;
				const coinAward =
					place <= PLACE_COIN_REWARDS.size() ? PLACE_COIN_REWARDS[place - 1] : FINISH_CONSOLATION_COINS;
				const awardReason = place === 1 ? "Placeholder.RoundWin" : "Placeholder.RoundFinish";
				const coinGranted = EconomyService.award(player, coinAward, awardReason);
				if (place === 1) {
					ShopService.grantToken(player, "tok_bubble_shield", 1);
				} else {
					ShopService.grantToken(player, "tok_super_speed", 1);
				}
				notificationRemote?.FireClient(
					player,
					coinGranted ? `Finished #${place}! +${coinAward} Coins!` : `Finished #${place}!`,
					"Checkpoint",
				);
				logInfo(`[MapLifecycleBridge] ${player.Name} crossed FinishZone place=${place} coins=${coinAward}`);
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
					place,
					rewardText: `+${coinAward} Coins`,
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
	const bindPlayerHooks = (player: Player): void => {
		if (hookedPlayers.has(player)) {
			return;
		}
		hookedPlayers.add(player);
		if (player.GetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE) === undefined) {
			player.SetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE, "");
		}
		player.CharacterAdded.Connect(() => {
			task.defer(() => {
				if (player.Parent === undefined) {
					return;
				}
				// Respawning after a mid-round death or Reset Character must clear
				// active kitchen/bowl/physics state so the fresh lobby character
				// keeps standard movement and remains cleanly in the lobby.
				if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
					cleanupPlayerForLobby(player);
				}
			});
		});
		player.GetAttributeChangedSignal(TOURNAMENT_QUEUED_ATTRIBUTE).Connect(() => {
			if (player.Parent === undefined) {
				return;
			}
			// If a player leaves the queue during map voting, withdraw their
			// ballot immediately so non-participating players never influence the
			// winning map selection.
			if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) !== true && votes.has(player)) {
				votes.delete(player);
				player.SetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE, "");
				if (activePhase === "Voting") {
					broadcastVotes();
				}
			}
		});
	};
	for (const existingPlayer of players.GetPlayers()) {
		bindPlayerHooks(existingPlayer);
	}
	players.PlayerAdded.Connect(bindPlayerHooks);
	players.PlayerRemoving.Connect((player) => {
		hookedPlayers.delete(player);
		roundParticipants.delete(player);
		const hadVote = votes.delete(player);
		if (hadVote && activePhase === "Voting") {
			broadcastVotes();
		}
	});

	// Server-validated Map Vote (recovered from original TournamentManager:
	// only eligible queued players can vote during the Voting phase; each
	// player holds at most one vote and may change their choice until voting
	// ends).
	castVoteRemote?.OnServerEvent.Connect((player, optionId: unknown) => {
		if (activePhase !== "Voting") {
			return;
		}
		if (!typeIs(optionId, "string")) {
			return;
		}
		if (!isPlayerVoteEligible(player)) {
			notificationRemote?.FireClient(player, "Join the queue first to vote for the next map!", "Info");
			return;
		}
		const target = DontSpillItConfig.MAP_OPTIONS.find((opt) => opt.Id === optionId);
		if (target === undefined || !isMapOptionAvailable(target)) {
			notificationRemote?.FireClient(player, "That map is currently unavailable.", "Warning");
			return;
		}
		votes.set(player, target.Id);
		player.SetAttribute(PLAYER_VOTED_MAP_ATTRIBUTE, target.Id);
		ActivityTracker.RecordActivity(player);
		broadcastVotes();
		logInfo(`[MapLifecycleBridge] ${player.Name} voted for ${target.Id}`);
	});

	// Server-validated Return-to-Lobby request (e.g. from Winners Podium
	// buttons) so finished/eliminated players return cleanly to a lobby spawn.
	returnToLobbyRemote?.OnServerEvent.Connect((player) => {
		const st = SoupManager.GetState(player);
		const canReturn =
			activePhase === "PostGame" ||
			activePhase === "Lobby" ||
			activePhase === "Voting" ||
			(st !== undefined && (st.eliminated || st.qualified)) ||
			!roundParticipants.has(player);
		if (!canReturn) {
			return;
		}
		const wasInKitchen = player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
		cleanupPlayerForLobby(player);
		if (wasInKitchen) {
			const lobbySpawns = MapService.getLobbySpawns();
			if (!lobbySpawns.isEmpty() && player.Character !== undefined) {
				const spawn = lobbySpawns[math.random(0, lobbySpawns.size() - 1)];
				MapService.teleportCharacter(player, spawn);
			}
		}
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

			currentMapOption =
				pendingVotedMapOption !== undefined && isMapOptionAvailable(pendingVotedMapOption)
					? pendingVotedMapOption
					: selectNextAvailableMapOption();
			const targetMapName = currentMapOption.MapModelName ?? DEFAULT_MAP_MODEL_NAME;
			const mapModel = MapService.loadMap(targetMapName);
			if (mapModel === undefined) {
				return {
					ok: false,
					reason: `Course template '${targetMapName}' is missing from ServerStorage.Maps.`,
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

			bindObstaclesForMap(mapModel, currentMapOption);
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
			if (pendingVotedMapOption === undefined || !isMapOptionAvailable(pendingVotedMapOption)) {
				const winner = pickWinningMap();
				pendingVotedMapOption = winner.option;
				replicatedStorage.SetAttribute(SELECTED_MAP_ID_ATTRIBUTE, winner.option.Id);
				replicatedStorage.SetAttribute(SELECTED_MAP_TITLE_ATTRIBUTE, winner.option.Title);
				broadcastVotes(winner.option.Id, winner.tieBroken);
				const announceText = winner.tieBroken
					? `Next Map: ${winner.option.Title} (Tie-breaker)!`
					: `Next Map: ${winner.option.Title}!`;
				notificationRemote?.FireAllClients(announceText, "Info");
				logInfo(
					`[MapLifecycleBridge] Map vote winner=${winner.option.Id} tieBroken=${tostring(winner.tieBroken)}`,
				);
			}
			roundParticipants.clear();
			startPlayingMap(myToken);
		} else if (phase === "PostGame") {
			ObstacleService.stop();
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			PowerManager.EndRound();
			const firstPlaceUserId = qualifiedWinners[0]?.userId;
			for (const participant of roundParticipants) {
				if (participant.Parent !== undefined) {
					PlayerDataManager.recordTournamentEnd(
						participant,
						firstPlaceUserId !== undefined && participant.UserId === firstPlaceUserId,
					);
				}
			}
			roundParticipants.clear();
			for (const player of players.GetPlayers()) {
				PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
			}
		} else {
			roundParticipants.clear();
			// Always stop obstacles and return players to Lobby BEFORE unloading
			// ActiveMap so no character ever falls through a disappearing floor.
			ObstacleService.stop();
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			PowerManager.EndRound();
			sendPlayersToLobby();
			MapService.unloadMap();
			pendingVotedMapOption = undefined;
			replicatedStorage.SetAttribute(SELECTED_MAP_ID_ATTRIBUTE, "");
			replicatedStorage.SetAttribute(SELECTED_MAP_TITLE_ATTRIBUTE, "");
			resetVotes();
		}
	};

	const requestPlayEntry = (player: Player): PlayEntryResult => {
		const initialPhase = roundService.getCurrentPhase();

		if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true && MapService.getCurrentMap() !== undefined) {
			return {
				ok: true,
				status: "already_in_game",
				message: "You are already in the active round!",
				phase: initialPhase,
			};
		}

		// Queue-only enrollment: clicking PLAY in the Menu or Join Queue in the
		// Lobby HUD must NEVER force a phase jump or teleport the player early.
		// Queued players remain in the lobby through Lobby and Map Voting, and
		// enter the winning map together when Playing begins.
		player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, true);

		if (initialPhase === "Voting") {
			return {
				ok: true,
				status: "queued",
				message: "Joined the queue! Vote for the next map while waiting in the lobby.",
				phase: initialPhase,
			};
		}

		if (initialPhase === "Playing") {
			return {
				ok: true,
				status: "queued",
				message: "Round in progress — you are queued in the lobby for the next round!",
				phase: initialPhase,
			};
		}

		if (initialPhase === "PostGame") {
			return {
				ok: true,
				status: "queued",
				message: "Round just finished — you are queued for the next round!",
				phase: initialPhase,
			};
		}

		return {
			ok: true,
			status: "queued",
			message: roundService.isPaused()
				? "Joined the queue! Rounds are paused — you will stay in the lobby until play resumes."
				: "Joined the queue! Stay in the lobby — map voting starts soon.",
			phase: initialPhase,
		};
	};

	roundService.onPhaseChanged(handlePhase);
	handlePhase(roundService.getCurrentPhase());

	return {
		requestPlayEntry,
	};
}
