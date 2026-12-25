// Server tournament authority ported from the Studio-only
// `ServerScriptService.DontSpillIt.TournamentManager` ModuleScript. It owns the
// full lobby -> queue -> map vote -> countdown -> round -> results loop, the
// replicated `TournamentPhase` attribute on ReplicatedStorage, default-active
// enrollment with AFK exclusion, the locked three-round roster,
// deployment/teleport gates, and the server-validated vote and
// return-to-lobby remotes. Every gameplay side
// effect crosses an owning module boundary instead of writing another
// subsystem's state directly: soup state through SoupManager, physics through
// PhysicsCharacterManager, combat state through CombatManager, obstacles
// through ObstacleController, map lifecycle through MapManager, and profile
// counters through PlayerDataManager.
//
// The port keeps the exact remote names and payload shapes (`GameStateChanged`,
// `MapVoteUpdate`, `CastVote`, `Notification`, `ResultsUpdate`,
// `ReturnToLobby`, `SetTournamentOptIn`) under the code-owned
// `ReplicatedStorage.DontSpillIt.Remotes` folder ensured by the server
// bootstrap. It reads those instances through WaitForChild and type assertions
// and never creates or renames them itself; creating separate instances would
// disconnect the existing client UI from the server authority. `TournamentPhase`
// and `ActiveMapTheme` are still written as replicated attributes on
// ReplicatedStorage using the shared registry names, because the client reads
// them from there.
//
// The port also keeps the exact phase names, timer countdown semantics, vote
// counting, roster pruning, teleport re-validation, result scoring, and
// per-map optional overrides. The only API-casing adaptations are to the
// already-ported real modules: MapManager exposes lowerCamel methods and the
// existing PlayerDataManager port exposes `recordQualify`,
// `recordTournamentEnd`, and `getWins` rather than the Studio names.

import {
	ACTIVE_MAP_THEME_ATTRIBUTE,
	CAST_VOTE_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	FALL_ZONES_FOLDER_NAME,
	FROZEN_ATTRIBUTE,
	GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE,
	GAME_STATE_CHANGED_REMOTE_NAME,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	MAP_FALL_OUT_Y_ATTRIBUTE,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	PARTICIPATION_STATUS_ATTRIBUTE,
	QUALIFIED_ATTRIBUTE,
	RESULTS_UPDATE_REMOTE_NAME,
	RETURN_TO_LOBBY_REMOTE_NAME,
	SET_TOURNAMENT_OPT_IN_REMOTE_NAME,
	SOUP_ATTRIBUTE,
	STEADY_MODE_ATTRIBUTE,
	TournamentPhase,
	TOURNAMENT_PAUSED_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import type { MapOption } from "shared/dontSpillIt/config";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { CombatManager } from "server/dontSpillIt/combatManager";
import { MapManager } from "server/dontSpillIt/mapManager";
import { ObstacleController } from "server/dontSpillIt/obstacleController";
import { setMovementBase } from "server/dontSpillIt/powerModifiers";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { PowerManager } from "server/dontSpillIt/powerManager";
import { SoupManager } from "server/dontSpillIt/soupManager";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

// The Studio source indexes most remotes directly and waits only for
// SetTournamentOptIn. Waiting on every remote is safer under Rojo/Studio load
// ordering while preserving the exact stored-place names via constants; none
// of these remotes is created here.
function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const GameStateChanged = getRemoteEvent(GAME_STATE_CHANGED_REMOTE_NAME);
const MapVoteUpdate = getRemoteEvent(MAP_VOTE_UPDATE_REMOTE_NAME);
const CastVote = getRemoteEvent(CAST_VOTE_REMOTE_NAME);
const Notification = getRemoteEvent(NOTIFICATION_REMOTE_NAME);
const ResultsUpdate = getRemoteEvent(RESULTS_UPDATE_REMOTE_NAME);
const ReturnToLobby = getRemoteEvent(RETURN_TO_LOBBY_REMOTE_NAME);
const SetTournamentOptIn = getRemoteEvent(SET_TOURNAMENT_OPT_IN_REMOTE_NAME);

interface QualifiedEntry {
	readonly player: Player;
	readonly soup: number;
	readonly finishTime: number;
}

interface ResultsRow {
	readonly Name: string;
	readonly Status: string;
	readonly Qualified: boolean;
	readonly Soup: number;
	readonly RoundPoints: number;
	readonly TotalPoints: number;
}

// The vote result is sent over a RemoteEvent to Luau clients that read it as a
// string-keyed dictionary (`counts[opt.Id]`). A roblox-ts `Map` is a runtime
// object rather than a serializable dictionary, so the wire payload uses an
// index-signature table. That preserves the exact `MapVoteUpdate` payload the
// Studio client expects.
interface VoteCounts {
	[optionId: string]: number;
}

let loopRunning = false;
let roundSessionId = 0;
let lastReplicatedPhase: TournamentPhase | undefined;
let currentPhase: TournamentPhase = "INTERMISSION";
let currentRound = 1;
let currentTimer = 0;
let currentMapOption: MapOption | undefined = DontSpillItConfig.MAP_OPTIONS[0];
let statusText = "Waiting for players...";

const votes = new Map<Player, string>();
const tournamentPoints = new Map<Player, number>();
// Players locked into the active 3-round tournament (NEVER pulls in AFK players!)
const tournamentRoster: Player[] = [];
// [Player] = true
const tournamentRosterSet = new Set<Player>();
const roundParticipants: Player[] = [];
// [Player] = true for O(1) authoritative active-round checks
const roundParticipantSet = new Set<Player>();
const qualifiedOrder: QualifiedEntry[] = [];
const eliminatedOrder: Player[] = [];
// Rate-limit guard [Player] = os.clock()
const lastOptInToggle = new Map<Player, number>();
// [Player] = true (prevents duplicate CharacterAdded hooks)
const initializedPlayers = new Set<Player>();

// Server-authoritative enrollment predicate: active players are opted in by
// default (initPlayer writes TournamentQueued = true), but an AFK player is
// never treated as queued even while that preference attribute remains true.
// ActivityTracker owns both manual AFK and the five-minute inactivity timeout,
// so a single derived IsAfk check excludes both. A nil or false attribute
// still means explicitly opted out (or legacy pre-default state), never
// auto-enrolled behind an explicit opt-out.
function isQueued(player: Player | undefined): boolean {
	return (
		player !== undefined &&
		player.Parent !== undefined &&
		player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true &&
		!ActivityTracker.IsAfk(player)
	);
}

function getQueuedPlayers(): Player[] {
	const list: Player[] = [];
	for (const plr of players.GetPlayers()) {
		if (isQueued(plr)) {
			list.push(plr);
		}
	}
	return list;
}

function isInRoster(player: Player | undefined): boolean {
	return player !== undefined && player.Parent !== undefined && tournamentRosterSet.has(player);
}

function isInActiveTournament(player: Player | undefined): boolean {
	return isInRoster(player);
}

function isActiveRoundParticipant(player: Player | undefined): boolean {
	return (
		player !== undefined &&
		player.Parent !== undefined &&
		roundParticipantSet.has(player) &&
		isInRoster(player) &&
		(currentPhase === "COUNTDOWN" || currentPhase === "ROUND_ACTIVE")
	);
}

// Central deployment gate checked immediately before ANY teleport or gameplay
// physics activation for a round. For Round 1 pre-deploy, the player MUST still
// be actively enrolled (not AFK and not explicitly opted out) as well as in the
// roster; for Rounds 2..3 of an active tournament, locked roster participants
// remain eligible even if they toggled AFK for the NEXT tournament mid-round.
function canDeployPlayerToCurrentRound(player: Player): boolean {
	if (!isInRoster(player)) {
		return false;
	}
	if (currentRound === 1 && !isQueued(player)) {
		return false;
	}
	return true;
}

function removeFromRoster(player: Player): void {
	if (!tournamentRosterSet.has(player)) {
		return;
	}
	tournamentRosterSet.delete(player);
	for (let i = tournamentRoster.size() - 1; i >= 0; i--) {
		if (tournamentRoster[i] === player) {
			tournamentRoster.remove(i);
		}
	}
	votes.delete(player);
	if (player.Parent !== undefined) {
		player.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
		const q = isQueued(player);
		player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, q ? "QUEUED" : "NOT_QUEUED");
	}
}

function pruneRoster(): void {
	for (let i = tournamentRoster.size() - 1; i >= 0; i--) {
		const plr = tournamentRoster[i];
		if (plr.Parent === undefined) {
			tournamentRosterSet.delete(plr);
			tournamentRoster.remove(i);
		}
	}
}

function clearRoundParticipants(): void {
	roundParticipants.clear();
	roundParticipantSet.clear();
}

function clearRoster(): void {
	for (const plr of tournamentRoster) {
		if (plr.Parent !== undefined) {
			plr.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
			const q = isQueued(plr);
			plr.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, q ? "QUEUED" : "NOT_QUEUED");
		}
	}
	tournamentRoster.clear();
	tournamentRosterSet.clear();
	clearRoundParticipants();
}

// Lua returned three unnamed values from countStatus; an object keeps the
// three named counters together for broadcastState without changing which
// conditions increment each one.
function countStatus(): { alive: number; qualified: number; total: number } {
	let alive = 0;
	let qualified = 0;
	let total = 0;
	for (const plr of roundParticipants) {
		if (plr.Parent !== undefined && roundParticipantSet.has(plr)) {
			total += 1;
			const st = SoupManager.GetState(plr);
			if (st !== undefined) {
				if (st.qualified) {
					qualified += 1;
				} else if (!st.eliminated) {
					alive += 1;
				}
			}
		}
	}
	return { alive, qualified, total };
}

function broadcastState(): void {
	if (lastReplicatedPhase !== currentPhase) {
		lastReplicatedPhase = currentPhase;
		replicatedStorage.SetAttribute(TOURNAMENT_PHASE_ATTRIBUTE, currentPhase);
	}
	const status = countStatus();
	const queuedCount = getQueuedPlayers().size();
	GameStateChanged.FireAllClients({
		Phase: currentPhase,
		Timer: math.max(0, math.ceil(currentTimer)),
		Round: currentRound,
		TotalRounds: DontSpillItConfig.ROUNDS_PER_TOURNAMENT,
		MapTitle: currentMapOption !== undefined ? currentMapOption.Title : "THE GIANT KITCHEN",
		AliveCount: status.alive,
		QualifiedCount: status.qualified,
		TotalCount: status.total,
		PlayerCount: players.GetPlayers().size(),
		QueuedCount: queuedCount,
		RosterCount: tournamentRoster.size(),
		TournamentActive: currentPhase !== "INTERMISSION" || tournamentRoster.size() > 0,
		MinPlayers: DontSpillItConfig.MIN_PLAYERS,
		RoundTime:
			currentMapOption !== undefined
				? (currentMapOption.RoundTime ?? DontSpillItConfig.ROUND_TIME)
				: DontSpillItConfig.ROUND_TIME,
		StatusText: statusText,
	});
}

function broadcastVotes(): void {
	const counts: VoteCounts = {};
	for (const opt of DontSpillItConfig.MAP_OPTIONS) {
		counts[opt.Id] = 0;
	}
	for (const [plr, optId] of votes) {
		if (plr.Parent !== undefined && isInRoster(plr) && counts[optId] !== undefined) {
			counts[optId] += 1;
		}
	}
	MapVoteUpdate.FireAllClients(counts);
}

function pickWinningMap(): MapOption {
	const counts: VoteCounts = {};
	for (const opt of DontSpillItConfig.MAP_OPTIONS) {
		if (opt.Available) {
			counts[opt.Id] = 0;
		}
	}
	for (const [plr, optId] of votes) {
		if (plr.Parent !== undefined && isInRoster(plr) && counts[optId] !== undefined) {
			counts[optId] += 1;
		}
	}
	let best = DontSpillItConfig.MAP_OPTIONS[0];
	let bestCount = -1;
	for (const opt of DontSpillItConfig.MAP_OPTIONS) {
		if (opt.Available && (counts[opt.Id] ?? 0) > bestCount) {
			bestCount = counts[opt.Id] ?? 0;
			best = opt;
		}
	}
	return best;
}

function setPlayerFrozen(player: Player, frozen: boolean): void {
	player.SetAttribute(FROZEN_ATTRIBUTE, frozen);
	const character = player.Character;
	const hum = character?.FindFirstChildOfClass("Humanoid");
	if (hum !== undefined) {
		hum.UseJumpPower = true;
		if (frozen) {
			setMovementBase(hum, "WalkSpeed", 0);
			setMovementBase(hum, "JumpPower", 0);
		} else {
			const steady = player.GetAttribute(STEADY_MODE_ATTRIBUTE);
			// Match Luau truthiness rather than JS truthiness: only nil/false is
			// falsy there, while numeric/string values count as steady mode.
			setMovementBase(
				hum,
				"WalkSpeed",
				steady !== undefined && steady !== false
					? DontSpillItConfig.STEADY_WALK_SPEED
					: DontSpillItConfig.NORMAL_WALK_SPEED,
			);
			setMovementBase(hum, "JumpPower", DontSpillItConfig.JUMP_POWER);
		}
	}
}

function enforceLobbyState(player: Player, teleportToLobbySpawn: boolean): void {
	if (player.Parent === undefined) return;
	player.SetAttribute(IN_KITCHEN_ATTRIBUTE, false);
	PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);
	SoupManager.ClearPlayer(player);
	setPlayerFrozen(player, false);
	if (teleportToLobbySpawn) {
		const spawns = MapManager.getLobbySpawns();
		if (spawns.size() > 0) {
			// Lua's random helper returns a 1-based array index; roblox-ts arrays
			// are 0-based, so subtract one after drawing the same inclusive range.
			const sp = spawns[math.random(1, spawns.size()) - 1];
			MapManager.teleportCharacter(player, sp);
		}
	}
}

function sendToLobby(player: Player): void {
	enforceLobbyState(player, true);
}

function characterIsReady(player: Player): boolean {
	return player.Character !== undefined && player.Character.FindFirstChild("HumanoidRootPart") !== undefined;
}

function ensureCharacterLoaded(player: Player): void {
	if (!characterIsReady(player)) {
		// The installed Roblox typings mark Player.LoadCharacter deprecated in
		// favour of LoadCharacterAsync. The port deliberately keeps the source
		// call here: the source's readiness poll is written around this call's
		// yield/completion semantics, and swapping to the async variant without
		// Studio verification would change when the guard resumes.
		player.LoadCharacter();
		const t0 = os.clock();
		while (!characterIsReady(player) && os.clock() - t0 < 5) {
			task.wait(0.1);
		}
	}
}

// Server-validated Map Vote (only active eligible roster members may vote!)
CastVote.OnServerEvent.Connect((player, ...args) => {
	if (currentPhase !== "MAP_VOTING") return;
	const optionId = args[0];
	if (!typeIs(optionId, "string")) return;
	if (!canDeployPlayerToCurrentRound(player)) return;
	for (const opt of DontSpillItConfig.MAP_OPTIONS) {
		if (opt.Id === optionId && opt.Available) {
			votes.set(player, optionId);
			ActivityTracker.RecordActivity(player);
			broadcastVotes();
			return;
		}
	}
});

// Server-authoritative Tournament Opt-In / AFK preference toggle!
function setPlayerOptIn(player: Player | undefined, wantQueued: unknown): boolean {
	if (player === undefined || player.Parent === undefined) return false;
	if (!typeIs(wantQueued, "boolean")) return false;

	const now = os.clock();
	const lastToggle = lastOptInToggle.get(player);
	if (lastToggle !== undefined && now - lastToggle < 0.25) {
		return false;
	}
	lastOptInToggle.set(player, now);

	const prev = isQueued(player);
	// This existing SET AFK / JOIN TOURNAMENT button and remote are the manual
	// AFK override: setting AFK marks the sticky manual flag (without touching
	// lastActive), while JOIN is the explicit clear that restores activity and
	// refreshes the timestamp. Activity itself never clears the manual flag, so
	// a stray keystroke cannot silently undo "I am away". TournamentQueued is
	// still written here because this module owns that preference attribute and
	// the HUD reads it to label the same button.
	if (wantQueued) {
		ActivityTracker.ClearManualAfk(player);
	} else {
		ActivityTracker.SetManualAfk(player, true);
	}
	player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, wantQueued);

	// If a player switches to AFK BEFORE Round 1 has even deployed (during
	// INTERMISSION or Round 1 MAP_VOTING), immediately withdraw them from the
	// pre-round roster so they are NEVER spawned into Round 1!
	if (!wantQueued && currentRound === 1 && (currentPhase === "INTERMISSION" || currentPhase === "MAP_VOTING")) {
		removeFromRoster(player);
		enforceLobbyState(player, false);
		if (prev !== wantQueued) {
			Notification.FireClient(player, "AFK mode ON — you will stay in the lobby!", "Info");
		}
		if (currentPhase === "MAP_VOTING") {
			broadcastVotes();
		}
		broadcastState();
		return true;
	}

	// Once a round has actually deployed (COUNTDOWN / ROUND_ACTIVE) or during
	// Rounds 2..3 of an active tournament, do not forcibly remove an active
	// participant mid-round; their AFK/Queued preference applies to the NEXT tournament.
	const participatingNow =
		isInRoster(player) &&
		(currentPhase === "COUNTDOWN" ||
			currentPhase === "ROUND_ACTIVE" ||
			(currentRound > 1 && currentPhase === "MAP_VOTING"));

	if (participatingNow) {
		if (prev !== wantQueued) {
			if (wantQueued) {
				Notification.FireClient(player, "Queued for the NEXT tournament!", "Qualified");
			} else {
				Notification.FireClient(player, "Set to AFK for NEXT tournament — finish this round first!", "Info");
			}
		}
	} else {
		// In Lobby, Intermission, Results, or Joined Mid-Tournament -> update ParticipationStatus immediately!
		if (player.GetAttribute(ELIMINATED_ATTRIBUTE) !== true || currentPhase === "INTERMISSION") {
			player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, wantQueued ? "QUEUED" : "NOT_QUEUED");
		}
		if (prev !== wantQueued) {
			if (wantQueued) {
				const msg =
					tournamentRoster.size() > 0
						? "Queued for the NEXT tournament! (Round in progress)"
						: "Queued for the next tournament!";
				Notification.FireClient(player, msg, "Qualified");
			} else {
				Notification.FireClient(player, "AFK mode ON — stay in the lobby as long as you like!", "Info");
			}
		}
	}

	broadcastState();
	return true;
}

SetTournamentOptIn.OnServerEvent.Connect((player, ...args) => {
	setPlayerOptIn(player, args[0]);
});

// Server-validated Return-to-Lobby button (allowed during RESULTS or when already eliminated/qualified)
ReturnToLobby.OnServerEvent.Connect((player) => {
	const st = SoupManager.GetState(player);
	if (currentPhase === "RESULTS" || (st !== undefined && (st.eliminated || st.qualified)) || !isInRoster(player)) {
		ActivityTracker.RecordActivity(player);
		sendToLobby(player);
		if (!isInRoster(player) || currentPhase === "RESULTS") {
			const q = isQueued(player);
			player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, q ? "QUEUED" : "NOT_QUEUED");
		}
	}
});

// Elimination callback
SoupManager.OnPlayerEliminated = (player: Player) => {
	const elimSession = roundSessionId;
	roundParticipantSet.delete(player);
	player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, "ELIMINATED");
	eliminatedOrder.push(player);
	broadcastState();
	task.delay(2.0, () => {
		if (player.Parent !== undefined && currentPhase === "ROUND_ACTIVE" && roundSessionId === elimSession) {
			sendToLobby(player);
		}
	});
};

// Authoritative initialization & respawn guard for EVERY player (including
// players already connected before TournamentManager finished requiring!).
function initPlayer(player: Player): void {
	if (initializedPlayers.has(player)) return;
	initializedPlayers.add(player);

	tournamentPoints.set(player, tournamentPoints.get(player) ?? 0);
	player.SetAttribute(SOUP_ATTRIBUTE, DontSpillItConfig.MAX_SOUP);
	player.SetAttribute(ELIMINATED_ATTRIBUTE, false);
	player.SetAttribute(QUALIFIED_ATTRIBUTE, false);
	player.SetAttribute(FROZEN_ATTRIBUTE, false);
	player.SetAttribute(IN_KITCHEN_ATTRIBUTE, false);
	// Active players are enrolled by default. ActivityTracker excludes manual
	// AFK and five-minute-idle players from the enrollment set without this
	// attribute needing to flip on every idle transition, while an explicit
	// SET AFK button press still writes false and keeps the existing HUD label
	// in sync. Defaulting to false here would undo the intended auto-enrollment
	// and leave active players stuck in the lobby until they clicked JOIN.
	if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) !== true) {
		player.SetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE, true);
	}
	player.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
	player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, isQueued(player) ? "QUEUED" : "NOT_QUEUED");
	player.SetAttribute(GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE, false);
	PhysicsCharacterManager.SetGameplayPhysicsActive(player, false);

	// Respawn pathway guard: whenever a character spawns/respawns, verify
	// server-side whether they are an active course participant. AFK and
	// non-participating lobby players ALWAYS stay cleanly in the Lobby with
	// normal Roblox movement and are NEVER pulled into an active round!
	player.CharacterAdded.Connect(() => {
		task.defer(() => {
			if (player.Parent === undefined) return;
			if (!isActiveRoundParticipant(player)) {
				enforceLobbyState(player, false);
				if (!isInRoster(player)) {
					player.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
					const q = isQueued(player);
					player.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, q ? "QUEUED" : "NOT_QUEUED");
				}
			}
		});
	});

	task.defer(() => {
		task.wait(0.8);
		if (player.Parent === undefined) return;
		broadcastState();
		if (currentPhase === "MAP_VOTING" && canDeployPlayerToCurrentRound(player)) {
			broadcastVotes();
		}
	});
}

for (const existingPlayer of players.GetPlayers()) {
	initPlayer(existingPlayer);
}
players.PlayerAdded.Connect(initPlayer);

players.PlayerRemoving.Connect((player) => {
	initializedPlayers.delete(player);
	votes.delete(player);
	tournamentPoints.delete(player);
	lastOptInToggle.delete(player);
	tournamentRosterSet.delete(player);
	roundParticipantSet.delete(player);
	for (let i = tournamentRoster.size() - 1; i >= 0; i--) {
		if (tournamentRoster[i] === player) {
			tournamentRoster.remove(i);
		}
	}
	for (let i = roundParticipants.size() - 1; i >= 0; i--) {
		if (roundParticipants[i] === player) {
			roundParticipants.remove(i);
		}
	}
	broadcastState();
});

// Only the tournament loop consumes a jump. A second coroutine could unload
// the map under a character still deploying, or let an old countdown start
// another round. A newer request supersedes one still waiting for a safe point.
let requested: TournamentPhase | undefined;
let pausedAt: number | undefined;
let pausedSeconds = 0;

function hasRequest(): boolean {
	return requested !== undefined;
}

function takeRequest(): TournamentPhase | undefined {
	const phase = requested;
	requested = undefined;
	return phase;
}

function takeResultsRequest(): boolean {
	if (requested !== "RESULTS") return false;
	requested = undefined;
	return true;
}

function pausePhase(): void {
	if (pausedAt !== undefined) return;
	pausedAt = os.clock();
	replicatedStorage.SetAttribute(TOURNAMENT_PAUSED_ATTRIBUTE, true);
}

function resumePhase(): void {
	if (pausedAt !== undefined) pausedSeconds += os.clock() - pausedAt;
	pausedAt = undefined;
	replicatedStorage.SetAttribute(TOURNAMENT_PAUSED_ATTRIBUTE, false);
}

function setPhase(phase: TournamentPhase): void {
	requested = phase;
	resumePhase();
}

// currentTimer remains the whole-second value sent to the HUD. Excluding
// paused intervals from the clock also preserves the unfinished part of a
// tick. Checking a flag only after task.wait(1) would lose that fraction and
// could advance a phase while paused on its last second.
function phaseClock(): number {
	return (pausedAt ?? os.clock()) - pausedSeconds;
}

function waitForTick(seconds: number): boolean {
	const deadline = phaseClock() + seconds;
	while (!hasRequest() && (pausedAt !== undefined || phaseClock() < deadline)) task.wait();
	return !hasRequest();
}

function showResults(preview: boolean): void {
	// A jump from outside gameplay has no legal scores. Clear any previous
	// finishers before publishing the ordinary results payload so an old round
	// cannot pay out twice or record a second tournament win.
	if (preview) {
		clearRoundParticipants();
		qualifiedOrder.clear();
		eliminatedOrder.clear();
	}
	// 5. RESULTS
	roundSessionId += 1;
	SoupManager.RoundActive = false;
	CombatManager.CombatEnabled = false;
	ObstacleController.Stop();
	for (const plr of players.GetPlayers()) {
		PhysicsCharacterManager.SetGameplayPhysicsActive(plr, false);
	}
	currentPhase = "RESULTS";
	statusText = string.format("Round %d Results!", currentRound);
	PowerManager.EndRound();

	const resultsList: ResultsRow[] = [];
	const qualifiedSet = new Set<Player>();
	for (let index = 0; index < qualifiedOrder.size(); index++) {
		const entry = qualifiedOrder[index];
		const place = index + 1;
		if (entry.player.Parent !== undefined) {
			qualifiedSet.add(entry.player);
			const pts = math.max(10, 120 - (place - 1) * 15) + math.floor(entry.soup * 0.5);
			const totalPoints = (tournamentPoints.get(entry.player) ?? 0) + pts;
			tournamentPoints.set(entry.player, totalPoints);
			resultsList.push({
				Name: entry.player.DisplayName,
				Status: `QUALIFIED #${place}`,
				Qualified: true,
				Soup: entry.soup,
				RoundPoints: pts,
				TotalPoints: totalPoints,
			});
		}
	}

	for (const plr of roundParticipants) {
		if (plr.Parent !== undefined && !qualifiedSet.has(plr)) {
			const st = SoupManager.GetState(plr);
			const soupLeft = st !== undefined ? math.floor(st.soup + 0.5) : 0;
			const pts = soupLeft > 0 ? math.floor(soupLeft * 0.2) : 0;
			const totalPoints = (tournamentPoints.get(plr) ?? 0) + pts;
			tournamentPoints.set(plr, totalPoints);
			resultsList.push({
				Name: plr.DisplayName,
				Status: soupLeft <= 0 ? "SPILLED OUT" : "TIME UP",
				Qualified: false,
				Soup: soupLeft,
				RoundPoints: pts,
				TotalPoints: totalPoints,
			});
		}
	}

	resultsList.sort((a, b) => {
		if (a.TotalPoints !== b.TotalPoints) return a.TotalPoints > b.TotalPoints;
		return a.Soup > b.Soup;
	});

	const isTournamentEnd = !preview && currentRound >= DontSpillItConfig.ROUNDS_PER_TOURNAMENT;
	let championName: string | undefined = undefined;
	if (resultsList.size() > 0 && resultsList[0].TotalPoints > 0) {
		championName = resultsList[0].Name;
	}
	let championUserId = 0;
	let championWins = 0;
	if (isTournamentEnd) {
		for (const plr of roundParticipants) {
			if (plr.Parent !== undefined) {
				const isWin = championName !== undefined && plr.DisplayName === championName;
				PlayerDataManager.recordTournamentEnd(plr, isWin);
				if (isWin) {
					championUserId = plr.UserId;
					championWins = PlayerDataManager.getWins(plr);
				}
			}
		}
	}

	ResultsUpdate.FireAllClients({
		Round: currentRound,
		TotalRounds: DontSpillItConfig.ROUNDS_PER_TOURNAMENT,
		IsTournamentEnd: isTournamentEnd,
		Champion: championName,
		ChampionUserId: championUserId,
		ChampionWins: championWins,
		Rows: resultsList,
	});

	do {
		for (let t = DontSpillItConfig.RESULTS_TIME; t >= 1; t--) {
			currentTimer = t;
			broadcastState();
			if (!waitForTick(1)) break;
		}
	} while (takeResultsRequest());
	if (preview) return;
	for (const plr of roundParticipants) {
		if (plr.Parent !== undefined) {
			sendToLobby(plr);
		}
	}
	clearRoundParticipants();
	MapManager.unloadMap();

	if (isTournamentEnd) {
		currentRound = 1;
		clearRoster();
		tournamentPoints.clear();
		for (const plr of players.GetPlayers()) {
			tournamentPoints.set(plr, 0);
		}
	} else {
		currentRound += 1;
	}
}

function startLoop(): void {
	if (loopRunning) return; // Prevent duplicate round loops!
	loopRunning = true;
	resumePhase();
	MapManager.unloadMap();

	task.spawn(() => {
		while (true) {
			const jump = takeRequest();
			if (jump !== undefined) {
				roundSessionId += 1;
				if (currentPhase === "ROUND_ACTIVE") PowerManager.EndRound();
				currentTimer = 0;
			}
			// Ensure clean lobby state between tournaments or rounds.
			// Always return any player still in the kitchen to Lobby BEFORE unloading ActiveMap
			// so a floor is never destroyed beneath a character.
			currentPhase = "INTERMISSION";
			SoupManager.RoundActive = false;
			CombatManager.CombatEnabled = false;
			ObstacleController.Stop();
			clearRoundParticipants();

			for (const plr of players.GetPlayers()) {
				if (plr.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
					sendToLobby(plr);
				} else {
					enforceLobbyState(plr, false);
				}
				if (!isInRoster(plr)) {
					plr.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, false);
					const q = isQueued(plr);
					plr.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, q ? "QUEUED" : "NOT_QUEUED");
				}
			}

			MapManager.unloadMap();

			if (jump === "RESULTS") {
				showResults(true);
				continue;
			}
			const skipLobby = jump !== undefined && jump !== "INTERMISSION";
			const directMap = jump === "COUNTDOWN" || jump === "ROUND_ACTIVE";
			// 1. INTERMISSION / AUTO-ENROLLMENT
			// Before Round 1: wait cleanly for enough active players. Every
			// non-AFK player is enrolled by default; getQueuedPlayers excludes
			// manual AFK and five-minute-idle players via ActivityTracker.IsAfk,
			// so an idle player is never auto-enrolled just because they are
			// connected, and a manually AFK player remains excluded until they
			// explicitly clear AFK.
			if (currentRound === 1) {
				clearRoster();
				let queued = getQueuedPlayers();
				if (queued.size() < DontSpillItConfig.MIN_PLAYERS) {
					currentTimer = 0;
					statusText = string.format(
						"Waiting for active players (%d / %d enrolled)",
						queued.size(),
						DontSpillItConfig.MIN_PLAYERS,
					);
					broadcastState();
					while (getQueuedPlayers().size() < DontSpillItConfig.MIN_PLAYERS) {
						if (!waitForTick(0.5)) break;
						const nowQ = getQueuedPlayers();
						const nextText = string.format(
							"Waiting for active players (%d / %d enrolled)",
							nowQ.size(),
							DontSpillItConfig.MIN_PLAYERS,
						);
						if (nextText !== statusText) {
							statusText = nextText;
							broadcastState();
						}
					}
					if (hasRequest()) continue;
					queued = getQueuedPlayers();
				}

				statusText = string.format("Tournament starting soon! (%d queued)", queued.size());
				let cancelled = false;
				for (let t = skipLobby ? 0 : DontSpillItConfig.INTERMISSION_TIME; t >= 1; t--) {
					const nowQueued = getQueuedPlayers();
					if (nowQueued.size() < DontSpillItConfig.MIN_PLAYERS) {
						cancelled = true;
						break;
					}
					currentTimer = t;
					statusText = string.format("Tournament starting in %ds! (%d queued)", t, nowQueued.size());
					broadcastState();
					if (!waitForTick(1)) break;
				}
				if (cancelled) {
					currentTimer = 0;
					broadcastState();
					continue;
				}

				// Snapshot only currently enrolled, non-AFK players into this
				// tournament roster; explicit opt-outs and AFK players are absent.
				const finalQueued = getQueuedPlayers();
				if (finalQueued.size() < DontSpillItConfig.MIN_PLAYERS) {
					continue;
				}
				tournamentRoster.clear();
				tournamentRosterSet.clear();
				tournamentPoints.clear();
				for (let i = 0; i < finalQueued.size(); i++) {
					const plr = finalQueued[i];
					if (i + 1 <= DontSpillItConfig.MAX_PLAYERS && isQueued(plr)) {
						tournamentRoster.push(plr);
						tournamentRosterSet.add(plr);
						tournamentPoints.set(plr, 0);
						plr.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, true);
						plr.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, "IN_TOURNAMENT");
					}
				}
			} else {
				// Between Round 1->2 or 2->3: keep ONLY existing tournamentRoster.
				// AFK players already locked into this tournament keep their
				// slot until they leave; AFK only excludes new auto-enrollment.
				pruneRoster();
				if (tournamentRoster.size() === 0) {
					currentRound = 1;
					clearRoster();
					continue;
				}
				statusText = string.format(
					"Round %d of %d starting soon!",
					currentRound,
					DontSpillItConfig.ROUNDS_PER_TOURNAMENT,
				);
				for (let t = skipLobby ? 0 : DontSpillItConfig.INTERMISSION_TIME; t >= 1; t--) {
					pruneRoster();
					if (tournamentRoster.size() === 0) break;
					currentTimer = t;
					broadcastState();
					if (!waitForTick(1)) break;
				}
				pruneRoster();
				if (tournamentRoster.size() === 0) {
					currentRound = 1;
					clearRoster();
					continue;
				}
			}

			if (hasRequest()) continue;
			// 2. MAP VOTING (only eligible tournamentRoster participants vote & enter!)
			votes.clear();
			if (!directMap) {
				currentPhase = "MAP_VOTING";
				statusText = "Vote for the next map!";
				broadcastVotes();
			}

			let votingAborted = false;
			for (let t = directMap ? 0 : DontSpillItConfig.VOTING_TIME; t >= 1; t--) {
				pruneRoster();
				if (tournamentRoster.size() < (currentRound === 1 ? DontSpillItConfig.MIN_PLAYERS : 1)) {
					votingAborted = true;
					break;
				}
				currentTimer = t;
				broadcastState();
				if (!waitForTick(1)) break;
			}

			pruneRoster();
			if (hasRequest()) continue;
			// Re-filter Round 1 roster in case any player toggled AFK right at the end of MAP_VOTING
			if (currentRound === 1) {
				for (let i = tournamentRoster.size() - 1; i >= 0; i--) {
					const plr = tournamentRoster[i];
					if (!isQueued(plr)) {
						removeFromRoster(plr);
					}
				}
			}

			if (votingAborted || tournamentRoster.size() < (currentRound === 1 ? DontSpillItConfig.MIN_PLAYERS : 1)) {
				currentRound = 1;
				clearRoster();
				currentTimer = 0;
				broadcastState();
				continue;
			}

			// A Playing jump bypasses only the ballot and timed countdown. Keep
			// the same loading, deployment and activation path or the HUD could
			// announce Playing while racers are frozen in an empty lobby.
			let mapOption: MapOption;
			if (directMap) {
				const options = DontSpillItConfig.MAP_OPTIONS.filter(
					(opt) => opt.Available && MapManager.hasMap(opt.MapModelName),
				);
				if (options.size() === 0) {
					warn("[Tournament] No available map models for phase jump");
					continue;
				}
				mapOption = options[math.random(1, options.size()) - 1];
			} else mapOption = pickWinningMap();
			currentMapOption = mapOption;
			Notification.FireAllClients(`Selected: ${mapOption.Title}!`, "Info");

			// 3. LOAD MAP & COUNTDOWN (STRICT server-authoritative eligibility check per player!)
			roundSessionId += 1;
			currentPhase = "COUNTDOWN";
			statusText = `Loading ${mapOption.Title}...`;
			broadcastState();

			const mapModel = MapManager.loadMap(mapOption.MapModelName);
			const ready = MapManager.waitForMapReady(mapModel, 3.0);
			if (hasRequest() || (directMap && !ready)) continue;
			SoupManager.SpillMultiplier = mapOption.SpillMultiplier ?? 1.0;
			const fallOutY = mapModel.GetAttribute(MAP_FALL_OUT_Y_ATTRIBUTE);
			SoupManager.FallOutY = typeIs(fallOutY, "number") ? fallOutY : 55;
			// The original assigned whatever child was found; the port only
			// forwards a real Folder because SoupManager reads its children.
			const fallZones = mapModel.FindFirstChild(FALL_ZONES_FOLDER_NAME);
			SoupManager.FallZones = fallZones !== undefined && fallZones.IsA("Folder") ? fallZones : undefined;
			SoupManager.FallReason = mapOption.FallReason;
			replicatedStorage.SetAttribute(ACTIVE_MAP_THEME_ATTRIBUTE, mapOption.Theme ?? "");

			const startSpawns = MapManager.getStartSpawns();
			if (directMap && startSpawns.size() === 0) {
				warn("[Tournament] Selected map has no start spawns");
				continue;
			}
			clearRoundParticipants();
			qualifiedOrder.clear();
			eliminatedOrder.clear();

			for (let i = 0; i < tournamentRoster.size(); i++) {
				const plr = tournamentRoster[i];
				// Final authoritative eligibility check immediately prior to teleportation!
				if (canDeployPlayerToCurrentRound(plr) && i + 1 <= DontSpillItConfig.MAX_PLAYERS) {
					roundParticipants.push(plr);
					roundParticipantSet.add(plr);
					tournamentPoints.set(plr, tournamentPoints.get(plr) ?? 0);
					ensureCharacterLoaded(plr);
					// Re-verify after potential LoadCharacter yield so a player who toggled AFK
					// during Round 1 load is never teleported onto the course.
					if (hasRequest()) break;
					if (canDeployPlayerToCurrentRound(plr) && (!directMap || characterIsReady(plr))) {
						// Lua used 1-based roster index `i` and a 1-based spawns array;
						// the 0-based loop index maps directly to the same modulo slot.
						const spawnIndex = i % math.max(1, startSpawns.size());
						const rawSpawn = startSpawns[spawnIndex];
						const rawCF = rawSpawn ?? new CFrame(1325, 84, -56);
						const spCF = MapManager.getSafeSpawnCFrame(rawCF, mapModel);
						MapManager.teleportCharacter(plr, spCF);
						plr.SetAttribute(IN_KITCHEN_ATTRIBUTE, true);
						plr.SetAttribute(IN_TOURNAMENT_ATTRIBUTE, true);
						plr.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, "IN_TOURNAMENT");
						PhysicsCharacterManager.SetGameplayPhysicsActive(plr, false);
						SoupManager.ResetPlayer(plr, spCF);
						setPlayerFrozen(plr, true);
					} else {
						roundParticipantSet.delete(plr);
						// Preserved source behavior: `table.remove(roundParticipants)`
						// pops the last participant instead of removing `plr` by
						// identity. If `plr` disconnected during the character-load
						// yield, PlayerRemoving already removed them, so this can pop
						// a different participant; reported rather than redesigned.
						// Admin deployment can also reject a missing root. Only pop the
						// entry we just pushed if it survived PlayerRemoving, so another
						// deployed racer cannot be left frozen outside the activation list.
						if (!directMap || roundParticipants[roundParticipants.size() - 1] === plr)
							roundParticipants.pop();
						enforceLobbyState(plr, false);
					}
				}
			}

			if (hasRequest()) continue;
			if (roundParticipants.size() === 0) {
				currentRound = 1;
				clearRoster();
				for (const plr of players.GetPlayers()) {
					if (plr.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
						sendToLobby(plr);
					}
				}
				MapManager.unloadMap();
				continue;
			}

			statusText = "Hold onto your soup!";
			for (let t = jump === "ROUND_ACTIVE" ? 0 : DontSpillItConfig.COUNTDOWN_TIME; t >= 1; t--) {
				currentTimer = t;
				broadcastState();
				if (!waitForTick(1)) break;
			}

			if (!waitForTick(0)) continue;
			if (directMap && (mapModel.Parent === undefined || roundParticipants.size() === 0)) continue;
			// 4. ROUND ACTIVE
			currentPhase = "ROUND_ACTIVE";
			statusText = "Carry your soup to the FINISH!";
			SoupManager.RoundActive = true;
			CombatManager.CombatEnabled = true;
			PowerManager.BeginRound();

			for (const plr of roundParticipants) {
				if (
					plr.Parent !== undefined &&
					roundParticipantSet.has(plr) &&
					plr.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true
				) {
					setPlayerFrozen(plr, false);
					PhysicsCharacterManager.SetGameplayPhysicsActive(plr, true);
				}
			}

			const roundStartClock = os.clock();
			ObstacleController.Start(mapModel, mapOption.ObstacleSpeed ?? 1.0, (plr) => {
				if (!isActiveRoundParticipant(plr)) {
					return;
				}
				if (SoupManager.MarkQualified(plr)) {
					roundParticipantSet.delete(plr);
					plr.SetAttribute(PARTICIPATION_STATUS_ATTRIBUTE, "QUALIFIED");
					PhysicsCharacterManager.SetGameplayPhysicsActive(plr, false);
					const st = SoupManager.GetState(plr);
					const soupLeft = st !== undefined ? math.floor(st.soup + 0.5) : 0;
					const place = qualifiedOrder.size() + 1;
					qualifiedOrder.push({
						player: plr,
						soup: soupLeft,
						finishTime: os.clock() - roundStartClock,
					});
					PlayerDataManager.recordQualify(plr, soupLeft);
					Notification.FireAllClients(
						string.format("#%d %s QUALIFIED with %d%% soup!", place, plr.DisplayName, soupLeft),
						"Qualified",
					);
					broadcastState();
				}
			});

			for (let t = mapOption.RoundTime ?? DontSpillItConfig.ROUND_TIME; t >= 1; t--) {
				currentTimer = t;
				broadcastState();
				const alive = countStatus().alive;
				if (alive === 0) {
					waitForTick(0);
					break;
				}
				if (!waitForTick(1)) break;
			}

			if (hasRequest() && !takeResultsRequest()) continue;
			showResults(false);
		}
	});
}

export const TournamentManager = {
	SetPhase: setPhase,
	PausePhase: pausePhase,
	ResumePhase: resumePhase,
	IsQueued: isQueued,
	IsInActiveTournament: isInActiveTournament,
	IsActiveRoundParticipant: isActiveRoundParticipant,
	SetPlayerOptIn: setPlayerOptIn,
	StartLoop: startLoop,
};
