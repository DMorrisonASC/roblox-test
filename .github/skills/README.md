# Project Roblox skills

Selected Roblox domain references copied from [`EL4CTEO/roblox-skills`](https://github.com/EL4CTEO/roblox-skills) v1.1.7 under the MIT License. See [`LICENSE`](LICENSE). These files are supplementary guidance for agents; [`AGENTS.md`](../../AGENTS.md) remains the canonical source of project rules.

Copilot in VS Code and the VS Code Codex integration discover project skills in `.github/skills/`; standalone Codex CLI requires `.agents/skills/`. Claude Code (`.claude/skills/`) and Gemini CLI (`.gemini/skills/` or `.agents/skills/`) do not auto-discover this directory, but their repository instructions point them here so they can read the relevant `SKILL.md` on demand.

Each copied `SKILL.md` starts with a project-adaptation notice explaining that Luau examples are illustrative and must be translated to TypeScript under `src/`; generated `out/` and `include/` files are never hand-edited. Local edits also remove or qualify conflicts with this repository's roblox-ts/npm/Rojo 7.7.0 setup, Studio authorization rules, and missing skills.

## Included

- `roblox-audio`
- `roblox-characters-animation`
- `roblox-code-review`
- `roblox-data-stores`
- `roblox-game-systems`
- `roblox-input`
- `roblox-luau`
- `roblox-networking`
- `roblox-npc-ai`
- `roblox-performance`
- `roblox-physics`
- `roblox-security`
- `roblox-world-building`

## Deliberately not copied

- `roblox-tooling` — conflicts with the pinned Rojo 7.7.0 and the project's roblox-ts/npm/ESLint/Prettier workflow; it recommends a different toolchain and CI setup.
- `roblox-analytics-liveops`, `roblox-monetization`, `roblox-open-cloud`, `roblox-teleport-matchmaking`, `roblox-text-chat` — outside the documented Don't Spill It! scope.
- `roblox-architecture`, `roblox-studio-mcp`, `roblox-testing`, `roblox-ui` — not present in the downloaded skills folder at audit time.

Re-audit before updating from upstream: these copies contain project-specific edits and upstream guidance may drift.
