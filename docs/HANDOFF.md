# Handoff — roblox-test

A detailed technical handoff for a fresh session. Written **2026-12-20** against commit **`82cde77`** (working tree clean at session start; this documentation system was added afterward and does not modify source/config). Where this file and the source disagree, the source wins — correct the document.

## §0 Operating contract

The canonical always-on rules live in [`AGENTS.md`](../AGENTS.md) with detail in [`instructions/coding-standards.md`](instructions/coding-standards.md) and [`instructions/roblox-ts-guide.md`](instructions/roblox-ts-guide.md). The essentials:

- **Verify APIs against installed typings** (`node_modules/@rbxts`, `@flamework`, and each runtime package) before writing code. Not from memory of Roblox or roblox-ts.
- **`npm run build` must pass before reporting completion.** Report exit code and errors verbatim. Do not run `npm run watch` and `npm run build` against the same `out/` at once.
- **Say plainly what you could not verify.** Studio runtime behaviour is only confirmed by observed output/logs. Logs brought back by the developer are ground truth; never dismiss them because code "should" work.
- **If a spec's stated cause is wrong, say so.** The developer prefers correction to compliance.
- **Preserve the essayistic comment style** (§2) and update comments when a decision changes.
- **`npm test` is safe plain Node Jest for pure modules.** Never run `jest-roblox` or any Studio-driving harness/test without explicit user authorization.
- **Never hand-edit generated files** (§4.3).
- **When a user reports errors or unsynced code, run the ordered checks in [`instructions/troubleshooting.md`](instructions/troubleshooting.md) first:** confirm `npm run watch`, `rojo serve`, the Studio Rojo plugin connection/version, and VS Code's workspace TypeScript before debugging game code.
- **Economy rule:** pay-to-skip, not pay-to-win — read [`instructions/economy.md`](instructions/economy.md) before adding any currency, reward, shop, cosmetic, power, or Robux path. Coins are server-owned and earnable; never add `setBalance`, negative awards, client writes, or Robux-to-power.
- **Do not run documentation bootstrap/audit or prompt-writing workflows automatically.** They live in [`instructions/workflows.md`](instructions/workflows.md) and run only when explicitly requested.

## §1 What the game is

**Don't Spill It!** is a chaotic multiplayer obstacle-course racing game written in roblox-ts with Flamework DI, Fusion 3 reactive UI, and big-ui components. Players race to the finish line while carrying bowls of liquid. They must navigate obstacles, avoid spilling their contents, and compete against other players using power-ups and sabotage abilities. The primary developer is a web developer, primarily React.

**Load-bearing mechanics (`Placeholder.` — no gameplay code exists in this scaffold yet):**

- **Bowl carrying and liquid spill consistency** — players race while carrying bowls of liquid and must avoid spilling. Any change that could make the client's view of the bowl/liquid disagree with the server's authoritative state, or make spill detection behave inconsistently, is broken and that risk must be named and checked first.
- **Obstacle-course racing and finish flow** — obstacle traversal, checkpoints/finish detection, race start/end, and winner determination must not strand a racer or let client prediction disagree with authoritative race state.
- **Power-ups and sabotage abilities** — effects must be server-authoritative and consistent for every racer; no second subsystem may write state owned by another.
- **NPC chases** — if NPC opponents/chasers are added, behaviour dispatch and race participation must not strand a rig or corrupt race ownership.
- **Tags and attributes** — every tag and attribute name belongs in `src/shared/constants.ts`; the registry now exists.

**Current checkout reality:** this repository is still the scaffold. `src/server/main.server.ts` prints `server up`, starts `RoundService`, starts `AdminService` with the round service reference, starts `TrampolineService`, starts `EconomyService`, starts `LobbyAttractionService`, and hooks `startMapLifecycleBridge(RoundService)`; `src/client/main.client.ts` prints `client up`, starts the admin panel, and calls `startShopUi()` to build the visual-only Chunky Arcade Store & Inventory UI on `SheetGui`, all through `src/shared/logger.ts`. The earlier top-centre round-phase display was removed at the user's request; the replicated round attributes remain because `AdminService` and the admin panel still consume them. Flamework, Fusion 3, and big-ui are installed and wired, and `RoundService` runs the placeholder-timed `Lobby` → `Playing` → `PostGame` cycle with pause/resume support. `AdminService` provides the Studio/whitelist-gated developer actions over `ReplicatedStorage.Remotes`, backed by the client-created middle-right `AdminPanelGui`. `TrampolineService` listens for `CollectionService`-tagged trampoline parts anywhere under Workspace and applies a fixed vertical super-jump when a character jumps while touching a trampoline or arrives from the air, with touch-jitter grace and a short launch cooldown against double-firing. `EconomyService` is the first DataStore-backed service: it is a thin Roblox adapter over the pure `src/shared/economyLedger.ts` module, owns the server-only coin wallet, replicates the `Coins` Player attribute, and persists per UserId in `PlayerCoins` (production) or `PlayerCoins_Studio` (Studio); no earn hook, Robux product, or admin grant action exists yet. The Store & Inventory UI under `src/client/shop/` and `src/shared/ui/` is a visual shell backed by placeholder catalog, odds, prices, balance, and ownership in `src/shared/shopConfig.ts`; it is not connected to `EconomyService`, MarketplaceService, or any inventory/purchase/fusion backend, and its purchase/fusion buttons only write status copy. Power/buff and coin icons are layered placeholder tokens in `src/shared/ui/swatches.ts`; no external asset ids are required. `MapService` clones Studio-owned `ServerStorage.Maps.GiantKitchen` templates into `Workspace.ActiveMap` with lobby/start spawn handling, `ObstacleService` animates the mapped hazards and reports checkpoints/finish crossings, `LobbyAttractionService` broadcasts trampoline VFX and portal-pad proximity, and `MapLifecycleBridge` drives map load/unload from `RoundService` while deferring to an enabled Studio `DontSpillIt.GameBootstrap` tournament owner; `src/client/lobbyAmbience.ts` is ported but not started from the client bootstrap. Plain Node Jest + ts-jest unit tests for the pure ledger live in `tests/` and run with `npm test`; no `jest-roblox`/Studio-driving harness or full gameplay modules are present yet. All game-system paths below are **`Placeholder.`** until that code lands.

## §2 Comment / documentation style

The codebase's intended style is unusually heavy and deliberate; treat it as a hard requirement:

- Every non-obvious decision carries a paragraph explaining **why it is that way** and **what the alternative would cost**.
- Comments name the bug they prevent and can cite runtime evidence/logs.
- Web-developer translations are welcome in comments: say what CSS/React intuition would have suggested and how the Roblox/roblox-ts reality differs.
- Never "tidy", trim, or shorten these comments as cleanup.
- Avoid placeholder or example values in comments (for example `name = "john"`): samples and copied defaults go stale when values change, and the TypeScript declaration already conveys the type while the code/constant carries the value. Explain intent and refer to the symbol instead.
- When a decision changes, update the comment that argued for the old one; contradictory comments must not both remain.
- Mark invented/unverified values, files, or sections **`Placeholder.`** and list them in the report.

The original scaffold's source files were intentionally minimal; newer game code follows the full style described above.

## §3 roblox-ts and Flamework footguns

The canonical footgun table (rule / why / what the failure looks like) lives in [`instructions/roblox-ts-guide.md`](instructions/roblox-ts-guide.md#footgun-quick-reference). Read it before editing. Highest-impact items:

- Verify APIs against installed typings; memory drift causes failures one typed signature away.
- `npm run build` must pass; two compilers on one `out/` corrupt incremental state.
- Respect `client/` / `server/` / `shared/` boundaries and `.client.ts` / `.server.ts` suffixes; cross-boundary imports fail in non-obvious directions.
- Never edit `out/**`, `include/**`, or `flamework.build` by hand.
- Fusion 3 is SolidJS-style (dependencies are the `use()` calls that actually ran; no `.get()`), big-ui is Bootstrap-style (props at construction; rebuild not rerender), and Roblox UI has no CSS. For UI layout/structure rules — flow, `AutomaticSize`, `UIFlexItem`, grids, scrolling, uniform composition fit, fixed-pixel exceptions — read [`instructions/roblox-ui-guide.md`](instructions/roblox-ui-guide.md).
- Plain Node Jest (`npm test`) runs the pure coin-ledger tests without Studio; `jest-roblox`/Studio-driving tests remain off-limits without explicit permission.

## §4 Source map

### 4.1 Verified in this checkout

| Path | What it is / who owns it |
|---|---|
| `src/server/main.server.ts` | Server boot script for `ServerScriptService.TS`; imports `shared/logger`, logs `server up`, calls `RoundService.start()`, calls `AdminService.start(RoundService)`, calls `TrampolineService.start()`, and calls `EconomyService.start()`. |
| `src/server/roundService.ts` | Server-owned round-phase state machine with placeholder timers, pause/resume via `task.cancel` plus rescheduling, change subscriptions, queries, and replicated phase/end-time/paused/remaining attributes. |
| `src/server/adminService.ts` | Server-owned admin gate (Studio or shared whitelist), remote handlers, camera-relative fly control with PlatformStand/LinearVelocity/AlignOrientation and respawn cleanup, walk-speed control, round controls, and graceful no-op handling when no round service was supplied. |
| `src/server/trampolineService.ts` | Server-owned `CollectionService` trampoline listener with runtime tag add/remove handling, `Touched`/`TouchEnded` contact tracking, `Humanoid.StateChanged` jump detection, air-arrival detection, short contact-burst launch cooldown, character-only vertical super-jump via a short-lived Y-only `LinearVelocity` servo, mount/launch/check logging, and placeholder speed/duration/force/timing constants. |
| `src/client/main.client.ts` | Client boot script for `StarterPlayer.StarterPlayerScripts.TS`; imports `shared/logger`, logs `client up`, starts the admin panel, and calls `startShopUi()`. |
| `src/client/adminPanel.ts` | Client-created collapsible middle-right admin panel; queries `AdminCheckAccess` before building, sends speed/fly/round requests over remotes, sends camera-relative WASD/Space/Ctrl flight direction while flying, and mirrors replicated pause state. |
| `src/client/shop/controller.ts` | Builds `SheetGui` rail tabs (STORE red, INVENTORY blue), toggles at most one open panel, starts with every sheet closed, hides the rail and closes any open sheet while the player is on the active course (`IN_KITCHEN_ATTRIBUTE` true) until they return to the lobby, and drives the prize-shelf marquee on `RenderStepped`. |
| `src/client/shop/storePanel.ts` | Builds the auto-height 880 px Store sheet: header coin pill/close, Coin and Premium chest sections with odds, preview wells, auto-scrolling duplicated prize shelves, chunky purchase buttons, and the expanded read-only prize catalog with viewport-clamped grid height. Purchase clicks only set a status message. |
| `src/client/shop/inventoryPanel.ts` | Builds the 880×494 Inventory sheet: header/tabs/footer, Powers tab with scrollable 84×86 cards and detail preview, and Fusion tab with 34 px material rows and a Fuse control that stays dimmed until a valid material is selected. No inventory mutation. |
| `src/shared/shopConfig.ts` | Placeholder store/inventory data and pure display helpers: rarity weights/odds, placeholder power/buff pool/colors/descriptions, coin/premium prices, balance, fusion table, owned sample; no backend actions. Power names are invented placeholders, not decided game mechanics. |
| `src/shared/ui/` | Plain-Roblox Chunky Arcade primitives: `theme.ts`, `scale.ts`, `text.ts`, `press.ts`, `chunky-chrome.ts`, `chunky-button.ts`, `chunky-panel.ts`, `panel.ts`, `tabs.ts`, `ui-scale.ts`, `layers.ts`, `swatches.ts`, `shadow.ts`. Elevation is a native `UIShadow` child attached by the shared `applyElevation` helper in `shadow.ts`; do not create sibling shadow frames. |
| `src/server/economyService.ts` | Thin server-side coin-wallet adapter: delegates validation/arithmetic/record checks to `shared/economyLedger`, rejects unloaded sessions, publishes the `Coins` Player attribute, and persists per UserId in `PlayerCoins` (production) / `PlayerCoins_Studio` (Studio) via `UpdateAsync` with retries, leave save, and `BindToClose` flush. |
| `src/shared/constants.ts` | Central registry for tag and attribute names; currently the round-phase attributes, the `Coins` Player attribute, and the trampoline `CollectionService` tag. |
| `src/shared/admin.ts` | Shared placeholder admin whitelist, remote names, and fly/walk speed defaults and bounds. |
| `src/shared/economy.ts` | `ROBUX_SHORTCUT_CONVERSION_CAP` placeholder, `getReplicatedCoinBalance` read helper, and compatibility re-exports of coin reason types/validators. |
| `src/shared/economyLedger.ts` | Pure coin domain module (no imports, no Roblox service globals): reason validators, amount validation, award/spend arithmetic, stored-record validation, and `selectCoinDataStoreName(isStudio)`. |
| `src/shared/logger.ts` | Shared `logInfo(message)` wrapper around `print`. |
| `src/shared/roundPhase.ts` | Shared `RoundPhase` union, validation helper, and client-readable replicated snapshot helper including parse of paused/remaining state. |
| `tests/economyLedger.test.ts` | Plain Node Jest + ts-jest unit tests for the pure ledger; outside `src/` so it never compiles into `out/`. |
| `jest.config.js`, `tsconfig.test.json`, `tests/setup.cjs`, `tests/roblox-globals.d.ts` | Node test runner config, test-only TypeScript config, `typeIs` Node shim for the roblox-ts type-guard macro, and its ambient declaration. |
| `docs/instructions/economy.md` | Load-bearing pay-to-skip, not pay-to-win rule for coins, Robux, powers, and future shop/cosmetics prompts. |
| `src/types/` | Reserved for ambient `.d.ts` declarations; emits nothing. Empty today. |
| `default.project.json` | Rojo tree: `out/server` → `ServerScriptService.TS`; `out/shared` → `ReplicatedStorage.TS`; `out/client` → `StarterPlayer.StarterPlayerScripts.TS`; `include` and `node_modules/@rbxts` under `ReplicatedStorage.rbxts_include`. |
| `tsconfig.json` | roblox-ts settings: `noLib`, JSX factory trio, `strict`, `rootDir: src`, `outDir: out`, `baseUrl: src`, incremental `out/tsconfig.tsbuildinfo`. |
| `package.json` / `package-lock.json` | Scripts `build`/`watch` calling `node node_modules/roblox-ts/out/CLI/cli.js`; roblox-ts/TypeScript/types/ESLint/Prettier plus installed Flamework, Fusion 3, and big-ui dependencies. |
| `rokit.toml` / `aftman.toml` | Rojo `7.8.1` pin for Rokit (canonical) and Aftman compatibility. |
| `eslint.config.ts`, `.prettierrc`, `.vscode/` | Lint/format settings and recommended extensions/settings. |
| `README.md`, `docs/SETUP.md` | Developer install/run instructions and the full machine setup walkthrough. |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `docs/instructions/` | Persistent AI agent instruction system. |

### 4.2 Target game architecture (Placeholder.)

**`Placeholder.`** — none of these gameplay modules exist in this scaffold yet, and no production paths are assigned. Verify names, ownership, and existence against source when they land.

| Area / path | Ownership / responsibility |
|---|---|
| `Placeholder.` — bowl/liquid mechanics | Bowl carrying, liquid state, spill detection, and consistent client/server bowl/liquid presentation. |
| `Placeholder.` — obstacle/race lifecycle | Obstacle courses, checkpoints/finish, race start/end, and winner determination. |
| `Placeholder.` — power-ups and sabotage | Power-up pickup/use and sabotage abilities, server-authoritative. |
| `Placeholder.` — NPC chases | NPC/rig behaviour definitions and dispatch if NPC chases are implemented. |
| `src/shared/constants.ts` | Every tag and attribute name used by the game; currently the replicated round-phase attributes, `Coins` attribute, and trampoline tag. |
| `src/server/economyService.ts` | Server-owned coin wallet and per-UserId persistence. |
| `src/shared/economy.ts` | Coin reasons, conversion-cap placeholder, and client balance read helper. |
| `docs/instructions/economy.md` | Economy rule future prompts cite. |
| `docs/HANDOFF.md` (this file) | Detailed handoff; consult before changing architecture or load-bearing mechanics. |

Optional full-game docs referenced by the original prompts: `TAGS.md` (tag register; report tag count/list during an explicit audit) and `SHOP-PANEL-BRIEFING.md` / UI style docs (briefings; verify they still match the code). They are **`Placeholder.`** here and must not be invented without source tags/UI.

### 4.3 Generated files and ownership boundaries

Generated — never hand-edit:

- `out/**` — emitted Luau; edit `src/**`.
- `include/RuntimeLib.lua`, `include/Promise.lua` — build-written runtime; never edit/commit. Only a patched `vendor/RuntimeLib.lua` for `jest-roblox` is committed if that harness is enabled.
- `flamework.build` — Flamework decorator manifest; commit build-produced changes, never hand-edit; `git diff --stat flamework.build` should be silent after non-decorator refactors.
- `node_modules/**`, `out/tsconfig.tsbuildinfo`, `*.tsbuildinfo` — never edit/commit.
- `package-lock.json` — managed by npm, not manual edits.
- `ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, `ReplicatedStorage.rbxts_include` — Rojo `$path`-mapped Studio folders mirroring `out/` and `include/`/`node_modules/`. Never create or edit scripts or other instances inside these mapped folders in Studio; sync deletes unknown instances there and builds overwrite generated Luau.

Rojo sync ownership: `$ignoreUnknownInstances` defaults to `false` when `$path` is specified and `true` otherwise (Rojo v7 project format). Nodes without `$path` — `Workspace`, `ServerScriptService`, `StarterPlayerScripts`, and `ReplicatedStorage` themselves — retain Studio-created children across sync, so Studio-built `Workspace` assets (or a Script placed directly in `ServerScriptService`) survive. They remain unmanaged: not in `src/`, not compiled/typechecked by `npm run build`, not in Git, and not present on other checkouts; save/export the place to keep them and keep permanent logic in `src/`.

Ownership boundaries: `src/shared/` is the only code both runtime sides may require; `server/` and `client/` are side-specific. Services/controllers own their domain state and expose narrow, intent-named queries/commands; no unnecessary direct calls; one service per domain (sum of named contributions if two would write one property); modular helpers over ceremonial services. See [`instructions/project-overview.md`](instructions/project-overview.md).

## §5 Open items and flags

- **Gameplay not implemented yet.** Bowl/liquid carrying, obstacle courses, race flow, power-ups, sabotage, and NPC chases are target features from the Don't Spill It! concept; none exist in this checkout. **`Placeholder.`** The round-phase service exists with placeholder durations, and the admin service can pause/resume or select a phase, but no player handling, teleporting, scoring, or win/lose logic consumes it yet.
- **Admin panel configuration is placeholder.** `ADMIN_WHITELIST_USER_IDS` in `src/shared/admin.ts` is empty by design until real numeric UserIds are supplied; outside Studio nobody is an admin until it is populated and rebuilt. Fly/walk speed defaults and bounds, panel dimensions, margins, and timings are also placeholders. Runtime behaviour (fly cleanup, panel placement, pause/resume, and production access denial) still requires Studio and non-Studio verification.
- **Trampoline parts and tuning are placeholder.** No lobby/course model exists in the repo's Rojo tree; the Studio place must tag `BasePart` instances (including nested `MeshPart`s) with the shared `TRAMPOLINE_TAG` value. The fixed launch speed, launch duration, upward force, touch-jitter grace, airborne-arrival grace, launch cooldown, `Humanoid.StateChanged` jump detection, air-arrival detection, and the short-lived Y-only `LinearVelocity` servo still need Studio verification. Lobby freeze does not exist yet; add the freeze-owner query before the impulse when that system lands.
- **Coin wallet persistence is the first DataStore in the project and is unverified in Studio.** `EconomyService` writes `PlayerCoins` per `User_<UserId>` via `UpdateAsync`, saves on leave, and flushes in `BindToClose`, with four-attempt exponential backoff. Studio now uses the separate `PlayerCoins_Studio` store selected by `selectCoinDataStoreName(runService.IsStudio())`; production keeps `PlayerCoins`, and existing Studio test data in `PlayerCoins` is intentionally no longer read in Studio. A Studio play session must enable API access, join, earn/spend, leave, rejoin, and confirm the same balance; a green build does not prove the round-trip. There is no session-locking library (ProfileStore is not installed), so concurrent/teleporting servers can lose or overwrite writes until a later session-lock prompt; no periodic autosave exists either (saves happen on leave and shutdown, so a server crash can lose recent changes). Pure ledger tests in `tests/economyLedger.test.ts` cover arithmetic/validation only, not adapter or DataStore behavior.
- **Store & Inventory UI is a visual shell over placeholder data.** `src/client/shop/*` renders the Chunky Arcade Store and Inventory on `SheetGui`, with all catalog, odds, prices, balance, owned powers/buffs, and fusion rules supplied by `src/shared/shopConfig.ts`; purchases and fusion only write status copy. The ten power/buff names are invented placeholders because real rewards are not designed yet. There is no `EconomyService`, inventory service, `MarketplaceService`, product id, or grant path behind any control. The Store opens closed and the rail is hidden while the player is on the active course (`IN_KITCHEN_ATTRIBUTE` true, covering countdown/round/result occupancy before returning to lobby), reappearing once the server returns them to the lobby; camera availability hiding, movement/controls locking, and click sounds are not wired, and Studio layout/responsive scaling/input remain unverified. Power and coin icons are procedural placeholder tokens in `src/shared/ui/swatches.ts`; rail glyphs are placeholder letters/symbols. Elevation is a native `UIShadow` modifier child attached by the one shared `applyElevation` helper in `src/shared/ui/shadow.ts` (panel sheets use the soft overlay level; controls and rail cards use hard offsets); never create sibling shadow frames.
- **Economy earn hook, shop backend, and Robux are deferred.** No win/lose detection exists, so no `award` call is attached to `RoundService`/`PostGame`; `award` is the hook for that service. No admin coin action, shop backend/purchase flow, powers, Developer Products, Game Passes, or MarketplaceService calls exist. `ROBUX_SHORTCUT_CONVERSION_CAP` in `src/shared/economy.ts` is a disabled placeholder (`0`) and is not read by any service; future monetisation must follow [`instructions/economy.md`](instructions/economy.md).
- **Target-stack packages installed; feature code not started.** Flamework, Fusion 3, and big-ui are installed and wired in `package.json`, `tsconfig.json`, `default.project.json`, and `flamework.build`. Plain Node Jest + ts-jest is installed for pure-module tests (`npm test`); `jest-roblox`/Studio-driving tests remain absent. Follow [`instructions/roblox-ts-guide.md`](instructions/roblox-ts-guide.md) and `docs/SETUP.md` §6; do not introduce alternatives.
- **Docs referenced by legacy prompts absent here.** `TAGS.md`, `SHOP-PANEL-BRIEFING.md`, and a pre-existing detailed `docs/HANDOFF.md` were not present before this instruction setup; this file is the current handoff and marks prompt-supplied production paths `Placeholder.`. Do not claim they were verified against code that does not exist.
- **No known application bugs or runtime claims.** Build and smoke run were previously observed green, but the current checkout has no game mechanics to verify in Studio.
- **Studio/Jest safety.** `npm test` is plain Node Jest for pure modules and may be run. No automated Studio-driving harness (`jest-roblox`) exists here yet; never execute one without explicit permission.

## §6 Doc currency

- **Date verified:** 2026-12-20
- **Commit:** `82cde77` (`Docs: add developer setup README`) — all source/config/generated files match this commit; the agent-instruction documentation files were added afterward as documentation-only working-tree changes.
- **Build command of record:** `npm run build` (roblox-ts CLI). Documentation-only changes require no build validation unless docs tests exist; for code changes, build must exit `0` before reporting.
- **Next review:** update this section's date and commit whenever the handoff is re-verified, and when architecture, load-bearing mechanics, or the stack changes.
