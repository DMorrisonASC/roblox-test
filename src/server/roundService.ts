import { ROUND_PHASE_ATTRIBUTE, ROUND_PHASE_ENDS_AT_ATTRIBUTE } from "shared/constants";
import { logInfo } from "shared/logger";
import { RoundPhase } from "shared/roundPhase";

// Placeholder. These durations are not tuned game values; they only exercise
// the phase cycle until design establishes real round lengths. Keeping all
// three here ensures the timer and replicated end timestamp cannot disagree
// about how long the current phase lasts.
const LOBBY_DURATION_SECONDS = 15;
const PLAYING_DURATION_SECONDS = 120;
const POST_GAME_DURATION_SECONDS = 10;

export type RoundPhaseListener = (phase: RoundPhase) => void;

const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");

let currentPhase: RoundPhase = "Lobby";
let phaseEndsAt = 0;
let scheduledTimerToken = 0;
let started = false;
const listeners: RoundPhaseListener[] = [];

function nextPhaseFor(phase: RoundPhase): RoundPhase {
	switch (phase) {
		case "Lobby":
			return "Playing";
		case "Playing":
			return "PostGame";
		case "PostGame":
			return "Lobby";
	}
}

function durationFor(phase: RoundPhase): number {
	switch (phase) {
		case "Lobby":
			return LOBBY_DURATION_SECONDS;
		case "Playing":
			return PLAYING_DURATION_SECONDS;
		case "PostGame":
			return POST_GAME_DURATION_SECONDS;
	}
}

function publishPhase(phase: RoundPhase): void {
	// Iterate over a snapshot so a listener that unsubscribes during a transition
	// cannot shift the list under the loop and accidentally skip the next listener.
	const snapshot = new Array<RoundPhaseListener>();
	for (const listener of listeners) {
		snapshot.push(listener);
	}
	for (const listener of snapshot) {
		listener(phase);
	}
}

function beginPhase(phase: RoundPhase): void {
	currentPhase = phase;
	const duration = durationFor(phase);
	phaseEndsAt = workspace.GetServerTimeNow() + duration;

	// These attributes live on ReplicatedStorage, which already exists on every
	// client, so a client joining mid-phase receives the current phase and end
	// timestamp during initial replication. A RemoteEvent alone would only tell
	// already-connected clients about changes and would need an extra join-time
	// request or per-player snapshot push to cover late joiners.
	replicatedStorage.SetAttribute(ROUND_PHASE_ATTRIBUTE, phase);
	replicatedStorage.SetAttribute(ROUND_PHASE_ENDS_AT_ATTRIBUTE, phaseEndsAt);

	const token = ++scheduledTimerToken;
	task.delay(duration, () => {
		// A stale timer callback must not advance the phase that replaced it.
		// Without this token check, a restarted cycle or a future external phase
		// override could race with an already-queued callback and skip or
		// double-advance a phase. The token is the single authority for which
		// scheduled transition is still allowed to fire.
		if (token !== scheduledTimerToken) {
			return;
		}
		beginPhase(nextPhaseFor(phase));
	});

	logInfo(`round phase: ${phase}`);
	publishPhase(phase);
}

function start(): void {
	if (started) {
		return;
	}
	started = true;

	// Placeholder. The cycle advances even with an empty server. Holding Lobby
	// until a player joins would couple RoundService to Players lifecycle timing
	// before a round controller owns matchmaking/start rules; a free-running
	// clock keeps this slice deterministic and easy to replace later.
	beginPhase("Lobby");
}

function getCurrentPhase(): RoundPhase {
	return currentPhase;
}

function getPhaseTimeRemaining(): number {
	return math.max(0, phaseEndsAt - workspace.GetServerTimeNow());
}

function onPhaseChanged(listener: RoundPhaseListener): () => void {
	listeners.push(listener);
	return () => {
		const index = listeners.indexOf(listener);
		if (index !== -1) {
			listeners.remove(index);
		}
	};
}

export const RoundService = {
	start,
	getCurrentPhase,
	getPhaseTimeRemaining,
	onPhaseChanged,
};
