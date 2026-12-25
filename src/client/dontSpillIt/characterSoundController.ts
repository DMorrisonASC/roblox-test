// Client-only character sound presenter. It owns two local presentation cues:
//
// 1. Distance-based footsteps for every live character on this client. Each
//    character gets one cloned Sound parented to its HumanoidRootPart, so the
//    Studio-authored 3D roll-off applies to remote players and the local player
//    stays at the listener position. The clone is reused for every step; cloning
//    per step would create garbage and make a missing-template warning or asset
//    lookup repeat on every stride. Movement is measured from actual horizontal
//    root displacement per Heartbeat rather than Humanoid.MoveDirection: on a
//    client, another player's MoveDirection is not replicated reliably, while
//    the HumanoidRootPart position is the authoritative replicated travel point
//    for both local and remote characters. Grounding is read from
//    Humanoid.FloorMaterial, and dead/despawning characters are detached so a
//    corpse or respawn cannot keep accumulating stride distance.
//
// 2. The successful-slap sound cue. The server already publishes one SlapHit
//    broadcast to every client after its immunity, eligibility, and overlap
//    checks (the same fact SlapHitVfx consumes). The payload is
//    (hitPosition, victimUserId, casterUserId); shielded candidates never reach
//    the broadcast, so they never produce this sound either. This module only
//    subscribes to that existing fact and plays the Studio-authored
//    goofySlapSound template at the captured hit position; it does not touch the
//    SlapHitVfx module or any gameplay state.
//
// Both templates are Studio-authored Sound instances found by exact name
// (case-insensitive) anywhere under ReplicatedStorage, matching the existing
// SmiteVfx template contract. The template owns SoundId, Volume, PlaybackSpeed,
// RollOff settings, and all other authored properties; code only clones it,
// parents it, and controls playback. Missing templates warn once per name and
// leave that cue silent without an invented fallback.
//
// The local character's engine-provided RbxCharacterSounds script is disabled
// defensively when present. The project itself has no RbxCharacterSounds script
// in StarterCharacterScripts or source, and its Project tree only mounts the
// TypeScript client folder, but Roblox inserts the default character-sounds
// LocalScript at Players.LocalPlayer.PlayerScripts.RbxCharacterSounds (not
// inside the character model) and creates default Sounds under the character's
// HumanoidRootPart. Leaving that script running doubles up the default Running
// loop with our template steps; disabling the PlayerScripts LocalScript and
// removing any default Running sound keeps only the Studio footstep template
// audible. No other player's default script needs touching here because a
// LocalScript in another player's PlayerScripts does not run on this client.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	HUMANOID_ROOT_PART_NAME,
	SETTING_SFX_VOLUME_ATTRIBUTE,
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

const FOOTSTEP_TEMPLATE_NAME = "footSteps2";
const SLAP_SOUND_TEMPLATE_NAME = "goofySlapSound";
const SLAP_SOUND_ANCHOR_NAME = "GoofySlapSoundAnchor";

// Placeholder. Horizontal travel in studs between footstep cues. A normal walk
// is roughly 16 studs/s, so 4.5 studs gives a readable cadence without running
// the clip faster than its short one-step length; retune after a playtest.
const FOOTSTEP_STRIDE_STUDS = 4.5;

// Placeholder. Ignore sub-frame positional noise below this horizontal delta so
// a character resting on a gently settling assembly does not slowly accumulate
// distance into a phantom step.
const FOOTSTEP_MOTION_EPSILON_STUDS = 0.01;

// Placeholder. A single-frame horizontal jump larger than this is a teleport
// (admin move, respawn placement, or map transition), not locomotion. Resetting
// the anchor and stride accumulator prevents teleports from firing a footstep
// and prevents stale pre-teleport distance from carrying into the destination.
const FOOTSTEP_TELEPORT_SNAP_STUDS = 24;

// Placeholder. Fallback only when a fresh sound clone reports TimeLength <= 0
// before its audio metadata has loaded. The normal path uses the clone's exact
// TimeLength; this keeps the Debris deadline from cutting off a plausible clip.
const SLAP_SOUND_FALLBACK_TIME_LENGTH_SECONDS = 2;

// Placeholder. Small tail after the slap sound's TimeLength before Debris
// removes its invisible world anchor and Sound clone.
const SLAP_SOUND_DEBRIS_TAIL_SECONDS = 0.5;

interface FootstepState {
	readonly character: Model;
	readonly root: BasePart;
	readonly humanoid: Humanoid;
	readonly sound: Sound;
	readonly baseVolume: number;
	readonly diedConnection: RBXScriptConnection;
	readonly destroyingConnection: RBXScriptConnection;
	distance: number;
	lastPosition: Vector3;
}

function readSfxScale(): number {
	const raw = players.LocalPlayer?.GetAttribute(SETTING_SFX_VOLUME_ATTRIBUTE);
	return typeIs(raw, "number") ? math.clamp(raw, 0, 1) : 0.65;
}

interface PlayerConnections {
	readonly characterAdded: RBXScriptConnection;
	readonly characterRemoving: RBXScriptConnection;
}

const warnedMissingTemplateNames = new Set<string>();
const footstepStates = new Map<Player, FootstepState>();
const playerConnections = new Map<Player, PlayerConnections>();
let loggedDefaultMuted = false;
let started = false;

function findSoundTemplate(templateName: string): Sound | undefined {
	const wantedName = string.lower(templateName);
	// Match the existing Studio-template lookup contract: exact full name,
	// case-insensitive, anywhere under ReplicatedStorage, and class-checked as a
	// Sound so a Folder or Part with the same name is never cloned as audio.
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound") && string.lower(descendant.Name) === wantedName) {
			return descendant;
		}
	}
	return undefined;
}

function describeSoundCandidates(): string {
	const sounds = new Array<string>();
	for (const descendant of replicatedStorage.GetDescendants()) {
		if (descendant.IsA("Sound")) {
			sounds.push(descendant.GetFullName());
		}
	}
	return `sounds=[${sounds.join(", ")}]`;
}

function resolveSoundTemplate(templateName: string): Sound | undefined {
	const template = findSoundTemplate(templateName);
	if (template !== undefined) return template;

	// Warn once per missing template name, never once per step, character, or
	// slap: a missing footstep asset would otherwise flood Output on every
	// character spawn and every stride check, while two absent assets must still
	// produce two separate diagnostics. No fallback asset is substituted.
	const key = string.lower(templateName);
	if (!warnedMissingTemplateNames.has(key)) {
		warnedMissingTemplateNames.add(key);
		warn(
			`[CharacterSound] sound template not found name=${templateName}; ReplicatedStorage holds ${describeSoundCandidates()}`,
		);
	}
	return undefined;
}

function detachCharacter(player: Player, reason: string): void {
	const state = footstepStates.get(player);
	if (state === undefined) return;
	footstepStates.delete(player);

	state.diedConnection.Disconnect();
	state.destroyingConnection.Disconnect();
	if (state.sound.Parent !== undefined) {
		state.sound.Stop();
		state.sound.Destroy();
	}
	logInfo(`[CharacterSound] footstep_detach player=${player.Name} userId=${player.UserId} reason=${reason}`);
}

function suppressDefaultCharacterSounds(character: Model | undefined): void {
	const silence = (): void => {
		let found = false;

		// RbxCharacterSounds is a LocalScript in the local player's PlayerScripts,
		// not a child of the character model. The first implementation searched
		// the character only and therefore left the engine loop enabled; check the
		// actual container (and the character as a defensive fallback) so the
		// default Running loop cannot play underneath our template steps.
		const localPlayer = players.LocalPlayer;
		if (localPlayer !== undefined) {
			const playerScripts = localPlayer.FindFirstChild("PlayerScripts");
			if (playerScripts !== undefined) {
				for (const descendant of playerScripts.GetDescendants()) {
					if (descendant.IsA("BaseScript") && string.lower(descendant.Name) === "rbxcharactersounds") {
						found = true;
						descendant.Enabled = false;
						descendant.Disabled = true;
						descendant.Destroy();
					}
				}
			}
		}

		if (character !== undefined && character.Parent !== undefined) {
			const defaultScript = character.FindFirstChild("RbxCharacterSounds", true);
			if (defaultScript !== undefined && defaultScript.IsA("BaseScript")) {
				found = true;
				defaultScript.Enabled = false;
				defaultScript.Disabled = true;
				defaultScript.Destroy();
			}
			// The default script creates a looped Sound named Running under the
			// character root. Stop and destroy only that named default loop; never
			// touch the Studio template or our own foostSteps2 clone.
			for (const descendant of character.GetDescendants()) {
				if (descendant.IsA("Sound") && string.lower(descendant.Name) === "running") {
					found = true;
					descendant.Stop();
					descendant.Destroy();
				}
			}
		}

		if (found && !loggedDefaultMuted) {
			loggedDefaultMuted = true;
			logInfo(`[CharacterSound] muted default RbxCharacterSounds character=${character?.Name ?? "unknown"}`);
		}
	};

	silence();
	// RbxCharacterSounds can be inserted just after CharacterAdded on a fresh
	// body. Deferred and short-delayed passes catch that ordering without
	// installing a long-lived child listener that could outlive the character.
	task.defer(silence);
	task.delay(0.5, silence);
}

function buildFootstepState(player: Player, character: Model, humanoid: Humanoid, root: BasePart): void {
	if (character.Parent === undefined || player.Character !== character) return;
	const existing = footstepStates.get(player);
	if (existing !== undefined && existing.character === character) return;

	const template = resolveSoundTemplate(FOOTSTEP_TEMPLATE_NAME);
	if (template === undefined) return;

	const sound = template.Clone();
	const baseVolume = template.Volume;
	sound.Volume = baseVolume * readSfxScale();
	sound.Parent = root;
	const state: FootstepState = {
		character,
		root,
		humanoid,
		sound,
		baseVolume,
		diedConnection: humanoid.Died.Connect(() => detachCharacter(player, "died")),
		destroyingConnection: character.Destroying.Connect(() => detachCharacter(player, "destroyed")),
		distance: 0,
		lastPosition: root.Position,
	};
	footstepStates.set(player, state);
	logInfo(
		`[CharacterSound] footstep_attach player=${player.Name} userId=${player.UserId} character=${character.Name} root=${root.Name} template=${FOOTSTEP_TEMPLATE_NAME}`,
	);
}

function attachCharacter(player: Player, character: Model): void {
	detachCharacter(player, "replace");

	if (player === players.LocalPlayer) {
		suppressDefaultCharacterSounds(character);
	}

	const humanoidInstance = character.FindFirstChildOfClass("Humanoid");
	const rootInstance = character.FindFirstChild(HUMANOID_ROOT_PART_NAME);
	if (humanoidInstance !== undefined && rootInstance !== undefined && rootInstance.IsA("BasePart")) {
		buildFootstepState(player, character, humanoidInstance, rootInstance);
		return;
	}

	// CharacterAdded can fire before the Humanoid or HumanoidRootPart finishes
	// replicating to the client. An earlier version returned immediately in that
	// window and never retried, leaving the live character with no foostSteps2
	// clone at all. Wait for the rig in a spawned thread instead of yielding the
	// CharacterAdded handler, then attach only if this is still the player's
	// current body.
	task.spawn(() => {
		const humanoid = character.WaitForChild("Humanoid", 5);
		const root = character.WaitForChild(HUMANOID_ROOT_PART_NAME, 5);
		if (
			humanoid === undefined ||
			root === undefined ||
			!humanoid.IsA("Humanoid") ||
			!root.IsA("BasePart") ||
			character.Parent === undefined ||
			player.Character !== character
		) {
			logInfo(
				`[CharacterSound] footstep_attach_deferred_failed player=${player.Name} userId=${player.UserId} character=${character.Name}`,
			);
			return;
		}
		buildFootstepState(player, character, humanoid, root);
	});
}

function trackPlayer(player: Player): void {
	if (playerConnections.has(player)) return;
	const characterAdded = player.CharacterAdded.Connect((character) => attachCharacter(player, character));
	const characterRemoving = player.CharacterRemoving.Connect(() => detachCharacter(player, "character_removing"));
	playerConnections.set(player, { characterAdded, characterRemoving });
	if (player.Character !== undefined) attachCharacter(player, player.Character);
}

function untrackPlayer(player: Player): void {
	const connections = playerConnections.get(player);
	if (connections !== undefined) {
		playerConnections.delete(player);
		connections.characterAdded.Disconnect();
		connections.characterRemoving.Disconnect();
	}
	detachCharacter(player, "player_removing");
}

function playFootstep(state: FootstepState): void {
	if (state.sound.Parent === undefined) return;
	state.sound.Volume = state.baseVolume * readSfxScale();
	if (state.sound.IsPlaying) {
		state.sound.Stop();
	}
	state.sound.TimePosition = 0;
	state.sound.Play();
}

function updateFootsteps(): void {
	for (const [, state] of footstepStates) {
		if (state.character.Parent === undefined || state.root.Parent === undefined || state.humanoid.Health <= 0) {
			continue;
		}

		const currentPosition = state.root.Position;
		const dx = currentPosition.X - state.lastPosition.X;
		const dz = currentPosition.Z - state.lastPosition.Z;
		state.lastPosition = currentPosition;
		const horizontalDelta = math.sqrt(dx * dx + dz * dz);

		if (horizontalDelta > FOOTSTEP_TELEPORT_SNAP_STUDS) {
			state.distance = 0;
			continue;
		}
		if (state.humanoid.FloorMaterial === Enum.Material.Air) {
			// Reset rather than pausing the accumulator so a jump cannot land
			// with partial stride distance preserved from before takeoff.
			state.distance = 0;
			continue;
		}
		if (horizontalDelta < FOOTSTEP_MOTION_EPSILON_STUDS) {
			continue;
		}

		state.distance += horizontalDelta;
		if (state.distance < FOOTSTEP_STRIDE_STUDS) continue;
		state.distance = 0;
		playFootstep(state);
	}
}

function playSlapSound(hitPosition: Vector3): void {
	const template = resolveSoundTemplate(SLAP_SOUND_TEMPLATE_NAME);
	if (template === undefined) return;

	const sound = template.Clone();
	sound.Volume = template.Volume * readSfxScale();
	// The slap fact carries the single authoritative hit point. Keep the sound
	// on its own anchored world carrier so it stays 3D-positional at that point
	// even if the victim is ragdolled away or respawns, and let Debris clean up
	// both the Sound and its anchor after the authored clip length.
	const soundAnchor = new Instance("Part");
	soundAnchor.Name = SLAP_SOUND_ANCHOR_NAME;
	soundAnchor.Anchored = true;
	soundAnchor.CanCollide = false;
	soundAnchor.CanTouch = false;
	soundAnchor.CanQuery = false;
	soundAnchor.Transparency = 1;
	soundAnchor.CastShadow = false;
	soundAnchor.CFrame = new CFrame(hitPosition);
	soundAnchor.Parent = workspace;
	sound.Parent = soundAnchor;
	sound.Play();

	const rawTimeLength = sound.TimeLength;
	const timeLength = rawTimeLength > 0 ? rawTimeLength : SLAP_SOUND_FALLBACK_TIME_LENGTH_SECONDS;
	const lifetime = timeLength + SLAP_SOUND_DEBRIS_TAIL_SECONDS;
	debris.AddItem(sound, lifetime);
	debris.AddItem(soundAnchor, lifetime);
	logInfo(
		`[CharacterSound] slap_sound name=${SLAP_SOUND_TEMPLATE_NAME} position=${tostring(hitPosition)} timeLength=${rawTimeLength} lifetime=${lifetime}`,
	);
}

function Start(): void {
	if (started) return;
	started = true;

	for (const player of players.GetPlayers()) {
		trackPlayer(player);
	}
	// Explicitly track LocalPlayer too: at client bootstrap the local player can
	// already be present while PlayerAdded never fires for them on this client,
	// and relying only on GetPlayers() could leave the local character without a
	// footstep clone and with the default sound script still running.
	const localPlayer = players.LocalPlayer;
	if (localPlayer !== undefined) {
		trackPlayer(localPlayer);
		suppressDefaultCharacterSounds(localPlayer.Character);
	}
	players.PlayerAdded.Connect(trackPlayer);
	players.PlayerRemoving.Connect(untrackPlayer);

	runService.Heartbeat.Connect(updateFootsteps);
	logInfo(
		`[CharacterSound] started players=${players.GetPlayers().size()} local=${localPlayer !== undefined ? localPlayer.Name : "nil"}`,
	);

	CombatAction.OnClientEvent.Connect(
		(actionName: unknown, hitPosition: unknown, victimUserId: unknown, casterUserId: unknown) => {
			if (actionName !== SLAP_HIT_ACTION_NAME) return;
			if (!typeIs(hitPosition, "Vector3") || !typeIs(victimUserId, "number") || !typeIs(casterUserId, "number")) {
				return;
			}
			playSlapSound(hitPosition);
		},
	);
}

export const CharacterSoundController = { Start };
