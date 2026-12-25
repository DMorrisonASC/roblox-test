// Client-only Smite strike presenter. The server publishes one replicated fact
// when Smite lands: a COMBAT_ACTION_REMOTE_NAME broadcast tagged
// SMITE_HIT_ACTION_NAME carrying the caster UserId followed by the full
// candidate UserId list (eligible targets, shielded included). This module owns
// only presentation: it resolves every candidate to its live character and
// plays the Studio-authored "smite" template once on each, so shielded
// candidates see the strike too even though the server ragdolled only the
// unshielded ones. It changes no gameplay state, fires no remotes, and writes
// no attributes.
//
// The template is the look. Code finds it by name across the whole of
// ReplicatedStorage (case-insensitive exact full name), walks the clone by
// class rather than by internal names, and fires the authored burst once per
// victim. Nothing here writes Color3, Texture, Size, Lifetime, Rate, or
// Enabled: if the template loops continuously or reads too short, that is a
// Studio edit, not a code patch.
//
// Every client receiving the broadcast draws every victim's strike, not only
// the caster's or victim's own. A strike is a shared combat beat visible to
// everyone near the victim; each viewer's client is the renderer.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	SMITE_HIT_ACTION_NAME,
	SMITE_THUNDER_VOLUME_ATTRIBUTE,
} from "shared/constants";
import { readVolumeSetting, SMITE_THUNDER_VOLUME_SETTING } from "shared/dontSpillIt/audioSettings";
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

// The authored Studio template's exact name is the lookup contract. This
// checkout's asset is named "smite"; lookup lowercases both sides so a
// case-only rename does not silently break the strike while the full name must
// still match exactly (no prefix or substring matching).
const SMITE_VFX_TEMPLATE_NAME = "smite";

// The Studio-authored thunder sound template's exact name, also matched
// case-insensitively across the whole ReplicatedStorage tree. The template
// owns SoundId, RollOffMode, distances, PlaybackSpeed and its base Volume; code
// only applies the player's 0-1 setting as a multiplier and parents/clones it.
const SMITE_THUNDER_TEMPLATE_NAME = "smiteThunder";

// Placeholder. Small extra lifetime after the sound's TimeLength before Debris
// removes the sound carrier; gives the final fade tail room without leaving a
// silent ghost anchor behind.
const SMITE_THUNDER_DEBRIS_TAIL_SECONDS = 0.5;

// Placeholder. Fallback only when a fresh clone reports TimeLength <= 0 before
// its audio metadata has loaded. Replacing it with a shorter number would cut
// off the thunder; the normal path uses the cloned Sound's exact TimeLength.
const SMITE_THUNDER_FALLBACK_TIME_LENGTH_SECONDS = 5;

// Placeholder. Master switch: false makes no clone and installs no
// subscription, rather than hiding a clone that was still built.
const ENABLED = true;

// Placeholder. Diagnostic bisect for "I see nothing": shows each carrier part
// as a bright neon shape at the clone's position. It is off before ship and
// never changes the template or writes a Color3/Size/Texture/Lifetime.
const DEBUG_SHOW_PART = false;

// Placeholder. How many particles the client asks each template emitter to
// release in its single one-shot burst. Each emitter keeps its own authored
// Rate/Lifetime/Size for looks; this only sizes the explicit burst request.
const SMITE_EMIT_COUNT = 12;

// Placeholder. Fixed time over which the one-shot's emission window is expected
// to run before only particles at the end of their authored lifetime remain.
// The clone deadline below is this window plus the template's longest emitter
// Lifetime: too short a deadline cuts the burst off mid-life and leaves a
// visibly clipped strike; too long a deadline leaves an invisible carrier
// ghost alive after every particle has faded. The template's emitters are
// currently authored continuously enabled, so this window is also the point at
// which a proper one-shot Studio template should have stopped emitting.
const SMITE_BURST_WINDOW_SECONDS = 0.25;

// Placeholder. Maximum downward distance searched from the victim's torso/root
// for the floor plane under the strike. It is a search bound, not a vertical
// placement offset: the strike uses the actual ray hit position, so platforms
// and drops of different heights land on their real floor instead of a guessed
// stud offset that would sink into it or float above it on other rigs/levels.
const SMITE_GROUND_RAY_LENGTH = 1000;

// Torso/root parts used only to choose the ray origin and capture the victim's
// position at clone time. The strike itself is never parented, welded, or
// locked to any of these parts: it is a stationary world strike under the
// victim, and the ray origin only supplies a real position to cast downward
// from. Fall back from the chest to HumanoidRootPart, then character.PrimaryPart.
const TORSO_PART_NAMES = ["UpperTorso", "LowerTorso", "Torso"];
const ROOT_PART_NAME = "HumanoidRootPart";

interface SmiteVisual {
	readonly clone: Instance;
	readonly soundAnchor: Instance | undefined;
}

interface GroundAnchor {
	readonly position: Vector3;
	readonly rayHit: boolean;
}

const visuals = new Map<Player, SmiteVisual>();
const warnedMissingTemplateNames = new Set<string>();
const warnedMissingSoundTemplateNames = new Set<string>();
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
	const wantedName = string.lower(SMITE_VFX_TEMPLATE_NAME);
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

function findSoundTemplate(): Sound | undefined {
	const wantedName = string.lower(SMITE_THUNDER_TEMPLATE_NAME);
	// Sound templates are found the same way as visual templates: exact name,
	// case-insensitive, whole ReplicatedStorage tree, class-checked as Sound so
	// a Folder or Part with the same name is not cloned.
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound") && string.lower(descendant.Name) === wantedName) {
			return descendant;
		}
	}
	return undefined;
}

function describeAudioCandidates(): string {
	const folders = new Array<string>();
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Folder") && string.lower(descendant.Name) === "audio") {
			const children = new Array<string>();
			for (const child of descendant.GetChildren()) {
				children.push(`${child.Name} (${child.ClassName})`);
			}
			folders.push(`${descendant.GetFullName()}:[${children.join(", ")}]`);
		}
	}
	const sounds = new Array<string>();
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound")) {
			sounds.push(descendant.GetFullName());
		}
	}
	return `audioFolders=[${folders.join("; ")}] sounds=[${sounds.join(", ")}]`;
}

function reportMissingSoundTemplate(player: Player): void {
	logInfo(
		`[SmiteVfx] sound_exit=no_template victim=${player.Name} userId=${player.UserId} name=${SMITE_THUNDER_TEMPLATE_NAME}`,
	);
	const key = string.lower(SMITE_THUNDER_TEMPLATE_NAME);
	if (warnedMissingSoundTemplateNames.has(key)) return;
	warnedMissingSoundTemplateNames.add(key);
	warn(
		`[SmiteVfx] sound template not found name=${SMITE_THUNDER_TEMPLATE_NAME}; ReplicatedStorage holds ${describeAudioCandidates()}`,
	);
}

function describeReplicatedStorage(): string {
	const top = new Array<string>();
	for (const child of replicatedStorage.GetChildren()) {
		top.push(`${child.Name} (${child.ClassName})`);
	}
	// List template-class instances too: a strike template that was misspelt,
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
		`[SmiteVfx] exit=no_template victim=${player.Name} userId=${player.UserId} name=${SMITE_VFX_TEMPLATE_NAME}`,
	);
	const key = string.lower(SMITE_VFX_TEMPLATE_NAME);
	if (warnedMissingTemplateNames.has(key)) {
		return;
	}
	warnedMissingTemplateNames.add(key);
	warn(
		`[SmiteVfx] template not found name=${SMITE_VFX_TEMPLATE_NAME}; ReplicatedStorage holds ${describeReplicatedStorage()}`,
	);
}

function findTorsoPart(character: Model): BasePart | undefined {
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

// Cast downward from the victim's real torso/root position and capture the floor
// hit once at clone time. The victim's own character is excluded from the query
// so its legs/torso cannot be mistaken for the floor. If the ray misses (void,
// non-collidable surface), fall back to the victim's root position rather than
// inventing an offset; the strike stays world-anchored either way, and the log
// reports whether the ground ray actually hit.
function findGroundAnchor(character: Model, originPart: BasePart): GroundAnchor {
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	params.FilterDescendantsInstances = [character];
	params.RespectCanCollide = true;

	const hit = workspace.Raycast(originPart.Position, new Vector3(0, -SMITE_GROUND_RAY_LENGTH, 0), params);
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
	const visual = visuals.get(player);
	if (visual === undefined) return;
	visuals.delete(player);
	// Destroy through the record rather than trusting only the Debris deadline:
	// a second Smite on the same victim must replace the older world strike and
	// its thunder sound before the next pair is built (one effect/sound per
	// owner). The world clone and sound anchor are parented to Workspace, so
	// they do not disappear when the body respawns; Debris is the deadline that
	// removes each even if the victim leaves mid-effect.
	if (visual.soundAnchor !== undefined && visual.soundAnchor.Parent !== undefined) {
		visual.soundAnchor.Destroy();
	}
	if (visual.clone.Parent !== undefined) {
		visual.clone.Destroy();
	}
}

function readLocalThunderVolumeSetting(): number {
	// Each viewer applies their own persisted smiteThunder setting to sounds
	// they hear. The server writes the Player attribute from the profile on
	// load and on change; reading it at play time covers a late joiner once the
	// loaded value has replicated and updates immediately after a future
	// settings adjustment without a second channel. A missing attribute (load
	// not yet completed) falls back to the shared default rather than muting.
	const localPlayer = players.LocalPlayer;
	const raw = localPlayer.GetAttribute(SMITE_THUNDER_VOLUME_ATTRIBUTE);
	return readVolumeSetting(raw, SMITE_THUNDER_VOLUME_SETTING);
}

function playThunderSound(player: Player, groundPosition: Vector3): Instance | undefined {
	const template = findSoundTemplate();
	if (template === undefined) {
		reportMissingSoundTemplate(player);
		return undefined;
	}

	const setting = readLocalThunderVolumeSetting();
	const templateVolume = template.Volume;
	const sound = template.Clone();
	// Only the setting multiplier is written; SoundId, RollOffMode/distance,
	// PlaybackSpeed and the rest stay as authored in the Studio template.
	sound.Volume = templateVolume * setting;

	// The visual carrier is Debris-destroyed after the short strike burst, while
	// the thunder clip is several seconds long. A Sound parented under that
	// short-lived clone would be cut off with it, and a Sound parented directly
	// to Workspace would be 2D/global. Give the sound its own invisible anchored
	// world carrier at the same captured ground CFrame so it is 3D-positional
	// at the strike and lives for its own TimeLength plus the small tail.
	const soundAnchor = new Instance("Part");
	soundAnchor.Name = "SmiteThunderAnchor";
	soundAnchor.Anchored = true;
	soundAnchor.CanCollide = false;
	soundAnchor.CanTouch = false;
	soundAnchor.CanQuery = false;
	soundAnchor.Transparency = 1;
	soundAnchor.CastShadow = false;
	soundAnchor.CFrame = new CFrame(groundPosition);
	soundAnchor.Parent = workspace;
	sound.Parent = soundAnchor;
	sound.Play();

	const rawTimeLength = sound.TimeLength;
	const timeLength = rawTimeLength > 0 ? rawTimeLength : SMITE_THUNDER_FALLBACK_TIME_LENGTH_SECONDS;
	const soundLifetime = timeLength + SMITE_THUNDER_DEBRIS_TAIL_SECONDS;
	debris.AddItem(sound, soundLifetime);
	debris.AddItem(soundAnchor, soundLifetime);

	logInfo(
		`[SmiteVfx] sound victim=${player.Name} userId=${player.UserId} name=${SMITE_THUNDER_TEMPLATE_NAME} setting=${setting} templateVolume=${templateVolume} volume=${sound.Volume} position=${tostring(groundPosition)} timeLength=${rawTimeLength} lifetime=${soundLifetime}`,
	);
	return soundAnchor;
}

function showSmite(player: Player, casterUserId: number): void {
	// One effect per owner/body: a second hit on the same victim replaces the
	// previous strike before anything new is built, so two overlapping clones
	// never sit on one character.
	removeVisual(player);

	const template = findTemplate();
	if (template === undefined) {
		reportMissingTemplate(player);
		return;
	}

	const character = player.Character;
	if (character === undefined) {
		logInfo(`[SmiteVfx] exit=no_character victim=${player.Name} userId=${player.UserId}`);
		return;
	}

	const torsoPart = findTorsoPart(character);
	if (torsoPart === undefined) {
		logInfo(`[SmiteVfx] exit=no_anchor victim=${player.Name} userId=${player.UserId} body=${character.Name}`);
		return;
	}

	// Capture the ground position once, before any ragdoll motion can change it.
	// The strike lands where the victim was when hit and stays there; it is not
	// recomputed and never follows the body while the ragdoll bends.
	const ground = findGroundAnchor(character, torsoPart);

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
		carrier.Name = "SmiteVfxCarrier";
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
		logInfo(`[SmiteVfx] exit=no_root_part victim=${player.Name} userId=${player.UserId} body=${character.Name}`);
		clone.Destroy();
		return;
	}

	// Capture every authored CFrame before moving anything, then place each part
	// relative to the template root at the captured ground CFrame. The target
	// uses world-identity orientation at the floor hit position, not the torso's
	// orientation, so a bending ragdoll cannot tilt the bolt. No weld is created
	// to the victim: the strike is a stationary world part, and welding it to a
	// torso would drag the lightning along with every ragdoll bend and step.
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
		// Stationary world carrier: Anchored=true keeps it fixed under the victim
		// without a weld to a moving body. Always non-interactive and invisible,
		// with shadows off — an invisible part still casts a shadow, and a
		// colliding carrier would turn a visual strike into a physics obstruction.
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
	// moves with a body; this ground strike is stationary, so clear it on every
	// clone emitter (the authored template currently has some LockedToPart
	// values set from its body-attached origin) rather than letting particles
	// lock to a part that is meant to stay in the world. The longest authored
	// particle life is read here, at clone time, so the Debris deadline follows
	// the template rather than a guessed fixed number.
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
			`[SmiteVfx] exit=no_emitter victim=${player.Name} userId=${player.UserId} body=${character.Name} anchor=ground position=${tostring(ground.position)}`,
		);
		clone.Destroy();
		return;
	}

	// The deadline covers the whole burst plus the longest particle life, and
	// no longer. Too short and a one-shot is destroyed mid-burst; too long and
	// it lingers as a ghost carrier after its particles have faded.
	const cloneLifetimeSeconds = SMITE_BURST_WINDOW_SECONDS + maxParticleLifetime;

	// Parent to Workspace, not the victim's character: the strike is a world
	// effect that lands at the captured ground position and must outlive the
	// body. Parenting to the character or welding to a torso would make the
	// lightning follow the ragdoll as it bends and falls. Debris bounds the
	// clone's lifetime so it cannot leak even if the victim leaves mid-effect.
	clone.Parent = workspace;

	// Fire once per emitter. Emit(count) is the client-side one-shot trigger and
	// leaves the authored Rate/Enabled/Lifetime untouched. If the template's
	// emitters are still continuously enabled (as the current asset is), they
	// keep emitting while the clone lives; that is a Studio edit to make the
	// template a true one-shot, not something this module overrides in code.
	let continuouslyEnabledEmitters = 0;
	for (const emitter of emitters) {
		if (emitter.Enabled && emitter.Rate > 0) {
			continuouslyEnabledEmitters += 1;
		}
		emitter.Emit(SMITE_EMIT_COUNT);
	}

	debris.AddItem(clone, cloneLifetimeSeconds);
	const soundAnchor = playThunderSound(player, ground.position);
	visuals.set(player, { clone, soundAnchor });

	const textures = new Array<string>();
	for (const emitter of emitters) {
		textures.push(tostring(emitter.Texture));
	}
	// Print after configuration so the line describes what was actually placed,
	// and always print it when the effect runs (not behind a debug switch).
	logInfo(
		`[SmiteVfx] ran victim=${player.Name} userId=${player.UserId} caster=${casterUserId} anchor=ground position=${tostring(ground.position)} groundRayHit=${ground.rayHit} parts=${parts.size()} emitters=${emitters.size()} texture=${textures.join(",")} burstWindow=${SMITE_BURST_WINDOW_SECONDS} maxParticleLife=${maxParticleLifetime} cloneLifetime=${cloneLifetimeSeconds} continuousEmitters=${continuouslyEnabledEmitters}`,
	);
}

function onSmiteHit(casterUserId: unknown, candidateUserIds: unknown): void {
	if (!typeIs(casterUserId, "number") || !typeIs(candidateUserIds, "table")) {
		logInfo("[SmiteVfx] exit=invalid_payload");
		return;
	}
	const ids = candidateUserIds as Array<unknown>;
	for (const rawUserId of ids) {
		if (!typeIs(rawUserId, "number")) {
			logInfo("[SmiteVfx] exit=invalid_victim");
			continue;
		}
		const victim = players.GetPlayerByUserId(rawUserId);
		if (victim === undefined) {
			logInfo(`[SmiteVfx] exit=no_player userId=${rawUserId}`);
			continue;
		}
		showSmite(victim, casterUserId);
	}
}

function Start(): void {
	if (started) return;
	started = true;
	if (!ENABLED) {
		logInfo("[SmiteVfx] disabled ENABLED=false; no smite VFX will be cloned");
		return;
	}
	CombatAction.OnClientEvent.Connect((actionName: unknown, casterUserId: unknown, candidates: unknown) => {
		if (actionName !== SMITE_HIT_ACTION_NAME) return;
		onSmiteHit(casterUserId, candidates);
	});
	players.PlayerRemoving.Connect((player) => {
		removeVisual(player);
	});
}

export const SmiteVfxController = {
	Start,
};
