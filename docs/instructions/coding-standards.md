# Coding standards

These standards apply to every change in this repository. Read [`project-overview.md`](project-overview.md) for architecture and [`roblox-ts-guide.md`](roblox-ts-guide.md) for stack-specific mechanics.

## Operating contract

1. **Verify APIs against the installed typings before writing code.** Not from memory of Roblox and not from memory of roblox-ts. Several hours have been lost to failures that were one typed signature away. Check `node_modules/@rbxts/types`, `node_modules/@rbxts/compiler-types`, and `node_modules/@flamework`. The typings are the truth; the wiki is only a hint.
2. **`npm run build` must pass before reporting completion.** It is fast and catches roblox-ts's non-obvious restrictions. Report the actual exit code and errors verbatim. A red build is a finding; do not hide it.
3. **Say plainly what you could not verify.** The developer runs the game in Studio and brings back logs. A log line is ground truth; do not dismiss its evidence because the code "should" work. Claiming runtime behaviour you did not observe is the one thing that reliably costs trust here.
4. **When a spec's stated cause is wrong, say so.** The developer prefers the correction to compliance. Report where the prompt/spec was wrong about the project; that is expected, not a failure.
5. **Distinguish facts from claims.** Every file path, constant, or mechanism mentioned in a prompt or doc is a claim to verify against the source, not a fact to build on. Comments and documentation have drifted before.
6. **Report only / no code changes when the user asks for reconnaissance, diagnosis, or a documentation audit.** Respect the requested session contract.

## Design principles

- **Loose coupling, strict ownership.** Each subsystem owns its state and exposes narrow, intent-named queries and commands. Direct calls between services/controllers are fine when small; the rule is **no unnecessary direct calls**, not "no calls".
- **One service per domain.** A domain owns everything about its state. Where two services would write one property, the fix is one service owning it as a **sum of named contributions**.
- **Modular over monolithic.** A helper for two lines that two files need beats a service for two lines that one file needs. When a spec asks for ceremony — an interface with one implementation, a service for one method — say so. A smaller solution with a named trade-off beats a framework for a problem this project does not have.
- **Respect subsystem ownership and architectural boundaries.** Do not bypass an owner, write another service's state, or move responsibility across client/server/shared without checking both sides. See the ownership and source map in [`project-overview.md`](project-overview.md).
- **Protect load-bearing mechanics first.** For Don't Spill It!, bowl carrying and liquid spill consistency, obstacle-course racing and finish logic, and power-ups/sabotage effects are the first risks to name and test; a change that could make client presentation disagree with server state or corrupt race outcomes is load-bearing. If NPC chases are added, a change that could strand an NPC rig or corrupt race ownership is also load-bearing.

## Comment and documentation style

This codebase has an unusually heavy, deliberate comment style. It is a requirement, not noise:

- Every non-obvious decision carries a paragraph explaining **why it is that way** and **what the alternative would cost**.
- Comments frequently **name the bug they prevent** and the evidence/log that exposed it.
- Match the existing essayistic style. Do not "tidy", compress, shorten, or delete comments as cleanup. Never write a prompt/instruction telling an agent to trim comments.
- **Do not put placeholder or example values in comments.** A sample literal such as `name = "john"`, a copied default, or an illustrative value goes stale quickly because values change in code; a comment describing the old value is confusing. The TypeScript declaration already conveys the type, and the code/constant is the source of truth for the value. Explain intent, ownership, or why instead; refer to the symbol by name and keep concrete values in code/constants.
- When a decision changes, **update the comment that argued for the old decision**. A comment arguing for a design and another arguing against it cannot both be left behind.
- For web-developer readers, explain Roblox-specific constraints where useful (for example, what CSS property a Roblox UI layout corresponds to) so the mapping is visible to the next reader. Follow [`roblox-ui-guide.md`](roblox-ui-guide.md) for UI layout structure and sizing.
- Documentation follows the same truthfulness: verify claims against source; mark invented/unverified values, files, or sections **`Placeholder.`** and list them in the report.

## Generated and owned files

Do not manually edit generated files:

| Generated path | Produced by | Rule |
|---|---|---|
| `out/**` | roblox-ts compiler | Edit `src/**` only. Never hand-edit emitted Luau. |
| `include/RuntimeLib.lua`, `include/Promise.lua` | roblox-ts compiler | Never edit, never commit; regenerated each build. |
| `flamework.build` | Flamework transformer/build | Committed decorator manifest; regenerate via build, never hand-edit; expect no diff after non-decorator refactors. |
| `out/tsconfig.tsbuildinfo` | TypeScript incremental build | Never edit/commit. Delete it if phantom type errors appear after concurrent builds. |
| `node_modules/**`, `package-lock.json` | npm | Managed by package manager; do not hand-edit lockfile. |

Never commit `out/`, `include/`, `node_modules/`, or `*.tsbuildinfo`. Source edits belong in `src/**` and deliberate config changes only where the task requires them.

## Dependencies and framework discipline

- The stack is fixed: roblox-ts, Flamework, Fusion 3, big-ui, Rojo, and Jest where present. Do not replace one with a React-style or other alternative.
- Do not introduce a new framework or dependency without a clear technical justification; prefer an existing stack primitive or a small helper.
- When a specification asks for unnecessary ceremony, explain the simpler option and its named trade-off instead of adding abstractions the project does not need.
- Verify APIs against installed typings before using any dependency.

## Testing and verification

- **Safe/required:** `npm run build`; `npm test` (plain Node Jest for pure modules, no Studio); `npx eslint src`; static review of source and installed typings.
- **Requires explicit authorization:** running `jest-roblox` or any test/harness that launches or drives Roblox Studio. Never run those just to check something. "Jest where present" does not mean permission to execute a Studio-driving harness.
- **Do not run `npm run watch` and `npm run build` simultaneously** against the same `out/`; two compilers corrupt incremental state. If phantom type errors appear, stop, delete `out/tsconfig.tsbuildinfo`, and rebuild once.
- Reading Studio-driving tests to understand stated behaviour is allowed; report what they claim without executing them. Pure Node tests in `tests/` run via `npm test` without Studio.
- Check `git diff --stat flamework.build` after a refactor: silence confirms the decorated dependency graph did not change.
- Report honestly what compile-time/build checks prove and what still requires Studio verification.

## Placeholders and uncertainty

- Mark every value, file, section, or assumption you had to invent or could not verify from source as **`Placeholder.`** and list all placeholders in the final report.
- Do not silently turn prompt-supplied target architecture into claims that files exist. State what you verified.
- If you cannot determine something from available files, list it under "Could not determine"; do not guess silently.
- If a log or source contradicts documentation, report the drift; during a documentation-authorized session, correct the doc in place.

## Reporting format

For a normal coding task, the final report should include:

- What changed and why.
- What was verified against source and installed typings, and which files were read.
- Build command, exit code, and errors verbatim if any.
- **Where the prompt/spec was wrong about the project** (expected, not a failure).
- What could not be verified without Studio/runtime logs.
- Anything the spec got wrong or any risk to a load-bearing mechanic.
- Any `Placeholder.` values left behind.

For the on-demand documentation bootstrap/audit workflow, use the dedicated report format in [`workflows.md`](workflows.md).
