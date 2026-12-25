// Pure coin-ledger domain logic. This module has no imports and must stay
// runnable from plain Node unit tests: it must not touch Roblox service or IO
// globals (game, task, Instance, RunService, Players, DataStoreService). The
// Roblox adapter in src/server/economyService.ts owns DataStore, replication,
// logging, and lifecycle wiring. Keeping the arithmetic and validation here is
// what lets tests catch a pure-logic regression — for example a spend that can
// go negative or an award that accepts NaN — before it reaches Studio.
//
// roblox-ts rejects JavaScript's `typeof` operator, so runtime type checks use
// the compiler's `typeIs` macro (compiled to Lua's `type(...)` check). The Node
// Jest setup provides the equivalent tiny guard so these same functions run in
// plain Node without a Roblox runtime.

// Placeholder. Every coin grant and spend must carry a reason so the ledger
// remains attributable; these names are placeholders until round outcomes,
// powers, and cosmetics exist. Award and spend reasons are separate unions so
// a future purchase path cannot accidentally be called with an earn reason (or
// vice versa) without an explicit cast and server-side validation.
export type CoinAwardReason =
	| "Placeholder.RoundWin"
	| "Placeholder.RoundFinish"
	| "Placeholder.AdminGrant"
	| "Placeholder.DailyReward"
	| "Placeholder.FusionRefund";
export type CoinSpendReason =
	| "Placeholder.PowerPurchase"
	| "Placeholder.CosmeticPurchase"
	| "Placeholder.ChestPurchase";
export type EconomyReason = CoinAwardReason | CoinSpendReason;

export function isCoinAwardReason(value: unknown): value is CoinAwardReason {
	return (
		value === "Placeholder.RoundWin" ||
		value === "Placeholder.RoundFinish" ||
		value === "Placeholder.AdminGrant" ||
		value === "Placeholder.DailyReward" ||
		value === "Placeholder.FusionRefund"
	);
}

export function isCoinSpendReason(value: unknown): value is CoinSpendReason {
	return (
		value === "Placeholder.PowerPurchase" ||
		value === "Placeholder.CosmeticPurchase" ||
		value === "Placeholder.ChestPurchase"
	);
}

// Stable DataStore schema version. Keep the production store name unchanged:
// changing "PlayerCoins" would orphan every existing player's balance. Studio
// gets a separate store so playtest sessions do not read or overwrite live
// balances; existing Studio test data in the production store is intentionally
// no longer read after this split, while production data is untouched.
export const COIN_RECORD_VERSION = 1;
export const PRODUCTION_COIN_DATASTORE_NAME = "PlayerCoins";
export const STUDIO_COIN_DATASTORE_NAME = "PlayerCoins_Studio";

export function selectCoinDataStoreName(isStudio: boolean): string {
	return isStudio ? STUDIO_COIN_DATASTORE_NAME : PRODUCTION_COIN_DATASTORE_NAME;
}

export interface StoredCoinRecord {
	version: number;
	coins: number;
}

export type CoinAmountRejectionReason = "not-a-number" | "non-finite" | "non-positive" | "fractional";

export interface CoinAmountAccepted {
	readonly ok: true;
	readonly amount: number;
}

export interface CoinAmountRejected {
	readonly ok: false;
	readonly reason: CoinAmountRejectionReason;
}

export type CoinAmountValidation = CoinAmountAccepted | CoinAmountRejected;

export type LedgerRejectionReason =
	CoinAmountRejectionReason | "insufficient-balance" | "invalid-balance" | "non-finite-balance";

export interface LedgerMutationAccepted {
	readonly ok: true;
	readonly balance: number;
}

export interface LedgerMutationRejected {
	readonly ok: false;
	readonly reason: LedgerRejectionReason;
}

export type LedgerMutationResult = LedgerMutationAccepted | LedgerMutationRejected;

export type StoredCoinRecordRejectionReason = "not-a-table" | "invalid-version" | "invalid-coins";

export interface StoredCoinRecordAccepted {
	readonly ok: true;
	readonly record: StoredCoinRecord;
}

export interface StoredCoinRecordRejected {
	readonly ok: false;
	readonly reason: StoredCoinRecordRejectionReason;
}

export type StoredCoinRecordValidation = StoredCoinRecordAccepted | StoredCoinRecordRejected;

function isFiniteNumber(value: number): boolean {
	// Avoids Roblox's lowercase `math` global so this file runs in plain Node.
	return value === value && value !== 1 / 0 && value !== -(1 / 0);
}

function isValidCoinBalance(balance: number): boolean {
	return isFiniteNumber(balance) && balance >= 0 && balance % 1 === 0;
}

export function validateCoinAmount(amount: unknown): CoinAmountValidation {
	if (!typeIs(amount, "number")) {
		return { ok: false, reason: "not-a-number" };
	}
	const numericAmount = amount as number;
	if (!isFiniteNumber(numericAmount)) {
		return { ok: false, reason: "non-finite" };
	}
	// Zero is intentionally rejected: a zero award/spend would produce a
	// no-op transaction with a misleading reason and ledger entry.
	if (numericAmount <= 0) {
		return { ok: false, reason: "non-positive" };
	}
	if (numericAmount % 1 !== 0) {
		return { ok: false, reason: "fractional" };
	}
	return { ok: true, amount: numericAmount };
}

export function awardCoins(balance: number, amount: unknown): LedgerMutationResult {
	if (!isValidCoinBalance(balance)) {
		return { ok: false, reason: "invalid-balance" };
	}
	const validatedAmount = validateCoinAmount(amount);
	if (!validatedAmount.ok) {
		return validatedAmount;
	}
	const nextBalance = balance + validatedAmount.amount;
	if (!isFiniteNumber(nextBalance)) {
		return { ok: false, reason: "non-finite-balance" };
	}
	return { ok: true, balance: nextBalance };
}

export function spendCoins(balance: number, amount: unknown): LedgerMutationResult {
	if (!isValidCoinBalance(balance)) {
		return { ok: false, reason: "invalid-balance" };
	}
	const validatedAmount = validateCoinAmount(amount);
	if (!validatedAmount.ok) {
		return validatedAmount;
	}
	// Pure functions never mutate their inputs. The caller only assigns the
	// returned balance after `ok`, so an insufficient spend leaves the original
	// balance untouched and cannot overdraw the wallet.
	if (balance < validatedAmount.amount) {
		return { ok: false, reason: "insufficient-balance" };
	}
	const nextBalance = balance - validatedAmount.amount;
	if (!isFiniteNumber(nextBalance)) {
		return { ok: false, reason: "non-finite-balance" };
	}
	return { ok: true, balance: nextBalance };
}

export function validateStoredCoinRecord(value: unknown): StoredCoinRecordValidation {
	if (!typeIs(value, "table")) {
		return { ok: false, reason: "not-a-table" };
	}
	const candidate = value as { version?: unknown; coins?: unknown };
	if (candidate.version !== COIN_RECORD_VERSION) {
		return { ok: false, reason: "invalid-version" };
	}
	if (!typeIs(candidate.coins, "number")) {
		return { ok: false, reason: "invalid-coins" };
	}
	const coins = candidate.coins as number;
	if (!isFiniteNumber(coins) || coins < 0 || coins % 1 !== 0) {
		return { ok: false, reason: "invalid-coins" };
	}
	return { ok: true, record: { version: COIN_RECORD_VERSION, coins } };
}
