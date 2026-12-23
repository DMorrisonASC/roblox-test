# Troubleshooting runtime, sync, and editor errors

**Audience:** AI coding agents responding to a user report that code "doesn't work", edits are not appearing in Roblox Studio, Studio Output is empty, or the IDE shows errors the build does not.

**Golden rule:** Before debugging game code, verify that **roblox-ts is watching**, **Rojo is serving**, and **the Rojo plugin is connected in Studio**, and that their versions match the repository pins. These are separate checks: `npm run build` passing proves compilation only; a `rojo serve` HTTP `200` proves the server is reachable only; neither proves Studio received or ran the scripts.

Do these checks in order. Do not skip ahead to application code while sync is unverified.

## 1. Confirm the repository root and required files

Run commands from the directory containing `default.project.json`, `package.json`, `rokit.toml`, `aftman.toml`, and the built `out/`/`include/` directories.

```powershell
Get-Location
Test-Path default.project.json, package.json, rokit.toml, aftman.toml
```

If you are in the wrong directory, `rojo serve` will not find the project and commands may resolve a different toolchain. Use the repository root for every command in this checklist.

## 2. Confirm roblox-ts is compiling: `npm run watch`

This project expects `npm run watch` to be running in its own terminal/background process while developing.

- Expected output: `Starting compilation in watch mode...` followed by `Found 0 errors. Watching for file changes.`
- If no watcher is running, start one in a persistent terminal before continuing. Keep it alive; if the agent runner kills background commands when a turn ends, tell the user exactly how to keep it running and report that it was not left running.
- If `npm run watch` reports compile errors, those are real build errors. Fix the TypeScript in `src/` or report them verbatim; do not assume the old `out/` is current.
- **Do not run `npm run watch` and `npm run build` concurrently against the same `out/`.** For a one-off build check, stop watch first, run `npm run build`, confirm exit `0`, then restart watch.

## 3. Confirm Rojo CLI version and server

### Version

From the repository root:

```powershell
rojo --version
```

The expected version is the one pinned by `rokit.toml` and `aftman.toml` (currently **Rojo 7.8.1**). If you see an Aftman error, a different version, or `rojo` is not found, follow [SETUP §4.1–4.3](../SETUP.md#41-rojo-resolves-to-aftman-or-prints-an-aftman-error). In particular:

- Run `rokit install` from the repository root when the pinned tool is missing.
- Check which executable is being used: Windows `Get-Command rojo -All | Select-Object Source`, macOS/Linux `type -a rojo` or `which -a rojo`.
- Aftman's shim on `PATH` ahead of Rokit can produce an Aftman error or an older version. Fix `PATH` precedence and open a new terminal; do not delete other projects' manifests.
- Do not change the version pins in `rokit.toml`/`aftman.toml` to match an older executable or Studio plugin.

### Server

`rojo serve` must be running from the repository root in its own terminal/background process. Expected output:

```text
Rojo server listening:
  Address: localhost
  Port:    34872
```

If it is not running, start it and keep it alive. Verify the server responds:

```powershell
# Windows PowerShell
(Invoke-WebRequest -UseBasicParsing http://localhost:34872/ -TimeoutSec 5).StatusCode
```

```bash
# macOS / Linux
curl -fsS -o /dev/null -w "%{http_code}\n" http://localhost:34872/
```

It must print `200`. If `rojo serve` will not start, port `34872` is busy, or the HTTP check fails, see [SETUP §4.4](../SETUP.md#44-rojo-serve-does-not-start-port-34872-is-in-use-or-studio-cannot-connect). When stopping a conflicting process, stop only a process the user or you started by its specific PID; never kill an unrelated process or Studio without permission.

## 4. Make the Studio Rojo plugin version match the IDE/CLI version

Ask the user to check the Rojo plugin version shown in Studio (Rojo plugin window / plugin manager) and compare it with `rojo --version` in the terminal. **Make them match.**

If they differ:

1. From the repository root, with the pinned CLI active, run `rojo plugin install`. This installs `RojoManagedPlugin.rbxm` matching the CLI version into Studio's plugins folder.
2. Fully close and reopen Roblox Studio so the updated plugin is loaded.
3. Reconnect the Rojo plugin and re-check the version.

Do not downgrade or change the repository's `rokit.toml`/`aftman.toml` pins to match a stale Studio plugin. See also [SETUP §4.3](../SETUP.md#43-wrong-rojo-version-or-aftman-error).

## 5. Confirm Studio is actually connected (never assume)

This is the step users most often skip and the most common reason "the code doesn't work".

Ask the user to check, or verify through Studio if you have authorization to operate its UI:

- Has the place opened in Roblox Studio been saved/loaded with the intended play session?
- Is the **Rojo** plugin connected to `127.0.0.1:34872`? Open **Rojo → Connect** if not.
- Does the plugin show a connected state with **no red "disconnected" warning**?
- Press **Play** and check Studio's **Output** window for both entry-point lines:

  ```text
  server up
  client up
  ```

If those lines are missing, repeat steps 2–5 (watcher, Rojo server, connection). Do not debug application code until the scripts are arriving and running.

To prove sync rather than just connection: while `npm run watch` is running, temporarily change one `logInfo` line in `src/server/main.server.ts` or `src/client/main.client.ts`, save it, and confirm the new text appears in Studio Output after recompiling/re-running. Restore the temporary edit unless it was requested.

The agent may not be able to see Studio's UI. In that case, ask the user to confirm the plugin connection and paste the Output/log lines, and record that runtime/sync verification is user-reported or outstanding. Never claim you observed Studio output you did not see, and never run a Jest/Studio-driving harness without explicit authorization.

Studio logs can corroborate user reports: on Windows, Studio's latest log under `%LOCALAPPDATA%\Roblox\logs\` records `[FLog::CreatorOutput] server up` and `[FLog::CreatorOutput] client up` after a successful Play test.

## 6. IDE-only compile errors: use the workspace TypeScript

If the VS Code editor shows red squiggles/type errors while the watch terminal says `Found 0 errors` or `npm run build` exits `0`, the editor is usually using VS Code's bundled TypeScript instead of the repository's workspace version.

1. In VS Code, open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`).
2. Run **TypeScript: Select TypeScript Version...**
3. Choose **Use Workspace Version** (not VS Code's version).
4. If needed, run **TypeScript: Restart TS Server**.

`.vscode/settings.json` points the TypeScript SDK at `node_modules/typescript/lib`, and the version comes from the committed `package.json`/`package-lock.json`. Do not edit `tsconfig.json` or loosen types to hide editor-only errors; `npm run build` and the watcher terminal are the build truth, and `npx eslint src` is the lint check.

## 7. Only after sync is confirmed: debug the code

Once the watcher is running, `rojo serve` returns `200`, the Studio plugin is connected with a matching version, and Studio Output is receiving script output, debug the application logic from the reported error/logs. If Studio Output shows the scripts failing at runtime, those logs are the evidence to work from; do not dismiss them because the code "should" work.

## Symptom quick reference

| Symptom | Likely cause | Action |
|---|---|---|
| Edits do not appear in Studio | `npm run watch` not running or has compile errors; `rojo serve` stopped; Studio plugin disconnected | Run checks 2–5; read both long-running terminals; reconnect plugin |
| Studio Output has no `server up` / `client up` | Plugin not connected, wrong place, or Play not running after connecting | Check Rojo plugin state in Studio, reconnect, press Play again |
| `rojo` prints an Aftman error or wrong version | Aftman shim earlier on `PATH`; stale terminal; Rokit install missing | `rojo --version`, `rokit install` from root, inspect `Get-Command rojo -All` / `type -a rojo`; [SETUP §4.1–4.3](../SETUP.md#41-rojo-resolves-to-aftman-or-prints-an-aftman-error) |
| IDE and Studio Rojo plugin versions differ | Plugin installed from a different CLI version | Run `rojo plugin install` with the pinned CLI from the root, reopen Studio, reconnect |
| IDE shows compile errors but `npm run build` passes | VS Code using bundled TypeScript | Command Palette → **TypeScript: Select TypeScript Version...** → **Use Workspace Version**; restart TS server |
| `rojo serve` cannot start / port 34872 busy / Studio cannot connect | Port conflict, wrong working directory, plugin not installed | [SETUP §4.4](../SETUP.md#44-rojo-serve-does-not-start-port-34872-is-in-use-or-studio-cannot-connect) |
| Phantom type errors or stale incremental state | `watch` and `build` ran concurrently, or corrupt build info | Stop both compilers, delete `out/tsconfig.tsbuildinfo`, run `npm run build` once, then restart `watch`; [SETUP §4.6](../SETUP.md#46-build-fails-with-ts6059-or-ts2344-or-incremental-state-looks-corrupt) |
| Script created in Studio disappeared after sync | Script was inside a Rojo `$path`-mapped Studio folder | Move the code into `src/`, then build; see `AGENTS.md` generated-files rule |
| ESLint reports CRLF / `Delete ␍` errors on Windows | CRLF line endings in source files | Format with the committed Prettier/ESLint commands; [SETUP §4.7](../SETUP.md#47-eslint-reports-crlf-delete--errors-on-windows) |
| `npm ci` fails with ERESOLVE | Wrong TypeScript version resolution | Use `npm ci` from the root; do not use `--force`; [SETUP §4.5](../SETUP.md#45-npm-install-fails-with-eresolve-typescript-7-vs-typescripteslint) |
| Lobby/gameplay logic seems wrong despite synced code | Actual application bug, not a sync problem | Read the relevant service/controller and Studio server/client logs; fix code and re-verify in Studio |

## Do not do these while troubleshooting

- Do not debug or "fix" game logic while `npm run watch`, `rojo serve`, or the Studio Rojo plugin is off, stopped, or disconnected.
- Do not run `npm run watch` and `npm run build` simultaneously against the same `out/`.
- Do not run `npm install`/`npm ci` or change dependency versions casually to fix a tooling problem; use `npm ci` and the committed lockfile.
- Do not edit generated files (`out/**`, `include/**`, `flamework.build`, `node_modules/**`) or `tsconfig.json` to make editor errors disappear.
- Do not change Rojo version pins in `rokit.toml`/`aftman.toml` to match a stale binary or plugin; fix the executable/plugin instead.
- Do not create or edit scripts inside the Rojo `$path`-mapped Studio folders (`ServerScriptService.TS`, `ReplicatedStorage.TS`, `StarterPlayer.StarterPlayerScripts.TS`, `ReplicatedStorage.rbxts_include`); author in `src/`.
- Do not run the Jest harness or any Studio-driving test without explicit user authorization; do not claim runtime/sync verification from a green build or an HTTP `200` alone.

## What to report back

When you finish troubleshooting, state:

- Whether `npm run watch` was already running, was started, and its current status/errors.
- `rojo --version` output and whether `rojo serve` was running and returned HTTP `200`.
- Whether the Studio Rojo plugin is connected and whether its version matches the CLI (state whether the user confirmed this or it is outstanding).
- Whether Studio Output printed `server up` / `client up` (and whether you observed it or the user reported it).
- Whether the editor TypeScript version was switched to **Use Workspace Version**.
- The exact command, exit code, and errors for any build/lint check you ran.
