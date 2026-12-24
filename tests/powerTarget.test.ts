import { aheadScore, pickPowerTarget } from "../src/server/dontSpillIt/pickPowerTarget";

const racers = [
	{ id: 4, count: 5, shielded: false },
	{ id: 3, count: 3, shielded: false },
	{ id: 1, count: 2, shielded: true },
	{ id: 2, count: 3, shielded: false },
];
const reversal = (count: number) =>
	pickPowerTarget(
		racers,
		(r) => aheadScore(count, r.count, r.shielded),
		(r) => r.id,
	);

test("Reversal skips the shielded nearest lead and breaks the next tie by UserId", () => {
	expect(reversal(1)?.id).toBe(2);
});

test("Reversal cannot swap with a tied leader or anyone behind", () => {
	expect(reversal(5)).toBeUndefined();
});
