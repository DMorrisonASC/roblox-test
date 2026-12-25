import {
	MAP_COURSE_PATH_FOLDER_NAME,
	MAP_OBSTACLES_FOLDER_NAME,
	MAP_PREVIEWS_FOLDER_NAME,
	MAP_START_FINISH_FOLDER_NAME,
	MAPS_STORAGE_FOLDER_NAME,
	PREVIEW_EXTENT_X_ATTRIBUTE,
	PREVIEW_EXTENT_Y_ATTRIBUTE,
	PREVIEW_EXTENT_Z_ATTRIBUTE,
	PREVIEW_RADIUS_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { logInfo } from "shared/logger";

const replicatedStorage = game.GetService("ReplicatedStorage");
const serverStorage = game.GetService("ServerStorage");

// Cap each replicated preview model so multi-thousand-part courses (such as
// Supermarket and SpaceStation) render smoothly inside ViewportFrames on both
// desktop and mobile without cloning full live gameplay maps onto every client.
const MAX_PREVIEW_PARTS = 380;

const SKIP_ANCESTOR_NAMES = new Set<string>([
	"FallZones",
	"StartSpawns",
	"PickupSpawns",
	"Planetarium0",
	"Planetarium1",
	"Planetarium2",
	"Planetarium3",
	"Planetarium4",
	"Planetarium5",
]);
const SKIP_PART_NAMES = new Set<string>(["FinishZone", "KillZone", "DeathZone"]);
const SKIP_PART_PREFIXES: readonly string[] = [
	"Hall_Roof",
	"Hall_FrontWall",
	"Hall_BackWall",
	"Hall_StartWall",
	"Hall_EndWall",
	"Hall_Ventilation",
	"Hall_TubeLights",
	"Hall_CeilingFan",
];

interface ScoredPart {
	readonly part: BasePart;
	readonly score: number;
}

function isVisualAttachmentInstance(inst: Instance): boolean {
	return (
		inst.IsA("DataModelMesh") ||
		inst.IsA("Decal") ||
		inst.IsA("Texture") ||
		inst.IsA("SurfaceAppearance")
	);
}

function shouldSkipDescendant(part: BasePart, rootModel: Model): boolean {
	if (part.Transparency >= 0.98) {
		return true;
	}
	if (SKIP_PART_NAMES.has(part.Name)) {
		return true;
	}
	for (const prefix of SKIP_PART_PREFIXES) {
		if (string.sub(part.Name, 1, prefix.size()) === prefix) {
			return true;
		}
	}
	let cursor: Instance | undefined = part.Parent;
	while (cursor !== undefined && cursor !== rootModel) {
		if (SKIP_ANCESTOR_NAMES.has(cursor.Name)) {
			return true;
		}
		cursor = cursor.Parent;
	}
	return false;
}

function scorePreviewPart(part: BasePart, rootModel: Model): number {
	const sz = part.Size;
	let score = sz.X * sz.Y * sz.Z;

	let topGroupName = "";
	let cursor: Instance | undefined = part.Parent;
	while (cursor !== undefined && cursor !== rootModel) {
		topGroupName = cursor.Name;
		cursor = cursor.Parent;
	}

	if (topGroupName === MAP_START_FINISH_FOLDER_NAME) {
		score = math.max(score * 12, 1600);
	} else if (topGroupName === MAP_COURSE_PATH_FOLDER_NAME) {
		score = math.max(score * 4, 480);
	} else if (topGroupName === MAP_OBSTACLES_FOLDER_NAME) {
		score = math.max(score * 3, 360);
	} else if (topGroupName === "Celestial" || topGroupName === "SkyBackdrop") {
		score = math.max(score * 2.5, 320);
	}

	const lowerName = string.lower(part.Name);
	if (
		string.find(lowerName, "arch")[0] !== undefined ||
		string.find(lowerName, "finish")[0] !== undefined ||
		string.find(lowerName, "start")[0] !== undefined ||
		string.find(lowerName, "sign")[0] !== undefined ||
		string.find(lowerName, "trophy")[0] !== undefined ||
		string.find(lowerName, "planet")[0] !== undefined ||
		string.find(lowerName, "sun")[0] !== undefined ||
		string.find(lowerName, "stove")[0] !== undefined ||
		string.find(lowerName, "fridge")[0] !== undefined ||
		string.find(lowerName, "sink")[0] !== undefined ||
		string.find(lowerName, "shelf")[0] !== undefined
	) {
		score = math.max(score * 3, 900);
	}

	return score;
}

function cloneVisualPartOnly(sourcePart: BasePart): BasePart {
	const clone = sourcePart.Clone();
	// Strip scripts, physics joints, sounds, emitters, lights, prompts, and any
	// nested sub-instances that do not contribute to ViewportFrame rendering.
	for (const child of clone.GetChildren()) {
		if (!isVisualAttachmentInstance(child)) {
			child.Destroy();
		}
	}
	clone.Anchored = true;
	clone.CanCollide = false;
	clone.CanTouch = false;
	clone.CanQuery = false;
	clone.Massless = true;
	clone.CastShadow = true;
	return clone;
}

function buildPreviewModelForTemplate(mapId: string, template: Model): Model | undefined {
	const candidates: ScoredPart[] = [];
	for (const desc of template.GetDescendants()) {
		if (desc.IsA("BasePart") && !shouldSkipDescendant(desc, template)) {
			candidates.push({
				part: desc,
				score: scorePreviewPart(desc, template),
			});
		}
	}

	if (candidates.isEmpty()) {
		warn(`[MapPreviewService] No renderable BaseParts found in map template '${template.Name}'`);
		return undefined;
	}

	candidates.sort((a, b) => a.score > b.score);
	const limit = math.min(MAX_PREVIEW_PARTS, candidates.size());

	const previewModel = new Instance("Model");
	previewModel.Name = mapId;

	let minX = math.huge;
	let minY = math.huge;
	let minZ = math.huge;
	let maxX = -math.huge;
	let maxY = -math.huge;
	let maxZ = -math.huge;

	const clonedParts: BasePart[] = [];
	for (let i = 0; i < limit; i++) {
		const partClone = cloneVisualPartOnly(candidates[i].part);
		partClone.Parent = previewModel;
		clonedParts.push(partClone);

		const pos = partClone.Position;
		const half = partClone.Size.mul(0.5);
		const extent = math.max(half.X, half.Y, half.Z);
		minX = math.min(minX, pos.X - extent);
		minY = math.min(minY, pos.Y - extent);
		minZ = math.min(minZ, pos.Z - extent);
		maxX = math.max(maxX, pos.X + extent);
		maxY = math.max(maxY, pos.Y + extent);
		maxZ = math.max(maxZ, pos.Z + extent);
	}

	const center = new Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
	const extents = new Vector3(math.max(1, maxX - minX), math.max(1, maxY - minY), math.max(1, maxZ - minZ));
	const radius = extents.Magnitude * 0.5;

	// Center every preview model around world origin (0, 0, 0) while preserving
	// world-up orientation so client ViewportFrame cameras can orbit smoothly
	// around Vector3.zero without per-map world offset drift.
	for (const part of clonedParts) {
		part.CFrame = part.CFrame.sub(center);
	}

	previewModel.SetAttribute(PREVIEW_RADIUS_ATTRIBUTE, radius);
	previewModel.SetAttribute(PREVIEW_EXTENT_X_ATTRIBUTE, extents.X);
	previewModel.SetAttribute(PREVIEW_EXTENT_Y_ATTRIBUTE, extents.Y);
	previewModel.SetAttribute(PREVIEW_EXTENT_Z_ATTRIBUTE, extents.Z);

	return previewModel;
}

let started = false;

// Builds lightweight, script-free 3D preview models from ServerStorage.Maps
// into ReplicatedStorage.MapPreviews at server startup so clients can render
// true interactive 360-degree ViewportFrame previews for every map in
// DontSpillItConfig.MAP_OPTIONS without replicating full multi-thousand-part
// course templates or any gameplay scripts.
function start(): void {
	if (started) {
		return;
	}
	started = true;

	let previewsFolder = replicatedStorage.FindFirstChild(MAP_PREVIEWS_FOLDER_NAME);
	if (previewsFolder !== undefined && !previewsFolder.IsA("Folder")) {
		previewsFolder.Destroy();
		previewsFolder = undefined;
	}
	if (previewsFolder === undefined) {
		previewsFolder = new Instance("Folder");
		previewsFolder.Name = MAP_PREVIEWS_FOLDER_NAME;
		previewsFolder.Parent = replicatedStorage;
	} else {
		previewsFolder.ClearAllChildren();
	}

	const mapsFolder = serverStorage.FindFirstChild(MAPS_STORAGE_FOLDER_NAME);
	if (mapsFolder === undefined) {
		warn(`[MapPreviewService] ServerStorage.${MAPS_STORAGE_FOLDER_NAME} missing — 3D map previews unavailable`);
		return;
	}

	let builtCount = 0;
	for (const option of DontSpillItConfig.MAP_OPTIONS) {
		const template = mapsFolder.FindFirstChild(option.MapModelName);
		if (template === undefined || !template.IsA("Model")) {
			warn(`[MapPreviewService] Map template '${option.MapModelName}' not found for preview '${option.Id}'`);
			continue;
		}
		const previewModel = buildPreviewModelForTemplate(option.Id, template);
		if (previewModel !== undefined) {
			previewModel.Parent = previewsFolder;
			builtCount += 1;
			logInfo(
				`[MapPreviewService] built preview id=${option.Id} parts=${previewModel.GetChildren().size()} radius=${math.floor(
					(previewModel.GetAttribute(PREVIEW_RADIUS_ATTRIBUTE) as number) ?? 0,
				)}`,
			);
		}
	}

	logInfo(`[MapPreviewService] ready (${builtCount}/${DontSpillItConfig.MAP_OPTIONS.size()} previews)`);
}

export const MapPreviewService = {
	start,
};
