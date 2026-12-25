// Client-only Super Speed trail presenter. The server owns the Super Speed buff
// and publishes two replicated Player facts: SUPER_SPEED_ACTIVE_ATTRIBUTE (true
// exactly while the buff's WalkSpeed bonus exists) and MOVING_ATTRIBUTE (true
// while the server's shared movement poll sees a nonzero Humanoid.MoveDirection).
// This module owns only presentation: it subscribes per player to both
// attributes and shows the Studio-authored "superSpeed" template only when both
// are true. It changes no gameplay state, fires no remotes, and writes no
// attributes.
//
// This is the one power VFX that deliberately rides the moving body. Super
// Speed is a continuous trail, not a stationary strike or takeoff puff, so the
// clone is anchored to the character's travel root (HumanoidRootPart), welded
// to the character, parented to the character, and its emitters have
// LockedToPart set true. The root carries the travel CFrame without the
// procedural carry animator's lean/bob, so the trail follows the runner
// without inheriting torso animation wobble; anchoring to UpperTorso made the
// trail wiggle with every waddle. A second activation replaces the previous
// clone first, and the attribute turning false on stop, buff end, death, leave,
// or round end removes it immediately. That prevents a trail from lingering
// while standing still or after the buff ends.
//
// The template is the look. Code finds it by exact name (case-insensitive)
// across the whole ReplicatedStorage tree, resolves attachments/emitters
// upward to a cloneable root, walks the clone by class rather than by internal
// names, and leaves all authored emission properties untouched. Nothing here
// writes Color3, Texture, Size, Lifetime, Rate, or Enabled: if the template
// does not loop continuously or an emitter stays disabled, that is a Studio
// edit, not a code patch.
//
// Every registered player's Super Speed trail is drawn by every client, not
// only the local player's. All clients receive the same replicated attributes
// for every Player; the per-viewer module subscribes to every current and
// joining player and resolves the shared fact independently.

import { HUMANOID_ROOT_PART_NAME, MOVING_ATTRIBUTE, SUPER_SPEED_ACTIVE_ATTRIBUTE } from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const debris = game.GetService("Debris");

// The Studio-authored template's exact name is the lookup contract. Lookup
// lowercases both sides so a case-only rename does not silently break the
// trail while the full name must still match exactly (no prefix or substring
// matching).
const SUPER_SPEED_VFX_TEMPLATE_NAME = "superSpeed";

// Placeholder. Debris safety deadline for the continuous trail. The Super
// Speed passive lasts PASSIVE_POWER_DURATION (ten seconds) and the attribute
// turning false removes the clone immediately on stop, buff end, death, leave,
// or round end; this deadline is only a fallback so a missed attribute change
// cannot leave a clone forever. It is deliberately its own number rather than
// read from the gameplay module, because presentation must not depend on the
// buff owner's internals.
const SUPER_SPEED_VFX_LIFETIME_SECONDS = 12;

// Placeholder. Master switch: false makes no clone and starts no
// subscriptions, rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part
// as a bright neon shape at the clone's position. It is off before ship and
// never changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

// Anchor parts in preference order. HumanoidRootPart is the character's travel
// position and does not carry the procedural carry animator's lean/bob; using
// the animated UpperTorso as the anchor made the trail wiggle with every body
// animation (the same class of mistake as welding a world effect to a moving
// body, but here the moving part was the torso rather than the path). Keep the
// root as the primary anchor and fall back to a real torso part, then the
// character's PrimaryPart, only for rigs without a root; a fixed stud offset
// is never invented because root-to-floor height differs across rigs.
const CHEST_ANCHOR_NAMES = ["UpperTorso", "LowerTorso", "Torso"];
const ROOT_ANCHOR_NAME = HUMANOID_ROOT_PART_NAME;

interface SuperSpeedVisual {
	readonly clone: Instance;
}

const visuals = new Map<Player, SuperSpeedVisual>();
const trackedConnections = new Map<Player, Array<RBXScriptConnection>>();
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
	const wantedName = string.lower(SUPER_SPEED_VFX_TEMPLATE_NAME);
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
	// List template-class instances too: a trail template that was misspelt,
	// left unpublished, or moved under a new folder is otherwise hidden below a
	// folder name in the top-level list.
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
		`[SuperSpeedVfx] exit=no_template player=${player.Name} userId=${player.UserId} name=${SUPER_SPEED_VFX_TEMPLATE_NAME}`,
	);
	const key = string.lower(SUPER_SPEED_VFX_TEMPLATE_NAME);
	if (warnedMissingTemplateNames.has(key)) {
		return;
	}
	warnedMissingTemplateNames.add(key);
	warn(
		`[SuperSpeedVfx] template not found name=${SUPER_SPEED_VFX_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function findAnchorPart(character: Model): BasePart | undefined {
	// Prefer the travel root. The torso is only a fallback for a custom rig that
	// lacks a HumanoidRootPart; choosing it first reintroduced animation wobble
	// into the trail because the carry animator moves the torso independently of
	// the travel position.
	const root = character.FindFirstChild(ROOT_ANCHOR_NAME);
	if (root !== undefined && root.IsA("BasePart")) {
		return root;
	}
	for (const anchorName of CHEST_ANCHOR_NAMES) {
		const candidate = character.FindFirstChild(anchorName);
		if (candidate !== undefined && candidate.IsA("BasePart")) {
			return candidate;
		}
	}
	const primary = character.PrimaryPart;
	if (primary !== undefined) {
		return primary;
	}
	return undefined;
}

function removeVisual(player: Player): void {
	const visual = visuals.get(player);
	if (visual === undefined) return;
	visuals.delete(player);
	// Destroy through the record rather than trusting only the Debris deadline:
	// a stop, expiry, death, character removal, leave, or second activation
	// must remove the trail at once, and a second activation must destroy the
	// older clone before building the next so one body never carries two
	// overlapping trails.
	if (visual.clone.Parent !== undefined) {
		visual.clone.Destroy();
	}
}

function showSuperSpeed(player: Player): void {
	// One effect per owner/body: a re-activation or moving toggle replaces the
	// previous clone before anything new is built.
	removeVisual(player);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(player);
		return;
	}

	const character = player.Character;
	if (character === undefined) {
		logInfo(`[SuperSpeedVfx] exit=no_character player=${player.Name} userId=${player.UserId}`);
		return;
	}

	const anchor = findAnchorPart(character);
	if (anchor === undefined) {
		logInfo(`[SuperSpeedVfx] exit=no_anchor player=${player.Name} userId=${player.UserId} body=${character.Name}`);
		return;
	}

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
		carrier.Name = "SuperSpeedVfxCarrier";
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
		logInfo(
			`[SuperSpeedVfx] exit=no_root_part player=${player.Name} userId=${player.UserId} body=${character.Name}`,
		);
		clone.Destroy();
		return;
	}

	// Capture every authored CFrame before moving anything, then place each part
	// relative to the template root at the anchor's CFrame. The anchor is the
	// travel root (HumanoidRootPart) so the trail follows the runner's path
	// without the torso animator's lean/bob; if a custom rig has no root it
	// falls back to a real torso part. All CFrames are written first, before any
	// new weld exists, because a WeldConstraint holds the offset the parts
	// already had; welding first would lock the wrong arrangement. The clone
	// rides the body: this is a continuous speed trail, unlike the stationary
	// Smite strike and Jump ground puff.
	const sourceRootCFrame = rootPart.CFrame;
	const targetCFrame = anchor.CFrame;
	const placements = new Array<{ part: BasePart; cframe: CFrame }>();
	for (const part of parts) {
		placements.push({ part, cframe: targetCFrame.mul(sourceRootCFrame.ToObjectSpace(part.CFrame)) });
	}
	for (const placement of placements) {
		placement.part.CFrame = placement.cframe;
	}

	for (const placement of placements) {
		const part = placement.part;
		// Moving carrier: unanchored and massless, welded to the real travel-root
		// anchor. Always non-interactive and invisible, with shadows off — an
		// invisible part still casts a shadow, and a colliding carrier would turn
		// a visual trail into a physics obstruction.
		part.Anchored = false;
		part.Massless = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
		part.Transparency = 1;
		part.CastShadow = false;
		if (DEBUG_SHOW_PART) {
			part.Transparency = 0;
			part.Material = Enum.Material.Neon;
		}

		const weld = new Instance("WeldConstraint");
		weld.Part0 = anchor;
		weld.Part1 = part;
		// Parented to the clone so the weld is destroyed with the thing it holds
		// instead of outliving it on the body or the anchor part.
		weld.Parent = clone;
	}

	// Emitters are found by class, never by name, so renaming or adding a
	// second emitter is free and both fire. LockedToPart keeps particles born in
	// the carrier's frame while the body moves instead of leaving the trail
	// behind. Beams and Trails are counted as authored effects but never have
	// their look properties written: their attachments move with the carrier.
	const emitters = new Array<ParticleEmitter>();
	let maxParticleLifetime = 0;
	let beamCount = 0;
	let trailCount = 0;
	for (const descendant of clone.GetDescendants()) {
		if (descendant.IsA("ParticleEmitter")) {
			descendant.LockedToPart = true;
			maxParticleLifetime = math.max(maxParticleLifetime, descendant.Lifetime.Max);
			emitters.push(descendant);
		} else if (descendant.IsA("Beam")) {
			beamCount += 1;
		} else if (descendant.IsA("Trail")) {
			trailCount += 1;
		}
	}
	if (emitters.size() === 0 && beamCount === 0 && trailCount === 0) {
		logInfo(
			`[SuperSpeedVfx] exit=no_emitter player=${player.Name} userId=${player.UserId} body=${character.Name} anchor=${anchor.Name}`,
		);
		clone.Destroy();
		return;
	}

	// Parent to the character, not Workspace: the trail belongs to the moving
	// runner and must die with the body. The clone persists continuously while
	// both server facts are true; its authored emitters/beams provide the loop,
	// and Debris is the safety deadline if a cleanup fact is missed.
	clone.Parent = character;
	visuals.set(player, { clone });

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	// Print after configuration so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch).
	logInfo(
		`[SuperSpeedVfx] ran player=${player.Name} userId=${player.UserId} body=${character.Name} anchor=${anchor.Name} position=${tostring(anchor.Position)} parts=${parts.size()} emitters=${emitters.size()} beams=${beamCount} trails=${trailCount} lockedToPart=true texture=${textures.join(",")} maxParticleLife=${maxParticleLifetime} cloneLifetime=${SUPER_SPEED_VFX_LIFETIME_SECONDS}`,
	);

	// Every clone has an owner and a deadline: the owner map removes it when
	// either fact turns false; Debris is the fallback for a missed fact so a
	// trail can never outlive the buff indefinitely.
	debris.AddItem(clone, SUPER_SPEED_VFX_LIFETIME_SECONDS);
}

function isSuperSpeedVisible(player: Player): boolean {
	return player.GetAttribute(SUPER_SPEED_ACTIVE_ATTRIBUTE) === true && player.GetAttribute(MOVING_ATTRIBUTE) === true;
}

function syncPlayer(player: Player): void {
	if (!ENABLED) return;
	if (isSuperSpeedVisible(player)) {
		showSuperSpeed(player);
	} else {
		removeVisual(player);
	}
}

function trackPlayer(player: Player): void {
	if (trackedConnections.has(player)) return;
	const connections = new Array<RBXScriptConnection>();
	// Subscribe per player to both server-published facts, not to a poll or a
	// derived local state. Without the per-player subscription only the local
	// player's trail would be visible, contradicting the shared multiplayer
	// power visibility rule. Without the second attribute the trail would stay
	// on while the buffed player stands still.
	connections.push(player.GetAttributeChangedSignal(SUPER_SPEED_ACTIVE_ATTRIBUTE).Connect(() => syncPlayer(player)));
	connections.push(player.GetAttributeChangedSignal(MOVING_ATTRIBUTE).Connect(() => syncPlayer(player)));
	// Lifecycle events clean up or re-anchor against the same facts: the
	// attributes remain the sole truth for whether the trail is visible.
	connections.push(player.CharacterRemoving.Connect(() => removeVisual(player)));
	connections.push(player.CharacterAdded.Connect(() => syncPlayer(player)));
	trackedConnections.set(player, connections);
	syncPlayer(player);
}

function untrackPlayer(player: Player): void {
	removeVisual(player);
	const connections = trackedConnections.get(player);
	if (connections !== undefined) {
		for (const connection of connections) {
			connection.Disconnect();
		}
		trackedConnections.delete(player);
	}
}

function Start(): void {
	if (started) return;
	started = true;
	if (!ENABLED) {
		logInfo("[SuperSpeedVfx] disabled ENABLED=false; no superSpeed VFX will be cloned");
		return;
	}
	for (const player of players.GetPlayers()) {
		trackPlayer(player);
	}
	players.PlayerAdded.Connect(trackPlayer);
	players.PlayerRemoving.Connect(untrackPlayer);
}

export const SuperSpeedVfxController = {
	Start,
};
