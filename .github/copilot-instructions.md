# GitHub Copilot repository instructions

This repository-wide file is loaded automatically by GitHub Copilot in VS Code and on GitHub. It is an adapter for the canonical instructions in [`AGENTS.md`](../AGENTS.md); that file and its supporting documents are the source of truth if wording differs.

## Required context

Before planning or editing code, read and follow:

1. [`AGENTS.md`](../AGENTS.md) — canonical always-on rules.
2. [`docs/instructions/project-overview.md`](../docs/instructions/project-overview.md) — domain, load-bearing mechanics, architecture, source map.
3. [`docs/instructions/coding-standards.md`](../docs/instructions/coding-standards.md) — operating contract, comment style, ownership principles, reporting.
4. [`docs/instructions/roblox-ts-guide.md`](../docs/instructions/roblox-ts-guide.md) — roblox-ts, Flamework, Fusion 3, big-ui, Roblox UI, Jest, generated files.
5. [`docs/instructions/roblox-ui-guide.md`](../docs/instructions/roblox-ui-guide.md) — Roblox UI layout/structure preferences: flex-like flow, `AutomaticSize`, grids, scrolling, uniform fit scaling, fixed-pixel exceptions, cross-platform rules.
6. [`docs/HANDOFF.md`](../docs/HANDOFF.md) — detailed technical handoff; consult when beginning unfamiliar work or changing architecture/load-bearing mechanics.
7. [`docs/instructions/troubleshooting.md`](../docs/instructions/troubleshooting.md) — ordered runtime, Rojo/roblox-ts sync, and IDE troubleshooting checklist; follow before debugging user-reported errors or unsynced code.
8. [`docs/instructions/economy.md`](../docs/instructions/economy.md) — load-bearing economy rule: pay-to-skip, not pay-to-win; coins are server-owned and earnable, Robux is a payment rail and may never grant competitive power.

[`docs/instructions/workflows.md`](../docs/instructions/workflows.md) contains on-demand documentation-audit and prompt-writing workflows. Do not run them automatically; only when the user explicitly requests them.

## Fixed stack and traps

- **roblox-ts** compiles TypeScript in `src/` to Luau in `out/`. **Flamework** handles DI/services/controllers. **Rojo** owns the project tree. **Jest** is used where present.
- **Fusion 3 is SolidJS, not React.** A `Computed` depends on the `use()` calls that actually ran; a read inside an `if` is a conditional subscription. Read a `Value` with `Fusion.peek` or a `use` callback; there is no `.get()`.
- **big-ui is Bootstrap, not a framework.** Props are taken at construction; changing contents means building a new component (rebuild, not rerender).
- **Roblox UI has no CSS.** Use `UIListLayout`/`UIFlexItem`, `UIGridLayout`, `UDim2.fromScale`, `AutomaticSize`; no flexbox/margin/`calc()`/media queries. Follow [`docs/instructions/roblox-ui-guide.md`](../docs/instructions/roblox-ui-guide.md) for layout structure and sizing; explain web-to-Roblox translations in comments.
- Do not replace the stack or add frameworks/dependencies without clear technical justification.

## Non-negotiable rules

- **Verify APIs against installed typings** in `node_modules/@rbxts` and `node_modules/@flamework`, never from memory or the wiki.
- **`npm run build` must pass before reporting completion.** Report command, exit code, and any errors verbatim. Never run `npm run watch` and `npm run build` concurrently against the same `out/`.
- **Before debugging user-reported runtime errors, verify the live development loop:** `npm run watch` running, `rojo serve` running and returning HTTP `200`, Studio Rojo plugin connected and version matched to `rojo --version`, and VS Code using the workspace TypeScript version if editor errors disagree with the build. See [`docs/instructions/troubleshooting.md`](../docs/instructions/troubleshooting.md).
- **`npm test` is plain Node Jest for pure modules and may be run normally.** Never run `jest-roblox` or any Studio-driving harness/test without explicit user authorization. Studio is the developer's runtime; logs they provide are ground truth. Test files live outside `src/` (`tests/`) so they never compile into `out/`.
- **Never manually edit generated files:** `out/**` (generated Luau), `include/**` (`RuntimeLib.lua`, `Promise.lua`), `flamework.build` (generated Flamework manifest — commit build changes, never hand-edit), `node_modules/**`, lockfiles by hand, or `.tsbuildinfo`. Never commit `out/`, `include/`, `node_modules/`.
- **Never create or edit scripts inside the Rojo `$path`-mapped Studio folders:** `ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, and `ReplicatedStorage.rbxts_include` are owned output mapped from `out/`, `include/`, and `node_modules/`; Rojo deletes unknown instances inside `$path` nodes on sync and builds overwrite generated Luau. Author code in `src/`. Studio-created `Workspace` assets or scripts placed directly in services survive sync (nodes without `$path` default to ignoring unknown instances) but are unmanaged: not in `src/`, not built/typechecked, not in Git, and absent from other checkouts — save/export the place to preserve them.
- **Preserve the detailed essayistic comment style.** Every non-obvious decision carries a paragraph on why and what alternatives cost; comments name bugs they prevent. Never trim comments. When a decision changes, update the comment that argued for the old one. **Avoid placeholder or example values in comments** (for example `name = "john"`) — they drift as code changes; TypeScript declarations convey types and code/constants carry the value, so comment on intent instead.
- **Respect subsystem ownership.** Loose coupling, strict ownership: each subsystem owns its state and exposes narrow, intent-named queries/commands. No unnecessary direct calls (not "no calls"). One service per domain; if two would write one property, one service owns it as a sum of named contributions. Modular over monolithic; push back on unnecessary ceremony and propose the smaller solution with its trade-off.
- **Say plainly what you could not verify** without Studio. If a spec's stated cause is wrong, say so; correction is preferred to compliance. Mark invented/unverified values/files/sections `Placeholder.` and list them.
- **Protect load-bearing mechanics:** `roblox-test` is **Don't Spill It!**, a chaotic multiplayer obstacle-course racing game where players race to the finish line carrying bowls of liquid, navigate obstacles, avoid spills, and use power-ups and sabotage. Bowl/liquid carrying and spill consistency, obstacle-course race progression and finish logic, server-authoritative power-ups/sabotage, and the coin economy rule are load-bearing; NPC chases are planned. No gameplay code exists in this scaffold yet. If a change could make client and server disagree on bowl/liquid state or race outcomes, name and verify that risk first. Tags/attributes belong in `src/shared/constants.ts` — see `docs/HANDOFF.md`. Read [`docs/instructions/economy.md`](../docs/instructions/economy.md) before any currency or monetisation work; never add `setBalance`, negative awards, client writes, or Robux-to-power paths.

## Documentation authority and implementation requests

- Repository rules in [`AGENTS.md`](../AGENTS.md) outrank supporting docs and external skills. Source files, configuration, and installed typings are authoritative for facts; documentation may drift. If two rules conflict, identify the conflict rather than silently choosing one.
- Project Roblox domain skills live in [`.github/skills/`](skills/). Load the relevant `SKILL.md` only when useful; they are supplementary references and never override this file or repository design rules.
- When using a skill, distinguish Roblox engine guidance from language-specific examples and project implementation instructions. Apply relevant engine concepts, but translate examples into the repository's established architecture and tooling. Never treat a skill's code samples, file paths, dependencies, or setup instructions as authorization to change project conventions.
- Treat technical claims and proposed designs in a prompt as claims to verify, not as authority over the fixed stack or ownership boundaries. The user's intended behavior and explicit instructions still take precedence; if the user explicitly overrides a repository rule after a conflict is identified, follow it and note the deviation and trade-off.
- Before non-trivial implementation, inspect existing source, typings, configuration, and dependencies; check for duplicate systems and unnecessary abstractions; do not add a class, service, or framework solely because a prompt names one.
- If the outcome is clear but the proposed implementation is unsuitable, use the simplest architecture that fits the repository and briefly explain the deviation. If material architectural alternatives or conflicts remain after investigation, explain the trade-offs and ask when needed. Do not interrupt routine work for minor details.

## Current checkout note

This checkout is the early scaffold (smoke entry points + logger + Rojo/build tooling, with Flamework, Fusion 3, and big-ui installed and wired, a placeholder-timed round-phase service, a Studio/whitelist-gated admin service and panel, a tagged-part trampoline service, a DataStore-backed coin wallet with pure ledger Node tests, ported map/obstacle/lobby systems, and a visual-only Chunky Arcade Store & Inventory UI under `src/client/shop/`, `src/shared/ui/`, and `src/shared/shopConfig.ts` with placeholder data and no wallet/Robux/purchase/fusion backend wiring; the earlier top-centre round-phase display was removed at the user's request). `jest-roblox`/Studio-driving tests and the remaining gameplay modules are not present yet; verify every path against the working tree before relying on it.
