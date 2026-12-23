import {
	awardCoins,
	isCoinAwardReason,
	isCoinSpendReason,
	PRODUCTION_COIN_DATASTORE_NAME,
	selectCoinDataStoreName,
	spendCoins,
	STUDIO_COIN_DATASTORE_NAME,
	validateCoinAmount,
	validateStoredCoinRecord,
} from "../src/shared/economyLedger";

describe("validateCoinAmount", () => {
	it("accepts positive integer amounts", () => {
		expect(validateCoinAmount(1)).toEqual({ ok: true, amount: 1 });
		expect(validateCoinAmount(250)).toEqual({ ok: true, amount: 250 });
	});

	it("rejects non-numeric amounts", () => {
		for (const value of ["10", "abc", null, undefined, true, {}, []]) {
			expect(validateCoinAmount(value)).toEqual({ ok: false, reason: "not-a-number" });
		}
	});

	it("rejects non-finite amounts", () => {
		for (const value of [NaN, Infinity, -Infinity]) {
			expect(validateCoinAmount(value)).toEqual({ ok: false, reason: "non-finite" });
		}
	});

	it("rejects zero and negative amounts as non-positive", () => {
		expect(validateCoinAmount(0)).toEqual({ ok: false, reason: "non-positive" });
		expect(validateCoinAmount(-1)).toEqual({ ok: false, reason: "non-positive" });
		expect(validateCoinAmount(-100)).toEqual({ ok: false, reason: "non-positive" });
	});

	it("rejects fractional amounts", () => {
		expect(validateCoinAmount(1.5)).toEqual({ ok: false, reason: "fractional" });
		expect(validateCoinAmount(0.1)).toEqual({ ok: false, reason: "fractional" });
	});
});

describe("awardCoins", () => {
	it("increases the balance by the awarded amount", () => {
		expect(awardCoins(100, 25)).toEqual({ ok: true, balance: 125 });
		expect(awardCoins(0, 10)).toEqual({ ok: true, balance: 10 });
	});

	it("rejects non-finite, negative, zero, fractional, and non-numeric amounts", () => {
		const invalidAmounts: Array<unknown> = [NaN, Infinity, -Infinity, -5, 0, 1.5, "5", null, undefined, {}];
		for (const amount of invalidAmounts) {
			const result = awardCoins(100, amount);
			expect(result.ok).toBe(false);
		}
	});

	it("never allows a negative award to reduce the balance", () => {
		const result = awardCoins(100, -25);
		expect(result).toEqual({ ok: false, reason: "non-positive" });
	});

	it("rejects invalid existing balances instead of producing a bad result", () => {
		expect(awardCoins(-1, 5)).toEqual({ ok: false, reason: "invalid-balance" });
		expect(awardCoins(NaN, 5)).toEqual({ ok: false, reason: "invalid-balance" });
		expect(awardCoins(1.5, 5)).toEqual({ ok: false, reason: "invalid-balance" });
	});
});

describe("spendCoins", () => {
	it("decreases the balance by the spent amount", () => {
		expect(spendCoins(100, 25)).toEqual({ ok: true, balance: 75 });
		expect(spendCoins(100, 100)).toEqual({ ok: true, balance: 0 });
	});

	it("rejects spending more than the balance and leaves the balance unchanged", () => {
		const balance = 50;
		const result = spendCoins(balance, 51);
		expect(result).toEqual({ ok: false, reason: "insufficient-balance" });
		expect(balance).toBe(50);
	});

	it("rejects non-finite, negative, zero, fractional, and non-numeric amounts", () => {
		const invalidAmounts: Array<unknown> = [NaN, Infinity, -Infinity, -5, 0, 1.5, "5", null, undefined, {}];
		for (const amount of invalidAmounts) {
			const result = spendCoins(100, amount);
			expect(result.ok).toBe(false);
		}
	});

	it("rejects invalid existing balances", () => {
		expect(spendCoins(-1, 1)).toEqual({ ok: false, reason: "invalid-balance" });
		expect(spendCoins(NaN, 1)).toEqual({ ok: false, reason: "invalid-balance" });
	});
});

describe("validateStoredCoinRecord", () => {
	it("accepts a valid version 1 record including a zero balance", () => {
		expect(validateStoredCoinRecord({ version: 1, coins: 0 })).toEqual({
			ok: true,
			record: { version: 1, coins: 0 },
		});
		expect(validateStoredCoinRecord({ version: 1, coins: 250 })).toEqual({
			ok: true,
			record: { version: 1, coins: 250 },
		});
	});

	it("rejects non-table values", () => {
		for (const value of [null, undefined, 5, "record", true]) {
			expect(validateStoredCoinRecord(value)).toEqual({ ok: false, reason: "not-a-table" });
		}
	});

	it("rejects malformed record shapes", () => {
		expect(validateStoredCoinRecord({ coins: 5 })).toEqual({ ok: false, reason: "invalid-version" });
		expect(validateStoredCoinRecord({ version: 2, coins: 5 })).toEqual({ ok: false, reason: "invalid-version" });
		expect(validateStoredCoinRecord({ version: "1", coins: 5 })).toEqual({
			ok: false,
			reason: "invalid-version",
		});
		expect(validateStoredCoinRecord({ version: 1 })).toEqual({ ok: false, reason: "invalid-coins" });
		expect(validateStoredCoinRecord({ version: 1, coins: "5" })).toEqual({
			ok: false,
			reason: "invalid-coins",
		});
		expect(validateStoredCoinRecord({ version: 1, coins: -1 })).toEqual({
			ok: false,
			reason: "invalid-coins",
		});
		expect(validateStoredCoinRecord({ version: 1, coins: 1.5 })).toEqual({
			ok: false,
			reason: "invalid-coins",
		});
		expect(validateStoredCoinRecord({ version: 1, coins: NaN })).toEqual({
			ok: false,
			reason: "invalid-coins",
		});
		expect(validateStoredCoinRecord({ version: 1, coins: Infinity })).toEqual({
			ok: false,
			reason: "invalid-coins",
		});
	});
});

describe("reason validators", () => {
	it("accepts every valid award reason and rejects spend/unknown reasons", () => {
		expect(isCoinAwardReason("Placeholder.RoundWin")).toBe(true);
		expect(isCoinAwardReason("Placeholder.RoundFinish")).toBe(true);
		expect(isCoinAwardReason("Placeholder.AdminGrant")).toBe(true);
		expect(isCoinAwardReason("Placeholder.PowerPurchase")).toBe(false);
		expect(isCoinAwardReason("Placeholder.Unknown")).toBe(false);
		expect(isCoinAwardReason("")).toBe(false);
		expect(isCoinAwardReason(null)).toBe(false);
		expect(isCoinAwardReason(5)).toBe(false);
	});

	it("accepts every valid spend reason and rejects award/unknown reasons", () => {
		expect(isCoinSpendReason("Placeholder.PowerPurchase")).toBe(true);
		expect(isCoinSpendReason("Placeholder.CosmeticPurchase")).toBe(true);
		expect(isCoinSpendReason("Placeholder.RoundWin")).toBe(false);
		expect(isCoinSpendReason("Placeholder.Unknown")).toBe(false);
		expect(isCoinSpendReason("")).toBe(false);
		expect(isCoinSpendReason(null)).toBe(false);
		expect(isCoinSpendReason(5)).toBe(false);
	});
});

describe("selectCoinDataStoreName", () => {
	it("returns the production store name when not in Studio", () => {
		expect(PRODUCTION_COIN_DATASTORE_NAME).toBe("PlayerCoins");
		expect(selectCoinDataStoreName(false)).toBe(PRODUCTION_COIN_DATASTORE_NAME);
	});

	it("returns a distinct Studio store name when in Studio", () => {
		expect(STUDIO_COIN_DATASTORE_NAME).toBe("PlayerCoins_Studio");
		expect(selectCoinDataStoreName(true)).toBe(STUDIO_COIN_DATASTORE_NAME);
		expect(STUDIO_COIN_DATASTORE_NAME).not.toBe(PRODUCTION_COIN_DATASTORE_NAME);
	});
});
