# Don't Spill It!

**Don't Spill It!** is a chaotic multiplayer obstacle-course racing game built with **roblox-ts** (TypeScript compiled to Luau) and synced into Roblox Studio with **Rojo** in the `roblox-test` repository. This README is the human-facing entry point; detailed setup and technical references are linked below.

## Game overview

Don't Spill It! is a chaotic multiplayer obstacle-course racing game. Players race to the finish line while carrying bowls of liquid. They must navigate obstacles, avoid spilling their contents, and compete against other players using power-ups and sabotage abilities.

The repository is currently an **early scaffold with the first round and developer-tooling slices in place**. The build pipeline, Rojo mapping, entry-point logging, placeholder round-phase cycle/display, and a gated developer admin panel exist; core gameplay systems are planned but not implemented yet.

## Current project status

| Area | Status | Notes |
|---|---|---|
| Project scaffold and build | Implemented | `roblox-ts` compiles `src/` to `out/`; `npm run build` emits Luau and runtime helpers; Rojo maps the output into Studio. |
| Server and client entry points | Implemented | `src/server/main.server.ts` logs `server up` and starts the round, admin, trampoline, economy, and lobby attraction services plus the map lifecycle bridge; `src/client/main.client.ts` logs `client up`, starts the admin panel, and starts the Chunky Arcade Store & Inventory UI; both use `src/shared/logger.ts`. |
| Tooling and formatting | Implemented | TypeScript, npm lockfile, ESLint flat config, Prettier, VS Code settings, and Rojo 7.8.1 pinned through Rokit/Aftman. |
| Flamework dependency injection | Installed and wired | Packages, transformer, typings, Rojo mount, and `flamework.build` are configured; no decorated services or controllers yet. |
| Fusion 3 and big-ui | Installed | Required UI libraries are available through the `@rbxts` Rojo mount; the current admin panel uses plain Roblox `ScreenGui` instances. |
| Bowl carrying and liquid spill mechanics | Planned | Core gameplay mechanic: carry bowls of liquid through obstacles without spilling. Not implemented yet. |
| Obstacle courses | Planned | Obstacles and course traversal are not implemented yet. |
| Round phase state machine | Implemented | TournamentManager owns intermission, map voting, countdown, gameplay and results. |
| Developer admin service and panel | Implemented | Studio/whitelist-gated fly, speed, power tests and phase controls in the collapsible panel. |
| Tagged trampoline parts | Implemented (placeholder launch speed) | Server `TrampolineService` finds `BasePart`s tagged `Trampoline` anywhere under Workspace and applies one fixed vertical super-jump via a short-lived Y-only `LinearVelocity` constraint when a player jumps while touching one or arrives from the air; touch-grace and a short launch cooldown prevent jitter misses and double launches while keeping rapid/held jumping responsive. No visual feedback or freeze deferral yet. |
| Coin wallet and economy rules | Implemented (placeholder reasons/cap; DataStore round-trip unverified) | `EconomyService` owns every player's coin balance with `award`/`spend`/`getBalance` backed by the pure `economyLedger` module, replicates `Coins` as a Player attribute, and persists per UserId via `UpdateAsync`/`BindToClose` (`PlayerCoins` in production, `PlayerCoins_Studio` in Studio); `docs/instructions/economy.md` records pay-to-skip, not pay-to-win. No earn hook, Robux products, or admin coin action yet. |
| Store and Inventory UI | Implemented as visual shell (placeholder data/actions) | Plain-Roblox Chunky Arcade UI on `SheetGui` (DisplayOrder 37, CoreUISafeInsets): left STORE/INVENTORY rail, 880 px Store sheet with chest odds, marquee prize shelves, expanded catalog view, and 880×494 Inventory sheet with Powers/Fusion tabs. Depth is native `UIShadow` children attached by `src/shared/ui/shadow.ts`; elevation is a `UIShadow` child via the shared helper, never a sibling shadow frame. Static placeholder balance, catalog, prices, invented power/buff names, and ownership in `src/shared/shopConfig.ts`; purchase/fusion clicks only set status text. No EconomyService, robux, backend, or Studio runtime verification yet. |
| Race flow and finish line | Planned | Race start, checkpoints/finish line, and winner determination are not implemented yet. |
| Power-ups and sabotage | Implemented | Six server-dispatched race powers; see [Power grants and Studio testing](#power-grants-and-studio-testing). No player-facing Use button yet. |
| NPC chases | Planned | NPC opponents/chases are not implemented yet. |
| Automated tests | Implemented (plain Node Jest only) | `npm test` runs Jest + ts-jest unit tests for the pure coin ledger under `tests/`; no Studio-driving `jest-roblox` harness exists yet. |

## Power grants and Studio testing

During an active race, each eligible racer draws uniformly from the six [gameplay ids](src/shared/dontSpillIt/powers.ts), independently of shop rarity. The [shop preview](src/shared/shopConfig.ts) still has its ten mock prizes; aligning it is a separate task. `HeldPower` and `PowerReadyAt` remain the only power attributes. `ready` means the *next* grant is banked, not permission to use the current slot. No purchase, permanent unlock, or buff replication is involved.

| Power | Server effect |
|---|---|
| Shield | Blocks scripted stuns, impacts, forced knockback and soup loss, including hazards and falls. Safe checkpoint recovery still moves a fallen racer. |
| Super Speed / Super Jump | Add to walk speed or to the Humanoid's selected jump metric. Expiry removes only the bonus, preserving base changes such as Steady. While Super Speed is active and the server's moving flag is true, every client draws the Studio `superSpeed` trail on that player. While Super Jump is active, each jump broadcasts one `JumpWind` fact and every client plays the Studio `jumpWind` template as a stationary ground puff at the takeoff floor. |
| Reversal | Swap positions and checkpoint progress with the nearest strictly higher checkpoint **count**, skipping shields and breaking ties by UserId. Facing stays with each racer; both velocities are cleared. Progress travels with the body so position and count agree after a swap; recovery point and qualification do not transfer. Every client draws a `reversalPortal` at both pre-swap root positions; each portal scales down over ~1.5 seconds and is removed. |
| Bomb | Fling the nearest other eligible racer outward and up through the physics impact path. If that racer is shielded the use fails; it does not hit someone farther away. |
| Smite | Briefly ragdoll all other eligible, unshielded racers; clients play the Studio `smite` template once as a stationary world strike on the ground under every eligible candidate (shielded candidates see the strike but are not ragdolled) and play the Studio `smiteThunder` sound at that ground anchor using each viewer's persisted 0–1 `smiteThunder` volume multiplier (default 0.5). No unshielded target means no consume. |

The [server registry](src/server/dontSpillIt/powerRegistry.ts) combines shared `id`, `kind`, display name and passive `durationSeconds` with `activate(ctx)` and optional `deactivate(ctx)`. Context captures player, character, Humanoid, server clock and server-owned targeting policy. An activation returns `{ ok: true }` or `{ ok: false, reason }`; only success spends the slot or restarts the grant clock. Different passive ids may coexist; duplicates fail instead of stacking. Heartbeat expiry, death, character removal, leaving and round transitions all release the captured body. Damage owners call the server-only [IsImmune](src/server/dontSpillIt/powerModifiers.ts) query.

**Placeholder.** Passives last 10 seconds, movement bonuses are +10, Bomb uses 42 outward / 24 upward with severity 1, and Smite uses a 1.2-second ragdoll plus a client-side template burst whose `Debris` deadline is a placeholder burst window plus the template's longest emitter `Lifetime`. [ObstacleController.GetProgress](src/server/dontSpillIt/obstacleController.ts) counts distinct checkpoint names in this map session. A branch detour or dead end can rank ahead of someone physically closer to the finish: this is for Reversal only, not scoring.

**Slap hit VFX.** After the existing server immunity, eligibility, and hit-query checks, `CombatManager` broadcasts the single `CombatAction` `SlapHit` fact with `(hitPosition, victimUserId, attackerUserId)`, keeping the hit position first for the legacy local splash/audio cue. Every client's [slapHitVfxController](src/client/dontSpillIt/slapHitVfxController.ts) clones the Studio-authored `slapHit` template found by name anywhere under `ReplicatedStorage`, anchors its carrier in `Workspace`, and follows the victim's root **position only** with world-fixed orientation so a fling or ragdoll cannot rotate the effect. Clone particles are locked to the moving carrier, the authored `EmitCount` attributes drive the one-shot burst, cleanup follows the template's longest particle lifetime, and a missing template warns once without inventing a fallback. No `Color3`, `Texture`, `Size`, or `Lifetime` property is written by code.

**Studio smoke test (two clients):**

1. Start a local server with two players. Open **ADMIN** on the first client, scroll to **Powers**, and click the selector to cycle. No phase change is needed. With fly off, click **Test knockback** once as an unshielded control.
2. Select **Shield → Use selected**. Click **Test knockback** immediately: no fling; server Output reports `Shield blocked knockback`. Click **Clear buffs** (or wait 10 seconds) and repeat: the fling returns. In a live race also compare the soup meter; the lobby has no soup to lose.
3. Stand near the second client, select **Bomb → Use selected**. Only the second character should be flung. Apply Shield on the second client and repeat: server Output logs `use_rejected`, Bomb stays in the first slot, and no one is flung. Clear the shield and retry **Use selected**.
4. For Reversal, enter a race with both players. With equal counts a use must fail and keep the slot; after the other racer touches a new checkpoint, retry. Verify that the positions swapped **and** the counts swapped with them: the reverser now outranks the victim, and the victim's next Reversal targets the reverser instead of reporting no one ahead. A second swap restores the original arrangement. Then start another round and check that the old lead is gone. Collapse/reopen the drawer and retest the original fly and speed controls.

In the admin panel, scroll below Powers to **Phase**. The readout tracks the server. Tap the selector to cycle choices and press **Set** to jump and resume. Intermission returns racers to the lobby. Map voting opens a fresh vote. Countdown loads a random available map and runs the countdown. **Playing** skips the vote and timed countdown, chooses a random available map and runs normal deployment for eligible players. Results ends a live round with normal scoring. Outside a live round it shows an empty preview without awarding points or advancing the tournament. Selecting Results again only restarts its display timer.

**Pause** holds the tournament timer for everyone, including the fraction of the current second. **Resume** continues it. Movement, hazards, voting, power timers and finish detection remain live. The existing `AdminPowerAction` event carries the gated `setPhase`, `pausePhase` and `resumePhase` actions.

For power tests, `AdminPowerAction` accepts only the server-authenticated admin as the subject. **Use selected** grants and consumes the selected power in one request; there is no separate Grant step. The test hooks bypass grant eligibility, round and rate gates, not Shield or the need for a live body. Lobby knockback uses an assembly impulse and lobby Smite temporarily enables the existing ragdoll controller; neither enrolls a player in a race. The ordinary `UsePower` remote cannot select this test path.

## AFK detection and enrollment

Active players are opted into the tournament by default. The server-side `ActivityTracker` records character movement beyond a small threshold and accepted gameplay, menu, vote, cosmetic and admin remotes; it marks a player AFK after five minutes without activity (`AFK_TIMEOUT`, **Placeholder.**). The existing SET AFK / JOIN TOURNAMENT client button is the manual override: manual AFK is sticky across activity and is cleared only by explicitly choosing JOIN TOURNAMENT, while automatically detected AFK clears as soon as the player moves or acts again. Respawns carry the activity timestamp forward and never count as activity. State is session-only and replicated through the Player `Afk` attribute; AFK players are excluded from auto-enrollment (and Round 1 deployment) without being kicked or spectated.

## Technology stack

- **roblox-ts** — TypeScript-to-Luau compiler
- **TypeScript and npm** — source language and dependency/script runner
- **Rojo 7.8.1** — Roblox project tree and Studio sync, installed through Rokit
- **ESLint and Prettier** — lint and format tooling
- **Flamework** — dependency injection and services/controllers
- **Fusion 3** — reactive UI
- **big-ui** — UI components
- **Jest + ts-jest** — Node unit-test runner for pure modules (`npm test`); `jest-roblox` is not installed yet

## Getting started

### Prerequisites

- Git
- Node.js 20 LTS or newer
- Roblox Studio, installed and signed in (Windows or macOS; Roblox Studio has no official native Linux support)
- Rokit, which installs the repository's pinned Rojo version
- Optional: VS Code with the extensions listed in [SETUP.md](./docs/SETUP.md)

Platform-specific installation commands, version checks, and troubleshooting are in [SETUP.md](./docs/SETUP.md).

### Minimal workflow

1. Install Git, Node.js 20+, Roblox Studio, and Rokit.
2. Clone the repository and install the pinned tools from its root:

```powershell
git clone https://github.com/DMorrisonASC/roblox-test.git
cd roblox-test
rokit install
npm ci
npm run build
rojo plugin install
```

`rojo plugin install` only needs to be run once per machine. See [SETUP.md](./docs/SETUP.md) for first-time Rokit installation, platform-specific commands, and the recommended VS Code extensions.

3. Start the two development processes in separate terminals:

```powershell
# Terminal 1 — recompile on save
npm run watch
```

```powershell
# Terminal 2 — serve the compiled tree to Studio
rojo serve
```

4. In Roblox Studio, open the place, open the **Rojo** plugin, click **Connect** (`127.0.0.1:34872`), and press **Play**. Studio's Output should print:

```text
server up
client up
```

Do not run `npm run watch` and `npm run build` against the same `out/` at the same time. See [SETUP.md](./docs/SETUP.md) for troubleshooting and verification details.

## Repository structure

```text
.
├── src/
│   ├── client/main.client.ts    # Client entry (StarterPlayerScripts.TS)
│   ├── client/adminPanel.ts     # Collapsible middle-right admin panel
│   ├── client/shop/             # Chunky Arcade Store & Inventory panels and rail controller
│   ├── server/main.server.ts    # Server entry (ServerScriptService.TS)
│   ├── server/roundService.ts   # Server-owned phase cycle, timer, and replication
│   ├── server/adminService.ts   # Server-side admin gate, actions, and remotes
│   ├── server/trampolineService.ts # Tagged trampoline jump/air-arrival launch
│   ├── server/economyService.ts # Server-owned coin wallet and DataStore persistence
│   ├── shared/constants.ts      # Attribute/tag name registry
│   ├── shared/admin.ts          # Admin whitelist, remote names, and speed placeholders
│   ├── shared/economy.ts        # Conversion-cap placeholder and client coin read path
│   ├── shared/economyLedger.ts  # Pure coin validation, arithmetic, record checks, store selector
│   ├── shared/logger.ts         # Shared logger
│   ├── shared/roundPhase.ts     # Shared phase type and client read path
│   ├── shared/shopConfig.ts     # Placeholder shop/inventory catalog, odds, prices, ownership
│   └── shared/ui/               # Chunky Arcade primitives, theme, scaling, UIShadow elevation, tabs, and swatches
├── tests/                       # Plain Node Jest tests; outside roblox-ts rootDir/include
├── jest.config.js               # Node Jest configuration
├── tsconfig.test.json           # Test-only TypeScript configuration (Node/Jest)
├── default.project.json         # Rojo DataModel tree and output mounts
├── package.json                 # npm scripts and dev dependencies
├── package-lock.json            # Locked Node dependency versions
├── tsconfig.json                # roblox-ts / TypeScript configuration
├── rokit.toml / aftman.toml     # Rojo 7.8.1 pin (Rokit + Aftman compatibility)
├── eslint.config.ts / .prettierrc
├── .vscode/                     # Recommended extensions and editor settings
├── docs/
│   ├── SETUP.md                 # Full environment setup and troubleshooting
│   ├── HANDOFF.md               # Architecture, implementation details, open items
│   └── instructions/            # Detailed technical guidance for agents/developers
├── AGENTS.md                    # Canonical AI agent instructions
├── CLAUDE.md                    # Claude Code instruction adapter
├── GEMINI.md                    # Gemini CLI instruction adapter
└── .github/copilot-instructions.md
```

`out/` (generated Luau), `include/` (generated runtime helpers), `node_modules/`, and `*.tsbuildinfo` appear after installing/building and are ignored by Git. `flamework.build` is generated by Flamework, committed, and never hand-edited. Ambient `.d.ts` declarations belong in `src/types/` when that code is added.

## Development workflow

- **GitHub is the source of truth.** Pull changes locally and commit/push work here.
- **Edit TypeScript in `src/`.** `npm run watch` recompiles it to `out/` as you save; `npm run build` performs a one-off compile.
- **Run pure-logic tests in Node.** `npm test` runs Jest + ts-jest over `tests/` without Studio; test files live outside `src/` and never compile into `out/`. Studio-driving `jest-roblox` tests still require explicit authorization when added.
- **Rojo syncs `out/` into Roblox Studio.** Start `rojo serve`, connect the Studio plugin, and use Studio for playtesting and inspection.
- **Do not hand-edit generated files** (`out/`, `include/`, `node_modules/`, or build-info files), and do not run watch and build concurrently against the same `out/`.
- **Do not create or edit scripts inside the Rojo `$path`-mapped Studio folders** (`ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, `ReplicatedStorage.rbxts_include`); sync deletes unknown instances there and builds overwrite generated Luau. Author code in `src/`. Studio-created assets in `Workspace` (and scripts placed directly in services) survive re-sync, but they are not in `src/`, the build, or Git — save/export the place to preserve them.
- **Check before reporting changes.** `npm run build` must pass; runtime/Studio behaviour is confirmed only by actually observing it in Studio or its logs.

## Documentation

| File | Purpose |
|---|---|
| [docs/SETUP.md](./docs/SETUP.md) | Full installation, configuration, build, run, verification, and troubleshooting guide for Windows, macOS, and Linux. |
| [docs/HANDOFF.md](./docs/HANDOFF.md) | Current architecture, implementation details, load-bearing mechanics, and outstanding work. |
| [AGENTS.md](./AGENTS.md) | Canonical always-on instructions for AI coding agents. |
| [CLAUDE.md](./CLAUDE.md) | Claude Code entry point that imports the canonical agent instructions. |
| [GEMINI.md](./GEMINI.md) | Gemini CLI entry point that imports the canonical agent instructions. |
| [.github/copilot-instructions.md](./.github/copilot-instructions.md) | Repository-wide VS Code/GitHub Copilot instructions. |
| [docs/instructions/project-overview.md](./docs/instructions/project-overview.md) | Game domain, architecture, load-bearing mechanics, and source map. |
| [docs/instructions/coding-standards.md](./docs/instructions/coding-standards.md) | Coding standards, comment style, ownership principles, and reporting. |
| [docs/instructions/roblox-ts-guide.md](./docs/instructions/roblox-ts-guide.md) | roblox-ts, Flamework, Fusion 3, big-ui, Roblox UI, Jest, and generated-file rules. |
| [docs/instructions/roblox-ui-guide.md](./docs/instructions/roblox-ui-guide.md) | Roblox UI layout and structure preferences: flex-like flow, sizing authorities, grids, scrolling, uniform composition scaling, fixed-pixel exceptions, and cross-platform UI rules. |
| [docs/instructions/troubleshooting.md](./docs/instructions/troubleshooting.md) | Ordered troubleshooting checklist for AI agents and developers: roblox-ts watch, Rojo CLI/serve/plugin version and connection, Studio sync, and IDE TypeScript version errors. |
| [docs/instructions/economy.md](./docs/instructions/economy.md) | Load-bearing economy rule: pay-to-skip, not pay-to-win; coins, powers, Robux boundaries, and conversion-cap placeholder. |
| [docs/instructions/workflows.md](./docs/instructions/workflows.md) | On-demand documentation audit/bootstrap and prompt-writing workflows; not run automatically. |

AI coding agents should start with [AGENTS.md](./AGENTS.md) and the relevant technical references above; this README is not a mandatory agent instruction file.
