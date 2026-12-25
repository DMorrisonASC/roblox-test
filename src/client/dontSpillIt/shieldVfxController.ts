// Client-only Shield aura presenter. The server owns whether a player is
// shielded (the replicated SHIELD_ACTIVE_ATTRIBUTE fact, written beside the
// immunity deadline); this module owns only how that fact is drawn. It never
// changes immunity, damage, buffs, or any attribute and sends nothing.
//
// The look lives in a Studio-authored template, not in this file. Code picks
// the template by exact name across the whole of ReplicatedStorage, walks the
// clone by class rather than by internal names, and removes the clone when the
// fact turns false. Nothing here writes Color3, Texture, Size, Lifetime, Rate,
// or Enabled: if the authored emitters do not loop for the full buff, that is a
// Studio edit, not a code patch.
//
// Every registered player's shield is shown to this client, not only the local
// player's. A shield is a visible ability in a multiplayer race, and the fact
// replicates on each Player; the per-viewer work is the presentation itself.

import { SHIELD_ACTIVE_ATTRIBUTE } from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const debris = game.GetService("Debris");

// The Studio-authored template's exact name is the entire lookup contract:
// visitors may move it anywhere under ReplicatedStorage, and a rename in Studio
// is the only place the contract changes. This checkout's authored asset is
// named "Shield-01"; the name lives here and nowhere else because finding by
// name is the registry.
const SHIELD_VFX_TEMPLATE_NAME = "shield";

// Placeholder. Debris safety deadline for the continuous aura. The Shield
// passive lasts PASSIVE_POWER_DURATION and the authored particles fade over
// about one second, so this deadline sits just beyond both and is only a
// fallback: the fact turning false removes the clone immediately on expiry,
// death, leave, or round end. It is deliberately its own number rather than
// read from the buff owner, because presentation must not depend on the
// gameplay module's internals.
const SHIELD_VFX_LIFETIME_SECONDS = 12;

// Placeholder. Master switch: false makes no clone and starts no subscriptions,
// rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part as
// a bright neon shape at the clone's position. It is off before ship and never
// changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

// Anchor parts in preference order. A real chest part is right for R6, R15, and
// custom models at once; a fixed stud offset below the root would land in the
// floor on different rigs because root-to-floor height is not constant. Fall
// back to the HumanoidRootPart, then the character's PrimaryPart, and give up
// with a logged line if none is a BasePart.
const CHEST_ANCHOR_NAMES = ["UpperTorso", "LowerTorso", "Torso"];
const ROOT_ANCHOR_NAME = "HumanoidRootPart";

interface ShieldVisual {
	readonly clone: Instance;
}

const visuals = new Map<Player, ShieldVisual>();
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
	// Walk the whole tree: where the template sits is a thing a person moves,
	// so no path is fixed in code and a template directly under ReplicatedStorage
	// is found just as well as one nested in an effects folder.
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.Name === SHIELD_VFX_TEMPLATE_NAME) {
			const root = resolveTemplateRoot(descendant);
			if (root !== undefined) {
				return root;
			}
		}
	}
	return undefined;
}

function describeReplicatedStorage(): string {
	const top = new Array<string>();
	for (const child of replicatedStorage.GetChildren()) {
		top.push(`${child.Name} (${child.ClassName})`);
	}
	// List the template-class instances as well as the top level: a shield
	// template that was misspelt, left unpublished, or moved under a new folder
	// is otherwise hidden below a folder name in the top-level list.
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
	logInfo(`[ShieldVfx] exit=no_template userId=${player.UserId} name=${SHIELD_VFX_TEMPLATE_NAME}`);
	if (warnedMissingTemplateNames.has(SHIELD_VFX_TEMPLATE_NAME)) {
		return;
	}
	warnedMissingTemplateNames.add(SHIELD_VFX_TEMPLATE_NAME);
	warn(
		`[ShieldVfx] template not found name=${SHIELD_VFX_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function findAnchorPart(character: Model): BasePart | undefined {
	for (const anchorName of CHEST_ANCHOR_NAMES) {
		const candidate = character.FindFirstChild(anchorName);
		if (candidate !== undefined && candidate.IsA("BasePart")) {
			return candidate;
		}
	}
	const root = character.FindFirstChild(ROOT_ANCHOR_NAME);
	if (root !== undefined && root.IsA("BasePart")) {
		return root;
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
	// expiry, death, character removal, leaving, and round end must remove the
	// aura at once, and a second activation must destroy the older clone before
	// building the next so one body never carries two overlapping shields.
	if (visual.clone.Parent !== undefined) {
		visual.clone.Destroy();
	}
}

function showShield(player: Player): void {
	// One effect per owner/body: a re-activation replaces the previous clone
	// before anything new is built.
	removeVisual(player);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(player);
		return;
	}

	const character = player.Character;
	if (character === undefined) {
		logInfo(`[ShieldVfx] exit=no_character userId=${player.UserId}`);
		return;
	}

	const anchor = findAnchorPart(character);
	if (anchor === undefined) {
		logInfo(`[ShieldVfx] exit=no_anchor userId=${player.UserId} body=${character.Name}`);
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
		carrier.Name = "ShieldVfxCarrier";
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
		logInfo(`[ShieldVfx] exit=no_root_part userId=${player.UserId} body=${character.Name}`);
		clone.Destroy();
		return;
	}

	// Capture every authored CFrame before moving anything, then place each part
	// relative to the anchored real part. All CFrames are written first, before
	// any weld exists, because a WeldConstraint holds the offset the parts already
	// had; welding first would lock the wrong arrangement.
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
		// Moving carrier: unanchored and massless, welded to the anchor later in
		// this loop. Always non-interactive and invisible, with shadows off — an
		// invisible part still casts a shadow, and a colliding carrier would turn
		// a visual aura into a physics obstruction.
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

	// Emitters are found by class, never by name, so renaming or adding a second
	// emitter is free and both fire. LockedToPart keeps particles born in the
	// carrier's frame while the body moves instead of leaving the burst behind.
	const emitters = new Array<ParticleEmitter>();
	for (const descendant of clone.GetDescendants()) {
		if (descendant.IsA("ParticleEmitter")) {
			descendant.LockedToPart = true;
			emitters.push(descendant);
		}
	}
	if (emitters.size() === 0) {
		logInfo(`[ShieldVfx] exit=no_emitter userId=${player.UserId} body=${character.Name} anchor=${anchor.Name}`);
		clone.Destroy();
		return;
	}

	// Parent to the character, not Workspace: the aura belongs to the body and
	// must die with it on respawn. It is a continuous carrier, so its own
	// template emitters stay on for the buff duration; no code writes Rate,
	// Enabled, Lifetime, Size, Texture, or Color3.
	clone.Parent = character;

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	// Print after the overrides so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch).
	logInfo(
		`[ShieldVfx] ran userId=${player.UserId} body=${player.Name} anchor=${anchor.Name} position=${tostring(anchor.Position)} parts=${parts.size()} emitters=${emitters.size()} texture=${textures.join(",")}`,
	);

	// Every clone has an owner and a deadline: the owner map removes it when the
	// fact turns false; Debris is the fallback for a missed fact so a clone can
	// never outlive the buff indefinitely.
	debris.AddItem(clone, SHIELD_VFX_LIFETIME_SECONDS);
	visuals.set(player, { clone });
}

function syncPlayer(player: Player): void {
	if (!ENABLED) return;
	if (player.GetAttribute(SHIELD_ACTIVE_ATTRIBUTE) === true) {
		showShield(player);
	} else {
		removeVisual(player);
	}
}

function trackPlayer(player: Player): void {
	if (trackedConnections.has(player)) return;
	const connections = new Array<RBXScriptConnection>();
	// Subscribe to the published fact, not to a poll or a derived condition.
	connections.push(player.GetAttributeChangedSignal(SHIELD_ACTIVE_ATTRIBUTE).Connect(() => syncPlayer(player)));
	// Lifecycle events only clean up or re-anchor against the same fact: the
	// attribute remains the sole truth for whether the shield is on. Without the
	// CharacterRemoving cleanup a clone could remain indexed for a destroyed
	// body, and without CharacterAdded reconciliation a new body would not pick
	// up a fact that is still true when it appears.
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
		logInfo("[ShieldVfx] disabled ENABLED=false; no shield VFX will be cloned");
		return;
	}
	for (const player of players.GetPlayers()) {
		trackPlayer(player);
	}
	players.PlayerAdded.Connect(trackPlayer);
	players.PlayerRemoving.Connect(untrackPlayer);
}

export const ShieldVfxController = {
	Start,
};
