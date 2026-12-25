// Server map loader/unloader ported from the Studio-only
// `ServerScriptService.DontSpillIt.MapManager` ModuleScript. Map templates stay
// in `ServerStorage.Maps`; only a clone is moved into `Workspace.ActiveMap` for
// the active round, and that active clone must be cleared before loading the
// next map or spawning a new round. Keeping the clone operation and readiness
// checks in this one module prevents two services from owning ActiveMap and
// deleting a floor under a player.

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

const workspace = game.GetService("Workspace");
const serverStorage = game.GetService("ServerStorage");

let currentMap: Model | undefined;

function getLobbySpawns(): CFrame[] {
	const spawns: CFrame[] = [];
	const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
	if (lobby !== undefined) {
		const folder = lobby.FindFirstChild(LOBBY_SPAWNS_FOLDER_NAME);
		if (folder !== undefined) {
			for (const child of folder.GetChildren()) {
				if (child.IsA("BasePart")) {
					spawns.push(child.CFrame.add(new Vector3(0, 2.8, 0)));
				}
			}
		}
	}
	if (spawns.size() === 0) {
		const spawnLocation = workspace.FindFirstChild("SpawnLocation");
		if (spawnLocation !== undefined && spawnLocation.IsA("BasePart")) {
			spawns.push(spawnLocation.CFrame.add(new Vector3(0, 4, 0)));
		} else {
			spawns.push(new CFrame(152, 118, -58));
		}
	}
	return spawns;
}

function unloadMap(): void {
	const activeFolder = workspace.FindFirstChild(ACTIVE_MAP_FOLDER_NAME);
	if (activeFolder !== undefined) {
		activeFolder.ClearAllChildren();
	}
	currentMap = undefined;
}

function hasMap(name: string): boolean {
	const template = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME)?.FindFirstChild(name);
	return template !== undefined && template.IsA("Model") && template.Archivable;
}

function loadMap(mapModelName?: string): Model {
	unloadMap();
	const mapsFolder = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME);
	assert(mapsFolder !== undefined, "ServerStorage.Maps missing!");
	const template = mapsFolder.FindFirstChild(mapModelName ?? DEFAULT_MAP_MODEL_NAME);
	assert(template !== undefined && template.IsA("Model"), "Map template not found");

	let activeFolder = workspace.FindFirstChild(ACTIVE_MAP_FOLDER_NAME);
	if (activeFolder === undefined) {
		activeFolder = new Instance("Folder");
		activeFolder.Name = ACTIVE_MAP_FOLDER_NAME;
		activeFolder.Parent = workspace;
	}

	const clone = template.Clone();
	clone.Parent = activeFolder;
	currentMap = clone;
	return clone;
}

function getStartSpawns(): CFrame[] {
	const spawns: CFrame[] = [];
	if (currentMap === undefined) return spawns;
	const startFinish = currentMap.FindFirstChild(MAP_START_FINISH_FOLDER_NAME);
	const folder = startFinish?.FindFirstChild(MAP_START_SPAWNS_FOLDER_NAME);
	if (folder !== undefined) {
		const list = folder.GetChildren();
		list.sort((a, b) => a.Name < b.Name);
		for (const part of list) {
			if (part.IsA("BasePart")) {
				spawns.push(part.CFrame);
			}
		}
	}
	return spawns;
}

function waitForMapReady(mapModel: Model | undefined, timeoutSeconds?: number): boolean {
	if (mapModel === undefined || mapModel.Parent === undefined) {
		return false;
	}
	const deadline = os.clock() + (timeoutSeconds ?? 3.0);
	while (os.clock() < deadline) {
		if (mapModel.Parent === undefined) {
			return false;
		}
		const startFinish = mapModel.FindFirstChild(MAP_START_FINISH_FOLDER_NAME);
		const startSpawns = startFinish?.FindFirstChild(MAP_START_SPAWNS_FOLDER_NAME);
		const coursePath = mapModel.FindFirstChild(MAP_COURSE_PATH_FOLDER_NAME);
		let hasSpawn = false;
		if (startSpawns !== undefined) {
			for (const child of startSpawns.GetChildren()) {
				if (child.IsA("BasePart")) {
					hasSpawn = true;
					break;
				}
			}
		}
		let hasWalkableFloor = false;
		if (coursePath !== undefined) {
			for (const descendant of coursePath.GetDescendants()) {
				if (descendant.IsA("BasePart") && descendant.CanCollide && descendant.Anchored) {
					hasWalkableFloor = true;
					break;
				}
			}
		}
		if (hasSpawn && hasWalkableFloor) {
			// Allow one Heartbeat so Workspace physics broadphase indexes cloned
			// colliders before anything teleports onto them.
			task.wait();
			return mapModel.Parent !== undefined;
		}
		task.wait(0.05);
	}
	warn(`[MapManager] Timed out waiting for walkable geometry on ${mapModel.Name}`);
	return mapModel.Parent !== undefined;
}

function getSafeSpawnCFrame(spawnCFrame: CFrame, mapModel?: Model): CFrame {
	const targetModel = mapModel ?? currentMap;
	if (targetModel === undefined || targetModel.Parent === undefined) {
		return spawnCFrame;
	}
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Include;
	params.FilterDescendantsInstances = [targetModel];
	params.RespectCanCollide = true;

	const origin = spawnCFrame.Position.add(new Vector3(0, 6, 0));
	const hit = workspace.Raycast(origin, new Vector3(0, -30, 0), params);
	if (hit !== undefined) {
		const safePos = new Vector3(spawnCFrame.Position.X, hit.Position.Y + 3.5, spawnCFrame.Position.Z);
		const look = spawnCFrame.LookVector;
		const flatLook = new Vector3(look.X, 0, look.Z);
		if (flatLook.Magnitude > 0.001) {
			return CFrame.lookAt(safePos, safePos.add(flatLook.Unit));
		}
		return new CFrame(safePos);
	}
	warn(`[MapManager] No solid floor detected beneath spawn at ${spawnCFrame.Position}`);
	return spawnCFrame;
}

function teleportCharacter(player: Player, targetCFrame: CFrame): void {
	const character = player.Character;
	if (character === undefined) return;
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

export const MapManager = {
	getLobbySpawns,
	unloadMap,
	hasMap,
	loadMap,
	getStartSpawns,
	waitForMapReady,
	getSafeSpawnCFrame,
	teleportCharacter,
};

export function getCurrentMap(): Model | undefined {
	return currentMap;
}
