import {
	ROUND_PHASE_ATTRIBUTE,
	ROUND_PHASE_ENDS_AT_ATTRIBUTE,
	ROUND_PHASE_PAUSED_ATTRIBUTE,
	ROUND_PHASE_REMAINING_ATTRIBUTE,
} from "shared/constants";

export type RoundPhase = "Lobby" | "Playing" | "PostGame";

export interface RoundPhaseSnapshot {
	readonly phase: RoundPhase;
	readonly timeRemaining: number;
	readonly paused: boolean;
}

export function isRoundPhase(value: unknown): value is RoundPhase {
	return value === "Lobby" || value === "Playing" || value === "PostGame";
}

// Shared read path for the replicated round state. The server writes these
// attributes onto ReplicatedStorage, which every client already has before its
// scripts run; a client joining mid-phase therefore receives the current values
// during initial replication instead of waiting for a change event. The client
// computes the remaining time from the replicated server-clock end timestamp,
// avoiding a per-second replication stream while keeping the countdown accurate
// for late joiners.
export function getReplicatedRoundPhaseSnapshot(): RoundPhaseSnapshot | undefined {
	const replicatedStorage = game.GetService("ReplicatedStorage");
	const phase = replicatedStorage.GetAttribute(ROUND_PHASE_ATTRIBUTE);
	const endsAt = replicatedStorage.GetAttribute(ROUND_PHASE_ENDS_AT_ATTRIBUTE);
	const pausedValue = replicatedStorage.GetAttribute(ROUND_PHASE_PAUSED_ATTRIBUTE);
	const remainingWhilePaused = replicatedStorage.GetAttribute(ROUND_PHASE_REMAINING_ATTRIBUTE);

	if (!isRoundPhase(phase) || !typeIs(endsAt, "number")) {
		return undefined;
	}

	const paused = pausedValue === true;
	const now = game.GetService("Workspace").GetServerTimeNow();
	const timeRemaining = paused
		? typeIs(remainingWhilePaused, "number")
			? math.max(0, remainingWhilePaused)
			: 0
		: math.max(0, endsAt - now);

	return {
		phase,
		timeRemaining,
		paused,
	};
}
