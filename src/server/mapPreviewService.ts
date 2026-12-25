import {
	MAP_COURSE_PATH_FOLDER_NAME,
	MAP_OBSTACLES_FOLDER_NAME,
	MAP_PREVIEWS_FOLDER_NAME,
	MAP_START_FINISH_FOLDER_NAME,
	MAPS_STORAGE_FOLDER_NAME,
	PREVIEW_PART_COUNT_ATTRIBUTE,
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
	return inst.IsA("DataModelMesh") || inst.IsA("Decal") || inst.IsA("Texture") || inst.IsA("SurfaceAppearance");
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

// CollectionService also observes tagged instances in ReplicatedStorage.
// Strip gameplay metadata on the detached copy before it can be discovered by
// a tag listener. The originals must remain intact for MapManager.loadMap.
function stripMetadata(copy: Instance): void {
	for (const tag of copy.GetTags()) copy.RemoveTag(tag);
	for (const [name] of copy.GetAttributes()) copy.SetAttribute(name, undefined);
}

function cloneVisualPartOnly(sourcePart: BasePart): BasePart {
	const clone = sourcePart.Clone();
	stripMetadata(clone);
	// Only leaf render data survives. A script or joint below an otherwise
	// valid decal must not slip through the same filter as the decal itself.
	for (const child of clone.GetChildren()) {
		if (isVisualAttachmentInstance(child)) {
			child.ClearAllChildren();
			stripMetadata(child);
		} else child.Destroy();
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
		if (
			(desc.IsA("Part") || desc.IsA("MeshPart") || desc.IsA("WedgePart") || desc.IsA("UnionOperation")) &&
			desc.Archivable &&
			!shouldSkipDescendant(desc, template)
		) {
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

	for (let i = 0; i < limit; i++) {
		cloneVisualPartOnly(candidates[i].part).Parent = previewModel;
	}
	previewModel.SetAttribute(PREVIEW_PART_COUNT_ATTRIBUTE, limit);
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

	if (replicatedStorage.FindFirstChild(MAP_PREVIEWS_FOLDER_NAME) !== undefined) {
		warn("[MapPreviewService] Preview folder name is already in use, leaving existing content untouched");
		return;
	}
	const previewsFolder = new Instance("Folder");
	previewsFolder.Name = MAP_PREVIEWS_FOLDER_NAME;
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
			logInfo(`[MapPreviewService] built preview id=${option.Id} parts=${previewModel.GetChildren().size()}`);
		}
	}

	previewsFolder.Parent = replicatedStorage;
	logInfo(`[MapPreviewService] ready (${builtCount}/${DontSpillItConfig.MAP_OPTIONS.size()} previews)`);
}

export const MapPreviewService = {
	start,
};
