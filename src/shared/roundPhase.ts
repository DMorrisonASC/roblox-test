import {
	ROUND_PHASE_ATTRIBUTE,
	ROUND_PHASE_ENDS_AT_ATTRIBUTE,
	ROUND_PHASE_PAUSED_ATTRIBUTE,
	ROUND_PHASE_REMAINING_ATTRIBUTE,
} from "shared/constants";

export type RoundPhase = "Lobby" | "Voting" | "Playing" | "PostGame";

export type PlayEntryStatus = "teleported" | "queued" | "already_in_game" | "duplicate" | "failed";

export interface PlayEntryResult {
	readonly ok: boolean;
	readonly status: PlayEntryStatus;
	readonly message: string;
	readonly phase: RoundPhase;
}

export interface RoundPhaseSnapshot {
	readonly phase: RoundPhase;
	readonly timeRemaining: number;
	readonly paused: boolean;
}

export interface MapVoteOptionState {
	readonly id: string;
	readonly available: boolean;
	readonly votes: number;
}

export interface MapVoteSnapshot {
	readonly active: boolean;
	readonly options: ReadonlyArray<MapVoteOptionState>;
	readonly winningMapId?: string;
	readonly tieBroken: boolean;
}

export function isRoundPhase(value: unknown): value is RoundPhase {
	return value === "Lobby" || value === "Voting" || value === "Playing" || value === "PostGame";
}

export function parseMapVoteSnapshot(raw: unknown): MapVoteSnapshot | undefined {
	if (!typeIs(raw, "string") || raw === "") {
		return undefined;
	}
	const httpService = game.GetService("HttpService");
	const [ok, decoded] = pcall(() => httpService.JSONDecode(raw));
	if (!ok || !typeIs(decoded, "table")) {
		return undefined;
	}
	const record = decoded as {
		active?: unknown;
		options?: unknown;
		winningMapId?: unknown;
		tieBroken?: unknown;
	};
	if (!typeIs(record.active, "boolean") || !typeIs(record.options, "table")) {
		return undefined;
	}
	const options: MapVoteOptionState[] = [];
	for (const entry of record.options as unknown[]) {
		if (!typeIs(entry, "table")) {
			continue;
		}
		const item = entry as { id?: unknown; available?: unknown; votes?: unknown };
		if (typeIs(item.id, "string") && typeIs(item.available, "boolean") && typeIs(item.votes, "number")) {
			options.push({
				id: item.id,
				available: item.available,
				votes: math.max(0, math.floor(item.votes)),
			});
		}
	}
	return {
		active: record.active,
		options,
		winningMapId: typeIs(record.winningMapId, "string") && record.winningMapId !== "" ? record.winningMapId : undefined,
		tieBroken: record.tieBroken === true,
	};
}

export function isPlayEntryStatus(value: unknown): value is PlayEntryStatus {
	return (
		value === "teleported" ||
		value === "queued" ||
		value === "already_in_game" ||
		value === "duplicate" ||
		value === "failed"
	);
}

// Validate the RemoteFunction payload returned by RequestPlayEntry on the
// client before acting on it so malformed or partial responses fail safely
// instead of throwing or silently leaving the UI in a loading state.
export function isPlayEntryResult(value: unknown): value is PlayEntryResult {
	if (!typeIs(value, "table")) {
		return false;
	}
	const record = value as Record<string, unknown>;
	return (
		typeIs(record.ok, "boolean") &&
		isPlayEntryStatus(record.status) &&
		typeIs(record.message, "string") &&
		isRoundPhase(record.phase)
	);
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
