import {
	ACTIVE_MAP_FOLDER_NAME,
	DEFAULT_MAP_MODEL_NAME,
	LOBBY_MODEL_NAME,
	LOBBY_SPAWNS_FOLDER_NAME,
	MAP_COURSE_PATH_FOLDER_NAME,
	MAP_START_FINISH_FOLDER_NAME,
	MAP_START_SPAWNS_FOLDER_NAME,
	MAPS_STORAGE_FOLDER_NAME,
} from "shared/constants";
import { logInfo } from "shared/logger";

// Vertical lift applied above lobby spawn parts so feet clear the flush
// KitchenPlazaFloor tiles (Y = 110.20) without dropping characters from height.
const LOBBY_SPAWN_VERTICAL_OFFSET = new Vector3(0, 2.8, 0);

// Vertical clearance placed above a raycast-verified solid floor surface when
// spawning a character onto an active obstacle course (accounts for R15/R6
// HipHeight + HumanoidRootPart half-height with a small safety margin so feet
// settle cleanly onto the deck without clipping into or falling beneath it).
const COURSE_SPAWN_SURFACE_CLEARANCE = 3.5;

// Placeholder. Fallback spawn CFrame used only when neither Workspace.Lobby's
// lobbySpawns folder nor a root Workspace.SpawnLocation is present yet (for
// example before the user has manually imported Workspace.Lobby into a place).
const FALLBACK_LOBBY_SPAWN = new CFrame(152, 118, -58);

const serverStorage = game.GetService("ServerStorage");
const workspace = game.GetService("Workspace");

let currentMap: Model | undefined;

function getOrCreateActiveMapFolder(): Folder {
	const existing = workspace.FindFirstChild(ACTIVE_MAP_FOLDER_NAME);
	if (existing !== undefined && existing.IsA("Folder")) {
		return existing;
	}
	const folder = new Instance("Folder");
	folder.Name = ACTIVE_MAP_FOLDER_NAME;
	folder.Parent = workspace;
	return folder;
}

// Return CFrames for every spawn part under Workspace.Lobby.lobbySpawns.
// Missing lobby assets log an explicit warning rather than failing silently so
// manual Studio import omissions surface immediately in Output.
function getLobbySpawns(): CFrame[] {
	const spawns: CFrame[] = [];
	const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	if (lobby === undefined) {
		warn(
			`[MapService] '${LOBBY_MODEL_NAME}' is missing from Workspace — import Workspace.${LOBBY_MODEL_NAME} into Studio; falling back to default spawn`,
		);
	} else {
		const folder = lobby.FindFirstChild(LOBBY_SPAWNS_FOLDER_NAME);
		if (folder === undefined) {
			warn(
				`[MapService] '${LOBBY_SPAWNS_FOLDER_NAME}' is missing under Workspace.${LOBBY_MODEL_NAME} — falling back to default spawn`,
			);
		} else {
			for (const child of folder.GetChildren()) {
				if (child.IsA("BasePart")) {
					spawns.push(child.CFrame.add(LOBBY_SPAWN_VERTICAL_OFFSET));
				}
			}
		}
	}

	if (spawns.isEmpty()) {
		const rootSpawn = workspace.FindFirstChild("SpawnLocation");
		if (rootSpawn !== undefined && rootSpawn.IsA("BasePart")) {
			spawns.push(rootSpawn.CFrame.add(LOBBY_SPAWN_VERTICAL_OFFSET));
		} else {
			spawns.push(FALLBACK_LOBBY_SPAWN);
		}
	}

	return spawns;
}

// Clear Workspace.ActiveMap so moving obstacles and per-round state never leak
// into the next round or accumulate duplicate map clones.
function unloadMap(): void {
	const activeFolder = workspace.FindFirstChild(ACTIVE_MAP_FOLDER_NAME);
	if (activeFolder !== undefined) {
		activeFolder.ClearAllChildren();
	}
	currentMap = undefined;
}

// Clone a map template from ServerStorage.Maps into Workspace.ActiveMap.
// Cloning from ServerStorage instead of mutating a Workspace map in place keeps
// animated obstacle CFrames and destructible/picked-up props clean across
// rounds. Returns undefined with a clear warning if the template has not been
// imported into ServerStorage.Maps yet.
function loadMap(mapModelName = DEFAULT_MAP_MODEL_NAME): Model | undefined {
	unloadMap();

	const mapsFolder = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME);
	if (mapsFolder === undefined) {
		warn(
			`[MapService] ServerStorage.${MAPS_STORAGE_FOLDER_NAME} is missing — import '${mapModelName}' under ServerStorage.${MAPS_STORAGE_FOLDER_NAME} in Studio`,
		);
		return undefined;
	}

	const template = mapsFolder.FindFirstChild(mapModelName);
	if (template === undefined || !template.IsA("Model")) {
		warn(
			`[MapService] Map template '${mapModelName}' not found as a Model under ServerStorage.${MAPS_STORAGE_FOLDER_NAME}`,
		);
		return undefined;
	}

	const activeFolder = getOrCreateActiveMapFolder();
	const clone = template.Clone();
	clone.Parent = activeFolder;
	currentMap = clone;
	logInfo(`[MapService] loaded map '${clone.Name}' into Workspace.${ACTIVE_MAP_FOLDER_NAME}`);
	return clone;
}

// Return alphabetically sorted start spawn CFrames from the loaded map's
// StartFinish.StartSpawns folder so players line up deterministically across
// StartSpawn_01..StartSpawn_12.
function getStartSpawns(): CFrame[] {
	const spawns: CFrame[] = [];
	if (currentMap === undefined) {
		return spawns;
	}

	const startFinish = currentMap.FindFirstChild(MAP_START_FINISH_FOLDER_NAME);
	const folder = startFinish?.FindFirstChild(MAP_START_SPAWNS_FOLDER_NAME);
	if (folder === undefined) {
		warn(
			`[MapService] '${MAP_START_FINISH_FOLDER_NAME}.${MAP_START_SPAWNS_FOLDER_NAME}' is missing inside active map '${currentMap.Name}'`,
		);
		return spawns;
	}

	const parts: BasePart[] = [];
	for (const child of folder.GetChildren()) {
		if (child.IsA("BasePart")) {
			parts.push(child);
		}
	}
	parts.sort((a, b) => a.Name < b.Name);

	for (const part of parts) {
		spawns.push(part.CFrame);
	}
	return spawns;
}

// Verify that a cloned map's required start spawns and walkable deck geometry
// are parented in Workspace with solid collision before any player is
// teleported onto it. Prevents characters from spawning into empty space if a
// map clone is still initializing or was unloaded unexpectedly.
function waitForMapReady(mapModel: Model | undefined, timeoutSeconds = 2.0): boolean {
	if (mapModel === undefined || !mapModel.IsDescendantOf(workspace)) {
		return false;
	}
	const deadline = os.clock() + timeoutSeconds;
	while (os.clock() <= deadline) {
		if (!mapModel.IsDescendantOf(workspace)) {
			return false;
		}
		const spawnsFolder = mapModel
			.FindFirstChild(MAP_START_FINISH_FOLDER_NAME)
			?.FindFirstChild(MAP_START_SPAWNS_FOLDER_NAME);
		const coursePath = mapModel.FindFirstChild(MAP_COURSE_PATH_FOLDER_NAME);
		if (spawnsFolder !== undefined && coursePath !== undefined) {
			let hasSolidDeck = false;
			for (const child of coursePath.GetDescendants()) {
				if (child.IsA("BasePart") && child.CanCollide && child.Anchored) {
					hasSolidDeck = true;
					break;
				}
			}
			if (hasSolidDeck) {
				return true;
			}
		}
		task.wait(0.05);
	}
	warn(`[MapService] Timed out waiting for walkable deck geometry inside '${mapModel.Name}'`);
	return false;
}

// Raycast downward beneath a candidate course spawn CFrame to confirm a real
// CanCollide surface exists under the spawn and compute an exact safe root
// placement above it. Preserves the spawn's horizontal facing orientation.
function resolveSafeSpawnCFrame(spawnCFrame: CFrame, mapModel?: Model): CFrame {
	const params = new RaycastParams();
	params.RespectCanCollide = true;
	if (mapModel !== undefined) {
		params.FilterType = Enum.RaycastFilterType.Include;
		params.FilterDescendantsInstances = [mapModel];
	} else {
		params.FilterType = Enum.RaycastFilterType.Exclude;
		params.FilterDescendantsInstances = [];
	}

	const origin = spawnCFrame.Position.add(new Vector3(0, 8, 0));
	const result = workspace.Raycast(origin, new Vector3(0, -28, 0), params);
	if (result !== undefined && result.Instance.CanCollide) {
		const rotationOnly = spawnCFrame.sub(spawnCFrame.Position);
		return new CFrame(
			spawnCFrame.Position.X,
			result.Position.Y + COURSE_SPAWN_SURFACE_CLEARANCE,
			spawnCFrame.Position.Z,
		).mul(rotationOnly);
	}

	warn(
		`[MapService] No walkable CanCollide surface found beneath spawn at (${math.floor(spawnCFrame.Position.X)}, ${math.floor(spawnCFrame.Position.Y)}, ${math.floor(spawnCFrame.Position.Z)}) — using raw spawn CFrame`,
	);
	return spawnCFrame;
}

// Teleport a player's character cleanly by zeroing both linear and angular
// velocity before PivotTo and clearing PlatformStand. Skipping the velocity
// reset carries residual fall or trampoline momentum across the teleport,
// launching players straight off the starting pad.
function teleportCharacter(player: Player, targetCFrame: CFrame): void {
	const character = player.Character;
	if (character === undefined) {
		return;
	}
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid !== undefined) {
		humanoid.PlatformStand = false;
	}
	const rootPart = character.FindFirstChild("HumanoidRootPart");
	if (rootPart !== undefined && rootPart.IsA("BasePart")) {
		rootPart.AssemblyLinearVelocity = Vector3.zero;
		rootPart.AssemblyAngularVelocity = Vector3.zero;
		character.PivotTo(targetCFrame);
	}
}

function getCurrentMap(): Model | undefined {
	return currentMap;
}

export const MapService = {
	loadMap,
	unloadMap,
	getCurrentMap,
	getStartSpawns,
	getLobbySpawns,
	waitForMapReady,
	resolveSafeSpawnCFrame,
	teleportCharacter,
};

export type MapServiceApi = typeof MapService;
