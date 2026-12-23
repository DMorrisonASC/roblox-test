# Project overview

## What this project is

`roblox-test` is **Don't Spill It!**, a chaotic multiplayer obstacle-course racing game built with **roblox-ts** (TypeScript compiled to Luau), **Flamework** for dependency injection and services/controllers, **Fusion 3** for reactive UI, **big-ui** for components, and **Rojo** to map the compiled tree into Roblox Studio. Players race to the finish line while carrying bowls of liquid. They must navigate obstacles, avoid spilling their contents, and compete against other players using power-ups and sabotage abilities. The developer is a web developer, primarily React, so code and comments should explain Roblox-specific constraints rather than assume web equivalents exist.

### Current checkout state

The repository is currently an early scaffold, not the finished game:

- `src/server/main.server.ts` logs `server up`, starts `RoundService`, starts `AdminService` with the round service reference, starts `TrampolineService`, starts `EconomyService`, starts `LobbyAttractionService`, and hooks `startMapLifecycleBridge(RoundService)`; `src/client/main.client.ts` logs `client up`, starts the client-created admin panel, and calls `startShopUi()`; both import `shared/logger`.
- `src/client/adminPanel.ts` creates the collapsible middle-right admin panel only after the server confirms admin access, and mirrors the replicated pause state.
- `src/client/shop/controller.ts` builds the visual-only Chunky Arcade Store & Inventory rail and panels on `SheetGui`; `storePanel.ts` and `inventoryPanel.ts` read placeholder catalog/ownership/odds from `src/shared/shopConfig.ts`, and shared primitives live under `src/shared/ui/` (theme, scale, chunky chrome/button/panel, tabs, outlined text, press feedback, uniform panel scaling, layered power/coin tokens, and the native `UIShadow` elevation helper). Both sheets start closed; the rail and open sheets are hidden while the player is on the active course (`IN_KITCHEN_ATTRIBUTE`) and reappear once they return to the lobby, without reopening a panel. Purchase/fusion actions set status text only, and no wallet/product/inventory backend is wired.
- `src/server/roundService.ts` owns the server-side `Lobby` → `Playing` → `PostGame` cycle, its placeholder timers, pause/resume capability, and replicated phase/end-time/paused/remaining attributes.
- `src/server/adminService.ts` owns the Studio/whitelist gate, admin actions, fly cleanup, and the `ReplicatedStorage.Remotes` surface.
- `src/server/trampolineService.ts` listens for tagged trampoline parts anywhere under Workspace, detects jumps while touching and air arrivals from the air, and applies a fixed placeholder vertical super-jump via a short-lived Y-only `LinearVelocity` constraint to eligible player characters.
- `src/server/economyService.ts` is the server-only coin wallet adapter: it delegates pure validation/arithmetic to `shared/economyLedger`, publishes the `Coins` Player attribute, and persists balances per UserId in DataStore via `UpdateAsync` and `BindToClose` (`PlayerCoins` production, `PlayerCoins_Studio` Studio).
- `src/shared/economyLedger.ts` is the pure, import-free coin domain module: reason validators, amount validation, award/spend arithmetic, stored-record validation, and DataStore-name selection. `tests/economyLedger.test.ts` unit-tests it in plain Node Jest (`npm test`).
- `src/shared/roundPhase.ts` defines the phase union and shared client read path; `src/shared/economy.ts` re-exports coin reasons and holds the Robux shortcut cap placeholder and client coin read helper; `src/shared/constants.ts` holds attribute names and the trampoline tag; `src/shared/admin.ts` holds the placeholder whitelist, remote names, and speed constants.
- `src/types/` is reserved for ambient `.d.ts` declarations and emits nothing.
- `default.project.json` maps `out/server` → `ServerScriptService.TS`, `out/shared` → `ReplicatedStorage.TS`, `out/client` → `StarterPlayer.StarterPlayerScripts.TS`, plus `include`, `@rbxts`, and `@flamework` under `ReplicatedStorage.rbxts_include`.
- Installed tooling is roblox-ts, TypeScript, `@rbxts/types`, `@rbxts/compiler-types`, ESLint/Prettier, Flamework (`@flamework/core`, `@flamework/components`, and the transformer), Fusion 3, and big-ui, plus plain Node Jest + ts-jest for unit tests (`npm test`; test files live in `tests/` outside `src/` and `out/`). `jest-roblox`/Studio-driving tests and gameplay modules (bowl/liquid carrying, obstacle courses, race flow, power-ups, sabotage, NPC chases) are not present in this checkout yet.

Everything below marked **Placeholder.** comes from the game concept as target game architecture and must be verified against the working tree when that code exists.

## Load-bearing mechanics

**`Placeholder.`** — no gameplay systems exist in this scaffold yet; the game concept defines these core behaviours:

- **Bowl carrying and liquid spill mechanics** — players race while carrying bowls of liquid and must avoid spilling their contents. Any change to movement, carrying, collision, liquid state, or spill detection must be checked for client/server agreement. If a change could make the client's view of the bowl or liquid disagree with the server's authoritative state, that is the first risk to name and verify.
- **Obstacle-course racing and finish progress** — obstacle traversal, checkpoints/finish line, race start/end, and winner determination. Changes must not strand a racer or let client prediction disagree with authoritative race state.
- **Power-ups and sabotage abilities** — server-authoritative effects that interact consistently for every racer; do not let a second subsystem write state owned by another.
- **NPC chases** — if NPC opponents/chasers are added, behaviour dispatch and race participation must not strand an NPC rig or corrupt race ownership.
- **Tag/attribute registry** — every `CollectionService` tag and `SetAttribute`/`GetAttribute` name belongs in `src/shared/constants.ts`. It now exists and holds the replicated round-phase attributes, the `Coins` Player attribute, and the trampoline tag.

Other load-bearing domains expected for Don't Spill It!:

| Area | Owner / paths | Why it is load-bearing | Status here |
|---|---|---|---|
| Bowl/liquid carrying and spill mechanics | `Placeholder.` — path not assigned yet | Core mechanic; keeps bowl/liquid presentation and spill behaviour consistent between client and server. | **Placeholder.** |
| Obstacle courses and race lifecycle | `Placeholder.` — path not assigned yet | Owns course progression, race start/end, and winner determination; must not strand a racer. | **Placeholder.** |
| Power-ups and sabotage | `Placeholder.` — path not assigned yet | Multiplayer competition effects; must be server-authoritative and consistent for every racer. | **Placeholder.** |
| NPC chases | `Placeholder.` — path not assigned yet | NPC behaviour dispatch and participation in races; must not strand a rig or corrupt ownership. | **Placeholder.** |
| Tag/attribute registry | `src/shared/constants.ts` | Single home for every `CollectionService` tag and `SetAttribute`/`GetAttribute` name. | Implemented with round-phase attributes, `Coins` attribute, trampoline tag, and Studio map/obstacle/lobby asset contract |
| Server boot | `src/server/main.server.ts` | Registers/initializes server services/controllers in order. | Logs `server up`; starts `RoundService`, `AdminService`, `TrampolineService`, `EconomyService`, `LobbyAttractionService`, then hooks `startMapLifecycleBridge(RoundService)` |
| Client boot | `src/client/main.client.ts` | Registers/initializes client controllers in order. | Logs `client up`; starts the admin panel and the visual-only Store & Inventory UI |
| Store & Inventory UI | `src/client/shop/*`, `src/shared/ui/*`, `src/shared/shopConfig.ts` | Chunky Arcade visual shell for store chests, prize preview/catalog, owned placeholder powers/buffs, and fusion material selection. | Implemented with placeholder data and status-only actions; no wallet/Robux/backend wiring or Studio layout verification yet |

Consult [`HANDOFF.md`](../HANDOFF.md) for the detailed handoff before changing any of these areas. If docs and source disagree, source wins; update the doc.

## Architecture and ownership boundaries

### Client, server, and shared

- `src/server/` contains server-only scripts and services.
- `src/client/` contains client-only scripts and controllers.
- `src/shared/` contains code both sides can require. Anything both boots or both runtime sides need belongs here.
- `src/types/` contains ambient `.d.ts` declarations only and emits nothing.
- `.server.ts` / `.client.ts` suffixes decide the Roblox script type; folder placement decides which side receives the output. Do not put server-only code in `client/` or shared/client-visible locations.

### Ownership model

- **Loose coupling, strict ownership.** Each subsystem owns its state and exposes narrow, intent-named queries and commands. Direct calls between services/controllers are fine when small; the rule is **no unnecessary direct calls**, not "no calls".
- **One service per domain.** A domain owns everything about its state. Where two services would write one property, one service owns it as a **sum of named contributions**.
- **Modular over monolithic.** A helper for two lines that two files need beats a service for two lines that one file needs. Push back on ceremony such as an interface with one implementation or a service for one method; name the smaller solution and its trade-off.
- Changes to one domain go through its owner. Do not reach into another subsystem's internal state or create a second writer.
- Client code may preview/predict and request intent; server code owns authoritative game state. Keep boundaries explicit.

### Target game modules (Placeholder.)

No gameplay modules exist in this scaffold yet, so no production paths are verified. These are the expected areas to define once implementation begins; verify names and ownership against real source before relying on a path.

The **pay-to-skip, not pay-to-win** economy rule is documented in [`economy.md`](economy.md): coins are earnable and server-owned; powers cost coins; Robux is a payment rail and may at most buy cosmetics or a capped time-skip, never competitive power.

| Area / path | Expected responsibility |
|---|---|
| `Placeholder.` — bowl/liquid mechanics | Bowl carrying, liquid state, spill detection, and client/server agreement. |
| `Placeholder.` — obstacle/race lifecycle | Obstacle courses, checkpoints/finish, race start/end, and winner determination. |
| `Placeholder.` — power-ups and sabotage | Power-up pickup/use and sabotage abilities, server-authoritative. |
| `Placeholder.` — NPC chases | NPC/rig behaviour definitions and dispatch if NPC chases are implemented. |
| `src/shared/constants.ts` | Every tag and attribute name used by the game; currently the replicated round-phase attributes, `Coins` attribute, and trampoline tag. |
| `src/server/economyService.ts` | Server-owned coin wallet: validated `award`/`spend`, balance query, `Coins` attribute replication, per-UserId DataStore persistence with retries and `BindToClose` flush. |
| `src/shared/economy.ts` | `ROBUX_SHORTCUT_CONVERSION_CAP` placeholder, client balance read helper, and reason re-exports. |
| `src/shared/economyLedger.ts` | Pure coin domain logic and DataStore-name selector; no imports or Roblox service globals. |
| `tests/economyLedger.test.ts`, `jest.config.js`, `tsconfig.test.json`, `tests/setup.cjs` | Plain Node Jest + ts-jest tests for the pure ledger; outside `src/` so nothing compiles into `out/`. |
| `docs/instructions/economy.md` | Load-bearing pay-to-skip, not pay-to-win rule; future shop/cosmetics/Robux prompts cite it. |
| `src/server/trampolineService.ts` | Server-owned trampoline tag listener, jump/air-arrival detection, short launch cooldown, and placeholder vertical super-jump via a short-lived Y-only `LinearVelocity` constraint. |
| `src/shared/roundPhase.ts` | Shared `RoundPhase` union and the shared read path for replicated round state, including paused state. |
| `src/server/roundService.ts` | Server-owned phase cycle, timer ownership, pause/resume, queries, and server-only change subscriptions. |
| `src/shared/admin.ts` | Shared placeholder admin whitelist, remote names, and fly/walk speed constants. |
| `src/server/adminService.ts` | Server-owned admin gate, remote handlers, actions, and fly cleanup. |
| `src/client/adminPanel.ts` | Client-created admin panel; visibility is a UX gate only, with enforcement on the server. |
| `src/client/shop/` | Visual-only Store and Inventory panels plus rail controller; opens Store on start and toggles sheets via rail/close controls. |
| `src/shared/ui/` | Plain-Roblox Chunky Arcade primitives: theme/type/spacing, chunky controls/buttons/panels, tabs, panel header/footer, outlined text, press feedback, uniform scale, sheet layer, layered power/coin tokens, and native `UIShadow` elevation. Elevation is a `UIShadow` child attached by `src/shared/ui/shadow.ts`; never create sibling shadow/backdrop frames. |
| `src/shared/shopConfig.ts` | Placeholder catalog, odds, prices, fusion table, and owned-power/buff list; power names are invented placeholders, not decided mechanics; no economy/purchase/grant/Robux functions. |
| `HANDOFF.md` | Detailed architecture and mechanics reference; consult when unfamiliar. |

If a tag/attribute registry exists, keep it in `TAGS.md` and verify it against `src/shared/constants.ts` and actual `AddTag`/`SetAttribute` calls during a documentation audit. This checkout has no `TAGS.md`; the trampoline tag is the first `CollectionService` tag and lives in `src/shared/constants.ts`, while `TrampolineService` is its consumer. Do not invent a broader tag register without source tags.

Other documents referenced by the original prompts, if present in the full game repository, include `SHOP-PANEL-BRIEFING.md` (UI briefing) and `TAGS.md` (tag register). They are **`Placeholder.`** here; during a requested audit, verify whether each still matches the code it describes and report drift.

## Tooling and project configuration

| File | Purpose |
|---|---|
| `default.project.json` | Rojo DataModel tree and output mounts. |
| `tsconfig.json` | roblox-ts compiler settings (`noLib`, JSX factory trio, `rootDir: src`, `outDir: out`, `baseUrl: src`, incremental build info in `out`). |
| `package.json` / `package-lock.json` | npm scripts and pinned dev dependencies. |
| `rokit.toml` / `aftman.toml` | Rokit/Aftman-compatible pin for Rojo `7.8.1`. |
| `eslint.config.ts` / `.prettierrc` | Lint and format configuration. |

Commands:

```powershell
npm run build    # compile TypeScript to out/ and include/; must exit 0 before reporting
npm run watch    # recompile on save; do not run alongside npm run build against the same out/
rojo serve       # serve out/ to Studio (Rojo 7.8.1)
```

See [`README.md`](../../README.md) and [`docs/SETUP.md`](../SETUP.md) for machine setup. Full technical rules live in [`coding-standards.md`](coding-standards.md) and [`roblox-ts-guide.md`](roblox-ts-guide.md).
