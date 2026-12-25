import { DONT_SPILL_IT_REMOTE_NAMES } from "../src/shared/constants";
import { ensureRemotesWithAdapter } from "../src/shared/dontSpillIt/remoteEnsure";

describe("ensureRemotesWithAdapter", () => {
	it("creates only missing remotes from the single registry list", () => {
		const existing = new Set<string>(["CombatAction", "Notification", "UsePower"]);
		const created = new Array<string>();
		const summary = ensureRemotesWithAdapter(DONT_SPILL_IT_REMOTE_NAMES, {
			hasRemote: (name) => existing.has(name),
			createRemote: (name) => {
				created.push(name);
				existing.add(name);
			},
		});

		expect(summary.ensured).toBe(14);
		expect(summary.existing).toBe(3);
		expect(summary.created).toBe(11);
		expect(summary.createdNames).toEqual(created);
		expect(new Set(DONT_SPILL_IT_REMOTE_NAMES).size).toBe(14);
		expect(created).not.toContain("CombatAction");
		expect(created).not.toContain("Notification");
		expect(created).not.toContain("UsePower");
		expect(new Set(created).size).toBe(created.length);
	});

	it("is idempotent once every remote exists", () => {
		const existing = new Set<string>(DONT_SPILL_IT_REMOTE_NAMES);
		const created = new Array<string>();
		const summary = ensureRemotesWithAdapter(DONT_SPILL_IT_REMOTE_NAMES, {
			hasRemote: (name) => existing.has(name),
			createRemote: (name) => {
				created.push(name);
				existing.add(name);
			},
		});

		expect(summary.ensured).toBe(14);
		expect(summary.created).toBe(0);
		expect(summary.existing).toBe(14);
		expect(created.length).toBe(0);
	});
});
