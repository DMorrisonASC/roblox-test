// Reversal ranks by checkpoint count; Bomb ranks by physical distance. An undefined
// score excludes a candidate. UserId breaks ties so iteration order never decides a swap.
export function pickPowerTarget<T>(
	candidates: readonly T[],
	score: (candidate: T) => number | undefined,
	userId: (candidate: T) => number,
): T | undefined {
	let best: T | undefined;
	let lowest: number | undefined;
	for (const candidate of candidates) {
		const value = score(candidate);
		if (
			value !== undefined &&
			(lowest === undefined ||
				value < lowest ||
				(value === lowest && best !== undefined && userId(candidate) < userId(best)))
		) {
			best = candidate;
			lowest = value;
		}
	}
	return best;
}

export function aheadScore(userProgress: number, targetProgress: number, shielded: boolean): number | undefined {
	return !shielded && targetProgress > userProgress ? targetProgress : undefined;
}
