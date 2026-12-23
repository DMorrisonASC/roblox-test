# Economy rules — pay-to-skip, not pay-to-win

This is the load-bearing economy contract for Don't Spill It!. Future shop, cosmetics, Robux, and reward prompts should reference this document instead of re-litigating the rule.

## The rule

**Robux is a payment rail, never a competitive tier.** A player must be able to earn every power through play. Robux may buy cosmetics and, at most, a **capped** shortcut that buys time (accelerating coin earning), never a power a free player cannot earn.

- **Coins are the main currency.** They are earned in play and spent on powers and a few cosmetics. Coins are earnable by every player.
- **Powers cost coins.** A power that exists in the game must have a coin price and a coin-earnable path. Robux may not directly grant a power, a stat advantage, a higher tier, or an exclusive gameplay effect.
- **Robux buys cosmetics primarily.** Cosmetic-only monetisation is always allowed by this rule.
- **Robux may at most buy a capped time-skip.** A future shortcut that converts Robux into extra coins or accelerated earning is capped by a single named placeholder in shared code: `ROBUX_SHORTCUT_CONVERSION_CAP` in [`src/shared/economy.ts`](../../src/shared/economy.ts). This cap is **`Placeholder.`** (currently disabled at zero), is **not wired to anything yet**, and must be enforced on the server by the future store/receipt handler. The cap is the limit on the total shortcut a player may buy; it must never grow into an uncapped coin purchase or any direct competitive upgrade.
- **No API may accept Robux to grant competitive power.** Developer Product/Game Pass handlers must never call an internal power-grant API directly from a Robux receipt unless the same power is obtainable with coins; if a shortcut is ever sold, it must go through the capped conversion path above.

## Where the rule is enforced in code

- [`src/server/economyService.ts`](../../src/server/economyService.ts) owns every player's coin balance. No other file writes coin state. It is a thin Roblox adapter around the pure ledger; [`src/shared/economyLedger.ts`](../../src/shared/economyLedger.ts) contains validation, award/spend arithmetic, record-shape validation, and DataStore-name selection with no imports or Roblox service globals.
- The service exposes only narrow, intent-named operations: `award(player, amount, reason)` (positive deltas only), `spend(player, amount, reason)` (synchronous and atomic; fails when the balance is insufficient), and `getBalance(player)` read query. There is deliberately no `setBalance` and no negative award: a caller that can mint or zero a balance is a pay-to-win hole.
- Award and spend reasons are validated string unions in [`src/shared/economyLedger.ts`](../../src/shared/economyLedger.ts) (re-exported by [`src/shared/economy.ts`](../../src/shared/economy.ts)), so every ledger change is attributable.
- Balances replicate to clients through the `Coins` player attribute (read with `getReplicatedCoinBalance` in shared code). Clients only read; the server is authoritative.
- Coins persist per `UserId` via `UpdateAsync`, saved on leave and flushed in `BindToClose`. Production uses the `PlayerCoins` DataStore; Studio uses `PlayerCoins_Studio` (selected by the pure `selectCoinDataStoreName(isStudio)` function) so playtesting cannot read or overwrite live balances. Existing Studio test data in `PlayerCoins` is intentionally no longer read; production data is untouched.
- The persistence round-trip has not been confirmed yet: testing it requires a Studio session with API Services enabled, then leaving and rejoining to verify the balance survives. A failed load leaves that session read-only with a safe default rather than saving zeros over existing coins.
- The pure ledger has plain Node Jest tests in [`tests/economyLedger.test.ts`](../../tests/economyLedger.test.ts) (`npm test`), covering validation, award/spend arithmetic, record shape, reason validators, and store selection. Those tests do not touch DataStore or Studio and do not prove the Roblox adapter or DataStore round-trip.

## Deferred — do not bypass this document

- **Robux is not a stored balance.** The economy service stores coins only; there is no Robux wallet field. Robux entitlements/purchases belong to Roblox's payment systems and the future receipt handler.
- **No earnings wired yet.** `award` is the hook for a future win/finish/round-outcome service; there is no win/lose detection yet, so no coin award is attached to `RoundService` or `PostGame`.
- **No shop/powers/cosmetics yet.** When they arrive, server code charges the wallet with `spend` and grants only after a successful return. A failed spend must leave the balance unchanged.
