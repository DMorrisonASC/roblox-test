// Derive one view from the latest server phase and player attributes. They
// replicate separately, so both event paths must resolve the same screen.
export interface ParticipationSnapshot {
	readonly phase: string;
	readonly queued: boolean;
	readonly inTournament: boolean;
	readonly deployed: boolean;
	readonly status?: string;
	readonly round?: number;
}

export function resolveHud(state: ParticipationSnapshot) {
	const racing = state.deployed && (state.phase === "ROUND_ACTIVE" || state.phase === "COUNTDOWN");
	// Match tournamentManager.canDeployPlayerToCurrentRound. Queueing
	// during a locked tournament signs up for the next one only.
	const voting = state.phase === "MAP_VOTING" && state.inTournament && ((state.round ?? 1) > 1 || state.queued);
	const participating =
		state.inTournament &&
		(state.phase !== "INTERMISSION" ||
			state.status === "IN_TOURNAMENT" ||
			state.status === "ELIMINATED" ||
			state.status === "QUALIFIED");
	const status = !participating
		? state.queued
			? "QUEUED"
			: "AFK"
		: !state.queued
			? "AFK NEXT"
			: state.status === "ELIMINATED"
				? "OUT"
				: state.status === "QUALIFIED"
					? "QUALIFIED"
					: "IN RACE";
	return {
		racing,
		voting,
		actions: racing && state.phase === "ROUND_ACTIVE",
		status,
		action: state.queued ? "SET AFK" : "JOIN RACE",
	};
}

export function voteCaption(count: number, picked: boolean): string {
	return (picked ? "YOUR PICK   •   " : "") + (count === 1 ? "1 vote" : `${count} votes`);
}

// Placeholder. Fixed illustrations share design units. The ticket gets its
// own fit so it stays legible on a short phone in landscape.
export function hudFit(width: number, height: number) {
	const portrait = height > width;
	const xFit = width / (portrait ? 560 : 1090);
	const yFit = height / (portrait ? 920 : 582);
	const fit = xFit < yFit ? xFit : yFit;
	const scale = fit > 1.12 ? 1.12 : fit;
	const ticketWidth = width > 584 ? 560 : width < 364 ? 340 : width - 24;
	const ticketFit = (width - 24) / ticketWidth;
	const ticketScale = ticketFit < 1 ? ticketFit : 1;
	const ballotWidth = portrait ? 520 : 764;
	const ballotHeight = portrait ? 466 : 326;
	const roomX = (width - 24) / ballotWidth;
	const roomY = (height - 104) / ballotHeight;
	const ballotFit = roomX < roomY ? roomX : roomY;
	const ballotScale = ballotFit > 1.12 ? 1.12 : ballotFit;
	return { portrait, scale, ticketWidth, ticketScale, ballotScale, ballotWidth, ballotHeight };
}
