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

[`docs/instructions/workflows.md`](../docs/instructions/workflows.md) contains on-demand documentation-audit and prompt-writing workflows. Do not run them automatically; only when the user explicitly requests them.

## Fixed stack and traps

- **roblox-ts** compiles TypeScript in `src/` to Luau in `out/`. **Flamework** handles DI/services/controllers. **Rojo** owns the project tree. **Jest** is used where present.
- **Fusion 3 is SolidJS, not React.** A `Computed` depends on the `use()` calls that actually ran; a read inside an `if` is a conditional subscription. Read a `Value` with `Fusion.peek` or a `use` callback; there is no `.get()`.
- **big-ui is Bootstrap, not a framework.** Props are taken at construction; changing contents means building a new component (rebuild, not rerender).
- **Roblox UI has no CSS.** Use `UIListLayout`/`UIFlexItem`, `UIGridLayout`, `UDim2.fromScale`, `AutomaticSize`; no flexbox/margin/`calc()`/media queries. Follow [`docs/instructions/roblox-ui-guide.md`](../docs/instructions/roblox-ui-guide.md) for layout structure and sizing; explain web-to-Roblox translations in comments.
- Do not replace the stack or add frameworks/dependencies without clear technical justification.

## Non-negotiable rules

- **Verify APIs against installed typings** in `node_modules/@rbxts` (and `node_modules/@flamework` when present), never from memory or the wiki.
- **`npm run build` must pass before reporting completion.** Report command, exit code, and any errors verbatim. Never run `npm run watch` and `npm run build` concurrently against the same `out/`.
- **Never run Jest or any Studio-driving harness/test without explicit user authorization.** Studio is the developer's runtime; logs they provide are ground truth.
- **Never manually edit generated files:** `out/**` (generated Luau), `include/**` (`RuntimeLib.lua`, `Promise.lua`), `flamework.build` (generated Flamework manifest — commit build changes, never hand-edit), `node_modules/**`, lockfiles by hand, or `.tsbuildinfo`. Never commit `out/`, `include/`, `node_modules/`.
- **Preserve the detailed essayistic comment style.** Every non-obvious decision carries a paragraph on why and what alternatives cost; comments name bugs they prevent. Never trim comments. When a decision changes, update the comment that argued for the old one. **Avoid placeholder or example values in comments** (for example `name = "john"`) — they drift as code changes; TypeScript declarations convey types and code/constants carry the value, so comment on intent instead.
- **Respect subsystem ownership.** Loose coupling, strict ownership: each subsystem owns its state and exposes narrow, intent-named queries/commands. No unnecessary direct calls (not "no calls"). One service per domain; if two would write one property, one service owns it as a sum of named contributions. Modular over monolithic; push back on unnecessary ceremony and propose the smaller solution with its trade-off.
- **Say plainly what you could not verify** without Studio. If a spec's stated cause is wrong, say so; correction is preferred to compliance. Mark invented/unverified values/files/sections `Placeholder.` and list them.
- **Protect load-bearing mechanics:** `roblox-test` is **Don't Spill It!**, a chaotic multiplayer obstacle-course racing game where players race to the finish line carrying bowls of liquid, navigate obstacles, avoid spills, and use power-ups and sabotage. Bowl/liquid carrying and spill consistency, obstacle-course race progression and finish logic, and server-authoritative power-ups/sabotage are load-bearing; NPC chases are planned. No gameplay code exists in this scaffold yet. If a change could make client and server disagree on bowl/liquid state or race outcomes, name and verify that risk first. Tags/attributes belong in `src/shared/constants.ts` when added — see `docs/HANDOFF.md`.

## Current checkout note

This checkout is the early scaffold (smoke entry points + logger + Rojo/build tooling). Flamework, Fusion 3, big-ui, Jest, and gameplay modules are not present yet; verify every path against the working tree before relying on it.
