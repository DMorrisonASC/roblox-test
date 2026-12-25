import {
	IN_KITCHEN_ATTRIBUTE,
	LOBBY_MODEL_NAME,
	LOBBY_REDESIGN_MODEL_NAME,
	MAP_REMOTES_FOLDER_NAME,
	PORTAL_OPT_IN_PAD_NAME,
	TOURNAMENT_PORTAL_MODEL_NAME,
	TRAMPOLINE_ADDONS_FOLDER_NAME,
	TRAMPOLINE_BOUNCE_PAD_NAME,
	TRAMPOLINE_INNER_CIRCLE_NAME,
	TRAMPOLINE_MODEL_NAME,
	TRAMPOLINE_VFX_REMOTE_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";

// Trampoline spatial VFX detector bounds matching Workspace.Lobby.Trampoline
// (BouncePad cylinder radius 15.1). Actual upward launch physics remain owned
// exclusively by TrampolineService (via TRAMPOLINE_TAG) so we never run two
// competing launch writers on the same character.
const TRAMPOLINE_RADIUS = 15.0;
const VFX_COOLDOWN_SECONDS = 0.52;
const PORTAL_STEP_COOLDOWN_SECONDS = 1.8;

export type PortalEnteredHandler = (player: Player) => void;

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const runService = game.GetService("RunService");
const workspace = game.GetService("Workspace");

const lastVfxTime = new Map<Player, number>();
const bounceStreak = new Map<Player, number>();
const lastPortalStep = new Map<Player, number>();
// Track whether each player is currently standing inside the portal pad bounds
// so opt-in fires once on entry (edge-triggered) rather than repeatedly while
// standing on the pad. Without this, a player who toggles AFK while standing
// near the PLAY portal would be silently re-enrolled on the next cooldown tick.
const inPortalPadZone = new Set<Player>();

let started = false;
let portalEnteredHandler: PortalEnteredHandler | undefined;
let trampolineVfxRemote: RemoteEvent | undefined;

function getOrCreateTrampolineVfxRemote(): RemoteEvent {
	let folder = replicatedStorage.FindFirstChild(MAP_REMOTES_FOLDER_NAME);
	if (folder === undefined) {
		folder = new Instance("Folder");
		folder.Name = MAP_REMOTES_FOLDER_NAME;
		folder.Parent = replicatedStorage;
	}
	const existing = folder.FindFirstChild(TRAMPOLINE_VFX_REMOTE_NAME);
	if (existing !== undefined && existing.IsA("RemoteEvent")) {
		return existing;
	}
	const remote = new Instance("RemoteEvent");
	remote.Name = TRAMPOLINE_VFX_REMOTE_NAME;
	remote.Parent = folder;
	return remote;
}

function setPortalEnteredHandler(handler: PortalEnteredHandler | undefined): void {
	portalEnteredHandler = handler;
}

// Start monitoring Studio-imported lobby attractions:
// 1. Trampoline mat-compression VFX broadcast (pairs visually with
//    TrampolineService's tagged launch without duplicating launch velocity).
// 2. Walk-in TournamentPortal.PortalOptInPad proximity detection (exposes a
//    narrow callback for whichever tournament/round service owns opt-in state).
function start(): void {
	if (started) {
		return;
	}
	started = true;

	trampolineVfxRemote = getOrCreateTrampolineVfxRemote();

	const initialLobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	if (initialLobby === undefined) {
		warn(
			`[LobbyAttractionService] Workspace.${LOBBY_MODEL_NAME} not found at boot — import the Lobby model in Studio to enable trampoline VFX and portal detection`,
		);
	} else {
		const tramp = initialLobby.FindFirstChild(TRAMPOLINE_MODEL_NAME);
		const addons = tramp?.FindFirstChild(TRAMPOLINE_ADDONS_FOLDER_NAME);
		const bouncePad = addons?.FindFirstChild(TRAMPOLINE_BOUNCE_PAD_NAME);
		if (bouncePad === undefined) {
			warn(
				`[LobbyAttractionService] '${TRAMPOLINE_MODEL_NAME}.${TRAMPOLINE_ADDONS_FOLDER_NAME}.${TRAMPOLINE_BOUNCE_PAD_NAME}' missing under Workspace.${LOBBY_MODEL_NAME}`,
			);
		}
		const portalPad = initialLobby
			.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME)
			?.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME)
			?.FindFirstChild(PORTAL_OPT_IN_PAD_NAME);
		if (portalPad === undefined) {
			warn(
				`[LobbyAttractionService] '${LOBBY_REDESIGN_MODEL_NAME}.${TOURNAMENT_PORTAL_MODEL_NAME}.${PORTAL_OPT_IN_PAD_NAME}' missing under Workspace.${LOBBY_MODEL_NAME}`,
			);
		}
	}

	players.PlayerRemoving.Connect((player) => {
		lastVfxTime.delete(player);
		bounceStreak.delete(player);
		lastPortalStep.delete(player);
		inPortalPadZone.delete(player);
	});

	runService.Heartbeat.Connect(() => {
		const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
		if (lobby === undefined) {
			return;
		}

		const tramp = lobby.FindFirstChild(TRAMPOLINE_MODEL_NAME);
		const addons = tramp?.FindFirstChild(TRAMPOLINE_ADDONS_FOLDER_NAME);
		const bouncePadInst =
			addons?.FindFirstChild(TRAMPOLINE_BOUNCE_PAD_NAME) ?? tramp?.FindFirstChild(TRAMPOLINE_INNER_CIRCLE_NAME);
		const bouncePad = bouncePadInst !== undefined && bouncePadInst.IsA("BasePart") ? bouncePadInst : undefined;

		const portalPadInst = lobby
			.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME)
			?.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME)
			?.FindFirstChild(PORTAL_OPT_IN_PAD_NAME);
		const portalPad = portalPadInst !== undefined && portalPadInst.IsA("BasePart") ? portalPadInst : undefined;

		const now = os.clock();

		for (const player of players.GetPlayers()) {
			if (player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) {
				inPortalPadZone.delete(player);
				continue;
			}
			const character = player.Character;
			const humanoid = character?.FindFirstChildOfClass("Humanoid");
			const rootPart = character?.FindFirstChild("HumanoidRootPart");
			if (
				character === undefined ||
				humanoid === undefined ||
				humanoid.Health <= 0 ||
				rootPart === undefined ||
				!rootPart.IsA("BasePart")
			) {
				inPortalPadZone.delete(player);
				continue;
			}

			const pos = rootPart.Position;
			const vel = rootPart.AssemblyLinearVelocity;

			// 1. Broadcast trampoline compression VFX when a player rebounds on
			// the mat. Detecting upward launch or touchdown keeps visual mat
			// squish synchronized with TrampolineService without writing
			// AssemblyLinearVelocity from a second owner.
			if (bouncePad !== undefined && trampolineVfxRemote !== undefined) {
				const dx = pos.X - bouncePad.Position.X;
				const dz = pos.Z - bouncePad.Position.Z;
				const horizDistSq = dx * dx + dz * dz;
				const dy = pos.Y - bouncePad.Position.Y;

				if (horizDistSq <= TRAMPOLINE_RADIUS * TRAMPOLINE_RADIUS && dy >= -0.6 && dy <= 5.5 && vel.Y > 30) {
					const lastT = lastVfxTime.get(player) ?? 0;
					if (now - lastT >= VFX_COOLDOWN_SECONDS) {
						lastVfxTime.set(player, now);
						const prevStreak = bounceStreak.get(player) ?? 0;
						const nextStreak = now - lastT <= 3.6 ? math.min(3, prevStreak + 1) : 1;
						bounceStreak.set(player, nextStreak);
						trampolineVfxRemote.FireAllClients(
							new Vector3(pos.X, bouncePad.Position.Y + 0.35, pos.Z),
							nextStreak,
						);
					}
				} else if (
					horizDistSq > (TRAMPOLINE_RADIUS + 3.5) * (TRAMPOLINE_RADIUS + 3.5) &&
					humanoid.FloorMaterial !== Enum.Material.Air
				) {
					bounceStreak.set(player, 0);
				}
			}

			// 2. Walk-in Tournament Portal pad proximity hook (edge-triggered:
			// fires once on zone entry, then requires stepping outside the
			// pad before it can fire again).
			if (portalPad !== undefined) {
				const pdx = math.abs(pos.X - portalPad.Position.X);
				const pdz = math.abs(pos.Z - portalPad.Position.Z);
				const pdy = math.abs(pos.Y - portalPad.Position.Y);
				const onPad = pdx <= 9.2 && pdz <= 4.0 && pdy <= 4.5;
				if (onPad) {
					if (!inPortalPadZone.has(player)) {
						inPortalPadZone.add(player);
						const lastStep = lastPortalStep.get(player) ?? 0;
						if (now - lastStep >= PORTAL_STEP_COOLDOWN_SECONDS) {
							lastPortalStep.set(player, now);
							if (portalEnteredHandler !== undefined) {
								portalEnteredHandler(player);
							} else {
								logInfo(
									`[LobbyAttractionService] player=${player.Name} stepped onto ${PORTAL_OPT_IN_PAD_NAME}`,
								);
							}
						}
					}
				} else if (pdx > 10.5 || pdz > 5.5 || pdy > 6.0) {
					inPortalPadZone.delete(player);
				}
			}
		}
	});

	logInfo("[LobbyAttractionService] started (VFX + portal pad; launch physics owned by TrampolineService)");
}

export const LobbyAttractionService = {
	start,
	setPortalEnteredHandler,
};
