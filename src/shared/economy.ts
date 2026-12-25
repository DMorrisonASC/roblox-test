import { COINS_ATTRIBUTE } from "shared/constants";

// Pure coin reasons, validators, and ledger operations live in
// shared/economyLedger.ts so they can be unit-tested in Node; re-export them
// here so existing shared/economy imports keep their public surface.
export {
	CoinAwardReason,
	CoinSpendReason,
	EconomyReason,
	isCoinAwardReason,
	isCoinSpendReason,
} from "shared/economyLedger";

// Placeholder. The maximum coins a future Robux time-skip shortcut may ever
// grant. Pay-to-skip, not pay-to-win: Robux may only accelerate earning up to
// this cap and must never buy competitive power directly. The value is
// intentionally disabled (zero) until monetisation design sets a tuned cap;
// nothing reads this constant in this slice, and wiring it is deferred to the
// shop/cosmetics prompt (see docs/instructions/economy.md).
export const ROBUX_SHORTCUT_CONVERSION_CAP = 0;

// Shared read path for the replicated coin balance. The server publishes the
// attribute on the Player instance; consumers never write it. Returning
// undefined means the replica has not arrived or the wallet did not load,
// which is safer than presenting a misleading zero balance.
export function getReplicatedCoinBalance(player: Player): number | undefined {
	const rawBalance = player.GetAttribute(COINS_ATTRIBUTE);
	if (typeIs(rawBalance, "number") && math.isfinite(rawBalance) && rawBalance >= 0) {
		return rawBalance;
	}
	return undefined;
}
