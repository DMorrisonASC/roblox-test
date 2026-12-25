// Client-only slap-hit presenter. The server publishes one SlapHit fact per
// connecting slap to all clients, after its immunity and hit-query checks,
// carrying the hit position, victim UserId, and attacker UserId. This module
// owns only presentation: it resolves the victim's live character, clones the
// Studio-authored "slapHit" template once per victim, and follows that victim's
// travel position until the authored particle burst ends. It changes no
// gameplay state, fires no remotes, and writes no attributes.
//
// The effect follows position without inheriting rotation. A naive Attachment
// on HumanoidRootPart, or a WeldConstraint to the character, inherits the
// root's rotation and spins the whole hit burst with a tumble or fling. The
// existing attached effects (Shield, Super Speed) deliberately weld to the
// body and inherit orientation; there is no existing precedent for
// position-only following. The smallest implementation therefore keeps the
// carrier anchored in Workspace and writes a position-only CFrame every frame
// from a per-effect RenderStepped connection. Orientation is fixed world axes
// (identity), like the stationary Smite/JumpWind world effects, so the burst
// can never rotate with the victim. Clone emitters get LockedToPart = true so
// the emitted particles ride the moving carrier; without that lock the burst
// would stay at the hit point while the body was knocked away.
//
// The template is the look. Code finds it by exact name across the whole
// ReplicatedStorage tree, resolves attachments/emitters upward to a cloneable
// root, walks the clone by class rather than by internal names, and reads each
// emitter's authored EmitCount attribute for its one-shot release. Nothing
// here writes Color3, Texture, Size, Lifetime, Rate, or Enabled: if the
// authored burst reads too strong or too short, that is a Studio edit, not a
// code patch. The Debris deadline is the template's longest particle life, so
// the module is template-driven rather than guessing an independent lifetime.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	EMIT_COUNT_ATTRIBUTE,
	HUMANOID_ROOT_PART_NAME,
	SLAP_HIT_ACTION_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");
const debris = game.GetService("Debris");
const runService = game.GetService("RunService");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const combatActionInstance = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
assert(combatActionInstance.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
const CombatAction = combatActionInstance;

// The Studio-authored template's exact name is the lookup contract. Lookup
// lowercases both sides so a case-only rename does not silently break the hit
// while the full name must still match exactly (no prefix or substring match).
const SLAP_HIT_VFX_TEMPLATE_NAME = "slapHit";

// Placeholder. Fallback only when a clone emitter has no authored EmitCount
// attribute. The current template sets EmitCount on every emitter so each
// layer keeps its authored density; this default makes an unannotated emitter
// visibly fire one particle instead of silently producing nothing.
const SLAP_HIT_DEFAULT_EMIT_COUNT = 1;

// Placeholder. Fallback only when a clone has no positive emitter Lifetime.
// The current template's longest emitter lives one second, which is read at
// clone time and used as the Debris deadline; no Lifetime property is written.
const SLAP_HIT_FALLBACK_LIFETIME_SECONDS = 1;

// Placeholder. Master switch: false makes no clone and installs no
// subscription, rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part
// as a bright neon shape at the clone's position. It is off before ship and
// never changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

// Anchor parts in preference order. HumanoidRootPart is the victim's travel
// position and does not carry the torso animator's lean/bob; the torso parts
// are only a fallback for a custom rig without a root. PrimaryPart is the last
// resort. The hit VFX rides that position each frame, never its rotation.
const ROOT_ANCHOR_NAME = HUMANOID_ROOT_PART_NAME;
const CHEST_ANCHOR_NAMES = ["UpperTorso", "LowerTorso", "Torso"];

interface SlapHitVisual {
	readonly victim: Player;
	readonly character: Model;
	readonly clone: Instance;
	readonly rootPart: BasePart;
	connection: RBXScriptConnection | undefined;
	destroyingConnection: RBXScriptConnection | undefined;
	cleaned: boolean;
}

const visuals = new Map<Player, SlapHitVisual>();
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
	const wantedName = string.lower(SLAP_HIT_VFX_TEMPLATE_NAME);
	// Walk the whole ReplicatedStorage tree: where the template sits is a thing
	// a person moves, so no path is fixed in code and a template directly under
	// ReplicatedStorage is found just as well as one nested in an effects
	// folder. Workspace is intentionally not searched because a live slapHit
	// clone there would otherwise become the next clone source.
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
	// List template-class instances too: a slapHit template that was misspelt,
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
function reportMissingTemplate(victim: Player): void {
	logInfo(
		`[SlapHitVfx] exit=no_template victim=${victim.Name} userId=${victim.UserId} name=${SLAP_HIT_VFX_TEMPLATE_NAME}`,
	);
	const key = string.lower(SLAP_HIT_VFX_TEMPLATE_NAME);
	if (warnedMissingTemplateNames.has(key)) {
		return;
	}
	warnedMissingTemplateNames.add(key);
	warn(
		`[SlapHitVfx] template not found name=${SLAP_HIT_VFX_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function findAnchorPart(character: Model): BasePart | undefined {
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
	if (visual.cleaned) return;
	visual.cleaned = true;
	if (visual.connection !== undefined) {
		visual.connection.Disconnect();
	}
	if (visual.destroyingConnection !== undefined) {
		visual.destroyingConnection.Disconnect();
	}
	// Destroy through the record rather than trusting only the Debris deadline:
	// a second slap on the same victim must replace the older hit, and a victim
	// dying/despawning mid-effect must clean up immediately instead of leaving
	// a follow connection running against a vanished character.
	if (visual.clone.Parent !== undefined) {
		visual.clone.Destroy();
	}
}

function showSlapHit(victim: Player, casterUserId: number): void {
	// One effect per owner/body: a second slap on the same victim replaces the
	// previous clone before anything new is built.
	removeVisual(victim);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(victim);
		return;
	}

	const character = victim.Character;
	if (character === undefined) {
		logInfo(`[SlapHitVfx] exit=no_character victim=${victim.Name} userId=${victim.UserId}`);
		return;
	}

	const anchor = findAnchorPart(character);
	if (anchor === undefined) {
		logInfo(`[SlapHitVfx] exit=no_anchor victim=${victim.Name} userId=${victim.UserId} body=${character.Name}`);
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
		carrier.Name = "SlapHitVfxCarrier";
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
		logInfo(`[SlapHitVfx] exit=no_root_part victim=${victim.Name} userId=${victim.UserId}`);
		clone.Destroy();
		return;
	}

	// Place the clone at the victim's travel position with world identity
	// orientation before parenting. The follow loop uses position-only CFrames
	// afterward, so neither this initial placement nor a tumble can rotate it.
	const initialCFrame = new CFrame(anchor.Position);
	if (clone.IsA("Model")) {
		if (clone.PrimaryPart === undefined) {
			clone.PrimaryPart = rootPart;
		}
		clone.PivotTo(initialCFrame);
	} else if (clone.IsA("BasePart")) {
		clone.CFrame = initialCFrame;
	}

	for (const part of parts) {
		// Anchored world carrier: no weld to the victim, so the carrier never
		// inherits torso/root rotation. Always non-interactive, massless,
		// invisible and shadowless; an invisible part still casts a shadow, and
		// a colliding hit burst would obstruct the knocked body.
		part.Anchored = true;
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
	}

	const emitters = new Array<ParticleEmitter>();
	let maxParticleLifetime = 0;
	let beamCount = 0;
	let trailCount = 0;
	for (const descendant of clone.GetDescendants()) {
		if (descendant.IsA("ParticleEmitter")) {
			// The template authors LockedToPart = false for a stationary burst,
			// but this carrier follows a knocked body: lock particles to the
			// moving part or the hit burst stays at the original hit point while
			// the victim flies away. Orientation is still fixed because the part
			// CFrame is position-only.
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
			`[SlapHitVfx] exit=no_emitter victim=${victim.Name} userId=${victim.UserId} body=${character.Name} anchor=${anchor.Name}`,
		);
		clone.Destroy();
		return;
	}

	// Parent to Workspace before emitting so the client renderer sees the
	// emitters, and leave the template's authored EmitCount values untouched.
	clone.Parent = workspace;

	for (const emitter of emitters) {
		const rawCount = emitter.GetAttribute(EMIT_COUNT_ATTRIBUTE);
		const count = typeIs(rawCount, "number") ? rawCount : SLAP_HIT_DEFAULT_EMIT_COUNT;
		emitter.Emit(count);
	}

	// The template has no sustained emission window after the one-shot emit;
	// its longest authored particle life is the whole burst lifetime. Keeping
	// the deadline template-driven means a Studio Lifetime edit changes cleanup
	// without a matching code edit and no Lifetime property is ever written.
	const lifetime = math.max(SLAP_HIT_FALLBACK_LIFETIME_SECONDS, maxParticleLifetime);
	debris.AddItem(clone, lifetime);

	const visual: SlapHitVisual = {
		victim,
		character,
		clone,
		rootPart,
		connection: undefined,
		destroyingConnection: undefined,
		cleaned: false,
	};
	visuals.set(victim, visual);

	visual.connection = runService.RenderStepped.Connect(() => {
		if (visual.cleaned) return;
		// Victim/character identity is captured at hit time. If the player
		// leaves, respawns with a new body, or the old character is removed,
		// stop immediately instead of following a dead reference or erroring.
		if (victim.Parent === undefined || victim.Character !== character || character.Parent === undefined) {
			removeVisual(victim);
			return;
		}
		const humanoid = character.FindFirstChildOfClass("Humanoid");
		if (humanoid === undefined || humanoid.Health <= 0) {
			removeVisual(victim);
			return;
		}
		const currentAnchor = findAnchorPart(character);
		if (currentAnchor === undefined) {
			removeVisual(victim);
			return;
		}
		// Position only; new CFrame(position) uses world identity orientation,
		// so the helper is fixed in world axes even while the victim tumbles.
		const nextCFrame = new CFrame(currentAnchor.Position);
		if (clone.IsA("Model")) {
			clone.PivotTo(nextCFrame);
		} else {
			rootPart.CFrame = nextCFrame;
		}
	});

	visual.destroyingConnection = clone.Destroying.Connect(() => {
		if (visual.cleaned) return;
		visual.cleaned = true;
		if (visual.connection !== undefined) {
			visual.connection.Disconnect();
		}
		if (visuals.get(victim) === visual) {
			visuals.delete(victim);
		}
	});

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	// Print after configuration so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch).
	logInfo(
		`[SlapHitVfx] ran victim=${victim.Name} userId=${victim.UserId} caster=${casterUserId} body=${character.Name} anchor=${anchor.Name} position=${tostring(anchor.Position)} orientation=world-fixed follow=position-only parts=${parts.size()} emitters=${emitters.size()} beams=${beamCount} trails=${trailCount} maxParticleLife=${maxParticleLifetime} lifetime=${lifetime} texture=${textures.join(",")}`,
	);
}

function onSlapHit(hitPosition: unknown, victimUserId: unknown, casterUserId: unknown): void {
	if (!typeIs(hitPosition, "Vector3") || !typeIs(victimUserId, "number") || !typeIs(casterUserId, "number")) {
		logInfo("[SlapHitVfx] exit=invalid_payload");
		return;
	}
	const victim = players.GetPlayerByUserId(victimUserId);
	if (victim === undefined) {
		logInfo(`[SlapHitVfx] exit=no_player userId=${victimUserId}`);
		return;
	}
	showSlapHit(victim, casterUserId);
}

function Start(): void {
	if (started) return;
	started = true;
	if (!ENABLED) {
		logInfo("[SlapHitVfx] disabled ENABLED=false; no slapHit VFX will be cloned");
		return;
	}
	CombatAction.OnClientEvent.Connect(
		(actionName: unknown, hitPosition: unknown, victimUserId: unknown, casterUserId: unknown) => {
			if (actionName !== SLAP_HIT_ACTION_NAME) return;
			onSlapHit(hitPosition, victimUserId, casterUserId);
		},
	);
	players.PlayerRemoving.Connect((player) => {
		removeVisual(player);
	});
}

export const SlapHitVfxController = {
	Start,
};
