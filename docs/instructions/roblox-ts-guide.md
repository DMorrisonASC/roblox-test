# roblox-ts and Roblox stack guide

Technical reference for roblox-ts, Flamework, Fusion 3, big-ui, Roblox UI, Jest, and generated files. Verify APIs against installed typings before using them; this guide records project rules, not a substitute for the typed signatures.

## Commands and build loop

From `package.json`:

```powershell
npm run build   # node node_modules/roblox-ts/out/CLI/cli.js
npm run watch   # node node_modules/roblox-ts/out/CLI/cli.js -w
```

- `npm run build` writes Luau under `out/` mirroring `src/` and runtime helpers under `include/`. It must exit `0` before you report completion.
- `npm run watch` recompiles on save. Keep it running in its own terminal; **do not run `npm run watch` and `npm run build` concurrently against the same `out/`** — two compilers corrupt incremental state. Delete `out/tsconfig.tsbuildinfo` if phantom type errors appear.
- `rojo serve` serves the built tree to Studio on `127.0.0.1:34872`; `default.project.json` maps `out/server` to `ServerScriptService.TS`, `out/shared` to `ReplicatedStorage.TS`, `out/client` to `StarterPlayer.StarterPlayerScripts.TS`, and mounts `include` plus `node_modules/@rbxts` under `ReplicatedStorage.rbxts_include`.
- Full machine/toolchain setup lives in [`docs/SETUP.md`](../SETUP.md) and [`README.md`](../../README.md).

## Source layout and boundaries

```
src/
  client/    → StarterPlayer.StarterPlayerScripts.TS (runs on client)
  server/    → ServerScriptService.TS (runs on server)
  shared/    → ReplicatedStorage.TS (both sides may require)
  types/     → ambient .d.ts declarations, emits nothing
```

- `.client.ts` / `.server.ts` suffixes decide the script type. A `.server.ts` inside `client/` will not become a LocalScript; put server-only code under `server/`.
- `shared/` is the only source folder both sides can `require`. Anything both boots/runtime sides need belongs there.
- **Cross-boundary imports are dangerous.** roblox-ts's build rejects a server file imported from `shared/` or `client/` ("Cannot import a server file from a shared or client location!"). The opposite direction — importing client code into server/shared — can compile and then fail at runtime. The `roblox-ts.vscode-roblox-ts` extension warns about that direction; `npm run build` alone does not catch every boundary violation. Prefer `import type` when only types cross a boundary.
- `tsconfig.json` has `noLib: true`, the `jsx`/`jsxFactory`/`jsxFragmentFactory` trio, `rootDir: "src"`, `outDir: "out"`, `baseUrl: "src"`, and `typeRoots: ["node_modules/@rbxts"]`. These are required by roblox-ts; do not "clean them up". `baseUrl: "src"` is why imports read `shared/logger` from anywhere.
- `@rbxts` packages (for example `@rbxts/fusion-3.0`, `@rbxts/big-ui`) reach the game through the Rojo `@rbxts` mount under `rbxts_include`.

## Verify APIs against installed typings

Before writing a call, check the declarations in:

- `node_modules/@rbxts/types` — Roblox engine classes, services, datatypes, events.
- `node_modules/@rbxts/compiler-types` — roblox-ts/compiler-specific globals (`task`, `LuaTuple`, etc.).
- `node_modules/@flamework` — Flamework decorators/interfaces.
- Each runtime package's own `.d.ts` (for example Fusion 3 and big-ui).

Do not write signatures from memory or the Roblox wiki. Check optionality, unions, generics, and tuple returns directly in the typings.

## Flamework — dependency injection and services/controllers

Flamework is the project's DI/service framework. Server services use `@Service`, client controllers use `@Controller`, and dependencies are injected through Flamework.

Flamework is installed and wired (see SETUP §6 for the package/tsconfig/Rojo wiring):

- Add `"node_modules/@flamework"` to `typeRoots`; add the `rbxts-transformer-flamework` plugin in `tsconfig.json`; mount `@flamework` under `rbxts_include.node_modules` in `default.project.json`.
- The build writes **`flamework.build`** at repo root. **Commit it.** It is the generated decorator manifest and changes only when a decorated class or its dependencies change. Never hand-edit it.
- After a refactor, `git diff --stat flamework.build` being silent confirms the dependency graph did not change. A changed manifest after an apparently unrelated refactor is a signal to inspect decorators/dependencies.
- One service per domain; services own their state and expose narrow, intent-named methods. Do not duplicate ownership or reach into another service's state.

No decorated services or controllers exist in the scaffold yet.

## Fusion 3 — SolidJS-style reactive UI, not React

- Fusion is **fine-grained reactivity based on SolidJS concepts, not React**. There is no virtual DOM and no rerender cycle.
- A `Computed`'s dependencies are the `use()` calls that **actually ran**. A read inside an `if` is a subscription that exists only while that branch is taken; dependencies can change as branches change. Do not reason with React hook dependency arrays.
- Read a `Value` with `Fusion.peek` or inside a `use` callback. **There is no `.get()`.**
- Prefer reactive sources/`Computed`s over copying derived state into another variable; understand when a read is tracked vs untracked.

Fusion 3 is installed; no reactive UI exists in the scaffold yet.

## big-ui — Bootstrap-style components, not a framework

- **big-ui is Bootstrap, not a framework.** Components take their props at construction; changing a component's contents means **building a new one**. There is no rerender; there is rebuild.
- Do not hold a component expecting props/children to update in place; construct it with the values/state it needs, or recreate it when inputs change.
- Combine with Fusion deliberately: reactive state drives decisions/creation; component construction consumes values.

big-ui is installed; no UI components exist in the scaffold yet.

## Roblox UI has no CSS

For complete UI layout and structure rules — flow, `AutomaticSize`, `UIFlexItem`, grid, bounded scrolling, uniform composition fit, fixed-pixel exceptions, and cross-platform HUD rules — read [`roblox-ui-guide.md`](roblox-ui-guide.md).

Web/CSS intuition will produce wrong code unless translated:

- No flexbox, no margin, no `calc()`, no media queries, no stylesheet cascade.
- Flex layout is `UIListLayout` (and `UIFlexItem` for per-child flex behavior).
- Grids are `UIGridLayout`.
- Relative sizing is `UDim2.fromScale` (and `UDim.new` for scale/offset mixes).
- `Scale` is relative to the **parent's** size unless the ancestor chain reaches a `ScreenGui`; stacking parents changes the coordinate meaning. Insets/anchors/`UIScale`/`UIStroke`/`UICorner` are separate instance properties, not CSS rules.
- Put useful web-developer translations in comments (for example, "this is the CSS equivalent of ...") so the next reader sees the mapping. Preserve the essayistic comment style.

## Jest and Studio-driving tests

- **Plain Node Jest + ts-jest is configured for pure modules.** `npm test` runs Jest in Node with `jest.config.js` and `tsconfig.test.json`, over test files in `tests/` — outside the roblox-ts `include: ["src"]` root — so tests never compile into `out/` or sync to Studio. The pure coin ledger in `src/shared/economyLedger.ts` is the current suite. `tests/setup.cjs` supplies the small `typeIs` runtime shim needed because roblox-ts rejects JavaScript `typeof`; no Studio is involved. Test `.ts` files are explicitly excluded from the Roblox/roblox-ts ESLint config and type-checked by ts-jest instead.
- **Studio-driving `jest-roblox` is not installed.** When it is added, it will use a `jest.config.ts` at repo root (for example `backend: "studio-cli"`), it **drives Roblox Studio**, and it needs explicit user authorization before any test runs. It also injects its own module system that trips roblox-ts's `Invalid module access!` guard: the known fix from SETUP §8 is to copy `include/RuntimeLib.lua` to `vendor/RuntimeLib.lua`, delete the guard from the vendored copy, add `"**/RuntimeLib.lua"` to Rojo `globIgnorePaths`, mount `RuntimeLib` from `vendor/RuntimeLib.lua` under `rbxts_include`, and commit `vendor/RuntimeLib.lua`. Verify with one spec before migrating the suite.
- Do not add `jest-roblox` or any Roblox-environment runner as part of a pure-logic testing task; report if engine-dependent tests need it later.

## Generated files — never edit by hand

- `out/**` — emitted Luau. Mirrors `src/**`; edit TypeScript sources. Never hand-edit generated Luau.
- `include/RuntimeLib.lua`, `include/Promise.lua` — generated every build. Never edit and never commit. (Only a patched `vendor/RuntimeLib.lua` for `jest-roblox` is committed.)
- `flamework.build` — generated Flamework decorator manifest. Commit changes produced by the build; never hand-edit.
- `node_modules/**`, `out/tsconfig.tsbuildinfo`, `.tsbuildinfo` — generated/ignored. Never commit.
- `package-lock.json` is generated by npm; change dependencies via package manager commands, not manual editing.
- `ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, `ReplicatedStorage.rbxts_include` — Rojo `$path`-mapped Studio folders mirroring `out/server`, `out/shared`, `out/client`, and `include`/`node_modules`. Never create or edit scripts or other instances inside these mapped folders in Studio: Rojo treats them as owned output and deletes unknown instances there on the next sync, while the next build overwrites their generated Luau.

### Rojo sync ownership outside mapped folders

Rojo v7's `$ignoreUnknownInstances` defaults to `false` when `$path` is specified and `true` otherwise. In this project `Workspace`, `ServerScriptService`, `StarterPlayerScripts`, and `ReplicatedStorage` themselves have no `$path` (only their `TS` child folders do), so Studio-created children of those services survive a sync: parts/models built in `Workspace`, or even a Script placed directly under `ServerScriptService` or `StarterPlayerScripts`, are not deleted. They are still unmanaged: they do not live in `src/`, are not compiled or typechecked by `npm run build`, are not in Git, and do not exist on another checkout. Keep permanent scripts and logic in `src/`, save/export the place to preserve Studio-authored assets, and do not treat Studio-created content as part of the build. `$ignoreUnknownInstances` only needs to be made explicit on `Workspace` if someone later puts a `$path` under it (which would flip the default to `false`).

### DontSpillIt remotes are code-owned

DontSpillIt RemoteEvents are created by the server bootstrap (`ensureDontSpillItRemotes()` through `remoteBootstrap.ts`, before any manager module is required) from the single `DONT_SPILL_IT_REMOTE_NAMES` list in `src/shared/constants.ts`, under `ReplicatedStorage.DontSpillIt.Remotes`. The ensure is idempotent, logs how many remotes were ensured/created/existing, and the saved place must not contain those RemoteEvents. `ReplicatedStorage.DontSpillIt.Input`, its `GameplayInput` `InputContext`, and its `InputAction`s remain place-owned because they carry binding and asset data.

## Footgun quick reference

| Rule | Why | What the failure looks like |
|---|---|---|
| Verify APIs against installed typings | Memory of Roblox/roblox-ts drifts; typed signatures are truth | Compile errors one signature away, wrong args, runtime nil/call failures |
| Run `npm run build` before reporting | Catches roblox-ts's non-obvious restrictions and boundary violations | Build fails in CI/review after agent claimed done |
| Never run `watch` and `build` together on one `out/` | Two compilers corrupt incremental state | Phantom type errors; delete `out/tsconfig.tsbuildinfo` and rebuild once |
| Keep client/server/shared boundaries clean | `shared` cannot import server; server importing client can compile then fail | Build error one direction; runtime failure the other. Use `import type` across boundaries |
| Do not edit `out/**` or `include/**` | Regenerated every build; changes lost or break runtime | Hand edit overwritten; runtime/library mismatch |
| Do not hand-edit `flamework.build` | Generated decorator manifest; commit build output and diff it | Graph/manifest mismatch; confusing diff after refactor |
| Keep Jest tests outside `src/` | roblox-ts compiles `src/**` into `out/` and Rojo syncs it to Studio | A `.test.ts` in `src/` runs as game code or breaks the build |
| Do not run Studio-driving Jest without authorization | `jest-roblox` launches/drives Studio; plain Node `npm test` does not | Unauthorized Studio takeover; lost work |
| Never create/edit scripts inside Rojo `$path`-mapped Studio folders (`TS`, `rbxts_include`) | Rojo owns `$path` subtrees and deletes unknown instances on sync; builds overwrite generated Luau | Studio-created script vanishes on next sync/build; unmanaged code drifts from `src/` |
| Studio content outside `$path` is unmanaged | Without `$path` Rojo ignores unknown instances (default `true`), so Workspace assets/loose scripts survive sync but are not in `src/`, not built, not in Git | Lost on another checkout or place rebuild; unbounded by build/type checks |
| Fusion: `use()` dependencies are what actually ran; no `.get()` | Fine-grained SolidJS reactivity, conditional subscriptions | Stale/missing/extra reactivity; `get` undefined at runtime |
| big-ui: props fixed at construction; rebuild not rerender | Bootstrap-style construction, no framework rerender | Component ignores changed inputs; stale UI |
| Roblox UI has no CSS; use UI layouts/UDim | Engine UI model differs from web | Mis-sized/mis-aligned UI; `Scale` relative to unintended parent |
| Jest/Studio tests need explicit authorization | Harness launches/drives Studio and can disrupt user's session | Unauthorized Studio takeover; lost work/confusing state |
| Never trim comments; update comments when decisions change | Essayistic comments explain why/alternatives/bug prevented | Hidden rationale lost; contradictory docs/comments |
| Mark unverified/invented values `Placeholder.` | Keeps speculation from hardening into false fact | Future agents build on guesswork |
