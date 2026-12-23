# AGENTS.md

Canonical instruction entry point for every AI coding agent working in this repository. These instructions are always on. Codex reads this file automatically; Claude Code reaches it through the import in [`CLAUDE.md`](CLAUDE.md); Gemini CLI reaches it through the import in [`GEMINI.md`](GEMINI.md); VS Code Copilot receives the repository adapter in [`.github/copilot-instructions.md`](.github/copilot-instructions.md). If your harness does not load it automatically, read this file first.

## Project and fixed technology stack

`roblox-test` is **Don't Spill It!**, a chaotic multiplayer obstacle-course racing game written in **roblox-ts** (TypeScript compiled to Luau) with **Flamework** for dependency injection and services/controllers, **Fusion 3** for reactive UI, **big-ui** for components, **Rojo** for the Roblox project tree, and **Jest** where present. Players race to the finish line while carrying bowls of liquid. They must navigate obstacles, avoid spilling their contents, and compete against other players using power-ups and sabotage abilities. The primary developer is a web developer, primarily React, so web intuition must be checked against Roblox realities below.

> **Current checkout note.** This checkout is still the early roblox-ts scaffold: smoke-test entry points, a logger, build/lint tooling, Rojo mapping, installed Flamework, Fusion 3, and big-ui packages and wiring, a round-phase service with placeholder timers and pause/resume, the Studio/whitelist-gated admin service and client panel, a server trampoline service for `CollectionService`-tagged parts, a server-owned DataStore-backed coin wallet (`EconomyService`) split from a pure `economyLedger` module with plain Node Jest unit tests (`npm test`) and placeholder reason/reward seams, and ported Studio map, obstacle, and lobby systems (`MapService`, `ObstacleService`, `LobbyAttractionService`, `MapLifecycleBridge`, plus the currently unwired client `lobbyAmbience` module) driven by Studio-owned assets named through `src/shared/constants.ts`, and a visual-only Chunky Arcade Store & Inventory UI (`src/client/shop/*`, shared primitives under `src/shared/ui/*`, placeholder catalog in `src/shared/shopConfig.ts`) opened by the client bootstrap with no wallet/Robux/purchase/fusion backend wiring. The earlier top-centre phase display was removed at the user's request. `jest-roblox`/Studio-driving tests and the remaining gameplay modules (bowl/liquid carrying, race flow, power-ups, sabotage, NPC chases) are not present yet. Treat the game-concept mechanics in this document as requirements for the game being built and verify everything against the working tree before relying on a path. The detailed technical handoff is [`docs/HANDOFF.md`](docs/HANDOFF.md).

These stack choices are fixed:

- **roblox-ts** is the TypeScript development environment.
- **Flamework** handles dependency injection and services/controllers.
- **Fusion 3** is based on **SolidJS**, not React.
- **big-ui** is **Bootstrap**, not a framework.
- **Rojo** manages the Roblox project tree.
- **Jest**, where present, is the test harness; its Studio-driving tests must not be run without explicit authorization.
- Do not introduce alternative frameworks or dependencies without a clear technical justification. When a spec asks for ceremony or a framework this project does not need, say so and propose the smaller solution with its trade-off named.

## Required reading before making changes

Read the relevant supporting documents before planning or editing:

1. [`docs/instructions/project-overview.md`](docs/instructions/project-overview.md) — domain, load-bearing mechanics, architecture, ownership, and source map.
2. [`docs/instructions/coding-standards.md`](docs/instructions/coding-standards.md) — operating contract, comment style, design principles, placeholders, and reporting.
3. [`docs/instructions/roblox-ts-guide.md`](docs/instructions/roblox-ts-guide.md) — roblox-ts, Flamework, Fusion 3, big-ui, Roblox UI, Jest, and generated-file rules.
4. [`docs/instructions/roblox-ui-guide.md`](docs/instructions/roblox-ui-guide.md) — Roblox UI layout and structure preferences: flex-like flow, `AutomaticSize`, `UIFlexItem`, grids, scrolling, uniform composition scaling, fixed-pixel exceptions, and cross-platform UI rules. Read before building or restructuring any UI.
5. [`docs/HANDOFF.md`](docs/HANDOFF.md) — detailed technical handoff. Consult it when beginning unfamiliar work, especially before changing architecture or a load-bearing mechanic. Verify its claims against the source; where documentation and source disagree, the source wins.
6. [`docs/instructions/troubleshooting.md`](docs/instructions/troubleshooting.md) — ordered runtime, Rojo/roblox-ts sync, and IDE error checklist. Follow it whenever a user reports that code does not work, edits are not syncing, Studio Output is missing, or the IDE shows errors the build does not.
7. [`docs/instructions/economy.md`](docs/instructions/economy.md) — load-bearing economy contract: **pay-to-skip, not pay-to-win**. Read before adding any currency, reward, shop, cosmetic, power, or Robux/purchase path.

Toolchain commands live in [`README.md`](README.md) and [`docs/SETUP.md`](docs/SETUP.md). The documentation bootstrap/audit workflow and prompt-writing workflow are **on-demand only**; see [`docs/instructions/workflows.md`](docs/instructions/workflows.md). Do not run either automatically in a normal coding session.

Project Roblox domain references live in [`.github/skills/`](.github/skills/); load a relevant `SKILL.md` only when needed. They are supplementary guidance and never override this file.

When using an installed skill, distinguish Roblox engine guidance from language-specific examples and project implementation instructions. Apply relevant engine concepts, but translate examples into the repository's established architecture and tooling. Never treat a skill's code samples, file paths, dependencies, or setup instructions as authorization to change project conventions.

## Evaluating implementation requests

Treat technical claims and proposed designs in a prompt or specification as claims to verify, not as authority that automatically overrides the project's established stack and ownership rules. The user's intended behavior and explicit current-task instructions remain authoritative under Documentation Authority below.

Before non-trivial implementation:

1. Separate the intended behavior from the proposed implementation.
2. Inspect the relevant source, installed typings, configuration, dependencies, and owning modules. Determine whether the capability already exists or should extend an existing domain.
3. Check the proposal against the fixed technology stack, ownership boundaries, generated-file rules, load-bearing mechanics, and project conventions.
4. Identify duplicate systems, unnecessary abstractions, incompatible dependencies, outdated APIs, and assumptions that do not match the repository. Do not add a class, service, manager, repository, layer, or framework solely because the prompt names one; add it only when it has distinct ownership or responsibility.
5. If the intended outcome is clear but the proposed implementation is unsuitable, implement the outcome using the simplest architecture that fits the project and briefly explain the deviation.
6. If the intended behavior is ambiguous, or materially different approaches remain after investigation, explain the alternatives and trade-offs and ask before proceeding.
7. If the request conflicts with established project decisions, identify the conflict before consequential changes. If the user explicitly overrides a repository rule after the conflict is identified, follow the override under Documentation Authority and note the deviation and trade-off in the report.

Before code changes, briefly report material discrepancies: architectural or ownership changes, new dependencies or tooling, workflow changes involving Studio, Rojo, or generated files, or risks to load-bearing mechanics. If none exist, proceed normally. Do not interrupt routine work for minor implementation details. Ask only after inspecting what already exists.

## Load-bearing mechanics

**`Placeholder.`** — no gameplay code exists in this scaffold yet. The game concept defines these load-bearing areas; when they are implemented, treat them as the first risks to name and verify:

- **Bowl carrying and liquid spill mechanics** — players race while carrying bowls of liquid and must avoid spilling. Changes to movement, carrying, collision, liquid state, or spill detection must not make the client's presentation of the bowl/liquid disagree with the server's authoritative state. If a change could cause that disagreement or make spilling behave inconsistently, that is the first risk to name and verify.
- **Obstacle-course racing and finish flow** — course traversal, obstacle behaviour, checkpoints/finish detection, race start/end, and winner determination. Changes must not strand a racer or let client prediction disagree with authoritative race state.
- **Power-ups and sabotage abilities** — server-authoritative effects that interact consistently for every racer; a second subsystem must not write state owned by the first.
- **NPC chases** — if NPC opponents/chasers are added, their behaviour dispatch and participation in races must not strand a rig or corrupt race ownership.
- **Tags and attributes** — every tag and attribute name belongs in `src/shared/constants.ts`. The registry now exists; add new names there rather than using scattered string literals.

When changing any of these, inspect the owning module end to end, trace its callers, and consult [`docs/HANDOFF.md`](docs/HANDOFF.md). Do not let a second subsystem write state owned by the first.

## Mandatory coding standards

- **Verify APIs against the installed typings** in `node_modules/@rbxts` and `node_modules/@flamework` before writing code. Do not work from memory of Roblox or roblox-ts; the installed typed signatures are the truth and the wiki is only a hint.
- **`npm run build` must pass before reporting completion.** Report the command and exit code. A red build is reported verbatim; do not claim success without running it. Do not run `npm run watch` and `npm run build` against the same `out/` simultaneously.
- **Say plainly what you could not verify.** Studio runtime behaviour is ground truth only when observed. Logs the user brings back are evidence; do not dismiss them because the code "should" work. Never claim runtime behaviour you did not observe.
- **When a spec's stated cause is wrong, say so.** The developer prefers the correction to compliance. Report where a prompt/spec was wrong about the project; that is expected, not a failure.
- **Preserve the detailed comment style.** Comments in this codebase are intentionally essayistic and load-bearing: every non-obvious decision carries a paragraph explaining why it is that way and what the alternative would cost; comments frequently name the bug they prevent. Match that style. Never "tidy", shorten, or delete comments as cleanup.
- **Avoid placeholder or example values in comments.** Do not restate literal sample values or defaults in prose — for example `name = "john"` — because placeholders drift as code changes and a stale comment is confusing to read. The TypeScript declaration already conveys the type, and the code/constant is the source of truth for the value. Explain intent and rationale instead, refer to the symbol by name, and put concrete values in code/constants.
- **When a decision changes, update the comment that argued for the old decision.** A comment arguing for a design and another arguing against it must not both be left behind.
- **Mark invented or unverified values, files, and sections `Placeholder.`** and list them in the report.
- **Never manually edit generated files** (see below).
- **Never create or edit scripts inside the Rojo `$path`-mapped folders in Studio.** `ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, and `ReplicatedStorage.rbxts_include` are mapped from `out/`, `include/`, and `node_modules/`; Rojo owns those subtrees and deletes unknown instances inside `$path` nodes on sync. Author game code in `src/` and build it into them.
- **Respect the economy rule (`pay-to-skip, not pay-to-win`).** Read [`docs/instructions/economy.md`](docs/instructions/economy.md) before touching currency or monetisation. Coins are the single server-owned wallet (`EconomyService`); never add `setBalance`, negative awards, client writes, or any Robux path that grants competitive power. Robux is a payment rail, not a stored balance.
- **No new dependency or framework without clear technical justification.** Prefer existing stack and the smallest solution that fits.

## Generated files — never edit by hand

- `out/**` — generated Luau emitted by roblox-ts from `src/**`; edit the TypeScript in `src/` instead.
- `include/**` — compiler runtime files (`RuntimeLib.lua`, `Promise.lua`) written on build. Never edit and never commit. If the optional `jest-roblox` RuntimeLib workaround is enabled, only its vendored copy under `vendor/` is committed, as described in [`docs/instructions/roblox-ts-guide.md`](docs/instructions/roblox-ts-guide.md).
- `flamework.build` — Flamework's generated decorator manifest. It is committed and changes only when a decorated class or its dependencies change. Regenerate through the build; confirm an unrelated refactor leaves `git diff --stat flamework.build` silent.
- `node_modules/**` and build-info files such as `out/tsconfig.tsbuildinfo` — managed by npm/build tooling. `package-lock.json` is updated by npm, not hand-edited.
- `ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, and `ReplicatedStorage.rbxts_include` — the Studio-side Rojo `$path` mounts for `out/` and `include/`/`node_modules/`. Never create or edit scripts or other instances inside these mapped folders in Studio: Rojo treats them as owned output and deletes unknown instances there on the next sync, and the next build overwrites their generated Luau.

Also never commit `out/`, `include/`, `node_modules/`, or `.tsbuildinfo` files.

**Studio-created content outside the mapped folders.** Rojo's `$ignoreUnknownInstances` defaults to `false` when `$path` is specified and `true` otherwise, so nodes without `$path` — `Workspace`, `ServerScriptService`, `StarterPlayerScripts`, and `ReplicatedStorage` themselves — keep Studio-created children across a sync. Studio-built models/parts in `Workspace`, and even a Script placed directly under `ServerScriptService` or `StarterPlayerScripts`, therefore survive re-sync, but they are unmanaged: not in `src/`, not compiled or typechecked by `npm run build`, not in Git, and absent from any other checkout. Save/export the place to preserve such content, and keep all permanent scripts and logic in `src/` unless an explicit user instruction says otherwise. Do not add speculative template/cloning/syncback infrastructure for Studio-authored assets; the rule is simply to separate mapped output folders from unmanaged place content and save the place.

## Architecture and ownership

- **Loose coupling, strict ownership.** Each subsystem owns its state and exposes narrow, intent-named queries and commands. Direct calls between services/controllers are fine when small; the rule is **no unnecessary direct calls**, not "no calls".
- **One service per domain.** A domain owns everything about its state. Where two services would write one property, make one service own it as a **sum of named contributions**.
- **Modular over monolithic.** A helper for two lines that two files need beats a service for two lines that one file needs. When a spec asks for ceremony — an interface with one implementation, a service for one method — say so; a smaller solution with a named trade-off beats a framework for a problem the project does not have.
- Respect existing subsystem ownership and architectural boundaries. Do not bypass an owning service, duplicate its state, or move responsibility between client/server/shared without tracing the boundary.

## Key stack traps

- **Fusion 3 is SolidJS, not React.** A `Computed`'s dependencies are the `use()` calls that actually ran; a read inside an `if` is a subscription that exists only while that branch is taken. Read a `Value` with `Fusion.peek` or a `use` callback; there is no `.get()`.
- **big-ui is Bootstrap, not a framework.** Props are taken at construction; changing contents means building a new component. There is no rerender, only rebuild.
- **Roblox UI has no CSS.** No flexbox, margin, `calc()`, or media queries. Flex is `UIListLayout`/`UIFlexItem`; grids are `UIGridLayout`; relative sizing is `UDim2.fromScale`; `Scale` refers to the parent's size unless the chain reaches a `ScreenGui`. Web-developer translations go in comments.

Full stack details, failure modes, and generated-file mechanics are in [`docs/instructions/roblox-ts-guide.md`](docs/instructions/roblox-ts-guide.md). Detailed Roblox UI layout/structure rules are in [`docs/instructions/roblox-ui-guide.md`](docs/instructions/roblox-ui-guide.md).

## Testing and Studio safety

- **Before debugging a user-reported error, verify the development loop.** Check that `npm run watch` is running, `rojo serve` is running and reachable, and the Rojo plugin in Studio is connected with a version matching `rojo --version`. Follow [`docs/instructions/troubleshooting.md`](docs/instructions/troubleshooting.md); do not diagnose game code while compilation or sync is unconfirmed.
- `npm run build` is a safe compile-time check and is required before reporting.
- **`npm test` is safe plain Node Jest for pure modules** (currently the economy ledger) and may be run normally. **Never run `jest-roblox` or any test/harness that opens/drives Roblox Studio without explicit authorization** — it drives Studio and can disturb an open Studio session. Reading tests for stated behaviour is allowed; executing Studio-driving tests requires the user's explicit go-ahead.
- Do not start `rojo serve`/Studio automation or mutate an open place unless the task and user request require it. Report runtime verification that remains outstanding without Studio.

## Verification and reporting

Before reporting completion:

1. Read the relevant files and installed typings; confirm every path/symbol you rely on exists.
2. Run `npm run build` and check the exit code. Check `git diff --stat flamework.build` when decorators/dependencies changed.
3. Review the diff to confirm no generated file was hand-edited and comments were not trimmed.
4. Report: what changed; what was verified against source/typings; build result; where the spec or docs were wrong; what could not be verified without Studio; any remaining risk to a load-bearing mechanic; and every `Placeholder.` left behind.

## Documentation Authority

When instructions conflict, use this precedence:

1. System and platform instructions.
2. Explicit instructions from the user for the current task.
3. This repository's AGENTS.md.
4. Relevant supporting project documentation.
5. External skills, examples, and recommendations.

CLAUDE.md, GEMINI.md, and .github/copilot-instructions.md are derived adapters for AGENTS.md; if an adapter disagrees with AGENTS.md, AGENTS.md wins.

Supporting documents provide additional detail and cannot override core project rules. Source code and installed typings remain authoritative for facts about what exists and for API signatures.

If two rules at the same level conflict, identify the conflict rather than silently choosing one. If an explicit user instruction intentionally overrides a repository rule, follow it and note the deviation and trade-off in the report.