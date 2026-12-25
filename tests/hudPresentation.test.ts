import { sheetFit, sheetLayout, COMPACT_SHEET, WIDE_SHEET, TICKET_ACTION, RACE_ACTION, SHEET_ACTION, SECTION_CLOSE, touchDockScale } from "../src/shared/ui/layoutMetrics";
import { hudFit, resolveHud, voteCaption } from "../src/client/dontSpillIt/hudPresentation";

const lobby = { phase: "INTERMISSION", inTournament: false, deployed: false, queued: false };

describe("tournament presentation", () => {
	it("switches from AFK to queued without waiting for a phase update", () => {
		expect(resolveHud(lobby)).toMatchObject({ status: "AFK", action: "JOIN RACE", voting: false });
		expect(resolveHud({ ...lobby, queued: true })).toMatchObject({ status: "QUEUED", action: "SET AFK" });
	});
	it("tracks eligibility when a player joins or leaves during voting", () => {
		const vote = { ...lobby, phase: "MAP_VOTING" };
		expect(resolveHud(vote).voting).toBe(false);
		expect(resolveHud({ ...vote, queued: true }).voting).toBe(false);
		expect(resolveHud({ ...vote, inTournament: true }).voting).toBe(false);
		expect(resolveHud({ ...vote, inTournament: true, queued: true }).voting).toBe(true);
		expect(resolveHud({ ...vote, inTournament: true, round: 2 }).voting).toBe(true);
		expect(resolveHud({ ...vote, queued: true, round: 2 }).voting).toBe(false);
		expect(resolveHud({ ...vote, inTournament: true }).status).toBe("AFK NEXT");
	});
	it("shows controls only while deployed and running", () => {
		const deployed = { ...lobby, deployed: true };
		expect(resolveHud({ ...deployed, phase: "COUNTDOWN" })).toMatchObject({ racing: true, actions: false });
		expect(resolveHud({ ...deployed, phase: "ROUND_ACTIVE" })).toMatchObject({ racing: true, actions: true });
		expect(resolveHud({ ...lobby, phase: "ROUND_ACTIVE" })).toMatchObject({ racing: false, actions: false });
		expect(resolveHud({ ...deployed, phase: "RESULTS" })).toMatchObject({ racing: false, actions: false });
	});
	it("distinguishes finishing a round from winning a tournament", () => {
		const results = { ...lobby, phase: "RESULTS", inTournament: true, queued: true };
		expect(resolveHud({ ...results, status: "QUALIFIED" }).status).toBe("QUALIFIED");
		expect(resolveHud({ ...results, status: "ELIMINATED" }).status).toBe("OUT");
	});
	it("does not invent a vote before the server replicates counts", () => {
		expect(voteCaption(0, true)).toBe("YOUR PICK   •   0 votes");
		expect(voteCaption(1, false)).toBe("1 vote");
		expect(voteCaption(7, false)).toBe("7 votes");
	});
});

describe("safe-area layout", () => {
	const devices = [
		[320, 548],
		[375, 667],
		[390, 790],
		[667, 310],
		[812, 320],
		[768, 960],
		[1024, 720],
		[1920, 1000],
	 ];
	it.each(devices)("keeps the ticket, ballot and race header inside %i x %i", (width, height) => {
		const { portrait, scale, ticketWidth, ticketScale, ballotHeight, ballotWidth, ballotScale } = hudFit(
			width,
			height,
		);
		expect(portrait).toBe(height > width);
		expect(ticketWidth * ticketScale).toBeLessThanOrEqual(width - 24 + 0.001);
		expect(ballotWidth * ballotScale).toBeLessThan(width);
		expect((portrait ? 520 : 734 * Math.min(1.35, (width / scale - 40) / 734)) * scale).toBeLessThan(width);
		const halfHeight = (ballotHeight * ballotScale) / 2;
		const center = height / 2 + 40;
		expect(center - halfHeight).toBeGreaterThan(8 + 68 * ticketScale);
		expect(center + halfHeight).toBeLessThan(height);
	});

	it.each(devices)("keeps critical buttons at least 44 pixels high at %i x %i", (width, height) => {
		const { ticketScale, scale } = hudFit(width, height);
		expect(TICKET_ACTION * ticketScale).toBeGreaterThanOrEqual(44);
		expect(RACE_ACTION * scale * touchDockScale(scale)).toBeGreaterThanOrEqual(44);
		const sectionScale = Math.min(1.12, (width - 32) / 350, (height - 72) / 228);
		expect(SECTION_CLOSE * sectionScale).toBeGreaterThanOrEqual(44);
		const { stacked, availableWidth } = sheetLayout(width, height);
		const design = stacked ? COMPACT_SHEET : WIDE_SHEET;
		const fit = sheetFit(width, height, design, 920);
		expect(SHEET_ACTION * fit.scale).toBeGreaterThanOrEqual(44);
		expect(design * fit.scale).toBeLessThanOrEqual(availableWidth + 0.01);
	});
	it("scrolls tall sheets only when they exceed the remaining height", () => {
		expect(sheetFit(375, 667, COMPACT_SHEET, 920).scroll).toBe(true);
		expect(sheetFit(1920, 1080, WIDE_SHEET, 580).scroll).toBe(false);
	});
});
