# How I want VFX built

**Studio-authored templates that code clones, places and fires — never draws.** No `Color3` in code. The template *is* the look; code's job is only *which*, *when* and *where*.

## 1. The contract with a template is its name. Nothing else.

- Templates live in `ReplicatedStorage`, found by **walking the whole tree** for a descendant with that exact name. Where it sits — a `VFX` folder, an `Effects` folder, or no folder — is a thing a person moves. Never hard-code a path.
- Accept the name on **any of the three levels**: the part, the `Attachment` inside it, or the `ParticleEmitter` inside that. If it's on an attachment or emitter, resolve **upward to the nearest `BasePart`** — that's the thing that can be cloned and welded. A `Model` is accepted when there's no part in between.
- Require the **class** as well as the name. A `Folder`, `Sound` or `BillboardGui` with that name is not a template.
- **Inside the template, nothing is found by name.** Parts are walked by class (`BasePart`), emitters by class (`ParticleEmitter`). Rename anything inside, add a second emitter — all free, and both fire. Choosing the "real" one is not the code's call.
- A template with **no part** is still valid: make a carrier part, adopt the orphaned `Attachment`s into it, set it as `PrimaryPart`. A person shouldn't need to know which wrapper the cloner prefers.

## 2. Code decides which / when / where. The template decides colour, size, light, texture.

- **No `Color3`, `Texture`, `Size` or `Lifetime` writes in game code.** If it doesn't look right, the answer is a Studio edit.
- **Two looks are two templates; code only picks a name.** If a moment should read differently depending on who's watching, that's two templates and one comparison that picks the name. The file never tints.
- **Never mutate the template.** Always `Clone()`.
- **No tag, no registry.** Finding by name *is* the registry.

## 3. What every clone needs

1. Parts by class — **including the clone itself** if the template *is* a `BasePart` (`GetDescendants` skips the instance it's called on).
2. If none: carrier part, adopt orphans, `PrimaryPart`.
3. On every part:
   - `Anchored = true` for a stationary world burst; **or** `Anchored = false` + `Massless = true` + weld for a carrier on a body or moving object;
   - always `CanCollide = false`, `CanTouch = false`, `CanQuery = false`;
   - `Transparency = 1`, `CastShadow = false` — a carrier is not a picture, and an invisible part still casts a shadow.
4. **`CFrame` first, then `WeldConstraint`, then parent.** A weld holds the offset the parts already had.
5. **Parent the weld to the clone** so it dies with the thing it holds.
6. **`LockedToPart = true`** on emitters of a moving carrier — otherwise particles are born into the world and the body leaves its own burst behind.

## 4. Client or server: pick one deliberately

**Client-side (per-viewer):** the server publishes a fact; each client decides to draw. `Emit(count)` actually fires – a client has a renderer. Parent to `Workspace` on the client. Impact feedback, charge glow, a shockwave, a gust.

**Server-side (shared truth):** anything everyone must see identically — spawn poof, trail on a ball, aura on an object.
- **`Emit()` on the server is invisible.** No renderer; only replicated *properties* are simulated.
- Describe the burst with properties: `Rate = count / window`, `Enabled = true`, `Emit(count)` too (free; a `Rate = 0` one-shot needs it), then `Enabled = false` after `window`.
- **Count and window are separate questions**, and the window is a fixed time — not the template's `Lifetime`.
- `Enabled` is forced on for a server clone: a template left off produces nothing.
- Print the numbers **after** the overrides.

On the client, an `Enabled = false` emitter is opened for one frame then deferred back off, so `Emit` is never gated. Don't touch `Rate` on the client — that's the author's look decision.

## 5. Anchor to a real part, not an offset from the root

- **A fixed stud offset below the root puts the effect in the floor** — root-to-floor differs by rig type. Use a real part: chest (upper torso → lower torso → torso), then root/primary. A height derived from a part is right for R6, R15 and custom models at once; an offset is right for none.
- Effect belongs to **the world** → parent to `Workspace`, so it outlives the body. Effect belongs to **an object** → child of that object, dies with it for free.

## 6. Every clone has an owner and a deadline

- `Debris.AddItem(clone, lifetime)`. Never `task.delay` + `Destroy`.
- **One effect per body/object**: destroy the previous clone on it before making the new one.
- **One effect per owner**: an attached effect replaces any older one first.
- Lifetime covers the whole burst plus the longest particle life, and no longer.

## 7. Failure is never fatal, and never silent

- **Warn once per name** (not once per session — two missing mustn't swallow each other), **list what `ReplicatedStorage` holds** — absent, misspelt and unpublished are three fixes, one symptom.
- **Every exit prints a line** — no template, no anchor, no emitter are the same nothing from a seat.
- **One line when the effect actually runs**: body, anchor, position, part count, emitter count, texture — not behind a debug switch.
- **The bisect for "I see nothing"**: a debug switch draws the carrier as a bright cube where the clone is. Cube but no particles → template draws nothing; no cube → firing somewhere the viewer isn't.

## 8. Numbers and switches

- Named constants at the top, each marked **Placeholder** with the reason. Count, window, clone lifetime — three numbers, three jobs.
- `ENABLED` is a real switch: off means **no clone is made**, not one hidden.
- `DEBUG_SHOW_PART`: diagnostic, off before ship.

## 9. Subscribe to facts, do not derive them

- Listen to the **event** the server already publishes — not a poll, not `HealthChanged`, not an attribute difference.
- **One event per fact** — two subscriptions describing the same moment draw it twice.
- One effect per plain module, started once at boot. It changes no game state and sends nothing.
- **No `TweenService` and no second loop** animating what an existing loop already moves.

## Checklist

- [ ] Found by **name across the whole tree** — no hard-coded path?
- [ ] Name accepted on part, attachment or emitter, resolved upward?
- [ ] **No `Color3` / `Texture` / `Size` / `Lifetime` write** in game code?
- [ ] Parts and emitters inside the clone found **by class, not name**?
- [ ] Carrier invisible, non-interactive, massless, shadowless?
- [ ] `CFrame` **before** the weld; weld parented to the clone?
- [ ] `LockedToPart` true on emitters of a moving carrier?
- [ ] **Client or server — chosen, and the emit right for that side?** (`Emit` on client; `Rate × window` on server.)
- [ ] Anchor is a real part, not an offset below the root?
- [ ] Parented to `Workspace` if it outlives its body, to the object if not?
- [ ] Every clone on `Debris`; a second hit replaces the first?
- [ ] Missing template **warns once per name, lists `ReplicatedStorage`, and lets the game carry on**?
- [ ] One line that says the effect ran?
- [ ] **No new tag and no registry?**
- [ ] Subscribes to a published fact rather than deriving it?
- [ ] **Could this have been smaller?**
