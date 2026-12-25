import {
	ROUND_PHASE_ATTRIBUTE,
	ROUND_PHASE_ENDS_AT_ATTRIBUTE,
	ROUND_PHASE_PAUSED_ATTRIBUTE,
	ROUND_PHASE_REMAINING_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";
import { RoundPhase } from "shared/roundPhase";

// Placeholder. These durations are not tuned game values; they only exercise
// the phase cycle until design establishes real round lengths. Keeping all
// phase lengths here ensures the timer and replicated end timestamp cannot
// disagree about how long the current phase lasts.
const LOBBY_DURATION_SECONDS = 12;
const VOTING_DURATION_SECONDS = DontSpillItConfig.VOTING_TIME;
const PLAYING_DURATION_SECONDS = 120;
const POST_GAME_DURATION_SECONDS = 10;

export type RoundPhaseListener = (phase: RoundPhase) => void;

const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");

let currentPhase: RoundPhase = "Lobby";
let phaseEndsAt = 0;
let phaseRemainingWhenPaused = 0;
let paused = false;
let activeTimer: thread | undefined;
let scheduledTimerToken = 0;
let started = false;
const listeners: RoundPhaseListener[] = [];

function nextPhaseFor(phase: RoundPhase): RoundPhase {
	switch (phase) {
		case "Lobby":
			return "Voting";
		case "Voting":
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
		case "Voting":
			return VOTING_DURATION_SECONDS;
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

function clearTimer(): void {
	scheduledTimerToken += 1;
	if (activeTimer !== undefined) {
		task.cancel(activeTimer);
		activeTimer = undefined;
	}
}

function scheduleTimer(duration: number): void {
	const token = ++scheduledTimerToken;
	activeTimer = task.delay(duration, () => {
		// A stale timer callback must not advance the phase that replaced it.
		// Without this token check, a restarted cycle, pause/resume, or a future
		// external phase override could race with an already-queued callback and
		// skip or double-advance a phase. The token is the single authority for
		// which scheduled transition is still allowed to fire.
		if (token !== scheduledTimerToken) {
			return;
		}
		activeTimer = undefined;
		beginPhase(nextPhaseFor(currentPhase), false);
	});
}

function beginPhase(phase: RoundPhase, startPaused: boolean): void {
	clearTimer();
	currentPhase = phase;
	paused = startPaused;
	const duration = durationFor(phase);
	phaseEndsAt = workspace.GetServerTimeNow() + duration;
	phaseRemainingWhenPaused = startPaused ? duration : 0;

	// These attributes live on ReplicatedStorage, which already exists on every
	// client, so a client joining mid-phase receives the current phase and end
	// timestamp during initial replication. A RemoteEvent alone would only tell
	// already-connected clients about changes and would need an extra join-time
	// request or per-player snapshot push to cover late joiners. The paused flag
	// and frozen remaining value share this same replica so a client never has
	// to guess pause state or create a second channel for it.
	replicatedStorage.SetAttribute(ROUND_PHASE_ATTRIBUTE, phase);
	replicatedStorage.SetAttribute(ROUND_PHASE_ENDS_AT_ATTRIBUTE, phaseEndsAt);
	replicatedStorage.SetAttribute(ROUND_PHASE_PAUSED_ATTRIBUTE, paused);
	replicatedStorage.SetAttribute(ROUND_PHASE_REMAINING_ATTRIBUTE, pauseDurationForReplica(duration));

	if (!paused) {
		scheduleTimer(duration);
	}

	logInfo(`round phase: ${phase}`);
	publishPhase(phase);
}

function pauseDurationForReplica(duration: number): number {
	return paused ? phaseRemainingWhenPaused : duration;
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
	beginPhase("Lobby", false);
}

function getCurrentPhase(): RoundPhase {
	return currentPhase;
}

function getPhaseTimeRemaining(): number {
	if (paused) {
		// Pausing must freeze the value exposed to the phase-display consumers;
		// continuing to subtract from the old absolute end timestamp would make
		// the query keep counting down while the cycle is stopped, which would
		// make the display lie about when the phase resumes.
		return math.max(0, phaseRemainingWhenPaused);
	}
	return math.max(0, phaseEndsAt - workspace.GetServerTimeNow());
}

function isPaused(): boolean {
	return paused;
}

function setPaused(shouldPause: boolean): void {
	if (!started || paused === shouldPause) {
		return;
	}

	if (shouldPause) {
		phaseRemainingWhenPaused = math.max(0, phaseEndsAt - workspace.GetServerTimeNow());
		paused = true;
		// task.delay has no native pause operation: cancel the pending thread
		// and increment the token so any already-queued callback cannot wake up
		// and advance the phase while the admin has paused the cycle. On resume
		// the service schedules a fresh delay from this frozen remaining value.
		clearTimer();
		replicatedStorage.SetAttribute(ROUND_PHASE_PAUSED_ATTRIBUTE, true);
		replicatedStorage.SetAttribute(ROUND_PHASE_REMAINING_ATTRIBUTE, phaseRemainingWhenPaused);
		logInfo(`round phase paused: ${currentPhase}`);
		return;
	}

	paused = false;
	const remaining = math.max(0, phaseRemainingWhenPaused);
	phaseEndsAt = workspace.GetServerTimeNow() + remaining;
	replicatedStorage.SetAttribute(ROUND_PHASE_ENDS_AT_ATTRIBUTE, phaseEndsAt);
	replicatedStorage.SetAttribute(ROUND_PHASE_PAUSED_ATTRIBUTE, false);
	replicatedStorage.SetAttribute(ROUND_PHASE_REMAINING_ATTRIBUTE, remaining);
	logInfo(`round phase resumed: ${currentPhase}`);

	if (remaining <= 0) {
		beginPhase(nextPhaseFor(currentPhase), false);
	} else {
		scheduleTimer(remaining);
	}
}

function setPhase(phase: RoundPhase): void {
	if (!started) {
		return;
	}
	// Changing phase always starts that phase's timer normally. If the admin
	// paused the cycle first, keep the new phase paused with its full duration
	// frozen so choosing a phase does not unexpectedly restart time behind the
	// admin's back; unpausing then resumes from that full duration.
	beginPhase(phase, paused);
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
	isPaused,
	setPaused,
	setPhase,
	onPhaseChanged,
};

export type RoundServiceApi = typeof RoundService;
