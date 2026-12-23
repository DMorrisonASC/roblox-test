// Server lobby-attraction owner ported from the Studio-only
// `ServerScriptService.DontSpillIt.LobbyAttractionManager` ModuleScript. It is
// the active trampoline launch/tilt/VFX trigger and the walk-in tournament
// portal opt-in detector. The port keeps its exact timing, proximity bounds,
// streak table, and remote message names; duplicated lobby observers in the
// older TS stack must be retired when this module is wired as the only stack.
//
// Trampoline launching intentionally remains client-applied through
// `CombatAction` (the player's network-owned character gets an immediate
// response), while this server module owns the authoritative detection,
// cooldown, streak, and portal eligibility decisions.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	IN_KITCHEN_ATTRIBUTE,
	LOBBY_MODEL_NAME,
	LOBBY_REDESIGN_MODEL_NAME,
	PORTAL_OPT_IN_PAD_NAME,
	TOURNAMENT_PORTAL_MODEL_NAME,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	TRAMPOLINE_ADDONS_FOLDER_NAME,
	TRAMPOLINE_BOUNCE_PAD_NAME,
	TRAMPOLINE_MODEL_NAME,
} from "shared/constants";

export type PortalOptInHandler = (player: Player, wantQueued: boolean) => void;

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);
const combatActionInstance = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
assert(combatActionInstance.IsA("RemoteEvent"), "Expected DontSpillIt.Remotes.CombatAction RemoteEvent");
const CombatAction = combatActionInstance;

let started = false;
const lastBounceTime = new Map<Player, number>();
const bounceStreak = new Map<Player, number>();
const lastPortalStep = new Map<Player, number>();
// Edge-trigger state: it ensures clicking SET AFK while standing near the pad
// does not immediately re-enroll the player until they step away and walk back.
const inPortalPadZone = new Map<Player, boolean>();
let onPortalOptInCallback: PortalOptInHandler | undefined;

// Trampoline calibration (matches Workspace.Lobby.Trampoline geometry).
const TRAMP_RADIUS = 15.0;
const BOUNCE_COOLDOWN = 0.52;
// Placeholder. Launch speeds for successive bounces; retained from the Studio
// manager until gameplay tuning revisits the trampoline.
const STREAK_VELOCITIES = [74, 86, 96];
// Used only when the optional BouncePad part is absent; the original source
// carried this fallback coordinate so the attraction remains usable in a
// partially imported lobby.
const FALLBACK_TRAMPOLINE_POSITION = new Vector3(164.39, 113.22, -10.94);
const PORTAL_PAD_HALF_WIDTH = 9.2;
const PORTAL_PAD_HALF_DEPTH = 4.0;
const PORTAL_PAD_MAX_VERTICAL = 4.5;
const PORTAL_STEP_COOLDOWN = 1.8;

function setPortalOptInHandler(handler: PortalOptInHandler | undefined): void {
	onPortalOptInCallback = handler;
}

function start(): void {
	if (started) return;
	started = true;

	players.PlayerRemoving.Connect((player) => {
		lastBounceTime.delete(player);
		bounceStreak.delete(player);
		lastPortalStep.delete(player);
		inPortalPadZone.delete(player);
	});

	runService.Heartbeat.Connect(() => {
		const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
		if (lobby === undefined) return;

		const trampoline = lobby.FindFirstChild(TRAMPOLINE_MODEL_NAME);
		const addons = trampoline?.FindFirstChild(TRAMPOLINE_ADDONS_FOLDER_NAME);
		const bouncePad = addons?.FindFirstChild(TRAMPOLINE_BOUNCE_PAD_NAME);
		const trampPos =
			bouncePad !== undefined && bouncePad.IsA("BasePart") ? bouncePad.Position : FALLBACK_TRAMPOLINE_POSITION;

		const redesign = lobby.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME);
		const portal = redesign?.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME);
		const portalPadInstance = portal?.FindFirstChild(PORTAL_OPT_IN_PAD_NAME);
		const portalPad =
			portalPadInstance !== undefined && portalPadInstance.IsA("BasePart") ? portalPadInstance : undefined;

		const now = os.clock();

		for (const player of players.GetPlayers()) {
			if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
				continue;
			}
			const character = player.Character;
			if (character === undefined) continue;
			const humanoid = character.FindFirstChildOfClass("Humanoid");
			const rootPart = character.FindFirstChild("HumanoidRootPart");
			if (humanoid === undefined || rootPart === undefined || !rootPart.IsA("BasePart") || humanoid.Health <= 0) {
				continue;
			}

			const pos = rootPart.Position;
			const vel = rootPart.AssemblyLinearVelocity;
			const dx = pos.X - trampPos.X;
			const dz = pos.Z - trampPos.Z;
			const horizDistSq = dx * dx + dz * dz;
			const dy = pos.Y - trampPos.Y;

			if (horizDistSq <= TRAMP_RADIUS * TRAMP_RADIUS && dy >= -0.6 && dy <= 5.2 && vel.Y <= 4.5) {
				const lastT = lastBounceTime.get(player) ?? 0;
				if (now - lastT >= BOUNCE_COOLDOWN) {
					lastBounceTime.set(player, now);
					let prevStreak = bounceStreak.get(player) ?? 0;
					if (now - lastT <= 3.6) {
						prevStreak = math.min(3, prevStreak + 1);
					} else {
						prevStreak = 1;
					}
					bounceStreak.set(player, prevStreak);

					const launchY = STREAK_VELOCITIES[prevStreak - 1] ?? 86;
					// Fire immediate client-owned launch (instant and lag-free on
					// LocalPlayer's network-owned HumanoidRootPart).
					CombatAction.FireClient(
						player,
						"TrampolineLaunch",
						launchY,
						new Vector3(pos.X, trampPos.Y + 0.35, pos.Z),
					);
					// Broadcast mat compression animation, particles and springy bounce
					// SFX to all clients.
					CombatAction.FireAllClients(
						"TrampolineVFX",
						new Vector3(pos.X, trampPos.Y + 0.35, pos.Z),
						prevStreak,
					);
				}
			} else if (
				horizDistSq > (TRAMP_RADIUS + 3.5) * (TRAMP_RADIUS + 3.5) &&
				humanoid.FloorMaterial !== Enum.Material.Air
			) {
				// Reset bounce streak cleanly once player steps off the trampoline
				// onto the plaza floor.
				bounceStreak.set(player, 0);
			}

			// Walk-in Tournament Portal Opt-In Pad (edge-triggered: stepping onto
			// the pad queues the player once, and clicking SET AFK while standing
			// near the pad will not silently re-enroll them until they step away
			// and walk back in).
			if (portalPad !== undefined && onPortalOptInCallback !== undefined) {
				const pdx = pos.X - portalPad.Position.X;
				const pdz = pos.Z - portalPad.Position.Z;
				const pdy = math.abs(pos.Y - portalPad.Position.Y);
				const insidePad =
					math.abs(pdx) <= PORTAL_PAD_HALF_WIDTH &&
					math.abs(pdz) <= PORTAL_PAD_HALF_DEPTH &&
					pdy <= PORTAL_PAD_MAX_VERTICAL;
				if (insidePad && inPortalPadZone.get(player) !== true) {
					inPortalPadZone.set(player, true);
					if (player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) !== true) {
						const lastStep = lastPortalStep.get(player) ?? 0;
						if (now - lastStep >= PORTAL_STEP_COOLDOWN) {
							lastPortalStep.set(player, now);
							onPortalOptInCallback(player, true);
						}
					}
				} else if (!insidePad) {
					inPortalPadZone.set(player, false);
				}
			}
		}
	});
}

export const LobbyAttractionManager = {
	setPortalOptInHandler,
	start,
};
