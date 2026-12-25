// Client-only jump-wind presenter for the Super Jump passive. The server owns
// the buff and sees each Jumping humanoid state transition while that buff is
// active; it publishes one CombatAction fact per jump carrying the jumper's
// UserId. This module owns only presentation: it resolves the live character,
// finds the takeoff ground under the jumper, clones the Studio-authored
// "jumpWind" template at that world anchor, and fires a single burst. It
// changes no gameplay state, fires no remotes, and writes no attributes.
//
// The template is a takeoff puff, not a body aura. It stays in Workspace at the
// ground plane where the jump began, with anchored parts and no weld to the
// moving jumper, so the wind expands and falls away where the player launched
// instead of riding the body upward for the whole burst. That is the same
// anchoring rule as the Smite ground strike: a burst stuck to a moving body
// reads as an attached gadget and drags every particle through the jump arc
// rather than marking the takeoff point. LockedToPart is cleared on clone
// emitters because the carrier does not move; leaving it set would lock
// particles to the stationary part and fight their authored outward motion.
//
// The template is the look. Code finds it by exact name (case-insensitive)
// across the whole ReplicatedStorage tree, resolves attachments/emitters
// upward to a cloneable root, walks the clone by class rather than by internal
// names, and emits the authored burst once for every jump event. Nothing here
// writes Color3, Texture, Size, Lifetime, Rate, or Enabled: if the authored
// burst reads too strong or too short, that is a Studio edit, not a code patch.
//
// Per-jump, not per-buff: the effect is a one-shot burst whose deadline covers
// its emission window plus the template's longest particle lifetime. The buff
// expiry, body death, leaving, or a later jump replaces or outlives the clone
// through Debris and the owner map; no code waits at activation to fire once
// for the whole ten-second passive. Every client draws every jumper's wind,
// matching the shared multiplayer presentation model used by Smite and Shield.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	JUMP_WIND_ACTION_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");
const debris = game.GetService("Debris");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const combatActionInstance = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
assert(combatActionInstance.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
const CombatAction = combatActionInstance;

// The Studio-authored template's exact name is the lookup contract. Lookup
// lowercases both sides so a case-only rename does not silently break the wind
// while the full name must still match exactly (no prefix or substring match).
const JUMP_WIND_VFX_TEMPLATE_NAME = "jumpWind";

// Placeholder. Fixed time over which the one-shot emission window is expected
// to run before only particles at the end of their authored lifetime remain.
// The clone deadline below is this window plus the template's longest emitter
// Lifetime read at clone time: too short cuts the burst off mid-life; too long
// leaves an invisible carrier ghost after every particle has faded.
const JUMP_WIND_BURST_WINDOW_SECONDS = 0.25;

// Placeholder. How many particles the client asks each template emitter to
// release in its single one-shot burst. Each emitter keeps its own authored
// Rate/Lifetime/Size for looks; this only sizes the explicit burst request.
const JUMP_WIND_EMIT_COUNT = 12;

// Placeholder. Master switch: false makes no clone and installs no
// subscription, rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part
// as a bright neon shape at the clone's position. It is off before ship and
// never changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

// Placeholder. Maximum downward distance searched from the jumper's torso/root
// for the floor plane at takeoff. This is a search bound, not a vertical
// placement offset: the burst uses the actual ray hit position, so platforms
// and drops of different heights land on their real floor instead of a guessed
// stud offset that would sink into it or float above it on other rigs/levels.
const JUMP_WIND_GROUND_RAY_LENGTH = 1000;

// Torso/root parts used only to choose the ray origin and capture the jumper's
// takeoff position. The burst itself is never parented, welded, or locked to
// any of these parts: it is a stationary world puff under the takeoff point,
// and the ray origin only supplies a real position to cast downward from. Fall
// back from the chest to HumanoidRootPart, then character.PrimaryPart.
const TORSO_PART_NAMES = ["UpperTorso", "LowerTorso", "Torso"];
const ROOT_PART_NAME = "HumanoidRootPart";

interface GroundAnchor {
	readonly position: Vector3;
	readonly rayHit: boolean;
}

const visuals = new Map<Player, Instance>();
const warnedMissingTemplateNames = new Set<string>();
let started = false;

// Resolve a matching name to the thing that can be cloned. A BasePart is its
// own clone root; an Attachment or ParticleEmitter resolves upward to the
// nearest BasePart, or to a Model when no part sits between. Only these classes
// (plus Model as that resolution root) are templates: a Folder, Sound, or
// BillboardGui with the same name is not a template and must not be cloned.
function resolveTemplateRoot(candidate: Instance): Instance | undefined {
	if (candidate.IsA("BasePart") || candidate.IsA("Model")) {
		return candidate;
	}
	if (!candidate.IsA("Attachment") && !candidate.IsA("ParticleEmitter")) {
		return undefined;
	}
	let node: Instance | undefined = candidate.Parent;
	while (node !== undefined && node !== replicatedStorage) {
		if (node.IsA("BasePart") || node.IsA("Model")) {
			return node;
		}
		node = node.Parent;
	}
	return undefined;
}

function findTemplate(): Instance | undefined {
	const wantedName = string.lower(JUMP_WIND_VFX_TEMPLATE_NAME);
	// Walk the whole tree: where the template sits is a thing a person moves,
	// so no path is fixed in code and a template directly under ReplicatedStorage
	// is found just as well as one nested in an effects folder. The comparison
	// ignores case only; a prefix or a different name does not match.
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (string.lower(descendant.Name) !== wantedName) continue;
		const root = resolveTemplateRoot(descendant);
		if (root !== undefined) {
			return root;
		}
	}
	return undefined;
}

function describeReplicatedStorage(): string {
	const top = new Array<string>();
	for (const child of replicatedStorage.GetChildren()) {
		top.push(`${child.Name} (${child.ClassName})`);
	}
	// List template-class instances too: a wind template that was misspelt,
	// left unpublished, or moved under a new folder is otherwise hidden below
	// a folder name in the top-level list.
	const candidates = new Array<string>();
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (
			descendant.IsA("BasePart") ||
			descendant.IsA("Model") ||
			descendant.IsA("Attachment") ||
			descendant.IsA("ParticleEmitter")
		) {
			candidates.push(descendant.GetFullName());
		}
	}
	return `top=[${top.join(", ")}] templateClasses=[${candidates.join(", ")}]`;
}

// Warn once per missing template name, never once per session: two absent
// names must not swallow each other's report. The warn is not fatal and the
// game continues; every exit also prints a line so a silent no-show from a
// client can be traced to a missing template rather than guessed at.
function reportMissingTemplate(player: Player): void {
	logInfo(
		`[JumpWindVfx] exit=no_template player=${player.Name} userId=${player.UserId} name=${JUMP_WIND_VFX_TEMPLATE_NAME}`,
	);
	const key = string.lower(JUMP_WIND_VFX_TEMPLATE_NAME);
	if (warnedMissingTemplateNames.has(key)) {
		return;
	}
	warnedMissingTemplateNames.add(key);
	warn(
		`[JumpWindVfx] template not found name=${JUMP_WIND_VFX_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function findAnchorPart(character: Model): BasePart | undefined {
	for (const torsoName of TORSO_PART_NAMES) {
		const candidate = character.FindFirstChild(torsoName);
		if (candidate !== undefined && candidate.IsA("BasePart")) {
			return candidate;
		}
	}
	const root = character.FindFirstChild(ROOT_PART_NAME);
	if (root !== undefined && root.IsA("BasePart")) {
		return root;
	}
	const primary = character.PrimaryPart;
	if (primary !== undefined) {
		return primary;
	}
	return undefined;
}

// Cast downward from the jumper's real torso/root position and capture the
// floor hit once at clone time. The character is excluded from the query so
// its own legs/torso cannot be mistaken for the ground. If the ray misses
// (void or non-collidable floor), fall back to the real root part position
// rather than inventing a stud offset; the burst remains world-anchored, and
// the log reports whether the ground ray actually hit.
function findGroundAnchor(character: Model, originPart: BasePart): GroundAnchor {
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.FilterDescendantsInstances = [character];
	params.RespectCanCollide = true;

	const hit = workspace.Raycast(originPart.Position, new Vector3(0, -JUMP_WIND_GROUND_RAY_LENGTH, 0), params);
	if (hit !== undefined) {
		return { position: hit.Position, rayHit: true };
	}

	const root = character.FindFirstChild(ROOT_PART_NAME);
	const rootPart = root !== undefined && root.IsA("BasePart") ? root : undefined;
	return {
		position: rootPart !== undefined ? rootPart.Position : originPart.Position,
		rayHit: false,
	};
}

function removeVisual(player: Player): void {
	const previous = visuals.get(player);
	if (previous === undefined) return;
	visuals.delete(player);
	// Destroy through the record rather than trusting only the Debris deadline:
	// a later jump on the same character must replace the older burst before
	// the next one is built (one effect per owner), and leaving must not leave
	// a tracked reference behind. The clone is parented to Workspace rather
	// than the body, so death/respawn does not automatically destroy it; the
	// Debris deadline bounds every one-shot puff and PlayerRemoving removes
	// the last tracked clone when the jumper leaves.
	if (previous.Parent !== undefined) {
		previous.Destroy();
	}
}

function showJumpWind(player: Player): void {
	// One effect per owner/body: a second jump replaces the previous burst
	// before anything new is built, so overlapping clones never stack on one
	// jumping character.
	removeVisual(player);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(player);
		return;
	}

	const character = player.Character;
	if (character === undefined) {
		logInfo(`[JumpWindVfx] exit=no_character player=${player.Name} userId=${player.UserId}`);
		return;
	}

	const originPart = findAnchorPart(character);
	if (originPart === undefined) {
		logInfo(`[JumpWindVfx] exit=no_anchor player=${player.Name} userId=${player.UserId} body=${character.Name}`);
		return;
	}

	// Capture the ground position once, before the jump carries the body away.
	// The puff stays where the player took off; it is not recomputed and never
	// follows the character while the burst expands and falls.
	const ground = findGroundAnchor(character, originPart);
	const clone = template.Clone();

	// Parts are collected by class, including the clone itself when the template
	// is a BasePart because GetDescendants skips the instance it is called on.
	const parts = new Array<BasePart>();
	if (clone.IsA("BasePart")) {
		parts.push(clone);
	}
	for (const descendant of clone.GetDescendants()) {
		if (descendant.IsA("BasePart")) {
			parts.push(descendant);
		}
	}

	// A template with no part is still valid: build a carrier, adopt the
	// orphaned Attachments into it, and make it the PrimaryPart so the cloner
	// does not force the author to wrap the effect in a specific instance.
	if (parts.size() === 0) {
		const carrier = new Instance("Part");
		carrier.Name = "JumpWindVfxCarrier";
		carrier.Parent = clone;
		const attachments = new Array<Attachment>();
		for (const descendant of clone.GetDescendants()) {
			if (descendant.IsA("Attachment")) {
				attachments.push(descendant);
			}
		}
		for (const attachment of attachments) {
			attachment.Parent = carrier;
		}
		if (clone.IsA("Model")) {
			clone.PrimaryPart = carrier;
		}
		parts.push(carrier);
	}

	const rootPart = clone.IsA("Model") ? (clone.PrimaryPart ?? parts[0]) : parts[0];
	if (rootPart === undefined) {
		logInfo(`[JumpWindVfx] exit=no_root_part player=${player.Name} userId=${player.UserId} body=${character.Name}`);
		clone.Destroy();
		return;
	}

	// Capture every authored CFrame before moving anything, then place each part
	// relative to the template root at the captured ground CFrame. The target
	// uses world-identity orientation at the floor hit position, not the
	// torso's orientation, so a leaning or ragdolling character cannot tilt the
	// takeoff puff. No weld is created to the jumper: the puff belongs to the
	// world and must stay where the jump began rather than following the body.
	const sourceRootCFrame = rootPart.CFrame;
	const targetCFrame = new CFrame(ground.position);
	const placements = new Array<{ part: BasePart; cframe: CFrame }>();
	for (const part of parts) {
		placements.push({ part, cframe: targetCFrame.mul(sourceRootCFrame.ToObjectSpace(part.CFrame)) });
	}
	for (const placement of placements) {
		placement.part.CFrame = placement.cframe;
	}

	for (const placement of placements) {
		const part = placement.part;
		// Stationary world carrier: Anchored=true keeps it fixed at the takeoff
		// floor without a weld to a moving body. Always non-interactive and
		// invisible, with shadows off — an invisible part still casts a shadow,
		// and a colliding carrier would turn a visual wind burst into a physics
		// obstruction.
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.Transparency = 1;
		part.CastShadow = false;
		if (DEBUG_SHOW_PART) {
			part.Transparency = 0;
			part.Material = Enum.Material.Neon;
		}
	}

	// Emitters are found by class, never by name, so renaming or adding a
	// second emitter is free and both fire. LockedToPart is for a carrier that
	// moves with a body; this ground puff is stationary, so clear it on every
	// clone emitter (the authored template mixes locked and unlocked values
	// from its body-attached origin) rather than letting particles lock to a
	// part that is meant to stay on the floor. The longest authored particle
	// life is read here, at clone time, so the Debris deadline follows the
	// template rather than a guessed fixed number.
	const emitters = new Array<ParticleEmitter>();
	let maxParticleLifetime = 0;
	for (const descendant of clone.GetDescendants()) {
		if (descendant.IsA("ParticleEmitter")) {
			descendant.LockedToPart = false;
			maxParticleLifetime = math.max(maxParticleLifetime, descendant.Lifetime.Max);
			emitters.push(descendant);
		}
	}
	if (emitters.size() === 0) {
		logInfo(
			`[JumpWindVfx] exit=no_emitter player=${player.Name} userId=${player.UserId} body=${character.Name} anchor=ground position=${tostring(ground.position)}`,
		);
		clone.Destroy();
		return;
	}

	// The deadline covers the whole one-shot burst plus the longest particle
	// life, and no longer. Too short and the burst is destroyed mid-life; too
	// long and an invisible ghost carrier lingers after every particle faded.
	const cloneLifetimeSeconds = JUMP_WIND_BURST_WINDOW_SECONDS + maxParticleLifetime;

	// Parent to Workspace, not the character: the puff is a stationary world
	// effect at the captured takeoff floor and must outlive the jumping body.
	// Parenting it to the character would make the wind follow every jump,
	// which is the bug this world anchor prevents. Debris bounds the clone so
	// it cannot leak even if the jumper dies or leaves mid-effect.
	clone.Parent = workspace;

	// Fire once per emitter for this jump. Emit(count) is the client-side
	// one-shot trigger and leaves authored Rate/Enabled/Lifetime untouched; the
	// template's emitters start disabled, which the client opens for the burst.
	for (const emitter of emitters) {
		emitter.Emit(JUMP_WIND_EMIT_COUNT);
	}

	debris.AddItem(clone, cloneLifetimeSeconds);
	visuals.set(player, clone);

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	// Print after configuration so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch). The
	// placement and anchor fields explicitly say this is the stationary ground
	// puff, not a body-following whoosh, so Studio logs are unambiguous.
	logInfo(
		`[JumpWindVfx] ran player=${player.Name} userId=${player.UserId} body=${character.Name} placement=workspace anchor=ground position=${tostring(ground.position)} groundRayHit=${ground.rayHit} rayOrigin=${originPart.Name} parts=${parts.size()} emitters=${emitters.size()} lockedToPart=false texture=${textures.join(",")} burstWindow=${JUMP_WIND_BURST_WINDOW_SECONDS} maxParticleLife=${maxParticleLifetime} cloneLifetime=${cloneLifetimeSeconds}`,
	);
}

function onJumpWind(playerUserId: unknown): void {
	if (!typeIs(playerUserId, "number")) {
		logInfo("[JumpWindVfx] exit=invalid_payload");
		return;
	}
	const player = players.GetPlayerByUserId(playerUserId);
	if (player === undefined) {
		logInfo(`[JumpWindVfx] exit=no_player userId=${playerUserId}`);
		return;
	}
	showJumpWind(player);
}

function Start(): void {
	if (started) return;
	started = true;
	if (!ENABLED) {
		logInfo("[JumpWindVfx] disabled ENABLED=false; no jumpWind VFX will be cloned");
		return;
	}
	CombatAction.OnClientEvent.Connect((actionName: unknown, playerUserId: unknown) => {
		if (actionName !== JUMP_WIND_ACTION_NAME) return;
		onJumpWind(playerUserId);
	});
	players.PlayerRemoving.Connect((player) => {
		removeVisual(player);
	});
}

export const JumpWindVfxController = {
	Start,
};
