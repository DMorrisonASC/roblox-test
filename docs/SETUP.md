# roblox-ts + Rojo setup for a clean git clone

**Audience: an AI agent.** Take a freshly cloned copy of `roblox-test` from zero machine dependencies to a verified development loop. The repository is already scaffolded and its configuration is committed; your job is to install the tools that are missing, install the Node dependencies, verify the build, and start/verify the two long-running processes.

Work from the repository root. Each step has a **Check**; run it before moving on. If a check fails, read [Troubleshooting](#troubleshooting) before changing anything, and report what could not be completed.

Commands are given for **Windows (PowerShell)**, **macOS**, and **Linux** (bash/zsh). Run the block that matches the machine. macOS and Linux share most commands; where they differ (Node installation, Studio support, plugin location) both are called out. Roblox Studio itself is natively supported on Windows and macOS only — see [§2.7](#27-connect-roblox-studio-and-verify-the-smoke-output) for Linux.

> **Do not recreate the project.** On a clean clone, do **not** run `npm init roblox-ts`, rewrite `tsconfig.json`/`default.project.json`/`package.json`, or install a latest global compiler. Those files and scripts are already present. If one is missing, you are in the wrong directory or on an old checkout — report it rather than generating a replacement.

## What you are setting up

- **roblox-ts** (installed by `npm ci`) compiles TypeScript in `src/` to Luau in `out/`.
- **Rojo** (installed by Rokit from `rokit.toml`) serves the compiled tree to Roblox Studio over a local HTTP server.
- **The Rojo Studio plugin** connects an open Studio session to that server.
- **Rokit** manages the pinned Rojo version so every machine gets **Rojo 7.8.1**.
- **Node.js** runs roblox-ts and npm scripts. **Git** manages the checkout.

The repository commits **two** tool manifests:

- `rokit.toml` — canonical Rokit manifest: `rojo = "rojo-rbx/rojo@7.8.1"`.
- `aftman.toml` — compatibility manifest with the same `7.8.1` pin for machines whose stale terminal `PATH` still resolves the older Aftman shim. Keep both pins in sync. Do not delete either file or change the version during setup.

Two long-running processes stay up while you work: `npm run watch` (recompile on save) and `rojo serve` (sync to Studio). Neither one alone is enough.

## 0. Rules for the setup session

1. **Inspect before acting:** run `git status --short` first. Preserve any pre-existing uncommitted changes; do not stash, reset, commit, or push unless the user asks.
2. **Do not edit generated files:** `out/**`, `include/**`, `node_modules/**`, or `out/tsconfig.tsbuildinfo`. They are produced by the build/package manager and are gitignored.
3. **Do not modify application code or project config** just to make setup work. Fix the environment (Node, Rokit/Rojo, npm install), not the repository.
4. **Do not run `npm run build` and `npm run watch` at the same time** against the same `out/`: two compilers corrupt incremental state. Run the one-off build first; stop it before starting watch.
5. **Do not run Jest or any Studio-driving test harness without explicit user authorization.**
6. **Do not claim runtime behaviour you did not observe.** Studio Output/logs or a verified HTTP response are evidence; a green build alone only proves compilation. If you cannot drive Studio, list the Studio steps as outstanding for the user.

---

## 1. What must be installed

| Tool | Why it is needed | Check | How to install if missing |
|---|---|---|---|
| **Git** | Cloning/updating the repo | `git --version` | Windows: `winget install --id Git.Git -e --source winget`; macOS: `xcode-select --install` (includes Git) or `brew install git`; Linux: `sudo apt install git` / `sudo dnf install git` / `sudo pacman -S git`. A machine that already cloned the repo has Git. |
| **Node.js 20 LTS or newer** | Runs roblox-ts, ESLint, npm scripts | `node --version` → `v20+` (verified on `v24.21.0`), `npm --version` | See [§2.1](#21-install-nodejs-if-missing) |
| **Rokit** | Installs the pinned Rojo toolchain | `rokit --version` | Windows/macOS/Linux install scripts in [§2.2](#22-install-rokit-and-the-pinned-rojo) |
| **Rojo CLI 7.8.1** | Serves `out/` to Studio | `rojo --version` → `Rojo 7.8.1`; Windows: `(Get-Command rojo).Source`; macOS/Linux: `command -v rojo` | `rokit install` from the repo root (never `npm install rojo`) |
| **Node dependencies** (`roblox-ts`, TypeScript, `@rbxts/types`, `@rbxts/compiler-types`, ESLint, Prettier, …) | Compiler, typings, lint/format | `npm ls roblox-ts typescript @rbxts/types @rbxts/compiler-types --depth=0` | `npm ci` from the repo root (reads `package-lock.json`) |
| **Rojo Studio plugin** (once per machine) | Connects Studio to `rojo serve` | Windows: `Get-ChildItem "$env:LOCALAPPDATA\Roblox\Plugins" -Filter "Rojo*.rbxm"`; macOS: `ls "$HOME/Library/Application Support/Roblox/Plugins"/Rojo*.rbxm`; Linux: check the user's Studio/Wine/Sober Plugins folder | `rojo plugin install` (requires Rojo CLI first; writes `RojoManagedPlugin.rbxm`) |
| **VS Code + two extensions** (optional for hosting, recommended) | roblox-ts language service and ESLint integration | `code --version`; `code --list-extensions` | `code --install-extension roblox-ts.vscode-roblox-ts` and `code --install-extension dbaeumer.vscode-eslint` (macOS: VS Code **Shell Command: Install 'code' command in PATH** if `code` is missing) |
| **Roblox Studio** (manual user action) | The runtime/editor where you verify the game | Installed and signed in | Windows/macOS: user installs and signs in. Linux: Studio is not officially supported; user needs a supported OS or a Wine/Sober setup (see [§2.7](#27-connect-roblox-studio-and-verify-the-smoke-output)). Agent cannot sign in to Roblox; ask the user. |

---

## 2. Setup steps

### 2.0 Confirm the clone and its committed files

From the repository root:

```powershell
git rev-parse --show-toplevel
git status --short
Get-ChildItem package.json, package-lock.json, tsconfig.json, default.project.json, rokit.toml, aftman.toml, README.md, docs/SETUP.md | Select-Object Name
```

```bash
# macOS / Linux
git rev-parse --show-toplevel
git status --short
ls package.json package-lock.json tsconfig.json default.project.json rokit.toml aftman.toml README.md docs/SETUP.md
```

**Check:** the top-level path is this repository, all listed files exist, and you have noted any pre-existing `git status` changes so you do not overwrite them. If the listed files are missing, stop and report — do not scaffold over the clone.

### 2.1 Install Node.js if missing

**Check first:**

```powershell
node --version
npm --version
```

```bash
node --version
npm --version
```

Requirement: **Node 20 LTS or newer** (`v24.21.0` is what this project was verified on). If `node`/`npm` are already reported, skip to [§2.2](#22-install-rokit-and-the-pinned-rojo).

Only if Node is missing or older than 20:

**Windows (PowerShell):**

```powershell
# If winget is available (preferred):
winget install --id OpenJS.NodeJS.LTS -e --source winget
```

If `winget` is unavailable or blocked, use Chocolatey if installed (`choco install nodejs-lts -y`) or download/run the official LTS installer from <https://nodejs.org/en/download/>. An installer may require an administrator/UAC prompt; if you cannot complete it, ask the user to finish it.

**macOS:**

```bash
# Homebrew (preferred when available):
brew install node@20
# node@20 may be keg-only; add it to this session and your shell profile if `node` is not found:
export PATH="$(brew --prefix node@20)/bin:$PATH"
node --version

# Or use a version manager such as nvm/fnm (make sure `nvm use 20` runs in new shells):
#   nvm install 20 && nvm use 20
```

If Homebrew is not installed, install it from <https://brew.sh> or use nvm/fnm or the official macOS installer from <https://nodejs.org/en/download/>.

**Linux (Debian/Ubuntu, Fedora, Arch):**

```bash
# Preferred: nvm or fnm so you control the Node major version.
#   Install nvm per https://github.com/nvm-sh/nvm, then in a new shell:
nvm install 20
nvm use 20

# Distro packages work only if they provide Node 20+:
#   sudo apt update && sudo apt install -y nodejs npm        # Debian/Ubuntu
#   sudo dnf install -y nodejs npm                           # Fedora
#   sudo pacman -S --needed nodejs npm                       # Arch
# NodeSource also publishes Node 20 LTS packages for Debian/Ubuntu if needed.
```

After installing, open a new terminal (Windows installers update `PATH`; a macOS/Linux shell that was already open may keep the old `PATH`). For the current session:

```powershell
# Windows PowerShell — only if `node` is still not found:
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
node --version
```

```bash
# macOS/Linux — only if `node` is still not found:

# macOS with Homebrew:
export PATH="$(brew --prefix node@20)/bin:$PATH"

# macOS/Linux with nvm:
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
nvm use 20

node --version
```

**Check:** `node --version` prints `v20.x` or newer and `npm --version` succeeds. If installation requires credentials/admin/GUI consent you cannot provide, stop and report. On Linux, if your distro's `node --version` is below 20, do not force-install; use nvm/fnm or ask the user.

### 2.2 Install Rokit and the pinned Rojo

**Check Rokit:**

```powershell
rokit --version
```

```bash
rokit --version
```

If missing, install Rokit once per machine.

**Windows (PowerShell):**

```powershell
Invoke-RestMethod https://raw.githubusercontent.com/rojo-rbx/rokit/main/scripts/install.ps1 | Invoke-Expression
```

**macOS / Linux:**

```bash
curl -sSf https://raw.githubusercontent.com/rojo-rbx/rokit/main/scripts/install.sh | bash
```

Open a new terminal afterwards so `rokit` is on `PATH`. To use it immediately in the current process without restarting your shell (assuming the default install directory):

```powershell
# Windows PowerShell
$env:PATH = "$env:USERPROFILE\.rokit\bin;$env:PATH"
rokit --version
```

```bash
# macOS / Linux (bash or zsh)
export PATH="$HOME/.rokit/bin:$PATH"
rokit --version
```

An existing machine may have an older **Aftman** install whose `~/.aftman/bin` entry is earlier on `PATH`; see [§4.1](#41-rojo-resolves-to-aftman-or-prints-an-aftman-error). That is a path-precedence problem, not a reason to delete Aftman.

Now install the repo-pinned Rojo from the **repository root** (same command in PowerShell, bash, and zsh):

```text
rokit install
```

This reads `rokit.toml` and installs `rojo-rbx/rojo@7.8.1`.

**Check the CLI version and executable:**

```powershell
rojo --version
(Get-Command rojo).Source
where.exe rojo
```

```bash
# macOS / Linux
rojo --version
command -v rojo
which -a rojo 2>/dev/null || true
```

- `rojo --version` must print **`Rojo 7.8.1`**.
- Prefer the resolved path under `%USERPROFILE%\.rokit\bin\rojo.exe` (Windows) or `$HOME/.rokit/bin/rojo` (macOS/Linux). On Windows, if `(Get-Command rojo).Source` reports `C:\Users\<you>\.aftman\bin\rojo.exe` and the version is still `7.8.1` via `aftman.toml`, it can run, but fix the PATH order as described in [§4.1](#41-rojo-resolves-to-aftman-or-prints-an-aftman-error) so the Rokit pin is authoritative. On macOS/Linux, if `type -a rojo` lists an older Aftman shim or standalone binary before `$HOME/.rokit/bin/rojo`, fix the PATH order the same way.
- If the command prints an **Aftman error** or a different version (`7.7.1`, etc.), do not continue: follow [§4.1](#41-rojo-resolves-to-aftman-or-prints-an-aftman-error) and [§4.3](#43-wrong-rojo-version-or-aftman-error).

Now install the Rojo Studio plugin (once per machine; this overwrites an older Rojo plugin file). The command is the same in every shell:

```powershell
rojo plugin install
```

`rojo plugin install` locates Roblox Studio and writes `RojoManagedPlugin.rbxm` into Studio's Plugins folder. **Check** the file exists:

```powershell
# Windows (PowerShell)
Get-ChildItem "$env:LOCALAPPDATA\Roblox\Plugins" -Filter "Rojo*.rbxm" | Select-Object Name, Length, LastWriteTime
```

```bash
# macOS (standard Roblox Studio install)
ls -l "$HOME/Library/Application Support/Roblox/Plugins"/Rojo*.rbxm
```

```bash
# Linux: Studio is not natively supported; find the Plugins folder for the user's Wine/Sober setup.
# Ask the user where Studio stores plugins, then check there for RojoManagedPlugin.rbxm, for example:
find "$HOME" -name 'RojoManagedPlugin.rbxm' 2>/dev/null
```

- On Windows the list should include `RojoManagedPlugin.rbxm` (this repo's install also left an older `Rojo.rbxm`).
- On macOS the standard location is `~/Library/Application Support/Roblox/Plugins`; if `rojo plugin install` reports Studio was not found, confirm Studio is installed in `/Applications` and signed in once, or ask the user to check Studio's **Plugins** tab.
- On Linux, `rojo plugin install` may fail to locate Studio at all because Roblox Studio is unsupported natively; in that case report it and ask the user to install the Rojo plugin from their Studio/Wine/Sober environment. The Node build and Rojo CLI/server steps still run natively on Linux.
- If Studio was already open before installing, restart Studio or confirm **Plugins → Rojo** appears. The Studio plugin version label can differ from the CLI version (for example a 7.7.1-era plugin connected to a 7.8.1 server); the CLI version pinned by this repo is what `rojo --version` reports.

### 2.3 Install Node dependencies (`roblox-ts`, TypeScript, typings, lint)

From the repository root, use the lockfile — do **not** run `npm init roblox-ts` or manually `npm i -D roblox-ts ...` on this repo:

```powershell
npm ci
```

`npm ci` installs the exact dependency versions recorded in `package-lock.json`, including:

| Package | Version in this project (verified) | Purpose |
|---|---|---|
| `roblox-ts` | `3.0.0` | TypeScript-to-Luau compiler |
| `typescript` | `5.9.3` (range `^5.9.3` in `package.json`) | Compiler host; pinned below the TypeScript 7 peer conflict |
| `@rbxts/types` | `1.0.966` | Roblox engine typings |
| `@rbxts/compiler-types` | `3.0.0-types.0` | roblox-ts/compiler globals |
| `@typescript-eslint/*` | `8.76.0` | ESLint TypeScript support |
| `eslint` | `10.17.0` | Flat-config linter |
| `eslint-plugin-roblox-ts` | `1.5.0` | roblox-ts lint rules |
| `prettier` | `3.10.3` | Formatter |

Why `npm ci` and not an ad-hoc install: installing `typescript` unpinned currently resolves to **TypeScript 7.x**, while `@typescript-eslint/parser@8.x` declares a peer range of `>=4.8.4 <6.1.0`, causing `npm error ERESOLVE`. The committed lockfile/package ranges avoid that conflict. Do not bypass this with `--force` or `--legacy-peer-deps`; see [§4.5](#45-npm-install-fails-with-eresolve-typescript-7-vs-typescript-eslint). `npm init roblox-ts` is interactive and can overwrite config; it is only for creating a brand-new project, not this clone.

**Check:**

```powershell
npm ls roblox-ts typescript @rbxts/types @rbxts/compiler-types --depth=0
```

Expected top-level rows include `roblox-ts@3.0.0`, `typescript@5.9.3`, `@rbxts/types@1.0.966`, `@rbxts/compiler-types@3.0.0-types.0`, and the command exits `0` with no `UNMET DEPENDENCY`/peer errors. If `npm ci` fails, stop and read [§4.5](#45-npm-install-fails-with-eresolve-typescript-7-vs-typescript-eslint) — do not edit `package-lock.json` by hand.

### 2.4 Install the VS Code extensions (optional for hosting, recommended)

If `code` is on `PATH`:

```powershell
# Windows (PowerShell)
code --version
code --install-extension roblox-ts.vscode-roblox-ts
code --install-extension dbaeumer.vscode-eslint
code --list-extensions | Select-String -Pattern "roblox-ts|eslint"
```

```bash
# macOS / Linux
code --version
code --install-extension roblox-ts.vscode-roblox-ts
code --install-extension dbaeumer.vscode-eslint
code --list-extensions | grep -E "roblox-ts|eslint"
```

If VS Code/`code` is not installed, skip and report that the optional editor extensions were not installed; the build and Rojo server do not require VS Code. On macOS, if VS Code is installed but `code` is not found, install the shell command via VS Code's **Shell Command: Install 'code' command in PATH**. On Linux, the same command is available from VS Code or your package's `code` binary.

Why the roblox-ts extension matters: it is the language service, not just syntax colouring. It hides cross-boundary imports from intellisense (a `server/` file cannot see `client/` code), warns about cross-boundary imports that are not `import type`, hides `@hidden`/deprecated entries, and adds a compiler status button. `npm run build` catches only one direction of boundary violation — importing a server file from `shared/` or `client/` fails with `Cannot import a server file from a shared or client location!`; the opposite direction can compile and fail at runtime, and the extension is what warns about it. `.vscode/extensions.json` lists both extensions so VS Code also offers them on first open.

### 2.5 Compile once before starting the dev loop

Run the build from the repository root:

```powershell
# Windows (PowerShell)
npm run build
Write-Host "EXIT=$LASTEXITCODE"
```

```bash
# macOS / Linux
npm run build
echo "EXIT=$?"
```

This invokes `node node_modules/roblox-ts/out/CLI/cli.js` (see `package.json`; using the JS path avoids the `rbxtsc.cmd` shim and behaves identically in PowerShell, cmd, bash, and CI).

**Check:** exit code is **`0`**, and generated output exists:

```powershell
# Windows (PowerShell)
Get-ChildItem out, include -Recurse -File
```

```bash
# macOS / Linux
find out include -type f | sort
```

Expected files include `out/server/main.server.luau`, `out/client/main.client.luau`, `out/shared/logger.luau`, `include/RuntimeLib.lua`, `include/Promise.lua`, and `out/tsconfig.tsbuildinfo`. `out/` and `include/` are generated and gitignored; this command works in every shell:

```text
git status --short
```

must not list `out/`, `include/`, or `node_modules/`. If the build fails, see [§4.6](#46-build-fails-with-ts6059-or-ts2344-or-incremental-state-looks-corrupt). Do not edit emitted `.luau` files.

### 2.6 Start watch and serve (two long-running processes)

These must stay running in separate terminals/background sessions while developing:

**Terminal 1 — recompile on save (same command on Windows, macOS, and Linux):**

```text
npm run watch
```

Expected output:

```text
Starting compilation in watch mode...
Found 0 errors. Watching for file changes.
```

**Terminal 2 — serve `out/` to Studio (from the repository root; same command on all platforms):**

```text
rojo serve
```

Expected output:

```text
Rojo server listening:
  Address: localhost
  Port:    34872

Visit http://localhost:34872/ in your browser for more information.
```

**Check the server responds** (in a third command/session while both are running):

```powershell
# Windows (PowerShell)
(Invoke-WebRequest -UseBasicParsing http://localhost:34872/ -TimeoutSec 5).StatusCode
```

```bash
# macOS / Linux
curl -fsS -o /dev/null -w "%{http_code}\n" http://localhost:34872/
```

It must print `200`. Also confirm both processes are still alive; if your agent runner kills background commands when a turn ends, start them in persistent terminals or tell the user exactly how to keep them running, and report that they were not left running.

**Important:** while `npm run watch` is running, do **not** run `npm run build` against the same `out/`. To do a one-off build later, stop watch first, run `npm run build`, then restart watch. Running two compilers at once corrupts `out/tsconfig.tsbuildinfo` and can produce phantom type errors.

### 2.7 Connect Roblox Studio and verify the smoke output

**Platform note:**

- **Windows** and **macOS**: Roblox Studio is natively supported; install it from <https://create.roblox.com/> and sign in.
- **Linux**: Roblox Studio is **not officially supported** by Roblox. The Node build and Rojo CLI/server steps (`§2.1`–`§2.6`) work natively on Linux, but to open Studio and verify runtime behaviour the user needs a supported Windows/macOS machine or a community Wine/Sober setup. Do not attempt to install unsupported runtime tooling on your own; ask the user where Studio is and whether they want to run the Play verification there. If no supported Studio is available, report the exact outstanding Studio verification and do not claim the smoke output was observed.

These steps need Roblox Studio (and typically the user). If you can operate Studio, do this; otherwise hand these exact steps to the user and mark runtime verification as outstanding — never claim you saw output you did not observe.

1. Open the place in Roblox Studio. The account must already be signed in (the agent cannot sign in).
2. Open the **Rojo** plugin → **Connect** (defaults to `127.0.0.1:34872`).
3. Press **Play**.
4. Look in Studio's **Output** window. Both entry points must print:
   ```text
   server up
   client up
   ```
   `src/server/main.server.ts` logs `server up` and `src/client/main.client.ts` logs `client up`, both through `src/shared/logger.ts`.
5. **Prove the sync, not just the connection:** change a `logInfo` line in `src/server/main.server.ts` or `src/client/main.client.ts`, save it while `npm run watch` is running, and confirm the new text appears in Studio Output after recompile/re-run. If it does not appear, `npm run watch` did not recompile or the Rojo plugin is disconnected — do not debug game code until the sync is confirmed.
6. Restore any temporary smoke-test edit unless the change was requested.

Evidence-specific notes: Studio Output is ground truth; on Windows, Studio's latest log under `%LOCALAPPDATA%\Roblox\logs\` records `[FLog::CreatorOutput] server up` and `[FLog::CreatorOutput] client up` on a successful Play test. A green `npm run build` and an HTTP 200 from Rojo prove compilation and server reachability only; neither proves Studio received or ran the scripts.

---

## 3. Verification checklist

Do not report setup complete until every applicable line passes:

- [ ] Started from the repository root; all committed manifests (`package.json`, `package-lock.json`, `tsconfig.json`, `default.project.json`, `rokit.toml`, `aftman.toml`) exist; pre-existing `git status` changes were preserved.
- [ ] `git --version` works.
- [ ] `node --version` → **20 LTS or newer**; `npm --version` works (verified on Node `v24.21.0`, npm `11.19.0`).
- [ ] `rokit --version` works.
- [ ] `rokit install` completed from the repo root.
- [ ] `rojo --version` → **Rojo 7.8.1**, and the resolved executable is the Rokit-managed one (or a compatible Aftman shim with the repo's pinned `aftman.toml`; see §4.1).
- [ ] `rojo plugin install` completed; `RojoManagedPlugin.rbxm` exists in Studio's plugins folder (Windows: `%LOCALAPPDATA%\Roblox\Plugins`; macOS: `~/Library/Application Support/Roblox/Plugins`; Linux: the user's Studio/Wine/Sober plugins folder, if applicable).
- [ ] `npm ci` completed; `npm ls roblox-ts typescript @rbxts/types @rbxts/compiler-types --depth=0` is clean with no peer errors.
- [ ] VS Code extensions installed if `code` is available (optional; report if skipped).
- [ ] `npm run build` → exit code `0`; `out/` and `include/` generated; `git status` shows no `out/`, `include/`, or `node_modules/`.
- [ ] `npm run watch` starts and stays up with `Found 0 errors. Watching for file changes.`
- [ ] `rojo serve` starts and listens on `127.0.0.1:34872`; HTTP check returns `200`.
- [ ] Studio (Windows/macOS, or user-provided Wine/Sober on Linux): Rojo plugin connects; pressing Play prints `server up` and `client up`; a saved change appears in Studio Output. If Linux has no supported Studio, mark this runtime check outstanding rather than claiming it passed.
- [ ] No generated file was hand-edited; no source/config/dependency files were changed solely for setup.

---

## Troubleshooting

For an ordered agent-facing checklist covering the whole development loop — `npm run watch`, Rojo CLI version and server, Studio Rojo plugin version/connection, and VS Code's workspace TypeScript version — see [`instructions/troubleshooting.md`](instructions/troubleshooting.md). The sections below cover the specific underlying tool failures.

### 4.1 `rojo` resolves to Aftman or prints an Aftman error

**What happened on this project:** Rokit was installed and `rokit --version` worked, but `rojo --version` failed with:

```text
Aftman error: Tried to run an Aftman-managed version of rojo, but no aftman.toml files list this tool.
To run rojo from this directory, add it to one of these files:
- C:\Users\<you>\.aftman\aftman.toml
```

Cause: an older Aftman installation left `C:\Users\<you>\.aftman\bin\rojo.exe` on the user `PATH`, **ahead of** `C:\Users\<you>\.rokit\bin`. Windows runs the first matching `rojo.exe`. The Aftman `rojo.exe` is a shim: it looks for an `aftman.toml` in the current directory/ancestors and errors if none lists Rojo. At the time, this repo only had `rokit.toml`, so the shim errored. Also, an already-open terminal keeps the `PATH` it inherited at launch, so fixing the registry/user `PATH` does not change existing terminals until they restart.

**Diagnose (Windows, PowerShell):**

```powershell
Get-Command rojo -All | Select-Object Source
where.exe rojo
[Environment]::GetEnvironmentVariable("Path", "User") -split ';'
```

**Diagnose (macOS / Linux, bash or zsh):**

```bash
type -a rojo
which -a rojo 2>/dev/null || true
printf '%s\n' "$PATH" | tr ':' '\n'
```

Typical bad ordering shows the Aftman bin directory (`%USERPROFILE%\.aftman\bin` on Windows, `$HOME/.aftman/bin` or `/usr/local/bin` on macOS/Linux) before the Rokit bin directory (`%USERPROFILE%\.rokit\bin` or `$HOME/.rokit/bin`). On Windows, `(Get-Command rojo).Source` reports `C:\Users\<you>\.aftman\bin\rojo.exe`; on macOS/Linux, `type -a rojo` lists the earlier binary first. The same precedence rule applies on macOS/Linux: the shell runs the first `rojo` found on `PATH`, so a different older shim or standalone binary earlier on `PATH` can shadow Rokit.

**Immediate fix for the current terminal:**

```powershell
$env:PATH = "$env:USERPROFILE\.rokit\bin;$env:PATH"
(Get-Command rojo).Source   # should be ...\.rokit\bin\rojo.exe
rojo --version              # Rojo 7.8.1
```

```bash
# macOS / Linux
export PATH="$HOME/.rokit/bin:$PATH"
command -v rojo
rojo --version
```

**Persistent fix (Windows User PATH):** move `%USERPROFILE%\.rokit\bin` ahead of `%USERPROFILE%\.aftman\bin` in the user `PATH`. You can do this in **System Properties → Environment Variables** by editing the `Path` user variable, or from PowerShell (this preserves existing entries; it does not delete anything):

```powershell
$rokit = Join-Path $env:USERPROFILE ".rokit\bin"
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$rest = @($userPath -split ';' | Where-Object { $_ -and $_.TrimEnd('\') -ine $rokit.TrimEnd('\') })
[Environment]::SetEnvironmentVariable("Path", (@($rokit) + $rest) -join ';', "User")
([Environment]::GetEnvironmentVariable("Path", "User") -split ';') | ForEach-Object { $_ }
```

Then **open a new terminal** — or fully restart VS Code/Windows Terminal, because running apps and their terminals inherit their environment at launch. (A running terminal's `$env:PATH` is not rewritten by the registry change; apply the immediate fix there.)

**Persistent fix (macOS / Linux shell profile):** make sure the Rokit bin directory is prepended **before** any Aftman or standalone Rojo directory in the file your shell reads on startup — `~/.zshrc` on macOS (default zsh), or `~/.bashrc` / `~/.bash_profile` / `~/.profile` on Linux depending on your shell:

```bash
# Add to the shell profile (~/.zshrc on macOS; ~/.bashrc on most Linux desktops).
# Prepend so it wins over ~/.aftman/bin or /usr/local/bin.
export PATH="$HOME/.rokit/bin:$PATH"
```

Then open a new terminal (or `source ~/.zshrc` / `source ~/.bashrc` in the current one) and verify `command -v rojo` and `rojo --version`. If a shell was started before the profile edit, its `PATH` is still the old one; either source the profile or apply the immediate `export PATH=...` above. Do not delete `~/.aftman` or another project's tools: other projects on the same machine may rely on them.

**Repo-level compatibility:** this repository also commits `aftman.toml` pinning `rojo-rbx/rojo@7.8.1`, so even a stale terminal that resolves the Aftman shim from inside this repo selects Rojo 7.8.1. Keep `aftman.toml` and `rokit.toml` in sync. `rokit install` still reads `rokit.toml`; run it from the repository root.

**Check after fixing:** `rojo --version` prints `Rojo 7.8.1` and, in a fresh terminal, `where.exe rojo` (Windows) or `type -a rojo` / `which -a rojo` (macOS/Linux) lists the Rokit path first.

### 4.2 `rojo` is not recognized / command not found

Rokit's bin directory is not on the current process `PATH`, or Rokit was just installed in a terminal that predates the install. Open a new terminal, or prepend the directory in the current one:

```powershell
# Windows
$env:PATH = "$env:USERPROFILE\.rokit\bin;$env:PATH"
rojo --version
```

```bash
# macOS / Linux
export PATH="$HOME/.rokit/bin:$PATH"
rojo --version
```

If it still fails, re-run `rokit install` from the repository root and confirm `rokit.toml` exists. macOS/Linux note: ensure `$HOME/.rokit/bin` is in your shell profile ahead of other tool directories; if the install script placed Rokit elsewhere, run `rokit --version` and check the installer's reported path or reload your shell.

### 4.3 Wrong Rojo version or Aftman error

- The repo pins **7.8.1** in both `rokit.toml` and `aftman.toml`. Do not change the pin to silence a warning.
- Check which binary ran: Windows `(Get-Command rojo -All).Source`; macOS/Linux `type -a rojo` or `which -a rojo`. A `7.7.1` result usually means the Aftman shim won PATH precedence and found a parent/sibling project's `aftman.toml` (for example another cloned repo pinned to 7.7.1), or a standalone cached Rojo is earlier on PATH. This can happen on all platforms if another project or a previous manual install put a different binary earlier on PATH. Fix PATH order per §4.1; do not remove other projects' manifests.
- `rojo --version` (CLI) is the project-pinned tool. The Studio plugin shows its own version and can differ. A plugin update prompt is not proof that the CLI version is wrong; verify the CLI with `rojo --version` first. If the Studio plugin version and the CLI version differ, make them match: run `rojo plugin install` from the repository root with the pinned CLI active, fully close and reopen Studio, and reconnect the plugin. Do not change the repository pins to match a stale plugin.

### 4.4 `rojo serve` does not start, port 34872 is in use, or Studio cannot connect

- Confirm you are running from the repository root (the directory containing `default.project.json` and `out/`).
- Check what is listening on 34872:

  ```powershell
  # Windows
  Get-NetTCPConnection -LocalPort 34872 -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, OwningProcess
  ```

  ```bash
  # macOS
  lsof -nP -iTCP:34872 -sTCP:LISTEN

  # Linux (lsof or ss)
  lsof -nP -iTCP:34872 -sTCP:LISTEN 2>/dev/null || ss -ltnp 'sport = :34872'
  ```

  If a previous `rojo` process that **you or the user** started is still running, stop that specific process ID (`Stop-Process -Id <PID>` on Windows; `kill <PID>` on macOS/Linux) or ask the user to stop it. Never kill an unrelated process or Studio without permission; if another application owns the port, report the conflict rather than editing config.
- Validating the server: `rojo serve` should print `Rojo server listening` with `localhost` and `34872`, and the HTTP check in §2.6 must return `200`. If it prints listening but HTTP fails, report both facts and inspect the server process/logs.
- In Studio: the plugin connects to `127.0.0.1:34872` by default. Confirm the plugin file exists (`rojo plugin install`), reopen Studio if it was running before the plugin was installed, and choose **Rojo → Connect**. A red "disconnected" warning appears in Studio if the HTTP/WebSocket server stops (for example if `rojo serve` crashed or was stopped); keep `rojo serve` alive while connected. On Linux, verify Studio is running in the user's supported Wine/Sober environment and that its plugin folder received `RojoManagedPlugin.rbxm`; if Studio cannot run there, report the runtime check as outstanding.

### 4.5 npm install fails with ERESOLVE (TypeScript 7 vs @typescript-eslint)

Symptom seen while building this repo:

```text
npm error ERESOLVE unable to resolve dependency tree
...
npm error Found: typescript@7.1.2
npm error Could not resolve dependency:
npm error peer typescript@">=4.8.4 <6.1.0" from @typescript-eslint/parser@8.76.0
```

Cause: an unpinned `npm i -D typescript` installed the latest major (TypeScript 7.x), while the installed `@typescript-eslint/parser` does not accept it yet. This repository pins `typescript: "^5.9.3"` and `package-lock.json` resolves **5.9.3**.

Fix:

1. Use `npm ci` from the repo root; do not run the older ad-hoc `npm i -D roblox-ts typescript ...` command on this clone.
2. Do not use `--force` or `--legacy-peer-deps` to mask the conflict.
3. If you accidentally modified `package.json` or `package-lock.json` while trying to install, restore those files from the committed checkout (only if those are your changes, not the user's pre-existing changes) and run `npm ci` again.
4. Never hand-edit `package-lock.json`; if a future dependency change needs a newer TypeScript/eslint pairing, resolve it deliberately with the user and commit the updated lockfile.

### 4.6 Build fails with TS6059 or TS2344, or incremental state looks corrupt

- **`error TS6059: File '.../eslint.config.ts' is not under 'rootDir' '.../src'`** (often followed by a `TS2344` error inside `node_modules/@eslint/plugin-kit`): the compiler was not told to include only `src`, so it pulled root config and `node_modules` type files into the program. The committed `tsconfig.json` has `"include": ["src"]`; do not remove it. Restore the committed `tsconfig.json` if it was lost/changed. Do not edit generated files or `node_modules`.
- **Phantom type errors after running watch and build together:** stop both compiler processes, delete only the generated build-info file, and rebuild once:

  ```powershell
  # Windows (PowerShell)
  Remove-Item out\tsconfig.tsbuildinfo -ErrorAction SilentlyContinue
  npm run build
  ```

  ```bash
  # macOS / Linux
  rm -f out/tsconfig.tsbuildinfo
  npm run build
  ```

  Then restart `npm run watch` only after the one-off build completes.
- **`include/` is missing:** `npm run build` has not run successfully; run it and read the errors verbatim. `include/RuntimeLib.lua` and `include/Promise.lua` are generated by the build, never edit or commit them.
- Keep `tsconfig.json`'s `noLib`, JSX factory trio, `rootDir: "src"`, `outDir: "out"`, `baseUrl: "src"`, and incremental settings; roblox-ts requires them and they are committed.

### 4.7 ESLint reports CRLF (`Delete ␍`) errors on Windows

`.prettierrc` and `.vscode/settings.json` use LF (`"files.eol": "\n"`). Newly created/edited files with Windows CRLF can make `npx eslint ...` fail through `eslint-plugin-prettier` (`Delete ␍`). The same can happen on macOS/Linux if files are copied/checked out with Windows line endings. Format the source files through the committed toolchain (same command works in PowerShell and bash/zsh):

```text
npx prettier --write "src/**/*.ts"
npx eslint src/shared/logger.ts src/server/main.server.ts src/client/main.client.ts
```

Do not disable Prettier/CRLF rules or edit `eslint.config.ts` to work around it.

### 4.8 Studio shows no Output / save does not arrive

- Check `npm run watch` is still alive and printed no compile errors; it must be the thing compiling while you edit.
- Check `rojo serve` is still alive and the HTTP endpoint returns `200`.
- In Studio, reopen the Rojo plugin and reconnect; then press Play again.
- Confirm the generated Luau is fresh: `out/server/main.server.luau`, `out/client/main.client.luau`, and `out/shared/logger.luau` should exist with a recent timestamp.
- Only after sync is confirmed, begin debugging game code. A green build does not prove Studio ran the scripts.

### 4.9 Other known gotchas

- **`globIgnorePaths` is not optional** in `default.project.json`: without `"**/package.json"` and `"**/tsconfig.json"` in `globIgnorePaths`, Rojo tries to mount those files into the Roblox DataModel as instances. Keep the committed file intact.
- **Do not run `npm init roblox-ts` on this clone.** It already wrote `tsconfig.json`/`default.project.json` historically; the committed versions are authoritative. Running it again is interactive and may overwrite them.
- **`out/`, `include/`, `node_modules/`, and `*.tsbuildinfo` must never be committed.** `.gitignore` already excludes them; verify with `git status --short` after setup.
- **`PATH` changes require a new process (all OSes).** After installing Node or Rokit, or changing User PATH/shell profile, open a new terminal or restart VS Code/Windows Terminal. On Windows, a shell already open keeps its inherited `$env:PATH`; on macOS/Linux, run `source ~/.zshrc` / `source ~/.bashrc` or open a new shell so the profile reloads. Use `hash -r` in bash/zsh if a cached command path is stale.
- **Jest/Studio-driving tests** are not part of setup. Never run them without explicit authorization; reading tests later is fine, but they drive Studio.

---

## 5. Committed project reference (verify — do not recreate)

These files are already committed. This section records why they are shaped this way and what not to "clean up" during setup.

### `tsconfig.json`

```json
{
	"compilerOptions": {
		"allowSyntheticDefaultImports": true,
		"jsx": "react",
		"jsxFactory": "React.createElement",
		"jsxFragmentFactory": "React.Fragment",
		"module": "commonjs",
		"moduleResolution": "Node",
		"noLib": true,
		"resolveJsonModule": true,
		"experimentalDecorators": true,
		"forceConsistentCasingInFileNames": true,
		"moduleDetection": "force",
		"strict": true,
		"target": "ESNext",
		"typeRoots": ["node_modules/@rbxts", "node_modules/@flamework"],
		"plugins": [{ "transform": "rbxts-transformer-flamework" }],

		"rootDir": "src",
		"outDir": "out",
		"baseUrl": "src",
		"incremental": true,
		"tsBuildInfoFile": "out/tsconfig.tsbuildinfo"
	},
	"include": ["src"]
}
```

- `noLib` and the `jsx` trio are required by roblox-ts — do not "clean them up".
- `baseUrl: "src"` makes `shared/foo` an import path from anywhere.
- `"include": ["src"]` prevents `eslint.config.ts` and `node_modules` type files from being compiled into the `rootDir` program (`TS6059` / `TS2344` errors otherwise).
- `"node_modules/@flamework"` is in `typeRoots` and `rbxts-transformer-flamework` is configured for the installed Flamework stack; keep both when updating the stack (see §6).

### `default.project.json`

Rojo's map from disk to the Roblox DataModel:

```json
{
	"name": "my-project",
	"globIgnorePaths": ["**/package.json", "**/tsconfig.json"],
	"tree": {
		"$className": "DataModel",
		"ServerScriptService": {
			"$className": "ServerScriptService",
			"TS": { "$path": "out/server" }
		},
		"ReplicatedStorage": {
			"$className": "ReplicatedStorage",
			"rbxts_include": {
				"$path": "include",
				"node_modules": {
					"$className": "Folder",
					"@rbxts": { "$path": "node_modules/@rbxts" },
					"@flamework": { "$path": "node_modules/@flamework" }
				}
			},
			"TS": { "$path": "out/shared" }
		},
		"StarterPlayer": {
			"$className": "StarterPlayer",
			"StarterPlayerScripts": {
				"$className": "StarterPlayerScripts",
				"TS": { "$path": "out/client" }
			}
		},
		"Workspace": { "$className": "Workspace" }
	}
}
```

- `rbxts_include` → `include` is where the compiler puts `RuntimeLib.lua` and `Promise.lua`. It is generated on every build; **never edit it and never commit it.**
- The `@rbxts` and `@flamework` mounts under `node_modules` are how runtime packages (`@rbxts/fusion-3.0`, `@rbxts/big-ui`, Flamework, etc.) reach the game.
- A child with the same name does **not** override what the folder's own `$path` already provides — Rojo mounts both. If you ever need to override one generated file, add a `globIgnorePaths` entry to hide the original.

### `.gitignore`, `.prettierrc`, `eslint.config.ts`, `.vscode/`

`.gitignore`:

```text
/node_modules
/out
/include
*.tsbuildinfo
```

`.prettierrc`:

```json
{
	"printWidth": 120,
	"tabWidth": 4,
	"trailingComma": "all",
	"useTabs": true
}
```

`eslint.config.ts` (flat config — ESLint 9 and 10):

```ts
import roblox from "eslint-plugin-roblox-ts";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import prettier from "eslint-plugin-prettier/recommended";

export default [
	{
		files: ["**/*.ts", "**/*.tsx"],
		plugins: { "@typescript-eslint": tsPlugin },
		rules: tsPlugin.configs.recommended.rules,
	},
	roblox.configs.recommended,
	prettier,
	{ ignores: ["out/**", "include/**"] },
];
```

`.eslintrc` is the legacy format; **ESLint 10 refuses it outright** ("ESLint couldn't find an eslint.config.* file"). `roblox.configs.recommended` brings its own `@typescript-eslint/parser` and `parserOptions` — do not add the parser again. `jiti` in `devDependencies` lets ESLint load the `.ts` config. Verified: `npx eslint src/shared/logger.ts` runs both rule sets.

`.vscode/extensions.json`:

```json
{
	"recommendations": ["roblox-ts.vscode-roblox-ts", "dbaeumer.vscode-eslint"]
}
```

`.vscode/settings.json`:

```json
{
	"files.eol": "\n",
	"[typescript]": {
		"editor.defaultFormatter": "dbaeumer.vscode-eslint",
		"editor.formatOnSave": true
	},
	"eslint.run": "onType",
	"eslint.format.enable": true,
	"js/ts.tsdk.path": "node_modules/typescript/lib"
}
```

The last line makes VS Code use the project's TypeScript instead of its bundled one — **this is the difference between the editor agreeing with `npm run build` and disagreeing with it.** Also set `eslint.useFlatConfig` to `true` if the extension asks.

### Source layout and smoke entry points

`out/` mirrors `src/` exactly, and `default.project.json` mounts each folder. So the layout *is* the DataModel:

```text
src/
  client/
    main.client.ts      → StarterPlayer.StarterPlayerScripts.TS.main  (runs on the client)
  server/
    main.server.ts      → ServerScriptService.TS.main                (runs on the server)
  shared/               → ReplicatedStorage.TS                       (both sides)
  types/                → ambient .d.ts, never emitted
```

- **`.client.ts` / `.server.ts` suffixes decide the script type.** A `.server.ts` under `client/` will not be a LocalScript; put server-only code in `server/`.
- `shared/` is the only folder both sides can `require`. Anything that both `main.server.ts` and `main.client.ts` import belongs there.
- `src/types/` is for `.d.ts` declarations only. It compiles to nothing.

Smoke-test entry points:

```ts
// src/server/main.server.ts
import { logInfo } from "shared/logger";
logInfo("server up");
```

```ts
// src/client/main.client.ts
import { logInfo } from "shared/logger";
logInfo("client up");
```

`npm run build` must be green before reporting setup or code work; after a build, `git diff --stat <generated manifest>` (when a manifest is committed) must be silent unless decorators/dependencies intentionally changed.

---

## 6. Required target stack and test harness

**These are not architecturally optional.** Flamework, Fusion 3, and big-ui are fixed stack choices required for Don't Spill It!, and they are installed and wired in this checkout (`package.json`, `package-lock.json`, `tsconfig.json`, `default.project.json`, and the generated `flamework.build`). Plain Node Jest + ts-jest is installed and configured for pure-module tests (`npm test`, tests in `tests/`); `jest-roblox`/Studio-driving packages are not installed yet.

The commands and wiring below are the reference for recreating or upgrading the stack. Do not replace these frameworks with alternatives. Dependency changes remain implementation changes: let npm manage `package-lock.json` and commit build-produced manifest changes without hand-editing them.

### Target stack — Flamework (dependency injection; installed and wired)

```powershell
npm i @flamework/core @flamework/components
npm i -D rbxts-transformer-flamework
```

Add the transformer to `tsconfig.json`:

```json
"typeRoots": ["node_modules/@rbxts", "node_modules/@flamework"],
"plugins": [{ "transform": "rbxts-transformer-flamework" }]
```

and mount `@flamework` under `rbxts_include.node_modules` in `default.project.json`:

```json
"@flamework": { "$path": "node_modules/@flamework" }
```

`npm run build` writes **`flamework.build`** at the repo root. **Commit it.** It is the decorator manifest; it changes only when a decorated class or its dependencies change, and `git diff --stat flamework.build` being silent after a refactor is how you confirm you did not change the graph. Never hand-edit it.

### Target stack — Fusion 3 and big-ui (installed)

```powershell
npm i @rbxts/fusion-3.0 @rbxts/big-ui
```

Fusion is SolidJS-style fine-grained reactivity, not React: a `Computed`'s dependencies are the `use()` calls that actually ran, and a `Value` is read with `Fusion.peek` — there is no `.get()`. big-ui is Bootstrap-style, not a framework: props are fixed at construction, and changing contents means rebuilding the component.

### Tests — plain Node Jest (installed) and `jest-roblox` (not installed yet)

`npm test` runs the pure-module Jest + ts-jest suite in Node using `jest.config.js`, `tsconfig.test.json`, and `tests/`; test files stay outside the roblox-ts `src/` root and never compile into `out/`. No Studio session is involved. `tests/setup.cjs` provides a small `typeIs` shim for the roblox-ts type-guard macro used by the pure ledger.

### Tests — `jest-roblox` (used where present; not installed yet)

```powershell
npm i -D @rbxts/jest @isentinel/jest-roblox @isentinel/roblox-ts
```

A `jest.config.ts` at the repo root runs specs in a headless Studio (`backend: "studio-cli"`).

**One thing to know before you turn this on:** `jest-roblox` injects its own module system, which trips roblox-ts's "Invalid module access!" guard (the guard exists to catch two copies of `rbxts_include`). The fix is to vendor a patched `RuntimeLib.lua`:

1. Copy `include/RuntimeLib.lua` to `vendor/RuntimeLib.lua` after a build, and delete the guard from the copy.
2. In `default.project.json`, add `"**/RuntimeLib.lua"` to `globIgnorePaths` (to hide the generated one), and mount the vendored copy:
   ```json
   "rbxts_include": {
       "$path": "include",
       "RuntimeLib": { "$path": "vendor/RuntimeLib.lua" }
   }
   ```
   (Keep the existing `node_modules` child alongside `RuntimeLib` in the real file.)
3. Commit `vendor/RuntimeLib.lua`.

Verify with one spec before you migrate the suite. Without the patch, only the first spec file to import runs; every later one dies with `Invalid module access!`. **Never execute the Jest harness or any Studio-driving test without explicit user authorization.** Reading tests for stated behaviour is allowed; report what they claim without running them.
