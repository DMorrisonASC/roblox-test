// Client-only Reversal portal presenter. The server publishes one
// CombatAction fact per successful Reversal swap carrying the reverser and
// target UserIds and both pre-swap root CFrames. This module owns only
// presentation: it resolves nothing about the live characters after the swap,
// clones the Studio-authored "reversalPortal" template at each captured world
// CFrame, and lets each portal shrink away. Every client draws both portals,
// matching Smite and JumpWind; a failed Reversal broadcasts no fact and draws
// nothing. The portal is a world effect at the old positions, so it is parented
// to Workspace with no weld and outlives the teleported bodies.
//
// The template is a Part wrapping particle emitters, not a Model, and the
// authored particle emitters are continuous. To make the portal decay without
// editing Color3, Texture, Lifetime, or authored particle sizes, the clone is
// put inside an internal Model wrapper and that wrapper is uniformly scaled via
// Model:ScaleTo. ScaleTo also scales descendant Attachment offsets and
// ParticleEmitter.Size sequences (verified against Studio), which shrinks the
// whole portal visually. A single TweenService tween drives a NumberValue
// scale factor from full size to a tiny positive final scale; ScaleTo rejects
// zero, so the Completed callback destroys the wrapper after the final frame.
// The standard forbids using look-property writes to fake animation; this is a
// scale transform on a clone whose template owns every authored look value.
//
// One effect is owned per caster (the reverser UserId): a second Reversal from
// the same caster replaces that caster's previous pair before building the new
// pair. Portals are short-lived and always bounded by their tween and Debris
// fallback, so no clone can outlive a missed frame or player departure.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	REVERSAL_PORTAL_ACTION_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");
const debris = game.GetService("Debris");
const tweenService = game.GetService("TweenService");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const combatActionInstance = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
assert(combatActionInstance.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
const CombatAction = combatActionInstance;

// The Studio-authored template's exact name is the lookup contract. Lookup
// lowercases both sides so a case-only rename does not silently break the
// portal while the full name must still match exactly (no prefix or substring
// matching). Finding by name across the whole ReplicatedStorage tree means a
// folder move in Studio does not require a code path change.
const REVERSAL_PORTAL_TEMPLATE_NAME = "reversalPortal";

// Placeholder. Time a portal takes to shrink from its authored full size to
// visually gone. The authored emitters are continuous, so the decay is the
// lifetime of the clone rather than a one-shot particle burst window.
const PORTAL_DECAY_SECONDS = 1.5;

// Placeholder. Model:ScaleTo requires a positive non-zero scale factor; zero
// is rejected. One thousandth of the authored portal is visually gone at this
// scale, and the completed tween destroys the clone on the same frame, so the
// tiny residual cannot linger or become visible.
const PORTAL_MIN_SCALE = 0.001;

// Placeholder. Small extra lifecycle cushion after the decay tween. Debris is
// only a fallback for a missing Completed signal or an external destroy; the
// normal path removes the portal immediately when its tween completes.
const PORTAL_DEBRIS_TAIL_SECONDS = 0.25;

// Placeholder. Easing for the shrink. Quad Out starts moving promptly and
// settles gently, which reads as a closing portal rather than a linear pop.
const PORTAL_DECAY_EASING_STYLE = Enum.EasingStyle.Quad;
const PORTAL_DECAY_EASING_DIRECTION = Enum.EasingDirection.Out;

// Placeholder. Master switch: false makes no clone and starts no subscription
// rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part
// as a bright neon shape at the clone's position. It is off before ship and
// never changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

interface PortalVisual {
	readonly casterUserId: number;
	readonly targetUserId: number;
	readonly role: "reverser" | "target";
	readonly model: Model;
	readonly scaleDriver: NumberValue;
	readonly tween: Tween;
	scaleConnection: RBXScriptConnection | undefined;
	completedConnection: RBXScriptConnection | undefined;
	destroyingConnection: RBXScriptConnection | undefined;
	destroyed: boolean;
}

interface PortalPair {
	readonly casterUserId: number;
	readonly targetUserId: number;
	readonly portals: Array<PortalVisual>;
}

const activePairs = new Map<number, PortalPair>();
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
	const wantedName = string.lower(REVERSAL_PORTAL_TEMPLATE_NAME);
	// Walk the whole ReplicatedStorage tree: where the template sits is a thing
	// a person moves, so no path is fixed in code and a portal directly under
	// ReplicatedStorage is found just as well as one nested in an effects
	// folder. Workspace is intentionally not searched because live portal
	// clones there would otherwise become clone sources for future swaps.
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
	// List template-class instances too: a portal template that was misspelt,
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
function reportMissingTemplate(casterUserId: number, targetUserId: number): void {
	logInfo(
		`[ReversalVfx] exit=no_template caster=${casterUserId} target=${targetUserId} name=${REVERSAL_PORTAL_TEMPLATE_NAME}`,
	);
	const key = string.lower(REVERSAL_PORTAL_TEMPLATE_NAME);
	if (warnedMissingTemplateNames.has(key)) {
		return;
	}
	warnedMissingTemplateNames.add(key);
	warn(
		`[ReversalVfx] template not found name=${REVERSAL_PORTAL_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function unregisterPortal(portal: PortalVisual): void {
	if (portal.destroyed) return;
	portal.destroyed = true;
	if (portal.scaleConnection !== undefined) {
		portal.scaleConnection.Disconnect();
	}
	if (portal.completedConnection !== undefined) {
		portal.completedConnection.Disconnect();
	}
	if (portal.destroyingConnection !== undefined) {
		portal.destroyingConnection.Disconnect();
	}
	const pair = activePairs.get(portal.casterUserId);
	if (pair === undefined) return;
	for (let i = pair.portals.size() - 1; i >= 0; i--) {
		if (pair.portals[i] === portal) {
			pair.portals.remove(i);
		}
	}
	if (pair.portals.size() === 0) {
		activePairs.delete(portal.casterUserId);
	}
}

function destroyPortal(portal: PortalVisual): void {
	if (portal.destroyed) return;
	unregisterPortal(portal);
	if (portal.tween.PlaybackState === Enum.PlaybackState.Playing) {
		portal.tween.Cancel();
	}
	if (portal.model.Parent !== undefined) {
		portal.model.Destroy();
	}
}

function removePair(casterUserId: number): void {
	const pair = activePairs.get(casterUserId);
	if (pair === undefined) return;
	// Copy before destroying: destroyPortal removes each entry from the pair
	// array while it releases its connections.
	const portals = new Array<PortalVisual>();
	for (const portal of pair.portals) {
		portals.push(portal);
	}
	for (const portal of portals) {
		destroyPortal(portal);
	}
	activePairs.delete(casterUserId);
}

function createPortal(
	pair: PortalPair,
	template: Instance,
	role: "reverser" | "target",
	targetCFrame: CFrame,
	casterUserId: number,
	targetUserId: number,
): PortalVisual | undefined {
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
		carrier.Name = "ReversalPortalCarrier";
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
		logInfo(`[ReversalVfx] exit=no_root_part caster=${casterUserId} target=${targetUserId} role=${role}`);
		clone.Destroy();
		return undefined;
	}

	// Position the authored template at the captured world CFrame before any
	// parent or scale tween exists. The portal is world-anchored at where the
	// racer was before the swap; it is never welded to the body that left.
	if (clone.IsA("Model")) {
		if (clone.PrimaryPart === undefined) {
			clone.PrimaryPart = rootPart;
		}
		clone.PivotTo(targetCFrame);
	} else if (clone.IsA("BasePart")) {
		clone.CFrame = targetCFrame;
	}

	// The authored template is a Part with particle emitters, while the decay
	// needs a single uniform scale path. Wrapping the clone in a Model lets
	// Model:ScaleTo scale the Part, its Attachment offsets, and its
	// ParticleEmitter.Size sequences together; the wrapper is an internal
	// presentation container, not a template requirement.
	const portalModel = new Instance("Model");
	portalModel.Name = role === "reverser" ? "ReversalPortalReverser" : "ReversalPortalTarget";
	clone.Parent = portalModel;
	portalModel.PrimaryPart = rootPart;

	for (const part of parts) {
		// Stationary world carrier: Anchored=true keeps the portal fixed at the
		// captured pre-swap position without a weld to a moving body. Always
		// non-interactive, massless, invisible and shadowless; an invisible part
		// still casts a shadow, and a colliding portal would obstruct gameplay.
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
			// Do not write Enabled, Rate, Lifetime, Size, Color or Texture: the
			// authored portal loops continuously and owns its entire look.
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
			`[ReversalVfx] exit=no_emitter caster=${casterUserId} target=${targetUserId} role=${role} position=${tostring(targetCFrame.Position)}`,
		);
		portalModel.Destroy();
		return undefined;
	}

	// Parent after every authored/placement property is set, avoiding a
	// one-frame flash at an unconfigured pose. Workspace is deliberate: the
	// players have already teleported away and the portal belongs to the world
	// at their old positions, not to either moving body.
	portalModel.Parent = workspace;

	const scaleDriver = new Instance("NumberValue");
	scaleDriver.Name = "ReversalPortalScale";
	scaleDriver.Value = 1;
	scaleDriver.Parent = portalModel;

	const portal: PortalVisual = {
		casterUserId,
		targetUserId,
		role,
		model: portalModel,
		scaleDriver,
		tween: tweenService.Create(
			scaleDriver,
			new TweenInfo(PORTAL_DECAY_SECONDS, PORTAL_DECAY_EASING_STYLE, PORTAL_DECAY_EASING_DIRECTION),
			{ Value: PORTAL_MIN_SCALE },
		),
		scaleConnection: undefined,
		completedConnection: undefined,
		destroyingConnection: undefined,
		destroyed: false,
	};

	// One TweenService tween drives the scale driver. Model:ScaleTo is applied
	// from the changed numeric value rather than writing any particle look
	// property; ScaleTo's prohibition on zero is why the final target is a
	// tiny positive placeholder and the Completed callback destroys the clone.
	portal.scaleConnection = scaleDriver.GetPropertyChangedSignal("Value").Connect(() => {
		if (portal.destroyed) return;
		const nextScale = math.max(scaleDriver.Value, PORTAL_MIN_SCALE);
		portalModel.ScaleTo(nextScale);
	});
	portal.completedConnection = portal.tween.Completed.Connect(() => {
		// Completed also fires on Cancel after replacement; destroyPortal's guard
		// makes replacement and normal completion idempotent.
		destroyPortal(portal);
	});
	portal.destroyingConnection = portalModel.Destroying.Connect(() => {
		// Debris fallback or external cleanup can destroy the model without the
		// tween finishing. Unregister first so Cancel's synchronous Completed
		// callback cannot re-enter destroyPortal on an already-destroying model.
		unregisterPortal(portal);
		if (portal.tween.PlaybackState === Enum.PlaybackState.Playing) {
			portal.tween.Cancel();
		}
	});

	pair.portals.push(portal);

	const portalLifetime = math.max(PORTAL_DECAY_SECONDS + PORTAL_DEBRIS_TAIL_SECONDS, maxParticleLifetime);
	debris.AddItem(portalModel, portalLifetime);
	portal.tween.Play();

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	const reverserPlayer = players.GetPlayerByUserId(casterUserId);
	const targetPlayer = players.GetPlayerByUserId(targetUserId);
	const reverserName = reverserPlayer !== undefined ? reverserPlayer.Name : `#${casterUserId}`;
	const targetName = targetPlayer !== undefined ? targetPlayer.Name : `#${targetUserId}`;
	// Print after configuration so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch).
	logInfo(
		`[ReversalVfx] ran portal at position=${tostring(targetCFrame.Position)} caster=${casterUserId} casterName=${reverserName} target=${targetUserId} targetName=${targetName} role=${role} anchor=workspace parts=${parts.size()} emitters=${emitters.size()} beams=${beamCount} trails=${trailCount} decaySeconds=${PORTAL_DECAY_SECONDS} minScale=${PORTAL_MIN_SCALE} lifetime=${portalLifetime} texture=${textures.join(",")}`,
	);

	return portal;
}

function showReversalPortals(
	casterUserId: number,
	targetUserId: number,
	reverserPreCframe: CFrame,
	targetPreCframe: CFrame,
): void {
	// One effect per owner: a second Reversal from this caster replaces the
	// previous portal pair before building the new pair, so rapid uses cannot
	// stack stale full-size portals on top of each other.
	removePair(casterUserId);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(casterUserId, targetUserId);
		return;
	}

	const pair: PortalPair = { casterUserId, targetUserId, portals: new Array<PortalVisual>() };
	activePairs.set(casterUserId, pair);

	const createdReverser = createPortal(pair, template, "reverser", reverserPreCframe, casterUserId, targetUserId);
	const createdTarget = createPortal(pair, template, "target", targetPreCframe, casterUserId, targetUserId);
	if (createdReverser === undefined && createdTarget === undefined) {
		activePairs.delete(casterUserId);
	}
}

function Start(): void {
	if (started) return;
	started = true;
	if (!ENABLED) {
		logInfo("[ReversalVfx] disabled ENABLED=false; no reversal portals will be cloned");
		return;
	}
	CombatAction.OnClientEvent.Connect(
		(
			actionName: unknown,
			reverserUserId: unknown,
			targetUserId: unknown,
			reverserPreCframe: unknown,
			targetPreCframe: unknown,
		) => {
			if (actionName !== REVERSAL_PORTAL_ACTION_NAME) return;
			if (
				!typeIs(reverserUserId, "number") ||
				!typeIs(targetUserId, "number") ||
				!typeIs(reverserPreCframe, "CFrame") ||
				!typeIs(targetPreCframe, "CFrame")
			) {
				logInfo("[ReversalVfx] exit=invalid_payload");
				return;
			}
			showReversalPortals(reverserUserId, targetUserId, reverserPreCframe, targetPreCframe);
		},
	);
}

export const ReversalVfxController = {
	Start,
};
