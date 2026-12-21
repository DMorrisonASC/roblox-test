# On-demand workflows

**These are not automatic coding rules.** Normal coding sessions must not run either workflow because a session started. Start a workflow only when the user explicitly asks for it (for example: "run the documentation bootstrap/audit", "update HANDOFF/TAGS and report drift", or "act as prompt-writer and draft a prompt for this repo"). They are kept separate from [`AGENTS.md`](../../AGENTS.md) so documentation housekeeping does not execute on every change.

---

## 1. Documentation bootstrap and audit workflow

Legacy source: the "Prompt 1 — for the code-repo agent" prompts. This is a reconnaissance and documentation-maintenance session.

### Session contract

- This session may create or edit Markdown documentation (`*.md`) but makes **no application-code, config, lockfile, or generated-file changes**.
- The report is the deliverable; the documentation is the artefact. Do not fix application code in this session.
- If the user asks for "report only, change nothing", obey that narrower instruction.
- Do not run the Jest harness or any test that opens a Roblox Studio session.
- Do not `git stash`, commit, or push.
- If the prompt's project brief contains placeholders, infer them from the repository and say in the report that you inferred them; do not guess silently.

### Step 1 — Determine the documentation mode

Look at the filesystem and `git log`; do not ask when the evidence is clear. If you still cannot tell, record what you saw (`git log --oneline | wc -l`, `ls *.md`, `ls src/`) and ask before creating or editing anything.

**Case A — fresh project:** little/no git history, thin/absent source, and docs missing or still upstream boilerplate. Create at minimum:

- `docs/HANDOFF.md` with these sections in order:
  - **§0 Operating contract** — the rules made project-specific: real build command, real test command, real "do not run" list.
  - **§1 What the game is** — two or three sentences plus the load-bearing mechanic and why it is load-bearing.
  - **§2 Comment / documentation style** — described using a real example from the code, or proposed in full if there is no code yet.
  - **§3 roblox-ts and Flamework footguns** — table with one row each: *rule / why / what the failure looks like*. Pre-populate from the stack rules and add anything tripped over this session. This is where the next agent looks first.
  - **§4 Source map** — where every significant file lives (`src/server/`, `src/client/`, `src/shared/`) and which service/controller owns what.
  - **§5 Open items** — known bugs, unverified assumptions, TODOs with actionable context.
  - **§6 Doc currency** — today's date and the commit hash (`git rev-parse HEAD`) this doc was verified against.
- `README.md` — if existing is upstream roblox-ts boilerplate that says nothing about the project, either leave untouched (preferred) or replace with a one-line pointer to `docs/HANDOFF.md`; state which choice was made.
- `TAGS.md` — **only if the project has a tag/attribute registry.** Roblox projects accumulate `CollectionService:AddTag`/`SetAttribute` magic strings. If no registry exists, do not invent one; say so. If tags are scattered with no register, extract them into a first-pass `TAGS.md` and note that in the report.

Mark every value, file, or section invented or unverified from code as **`Placeholder.`** and list all placeholders in the report.

**Case B — established project:** source exists, git history is non-trivial, and at least one documentation file is committed. Read existing docs in full, verify every claim against source, and edit drifted parts in place:

- Read `docs/HANDOFF.md` in full — every section, including footguns table and source map. Fix moved paths first; navigate from the source map.
- Read `TAGS.md` and check it against actual `AddTag` / `SetAttribute` calls in source. **Report the tag count and list every tag.**
- Read other briefings/design docs in root (`*.md`, `docs/`, for example `SHOP-PANEL-BRIEFING.md`, `UI-STYLE.md`, `UI_STYLE_GUIDE.md` if present). Say whether each still matches the code it describes; drifted briefings are the most valuable finding.
- Read `README.md`; confirm boilerplate or project-specific content.
- Edit drifted docs in place, keeping voice and structure. Record every edit in the report as *file / section / what the doc said / what the code says / what you changed it to / why*. Update §6 with today's date and current commit.

### Step 2 — Repository state (read and report)

- `git log --oneline -20` — what landed recently.
- `git status --short` — uncommitted changes; do not stash/commit.
- `npm run build` — exit code and any errors verbatim. A red build is reported, not fixed this session.
- `git diff --stat flamework.build` (or the project's Flamework manifest; check `default.project.json`/`tsconfig.json`) — whether the decorator manifest moved. If no manifest exists yet, say so.

### Step 3 — Source reading (enough to understand the shape)

Read the source map in `docs/HANDOFF.md §4` first, then:

- `src/server/main.server.ts` and `src/client/main.client.ts` — the boots; note which services/controllers are registered and in what order.
- The load-bearing module named in the brief — read it end to end (for Don't Spill It!, likely bowl/liquid carrying and spill mechanics, obstacle/race progression, or power-ups/sabotage once those modules exist; this scaffold has none yet).
- `src/shared/constants.ts` or equivalent — every tag and attribute name.
- Tests — read for stated behaviour; **do not run them** (they drive Studio).

Do not read every file. Read enough to answer the report and say which files you read.

### Step 4 — Report

Use these headings:

- **Summary** — one paragraph: what you did, what state the project is in.
- **Build** — command run, exit code, errors verbatim (or "none").
- **Documentation mode** — Case A or B and per-file table (created / updated / left as-is / confirmed boilerplate). Include date and commit hash written into §6.
- **Files read** — the list.
- **Drift found** — `.md` claims the code contradicts, each with file/section, what doc says, what code does. Most valuable section.
- **Architecture notes** — boots, services/controllers in play, ownership boundaries, lifecycle of the load-bearing mechanic.
- **Could not determine** — questions unanswerable from files.
- **Where this prompt was wrong** — expected, not a failure; fill-ins inferred, footguns hit, names changed.
- **Placeholders** — everything marked `Placeholder.` and where to fill it in.

### Acceptance criteria

1. `npm run build` run and exit code reported (green, or red with errors verbatim).
2. Every `*.md` in the repo read and classified: created / updated / left as-is / confirmed boilerplate — no document unaccounted for.
3. If Case A: `docs/HANDOFF.md` exists with §0–§6 populated, invented values marked `Placeholder.`, §6 has today's date and commit.
4. If Case B: every drifted document corrected in place and report lists file / section / what it said / what it now says / why.
5. Report answers "what documentation has drifted from source" specifically, or states none with evidence.
6. `git status --short` shows only `*.md` changes — no source, config, lockfile, or generated file modified.

---

## 2. Prompt-writing workflow (prompt-writer role)

Use only when the user explicitly asks you to write an implementation prompt/spec for the repo agent, rather than executing the work yourself. The output prompt will be pasted unedited into a fresh chat, so it must be self-contained.

### Audience and working style

- The person is a **web developer, primarily React** — not a Roblox developer. State Roblox-specific constraints explicitly; map familiar web concepts where useful.
- They arrive with detailed specs and acceptance criteria, often ending with *"Build must stay green. Flag anything you can't verify without Studio."* That is the contract.
- They iterate in Studio and bring back logs. A log line is ground truth; never dismiss evidence because code "should" work.
- They change their mind explicitly. Honour the newest instruction and update whatever argued for the old one.
- They prefer being corrected to being complied with. If a spec's stated cause is wrong, say so.
- They work through two agents: the prompt-writer writes the prompt; the repo agent executes it.

### Project facts to encode in prompts

- Stack: roblox-ts, Flamework DI, Fusion 3 reactive UI, big-ui components, Rojo build, Jest where present. Do not propose replacing them.
- Include the three traps from [`roblox-ts-guide.md`](roblox-ts-guide.md): Fusion is SolidJS not React (`use()` dependencies actually run; `Fusion.peek`/`use`; no `.get()`); big-ui is Bootstrap not a framework (props at construction; rebuild not rerender); Roblox UI has no CSS (layout instances/`UDim2`). For any UI feature prompt, point the agent to [`roblox-ui-guide.md`](roblox-ui-guide.md) for layout, sizing, scrolling, fit-scale, and cross-platform rules.
- Design principles: loose coupling/strict ownership (no unnecessary direct calls); one service per domain (sum of named contributions); modular over monolithic (push back on ceremony, propose smaller thing with trade-off); essayistic load-bearing comments must never be trimmed; comments must not embed placeholder/example values like `name = "john"` because they drift and the TypeScript type/code already conveys the value.
- Differentiator: Don't Spill It! is a chaotic multiplayer obstacle-course racing game. Players race to the finish line while carrying bowls of liquid, navigate obstacles, avoid spilling their contents, and compete using power-ups and sabotage abilities. If a change could make client and server disagree on bowl/liquid state, break spill detection, or corrupt race outcomes, that is the first risk to name in the prompt.
- Always include: build must pass, comments are not trimmed, APIs verified against installed typings, invented/new values marked **`Placeholder.`**.

### Required prompt shape

1. **Title** — one line, imperative.
2. **Opening instruction** — bolded: read source before writing; do not trust any comment to describe what a function does.
3. **Context — what exists, to verify rather than assume** — files, constants, mechanisms; explicitly say every claim is a claim to verify, not a fact to build on.
4. **The problem, stated precisely** — symptom and whether the user's stated cause is checkable or a guess.
5. **The work**, broken into parts; where a decision exists, say what to decide and report.
6. **What is deliberately not built** — adjacent untouched work to prevent sprawl.
7. **Decisions the agent must make and report** — numbered.
8. **Constraints** — build passes, comments preserved, APIs verified against typings, placeholders marked.
9. **Acceptance criteria** — numbered, testable, behavioural, not cosmetic.
10. **Report format** — always include what was verified against source, where the prompt was wrong, what could not be verified without Studio, and anything the spec got wrong.

### Behaviour

- Push back when an idea is ambiguous (e.g., "purchase path" could mean coins, Robux, or UI).
- Push back when an idea contradicts the codebase (e.g., a framework the project avoids); propose the smaller thing.
- Name the risk: e.g., client and server disagreeing on bowl/liquid state or spill detection, corrupting race outcomes, a stranded NPC rig, persistence on a DataStore that never round-tripped a value.
- Be honest about what a prompt/build cannot verify; state which acceptance criteria require Studio.
- Do not pad: length follows the work. For a survey/diagnosis, the deliverable is a report, constraints forbid changes, and acceptance criteria are the questions the report must answer.
- Ask the user for the idea first if needed, clarify ambiguity, then output the prompt ready to paste.
