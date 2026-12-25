// Server-only checkpoint progress book, kept free of Roblox globals so the swap
// can be exercised in plain Node Jest while ObstacleController owns the single
// live book. Progress is the set of distinct checkpoint names reached, not a
// numeric tally: Touched fires repeatedly for one contact, and the names are
// what let a repeated touch be deduplicated. Handing over the set instead of
// assigning a count also means the racers' later touches are checked against
// the checkpoints that actually travelled with them.
export type ProgressBook<Owner> = Map<Owner, Set<string>>;

export function recordCheckpoint<Owner>(book: ProgressBook<Owner>, owner: Owner, checkpointName: string): boolean {
	let reached = book.get(owner);
	if (reached === undefined) {
		reached = new Set<string>();
		book.set(owner, reached);
	}
	if (reached.has(checkpointName)) return false;
	reached.add(checkpointName);
	return true;
}

export function progressCount<Owner>(book: ProgressBook<Owner>, owner: Owner): number {
	const reached = book.get(owner);
	if (reached === undefined) return 0;
	// Count through forEach instead of `size()` so this pure module type-checks
	// both under roblox-ts's collection declarations (where size is a method)
	// and under the Node Jest ES lib (where it is a property); both runtimes
	// provide the same forEach on a Set.
	let count = 0;
	reached.forEach(() => {
		count += 1;
	});
	return count;
}

// Reversal exchanges the reached sets at the same time as the bodies. Swapping
// only the positions left position and progress disagreeing: the victim ended
// up physically behind but still carried the higher count, so the victim's own
// Reversal treated the reverser as behind by the metric and rejected the use.
// Exchanging the sets makes the reverser ahead by both measures and the victim
// behind by both. This is the only place progress can move backwards and it is
// not a rollback: walking back over checkpoints never subtracts anything, and
// the swap only hands each racer the other's exact history. Qualification and
// elimination read their own state, so they are unaffected by the exchange.
export function swapProgress<Owner>(book: ProgressBook<Owner>, a: Owner, b: Owner): void {
	if (a === b) return;
	const aReached = book.get(a);
	const bReached = book.get(b);
	if (bReached === undefined) {
		book.delete(a);
	} else {
		book.set(a, bReached);
	}
	if (aReached === undefined) {
		book.delete(b);
	} else {
		book.set(b, aReached);
	}
}
