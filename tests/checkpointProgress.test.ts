import {
	progressCount,
	ProgressBook,
	recordCheckpoint,
	swapProgress,
} from "../src/server/dontSpillIt/checkpointProgress";
import { aheadScore, pickPowerTarget } from "../src/server/dontSpillIt/pickPowerTarget";

interface Racer {
	id: number;
}

const reverser: Racer = { id: 1 };
const victim: Racer = { id: 2 };

function reversalTarget(book: ProgressBook<Racer>, user: Racer, others: readonly Racer[]): Racer | undefined {
	const userProgress = progressCount(book, user);
	return pickPowerTarget(
		others,
		(racer) => aheadScore(userProgress, progressCount(book, racer), false),
		(racer) => racer.id,
	);
}

function reach(book: ProgressBook<Racer>, racer: Racer, names: readonly string[]): void {
	for (const name of names) recordCheckpoint(book, racer, name);
}

test("the swap exchanges the reached sets, including a racer with no checkpoints yet", () => {
	const book: ProgressBook<Racer> = new Map();
	const victimReached = ["PATH_Checkpoint_Pink1", "PATH_Checkpoint_Pink2", "PATH_Checkpoint_Pink3"];
	reach(book, victim, victimReached);

	swapProgress(book, reverser, victim);

	expect(progressCount(book, reverser)).toBe(3);
	expect(progressCount(book, victim)).toBe(0);
	expect(book.get(victim)).toBeUndefined();
	for (const name of victimReached) {
		expect(book.get(reverser)?.has(name)).toBe(true);
	}
});

test("branch histories travel intact and later touches deduplicate against the received set", () => {
	const book: ProgressBook<Racer> = new Map();
	reach(book, reverser, ["PATH_Checkpoint_Blue1"]);
	reach(book, victim, ["PATH_Checkpoint_Pink1", "PATH_Checkpoint_Pink2"]);

	swapProgress(book, reverser, victim);

	expect(progressCount(book, reverser)).toBe(2);
	expect(progressCount(book, victim)).toBe(1);
	expect(recordCheckpoint(book, reverser, "PATH_Checkpoint_Pink2")).toBe(false);
	expect(progressCount(book, reverser)).toBe(2);
	expect(recordCheckpoint(book, reverser, "PATH_Checkpoint_Pink3")).toBe(true);
	expect(progressCount(book, reverser)).toBe(3);
	expect(recordCheckpoint(book, victim, "PATH_Checkpoint_Blue1")).toBe(false);
	expect(recordCheckpoint(book, victim, "PATH_Checkpoint_Blue2")).toBe(true);
	expect(progressCount(book, victim)).toBe(2);
});

test("the swap only exchanges existing counts: it never invents or drops progress", () => {
	const book: ProgressBook<Racer> = new Map();
	reach(book, reverser, ["PATH_Checkpoint_01", "PATH_Checkpoint_02"]);
	reach(book, victim, ["PATH_Checkpoint_03", "PATH_Checkpoint_04", "PATH_Checkpoint_05"]);
	const before = [progressCount(book, reverser), progressCount(book, victim)];
	const highest = Math.max(...before);
	const lowest = Math.min(...before);

	swapProgress(book, reverser, victim);
	const after = [progressCount(book, reverser), progressCount(book, victim)];

	expect(after.sort()).toEqual(before.sort());
	expect(Math.max(...after)).toBe(highest);
	expect(Math.min(...after)).toBe(lowest);
	expect(after[0]).toBeLessThanOrEqual(highest);
	expect(after[1]).toBeGreaterThanOrEqual(lowest);
});

test("after the swap position and progress agree, so the racer behind can target the reverser", () => {
	const book: ProgressBook<Racer> = new Map();
	reach(book, reverser, ["PATH_Checkpoint_01"]);
	reach(book, victim, ["PATH_Checkpoint_01", "PATH_Checkpoint_02", "PATH_Checkpoint_03", "PATH_Checkpoint_04"]);

	expect(reversalTarget(book, reverser, [victim])).toBe(victim);

	swapProgress(book, reverser, victim);

	expect(progressCount(book, reverser)).toBe(4);
	expect(progressCount(book, victim)).toBe(1);
	expect(reversalTarget(book, reverser, [victim])).toBeUndefined();
	expect(reversalTarget(book, victim, [reverser])).toBe(reverser);

	swapProgress(book, victim, reverser);

	expect(progressCount(book, victim)).toBe(4);
	expect(progressCount(book, reverser)).toBe(1);
	expect(reversalTarget(book, victim, [reverser])).toBeUndefined();
});

test("swapping a racer with themselves is a no-op", () => {
	const book: ProgressBook<Racer> = new Map();
	reach(book, reverser, ["PATH_Checkpoint_01"]);
	swapProgress(book, reverser, reverser);
	expect(progressCount(book, reverser)).toBe(1);
});
