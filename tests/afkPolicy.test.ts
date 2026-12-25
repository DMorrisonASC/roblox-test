import {
	isInactivityAfk,
	isPlayerAfk,
	movementExceedsThreshold,
} from "../src/server/dontSpillIt/afkPolicy";

describe("AFK policy", () => {
	it("uses an exclusive inactivity boundary", () => {
		expect(isInactivityAfk(300, 0, 300)).toBe(false);
		expect(isInactivityAfk(301, 0, 300)).toBe(true);
	});

	it("keeps a manual AFK override sticky over recent activity", () => {
		expect(isPlayerAfk(true, 10, 10, 300)).toBe(true);
		expect(isPlayerAfk(false, 310, 10, 300)).toBe(false);
		expect(isPlayerAfk(false, 311, 10, 300)).toBe(true);
	});

	it("requires displacement beyond the movement threshold", () => {
		expect(movementExceedsThreshold(0, 0, 0, 1.9, 0, 0, 2)).toBe(false);
		expect(movementExceedsThreshold(0, 0, 0, 2.1, 0, 0, 2)).toBe(true);
		expect(movementExceedsThreshold(0, 0, 0, 0, 0, 0, 2)).toBe(false);
		expect(movementExceedsThreshold(0, 0, 0, 0, 2.1, 0, 2)).toBe(true);
	});

	it("treats a non-positive threshold as movement only when displaced", () => {
		expect(movementExceedsThreshold(0, 0, 0, 0, 0, 0, 0)).toBe(false);
		expect(movementExceedsThreshold(0, 0, 0, 0.1, 0, 0, 0)).toBe(true);
	});
});
