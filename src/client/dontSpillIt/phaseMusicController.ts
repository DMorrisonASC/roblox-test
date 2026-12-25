// Client-only phase music presenter. The server owns the tournament phase and
// publishes it through the existing GameStateChanged broadcast (whose payload
// carries Phase and Timer) plus the replicated TournamentPhase attribute. This
// module subscribes to that existing fact instead of introducing a parallel
// phase event, and only owns local Sound playback.
//
// The two music tracks are Studio-authored Sound templates found by exact name
// (case-insensitive) anywhere under ReplicatedStorage, following the same
// template contract as SmiteVfx's thunder sound. The template owns SoundId,
// RollOffMode, PlaybackSpeed, Volume and every other authored property; code
// only clones it, parents it under SoundService for 2D playback, and controls
// Play, Stop and TimePosition. No Color3, Texture, Size, Lifetime or fallback
// asset is invented here. Missing templates warn once per name and leave the
// game running without that track.
//
// The shared-instance rule is the load-bearing part: INTERMISSION and
// MAP_VOTING share one continuous quietLobbyMusic cue, and COUNTDOWN and
// ROUND_ACTIVE share one continuous racingTrackHouse cue. Crossing either
// pair's phase boundary must leave the existing Sound playing rather than
// cloning or restarting it. An admin jump straight to ROUND_ACTIVE
// skips the timed countdown; in that case the track must start from the
// beginning instead of resuming wherever the previous race left it. The server
// still briefly broadcasts COUNTDOWN while loading the map even on a Playing
// jump, so the client distinguishes the timed countdown by observing a
// positive Timer during COUNTDOWN. The timer is reset to zero before the map
// load on every jump, so an admin jump never produces a positive countdown
// timer even though the loading COUNTDOWN phase fact exists.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	GAME_STATE_CHANGED_REMOTE_NAME,
	SETTING_MUSIC_VOLUME_ATTRIBUTE,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_PHASES,
	TournamentPhase,
} from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const soundService = game.GetService("SoundService");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const gameStateChangedInstance = remotesFolder.WaitForChild(GAME_STATE_CHANGED_REMOTE_NAME);
assert(gameStateChangedInstance.IsA("RemoteEvent"), "Expected GameStateChanged RemoteEvent");
const GameStateChanged = gameStateChangedInstance;

const QUIET_LOBBY_MUSIC_TEMPLATE_NAME = "quietLobbyMusic";
const RACING_TRACK_TEMPLATE_NAME = "racingTrackHouse";

interface PhaseStatePayload {
	readonly Phase?: unknown;
	readonly Timer?: unknown;
}

const warnedMissingTemplateNames = new Set<string>();
let lobbySound: Sound | undefined;
let lobbyBaseVolume = 0.5;
let racingSound: Sound | undefined;
let racingBaseVolume = 0.5;
let lastPhase: TournamentPhase | undefined;
let timedCountdownSeen = false;
let started = false;

function readMusicVolumeScale(): number {
	const raw = players.LocalPlayer?.GetAttribute(SETTING_MUSIC_VOLUME_ATTRIBUTE);
	return typeIs(raw, "number") ? math.clamp(raw, 0, 1) : 0.65;
}

function applyMusicVolumeScale(): void {
	const scale = readMusicVolumeScale();
	if (lobbySound !== undefined && lobbySound.Parent !== undefined) {
		lobbySound.Volume = lobbyBaseVolume * scale;
	}
	if (racingSound !== undefined && racingSound.Parent !== undefined) {
		racingSound.Volume = racingBaseVolume * scale;
	}
}

function findSoundTemplate(templateName: string): Sound | undefined {
	const wantedName = string.lower(templateName);
	// Walk the whole ReplicatedStorage tree: templates are moved between asset
	// folders by authors, so no path is fixed in code. Only exact full names
	// match, case-insensitively, and only a Sound can be cloned as music; a
	// same-named Folder or Part must not become a silent failed clone.
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound") && string.lower(descendant.Name) === wantedName) {
			return descendant;
		}
	}
	return undefined;
}

function describeSoundCandidates(): string {
	const sounds = new Array<string>();
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound")) {
			sounds.push(descendant.GetFullName());
		}
	}
	return `sounds=[${sounds.join(", ")}]`;
}

function resolveSoundTemplate(templateName: string): Sound | undefined {
	const template = findSoundTemplate(templateName);
	if (template !== undefined) return template;

	// Warn once per missing template name, never once per phase change: an
	// absent track would otherwise spam every countdown broadcast, while two
	// missing names must still produce two separate diagnostics. No fallback
	// asset is substituted because a wrong clip is harder to diagnose than
	// silence paired with a named warning.
	const key = string.lower(templateName);
	if (!warnedMissingTemplateNames.has(key)) {
		warnedMissingTemplateNames.add(key);
		warn(
			`[PhaseMusic] sound template not found name=${templateName}; ReplicatedStorage holds ${describeSoundCandidates()}`,
		);
	}
	return undefined;
}

function destroyTrack(sound: Sound | undefined, templateName: string, reason: string): undefined {
	if (sound === undefined) return undefined;
	if (sound.Parent !== undefined) {
		sound.Stop();
		sound.Destroy();
	}
	logInfo(`[PhaseMusic] stop track=${templateName} reason=${reason}`);
	return undefined;
}

function stopLobbyMusic(reason: string): void {
	lobbySound = destroyTrack(lobbySound, QUIET_LOBBY_MUSIC_TEMPLATE_NAME, reason);
}

function stopRacingMusic(reason: string): void {
	racingSound = destroyTrack(racingSound, RACING_TRACK_TEMPLATE_NAME, reason);
}

function startLobbyMusic(phaseLabel: string, reason: string): void {
	if (lobbySound !== undefined && lobbySound.Parent !== undefined) return;
	const template = resolveSoundTemplate(QUIET_LOBBY_MUSIC_TEMPLATE_NAME);
	if (template === undefined) return;

	const sound = template.Clone();
	lobbyBaseVolume = template.Volume;
	sound.Volume = lobbyBaseVolume * readMusicVolumeScale();
	sound.Parent = soundService;
	lobbySound = sound;
	sound.Play();
	logInfo(`[PhaseMusic] start track=${QUIET_LOBBY_MUSIC_TEMPLATE_NAME} phase=${phaseLabel} reason=${reason}`);
}

function startRacingMusic(reason: string, restartFromBeginning: boolean): void {
	const phaseLabel = reason === "countdown" ? "COUNTDOWN" : "ROUND_ACTIVE";
	if (racingSound !== undefined && racingSound.Parent !== undefined) {
		if (!restartFromBeginning && racingSound.IsPlaying) return;
		// Restart the same clone in place on an admin jump: the track must be
		// at its own beginning ("just started"), not left wherever a previous
		// countdown or race happened to be. Stopping first also clears any
		// paused/finished state before Play starts the clip again.
		racingSound.Stop();
		racingSound.TimePosition = 0;
		racingSound.Play();
		logInfo(
			`[PhaseMusic] ${restartFromBeginning ? "restart" : "start"} track=${RACING_TRACK_TEMPLATE_NAME} phase=${phaseLabel} reason=${reason}`,
		);
		return;
	}
	if (racingSound !== undefined) racingSound = undefined;

	const template = resolveSoundTemplate(RACING_TRACK_TEMPLATE_NAME);
	if (template === undefined) return;

	const sound = template.Clone();
	racingBaseVolume = template.Volume;
	sound.Volume = racingBaseVolume * readMusicVolumeScale();
	sound.Parent = soundService;
	racingSound = sound;
	sound.Play();
	logInfo(`[PhaseMusic] start track=${RACING_TRACK_TEMPLATE_NAME} phase=${phaseLabel} reason=${reason}`);
}

function applyPhase(phase: TournamentPhase, timer: number | undefined): void {
	const previousPhase = lastPhase;
	const phaseChanged = previousPhase !== phase;
	lastPhase = phase;

	if (phase === "INTERMISSION" || phase === "MAP_VOTING") {
		if (phaseChanged) {
			// INTERMISSION -> MAP_VOTING (and the reverse after an admin jump)
			// are one pre-race lobby sequence using the same quiet lobby track.
			// stopRacingMusic handles direct jumps out of playing; startLobbyMusic
			// is a no-op when the existing clone is already playing, so crossing
			// the intermission/voting boundary never restarts the music. Stop the
			// outgoing cue before starting lobby music so direct admin jumps
			// cannot overlap both tracks.
			const phaseName = string.lower(phase);
			stopRacingMusic(phaseName);
			startLobbyMusic(string.upper(phase), phaseName);
		}
		return;
	}

	if (phase === "COUNTDOWN") {
		stopLobbyMusic("countdown");
		if (phaseChanged) {
			timedCountdownSeen = false;
			// If an admin jumped from the previous round's ROUND_ACTIVE straight
			// into a new countdown, restart the track for the new race instead
			// of carrying the old playback position into the new countdown.
			startRacingMusic("countdown", previousPhase === "ROUND_ACTIVE");
		}
		// A positive Timer is only broadcast by the real countdown loop. The
		// server's admin Playing jump briefly broadcasts COUNTDOWN while loading
		// the map with Timer cleared to zero, then goes directly to ROUND_ACTIVE
		// without a timed countdown. Remember the positive-timer observation so
		// the later ROUND_ACTIVE transition can tell the two paths apart.
		if (timer !== undefined) {
			timedCountdownSeen = timer > 0;
		}
		return;
	}

	if (phase === "ROUND_ACTIVE") {
		stopLobbyMusic("round_active");
		if (phaseChanged) {
			if (timedCountdownSeen) {
				startRacingMusic("round_active_continue", false);
			} else {
				startRacingMusic("admin_jump", true);
			}
			timedCountdownSeen = false;
		}
		return;
	}

	// RESULTS has no assigned phase track. Stop either outgoing cue so music
	// cannot bleed into the results screen.
	stopLobbyMusic(string.lower(phase));
	stopRacingMusic(string.lower(phase));
}

function handleGameStateChanged(state: unknown): void {
	if (!typeIs(state, "table")) return;
	const payload = state as PhaseStatePayload;
	const phase = TOURNAMENT_PHASES.find((candidate) => candidate === payload.Phase);
	if (phase === undefined) return;
	const timer = typeIs(payload.Timer, "number") ? payload.Timer : undefined;
	applyPhase(phase, timer);
}

function Start(): void {
	if (started) return;
	started = true;

	// Seed from the replicated phase attribute so a client joining mid-phase
	// starts the correct track immediately. GameStateChanged then owns all
	// subsequent phase and timer changes; no second remote is added.
	const initialPhase = TOURNAMENT_PHASES.find(
		(candidate) => candidate === replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE),
	);
	if (initialPhase !== undefined) applyPhase(initialPhase, undefined);

	replicatedStorage.GetAttributeChangedSignal(TOURNAMENT_PHASE_ATTRIBUTE).Connect(() => {
		const nextPhase = TOURNAMENT_PHASES.find(
			(candidate) => candidate === replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE),
		);
		if (nextPhase !== undefined) applyPhase(nextPhase, undefined);
	});

	players.LocalPlayer?.GetAttributeChangedSignal(SETTING_MUSIC_VOLUME_ATTRIBUTE).Connect(applyMusicVolumeScale);

	GameStateChanged.OnClientEvent.Connect(handleGameStateChanged);
}

export const PhaseMusicController = { Start };
