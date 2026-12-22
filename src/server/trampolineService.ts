import { TRAMPOLINE_TAG } from "shared/constants";
import { logInfo } from "shared/logger";

// Placeholder. One fixed upward speed shared by both launch clauses: jumping
// while standing on a trampoline and arriving on one from the air. Height goes
// as speed squared (with default gravity, this speed gives roughly a 43-stud
// ballistic apex plus the held-rise window below), so tune it as one value. A
// direct AssemblyLinearVelocity write loses to the Humanoid controller every
// physics step; this target is instead carried by a short-lived LinearVelocity
// constraint, which is solved after the controller and becomes the last word.
const TRAMPOLINE_LAUNCH_SPEED = 130;

// Placeholder. How long the constraint holds the launch velocity before it is
// destroyed. This is a few physics steps: long enough to survive a dropped
// step and overcome the Humanoid controller's grounded correction, short enough
// that the character is ballistic afterwards and cannot stay glued upward.
const TRAMPOLINE_LAUNCH_SECONDS = 0.06;

// Placeholder. Maximum upward force for the launch constraint. A ~15-mass R15
// rig needs roughly 117,000 N to restore a 130 studs/s velocity zeroed over one
// step; this is about four times that. Force limits MUST be enabled and
// per-axis so the constraint only drives Y and does not kill horizontal motion.
const TRAMPOLINE_UPWARD_FORCE = 5e5;

// Placeholder. A resting character can emit short Touched/TouchEnded pairs as
// physics jitters. Remembering the last contact-change timestamp briefly keeps
// the jump detector from seeing "not touching" on the exact frame the jump is
// read, which would make super-jumps fire only intermittently. The window is
// short so actually walking off the trampoline stops counting as touching.
const TRAMPOLINE_TOUCH_GRACE_SECONDS = 0.15;

// Placeholder. StateChanged can report Landed just before or just after Touched
// depending on physics ordering. Keeping the airborne flag set briefly after
// touchdown covers both event orders without creating a per-frame sampler.
const TRAMPOLINE_AIRBORNE_GRACE_SECONDS = 0.25;

// Placeholder. Per-player contact-burst cooldown: it collapses the several
// Touched/body-part events and the two launch clauses from one landing into one
// launch, but stays much shorter than the super-jump airtime (~1.33s for the
// speed above). A longer lock that waits for a grounded frame misses held-jump
// auto-jumps, making rapid jumping or holding jump appear to do nothing.
const TRAMPOLINE_LAUNCH_COOLDOWN_SECONDS = 0.3;

type LaunchSource = "jump" | "arrival";

interface TrampolineConnections {
	touched: RBXScriptConnection;
	touchEnded: RBXScriptConnection;
	destroying: RBXScriptConnection;
}

interface CharacterTrampolineState {
	character: Model;
	humanoid: Humanoid;
	stateConnection?: RBXScriptConnection;
	// trampoline part -> character body parts currently touching it
	contacts: Map<BasePart, Map<BasePart, boolean>>;
	lastTrampolineContactAt: number;
	airborne: boolean;
	lastLaunchAt: number;
}

const collectionService = game.GetService("CollectionService");
const players = game.GetService("Players");
const workspace = game.GetService("Workspace");

const trampolineConnections = new Map<BasePart, TrampolineConnections>();
const characterStates = new Map<Player, CharacterTrampolineState>();
const characterAddedConnections = new Map<Player, RBXScriptConnection>();
let started = false;

function getPlayerFromTouchedPart(touchedPart: BasePart): Player | undefined {
	// Standard player character body parts are direct children of the character
	// Model. Requiring that direct-parent relationship while walking up to a
	// player Model excludes tools, accessories, held bowls, thrown objects, and
	// trampoline parts nested under or welded to the character; the Humanoid
	// limb/R15 check in handleTouched is the second guard against a non-body
	// part parented directly to the character. Players:GetPlayerFromCharacter
	// is the project-standard way to confirm the Model belongs to a player. A
	// loose object in Workspace has no player-character ancestor and is ignored.
	let current: Instance | undefined = touchedPart;
	while (current !== undefined && current !== workspace) {
		if (current.IsA("Model")) {
			const player = players.GetPlayerFromCharacter(current);
			if (player !== undefined) {
				return touchedPart.Parent === current ? player : undefined;
			}
		}
		current = current.Parent;
	}
	return undefined;
}

function isCharacterBodyPart(humanoid: Humanoid, part: BasePart): boolean {
	const isLimb = humanoid.GetLimb(part) !== Enum.Limb.Unknown;
	const isR15BodyPart = humanoid.GetBodyPartR15(part) !== Enum.BodyPartR15.Unknown;
	return isLimb || isR15BodyPart;
}

function isAirborneState(state: Enum.HumanoidStateType): boolean {
	return state === Enum.HumanoidStateType.Jumping || state === Enum.HumanoidStateType.Freefall;
}

function canLaunch(state: CharacterTrampolineState, now: number): boolean {
	return now - state.lastLaunchAt >= TRAMPOLINE_LAUNCH_COOLDOWN_SECONDS;
}

function isTouchingTrampoline(state: CharacterTrampolineState, now: number): boolean {
	if (!state.contacts.isEmpty()) {
		return true;
	}
	// Touched/TouchEnded jitter can briefly empty the contact set while the
	// character is still resting on the trampoline. The grace timestamp avoids
	// a false "not touching" at the exact frame the jump state is read, which
	// would make super-jumps fire intermittently; it also prevents a duplicate
	// arrival launch while the same contact is jittering.
	return now - state.lastTrampolineContactAt <= TRAMPOLINE_TOUCH_GRACE_SECONDS;
}

function hasRecentAirborneState(state: CharacterTrampolineState): boolean {
	return state.airborne || isAirborneState(state.humanoid.GetState());
}

function createCharacterState(player: Player, character: Model): CharacterTrampolineState | undefined {
	const existing = characterStates.get(player);
	if (existing !== undefined && existing.character === character) {
		return existing;
	}
	existing?.stateConnection?.Disconnect();

	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		characterStates.delete(player);
		return undefined;
	}

	const state: CharacterTrampolineState = {
		character,
		humanoid,
		contacts: new Map<BasePart, Map<BasePart, boolean>>(),
		lastTrampolineContactAt: -math.huge,
		airborne: isAirborneState(humanoid.GetState()),
		lastLaunchAt: -math.huge,
	};
	state.stateConnection = humanoid.StateChanged.Connect((oldState, newState) => {
		handleHumanoidStateChanged(player, state, oldState, newState);
	});
	characterStates.set(player, state);
	return state;
}

function getOrCreateCharacterState(player: Player): CharacterTrampolineState | undefined {
	const existing = characterStates.get(player);
	if (existing !== undefined && existing.character === player.Character) {
		return existing;
	}
	const character = player.Character;
	if (character === undefined) {
		return undefined;
	}
	return createCharacterState(player, character);
}

function addTrampolineContact(state: CharacterTrampolineState, trampoline: BasePart, touchedPart: BasePart): void {
	let trampolineContacts = state.contacts.get(trampoline);
	if (trampolineContacts === undefined) {
		trampolineContacts = new Map<BasePart, boolean>();
		state.contacts.set(trampoline, trampolineContacts);
	}
	trampolineContacts.set(touchedPart, true);
}

function removeTrampolineContact(state: CharacterTrampolineState, trampoline: BasePart, touchedPart: BasePart): void {
	const trampolineContacts = state.contacts.get(trampoline);
	if (trampolineContacts === undefined) {
		return;
	}
	trampolineContacts.delete(touchedPart);
	if (trampolineContacts.isEmpty()) {
		state.contacts.delete(trampoline);
	}
}

function launchFromTrampoline(player: Player, state: CharacterTrampolineState, source: LaunchSource): void {
	const now = workspace.GetServerTimeNow();
	if (!canLaunch(state, now)) {
		return;
	}

	const character = state.character;
	const humanoid = state.humanoid;
	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (humanoid.Health <= 0 || rootPart === undefined || !rootPart.IsA("BasePart")) {
		return;
	}
	state.lastLaunchAt = now;

	const applyLaunch = () => {
		if (characterStates.get(player) !== state || state.character !== character || state.humanoid !== humanoid) {
			return;
		}
		if (humanoid.Parent === undefined || humanoid.Health <= 0 || rootPart.Parent === undefined) {
			return;
		}

		// A lobby freeze owner does not exist yet. When one lands, this is the
		// hook that must query the owning freeze state before applying the launch
		// and return early for a frozen character; do not infer frozen from
		// WalkSpeed or another property the trampoline does not own.
		const beforeY = rootPart.AssemblyLinearVelocity.Y;
		const attachment = new Instance("Attachment");
		attachment.Name = "TrampolineLaunchAttachment";
		attachment.Parent = rootPart;

		const velocity = new Instance("LinearVelocity");
		velocity.Name = "TrampolineLaunchVelocity";
		velocity.Attachment0 = attachment;
		velocity.RelativeTo = Enum.ActuatorRelativeTo.World;
		velocity.VelocityConstraintMode = Enum.VelocityConstraintMode.Vector;
		velocity.VectorVelocity = new Vector3(0, TRAMPOLINE_LAUNCH_SPEED, 0);
		velocity.ForceLimitsEnabled = true;
		velocity.ForceLimitMode = Enum.ForceLimitMode.PerAxis;
		velocity.MaxAxesForce = new Vector3(0, TRAMPOLINE_UPWARD_FORCE, 0);
		velocity.Parent = rootPart;

		// One-shot impulse: the constraint is destroyed after a few physics steps.
		// Leaving it attached would keep driving Y after the launch and leave the
		// character floating; writing AssemblyLinearVelocity directly is worse
		// because the Humanoid controller rewrites the root velocity each step and
		// overwrites the write before it produces visible motion. The Y-only force
		// limit leaves horizontal velocity untouched, and no part normal is read.
		logInfo(
			`[Trampoline] launch player=${player.Name} source=${source} beforeY=${beforeY} speed=${TRAMPOLINE_LAUNCH_SPEED} seconds=${TRAMPOLINE_LAUNCH_SECONDS}`,
		);

		task.delay(TRAMPOLINE_LAUNCH_SECONDS, () => {
			if (velocity.Parent !== undefined) {
				velocity.Destroy();
			}
			if (attachment.Parent !== undefined) {
				attachment.Destroy();
			}
		});

		// Ground-truth check: after the servo is gone and gravity has had time to
		// act, a positive Y velocity means the launch took; near-zero with a solid
		// floor material means the Humanoid controller still won.
		task.delay(0.2, () => {
			if (rootPart.Parent === undefined || humanoid.Parent === undefined) {
				return;
			}
			logInfo(
				`[Trampoline] check player=${player.Name} velocityY=${rootPart.AssemblyLinearVelocity.Y} posY=${rootPart.Position.Y} state=${tostring(humanoid.GetState())} floor=${tostring(humanoid.FloorMaterial)}`,
			);
		});
	};

	applyLaunch();
}

function handleHumanoidStateChanged(
	player: Player,
	state: CharacterTrampolineState,
	oldState: Enum.HumanoidStateType,
	newState: Enum.HumanoidStateType,
): void {
	if (characterStates.get(player) !== state) {
		return;
	}

	const now = workspace.GetServerTimeNow();
	if (isAirborneState(newState)) {
		state.airborne = true;
	} else if (isAirborneState(oldState) && state.airborne) {
		// Leave airborne true through touchdown so Touched can still recognize
		// the arrival regardless of whether StateChanged(Landed) is delivered
		// before or after it; clear it only once the character is still grounded
		// after the grace window.
		task.delay(TRAMPOLINE_AIRBORNE_GRACE_SECONDS, () => {
			if (characterStates.get(player) !== state) {
				return;
			}
			if (!isAirborneState(state.humanoid.GetState())) {
				state.airborne = false;
			}
		});
	}

	if (
		newState === Enum.HumanoidStateType.Jumping &&
		state.humanoid.Health > 0 &&
		isTouchingTrampoline(state, now) &&
		canLaunch(state, now)
	) {
		// Clause 1: a jump pressed while standing on a trampoline. A jump state
		// fired while airborne has no active trampoline contact, so it cannot
		// trigger this clause; clause 2 handles the arrival instead. The short
		// cooldown collapses a landing burst without blocking the next jump.
		launchFromTrampoline(player, state, "jump");
	}
}

function handleTouched(trampoline: BasePart, touchedPart: BasePart): void {
	const player = getPlayerFromTouchedPart(touchedPart);
	if (player === undefined) {
		return;
	}
	const state = getOrCreateCharacterState(player);
	if (state === undefined || state.humanoid.Health <= 0) {
		return;
	}
	if (!isCharacterBodyPart(state.humanoid, touchedPart)) {
		return;
	}

	const now = workspace.GetServerTimeNow();
	const wasTouchingTrampoline = isTouchingTrampoline(state, now);
	state.lastTrampolineContactAt = now;
	addTrampolineContact(state, trampoline, touchedPart);

	if (!wasTouchingTrampoline && hasRecentAirborneState(state) && canLaunch(state, now)) {
		// Clause 2: the character arrived from the air. The contact-burst cooldown
		// is stamped before the impulse so other body parts firing Touched in the
		// same landing cannot launch a second time, while a later bounce is still
		// accepted once the short cooldown has expired.
		launchFromTrampoline(player, state, "arrival");
	}
}

function handleTouchEnded(trampoline: BasePart, touchedPart: BasePart): void {
	const player = getPlayerFromTouchedPart(touchedPart);
	if (player === undefined) {
		return;
	}
	const state = characterStates.get(player);
	if (state === undefined || state.character !== player.Character) {
		return;
	}
	if (!isCharacterBodyPart(state.humanoid, touchedPart)) {
		return;
	}

	// Refresh the grace timestamp on TouchEnded too: a resting character can
	// temporarily lose its contact set to physics jitter, and the next jump
	// must still count as being on the trampoline.
	state.lastTrampolineContactAt = workspace.GetServerTimeNow();
	removeTrampolineContact(state, trampoline, touchedPart);
}

function trackTrampoline(instance: Instance): void {
	if (!instance.IsA("BasePart")) {
		warn(
			`[Trampoline] tag '${TRAMPOLINE_TAG}' is on ${instance.ClassName} (${instance.GetFullName()}), not a BasePart — put the tag on the part itself`,
		);
		return;
	}
	if (trampolineConnections.has(instance)) {
		return;
	}

	const touched = instance.Touched.Connect((otherPart) => {
		handleTouched(instance, otherPart);
	});
	const touchEnded = instance.TouchEnded.Connect((otherPart) => {
		handleTouchEnded(instance, otherPart);
	});
	const destroying = instance.Destroying.Connect(() => {
		untrackTrampoline(instance);
	});
	trampolineConnections.set(instance, { touched, touchEnded, destroying });
}

function untrackTrampoline(instance: Instance): void {
	if (!instance.IsA("BasePart")) {
		return;
	}
	const connections = trampolineConnections.get(instance);
	if (connections === undefined) {
		return;
	}

	trampolineConnections.delete(instance);
	connections.touched.Disconnect();
	connections.touchEnded.Disconnect();
	connections.destroying.Disconnect();
	characterStates.forEach((state) => {
		state.contacts.delete(instance);
	});
}

function setupPlayer(player: Player): void {
	if (characterAddedConnections.has(player)) {
		return;
	}
	const characterAdded = player.CharacterAdded.Connect((character) => {
		createCharacterState(player, character);
	});
	characterAddedConnections.set(player, characterAdded);
	if (player.Character !== undefined) {
		createCharacterState(player, player.Character);
	}
}

function removePlayer(player: Player): void {
	characterAddedConnections.get(player)?.Disconnect();
	characterAddedConnections.delete(player);
	characterStates.get(player)?.stateConnection?.Disconnect();
	characterStates.delete(player);
}

function start(): void {
	if (started) {
		return;
	}
	started = true;

	// Connect the tag-change signals before scanning the existing tags so a
	// part tagged immediately after boot cannot slip through the gap between
	// the initial scan and signal subscription. This is what prevents a
	// trampoline from only working when it happened to exist when the script
	// started. CollectionService:GetTagged searches the whole DataModel tree,
	// so nesting depth and a fixed Workspace folder are irrelevant.
	collectionService.GetInstanceAddedSignal(TRAMPOLINE_TAG).Connect(trackTrampoline);
	collectionService.GetInstanceRemovedSignal(TRAMPOLINE_TAG).Connect(untrackTrampoline);
	const tagged = collectionService.GetTagged(TRAMPOLINE_TAG);
	for (const instance of tagged) {
		trackTrampoline(instance);
	}
	if (trampolineConnections.isEmpty()) {
		warn(`[Trampoline] mounted bound=0 tagged=${tagged.size()} — tag a BasePart as '${TRAMPOLINE_TAG}'`);
	} else {
		logInfo(`[Trampoline] mounted bound=${trampolineConnections.size()} tagged=${tagged.size()}`);
	}

	for (const player of players.GetPlayers()) {
		setupPlayer(player);
	}
	players.PlayerAdded.Connect(setupPlayer);
	players.PlayerRemoving.Connect(removePlayer);
}

export const TrampolineService = {
	start,
};
