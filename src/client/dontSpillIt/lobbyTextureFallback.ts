// Runtime appearance recovery for the Studio-authored Floating Island Lobby.
//
// Root cause: the lobby package was imported into the saved place with
// MeshPart.TextureID values whose image assets belong to another Roblox
// account and are not shared with this experience. ContentProvider reports
// AssetFetchStatus.Failure for all 117 references across 20 image IDs, and
// Studio logs "Requester does not have permission for Asset" in Play. Giant
// Kitchen's texture assets all fetch successfully, which is why only the lobby
// looks bleached: a failed TextureID renders as the part's flat default gray
// instead of the intended color map. No lighting change can repair a missing
// texture, so CameraController keeps the authored lobby daylight profile
// rather than masking the failure with kitchen light levels.
//
// The original Blender source in repository history defines the lobby
// materials as two-colour Noise Texture gradients fed into the Principled
// BSDF. The inaccessible uploads cannot be read or downloaded, and
// EditableImage (the code-only way to synthesize replacement pixel maps) is
// disabled for this experience by its Security settings. Uploading new images
// or editing the saved place would need the owner's permission and would break
// the package link's self-contained contract. The smallest code-only recovery
// is therefore a local client presentation fallback: clear the failed
// TextureID, tint the MeshPart with the midpoint colour from its source
// Blender material, and switch it to the closest built-in Material so Roblox's
// own material texture supplies surface grain. The saved place, hierarchy,
// collision geometry, spawn points, tags, attributes, package link, and all
// server gameplay state stay untouched; only this client's rendering changes.
//
// The fallback is conditional per texture: when ContentProvider reports
// Success, the part is left alone so granting asset permissions later makes
// the original uploaded textures appear again on the next session. If the
// status is still unresolved at startup (None or Loading), PreloadAsync waits
// for the request to settle before deciding, so a healthy texture is never
// overwritten just because it was slow.
//
// Placeholder. The exact pixels of the inaccessible uploads are unknown, so
// the colors come from the source Blender material nodes and the Material
// choices are approximations chosen by surface type (Wood for wood, Rock for
// cliff rocks, Slate/Limestone for stone, Grass/LeafyGrass for foliage and
// turf, Fabric for cloth accents, Concrete for terracotta). Pairings for
// descriptors without a same-named Blender material (StoneA, StoneB,
// RockLight, GrassLip, Blade, LeafM, LeafL, VioletD, Rope, Cream, and the
// solid accent colours) are inferred by eye from the source renders. If the
// original texture owner grants permission, these recipes stop being used.
import { logInfo } from "shared/logger";

interface MaterialFallback {
	readonly label: string;
	// Linear RGB endpoints from the source Blender material's two-colour Noise
	// Texture mix. The visible tint uses their midpoint converted to sRGB, the
	// same colour space as Color3.fromRGB.
	readonly colorA: readonly [number, number, number];
	readonly colorB: readonly [number, number, number];
	readonly material: Enum.Material;
}

const contentProvider = game.GetService("ContentProvider");
const workspace = game.GetService("Workspace");

// Keys are the exact failing TextureIDs on Workspace.Lobby's MeshParts.
// Placeholder. See the module header: these are source-derived approximations,
// not the original inaccessible pixels.
const FALLBACKS: { [textureId: string]: MaterialFallback } = {
	"rbxassetid://133242838314597": {
		label: "WoodDark",
		colorA: [0.16, 0.09, 0.04],
		colorB: [0.25, 0.14, 0.07],
		material: Enum.Material.Wood,
	},
	"rbxassetid://77663319887888": {
		label: "Wood",
		colorA: [0.3, 0.14, 0.05],
		colorB: [0.46, 0.24, 0.09],
		material: Enum.Material.Wood,
	},
	"rbxassetid://115150766943527": {
		label: "WoodLight",
		colorA: [0.54, 0.36, 0.19],
		colorB: [0.68, 0.48, 0.26],
		material: Enum.Material.Wood,
	},
	"rbxassetid://85867882229758": {
		label: "StoneA",
		colorA: [0.72, 0.65, 0.54],
		colorB: [0.84, 0.78, 0.68],
		material: Enum.Material.Limestone,
	},
	"rbxassetid://121243377094633": {
		label: "StoneB",
		colorA: [0.48, 0.48, 0.5],
		colorB: [0.62, 0.6, 0.58],
		material: Enum.Material.Slate,
	},
	"rbxassetid://85917562672884": {
		label: "Rock",
		colorA: [0.15, 0.16, 0.19],
		colorB: [0.28, 0.25, 0.23],
		material: Enum.Material.Rock,
	},
	"rbxassetid://105176234655207": {
		label: "RockLight",
		colorA: [0.24, 0.25, 0.28],
		colorB: [0.4, 0.37, 0.35],
		material: Enum.Material.Rock,
	},
	"rbxassetid://90054737257742": {
		label: "Grass_2",
		colorA: [0.08, 0.38, 0.04],
		colorB: [0.26, 0.58, 0.06],
		material: Enum.Material.Grass,
	},
	"rbxassetid://84884078500908": {
		label: "GrassLip",
		colorA: [0.105, 0.41, 0.0425],
		colorB: [0.305, 0.605, 0.065],
		material: Enum.Material.Grass,
	},
	"rbxassetid://85729513641567": {
		label: "Blade",
		colorA: [0.14, 0.452, 0.046],
		colorB: [0.368, 0.64, 0.072],
		material: Enum.Material.Grass,
	},
	"rbxassetid://139895809100279": {
		label: "LeafD",
		colorA: [0.05, 0.3, 0.03],
		colorB: [0.18, 0.52, 0.06],
		material: Enum.Material.LeafyGrass,
	},
	"rbxassetid://109171660702824": {
		label: "LeafM",
		colorA: [0.102, 0.38, 0.038],
		colorB: [0.284, 0.584, 0.068],
		material: Enum.Material.LeafyGrass,
	},
	"rbxassetid://122677547072044": {
		label: "LeafL",
		colorA: [0.18, 0.5, 0.05],
		colorB: [0.44, 0.68, 0.08],
		material: Enum.Material.LeafyGrass,
	},
	"rbxassetid://134071701474330": {
		label: "VioletD",
		colorA: [0.21, 0.045, 0.42],
		colorB: [0.48, 0.135, 0.66],
		material: Enum.Material.LeafyGrass,
	},
	"rbxassetid://104711422999545": {
		label: "Terracotta",
		colorA: [0.82, 0.42, 0.08],
		colorB: [0.94, 0.54, 0.12],
		material: Enum.Material.Concrete,
	},
	"rbxassetid://74113084372953": {
		label: "Orange",
		colorA: [0.8464, 0.3312, 0.0368],
		colorB: [0.9752, 0.3816, 0.0424],
		material: Enum.Material.Fabric,
	},
	"rbxassetid://99733425786441": {
		label: "Yellow",
		colorA: [0.883, 0.699, 0.074],
		colorB: [1, 0.806, 0.085],
		material: Enum.Material.Fabric,
	},
	"rbxassetid://132295374926700": {
		label: "Cream",
		colorA: [0.78, 0.68, 0.5],
		colorB: [0.94, 0.86, 0.7],
		material: Enum.Material.Fabric,
	},
	"rbxassetid://119886146743689": {
		label: "Pink",
		colorA: [0.85, 0.26, 0.54],
		colorB: [0.98, 0.38, 0.68],
		material: Enum.Material.Fabric,
	},
	"rbxassetid://86189580216150": {
		label: "Rope",
		colorA: [0.38, 0.24, 0.1],
		colorB: [0.56, 0.38, 0.18],
		material: Enum.Material.Fabric,
	},
};

interface AppliedAppearance {
	readonly color: Color3;
	readonly material: Enum.Material;
}

const appearanceByTextureId: { [textureId: string]: AppliedAppearance } = {};
const appliedParts = new Set<MeshPart>();
let started = false;
let lateSummaryScheduled = false;
let lateAppliedCount = 0;

function linearToSrgbByte(linear: number): number {
	const srgb = linear <= 0.0031308 ? linear * 12.92 : 1.055 * math.pow(linear, 1 / 2.4) - 0.055;
	return math.floor(math.clamp(srgb, 0, 1) * 255 + 0.5);
}

function getAppearance(textureId: string, fallback: MaterialFallback): AppliedAppearance {
	const existing = appearanceByTextureId[textureId];
	if (existing !== undefined) return existing;
	const r = linearToSrgbByte((fallback.colorA[0] + fallback.colorB[0]) / 2);
	const g = linearToSrgbByte((fallback.colorA[1] + fallback.colorB[1]) / 2);
	const b = linearToSrgbByte((fallback.colorA[2] + fallback.colorB[2]) / 2);
	const appearance: AppliedAppearance = {
		color: Color3.fromRGB(r, g, b),
		material: fallback.material,
	};
	appearanceByTextureId[textureId] = appearance;
	return appearance;
}

function applyFallback(part: MeshPart, textureId: string, fallback: MaterialFallback): boolean {
	if (appliedParts.has(part)) return false;
	const appearance = getAppearance(textureId, fallback);
	// Clear only the failed image reference; the MeshPart's geometry, size,
	// collision, and everything replicated by the server stay intact. Native
	// Material supplies texture grain and Color supplies the source tint.
	part.TextureID = "";
	part.Color = appearance.color;
	part.Material = appearance.material;
	appliedParts.add(part);
	return true;
}

function applyToLobby(lobby: Instance): void {
	let appliedCount = 0;
	const appliedTextureIds = new Array<string>();
	const unresolvedTextureIds = new Array<string>();

	for (const descendant of lobby.GetDescendants()) {
		if (!descendant.IsA("MeshPart")) continue;
		if (appliedParts.has(descendant)) continue;
		const textureId = descendant.TextureID as string;
		const fallback = FALLBACKS[textureId];
		if (fallback === undefined) continue;

		const status = contentProvider.GetAssetFetchStatus(textureId);
		if (status === Enum.AssetFetchStatus.Success) continue;
		if (status === Enum.AssetFetchStatus.Failure || status === Enum.AssetFetchStatus.TimedOut) {
			if (applyFallback(descendant, textureId, fallback)) {
				appliedCount++;
				if (!appliedTextureIds.includes(textureId)) appliedTextureIds.push(textureId);
			}
		} else if (!unresolvedTextureIds.includes(textureId)) {
			unresolvedTextureIds.push(textureId);
		}
	}

	if (unresolvedTextureIds.size() > 0) {
		task.spawn(() => {
			pcall(() => contentProvider.PreloadAsync(unresolvedTextureIds));
			let retryApplied = 0;
			for (const descendant of lobby.GetDescendants()) {
				if (!descendant.IsA("MeshPart") || appliedParts.has(descendant)) continue;
				const textureId = descendant.TextureID as string;
				const fallback = FALLBACKS[textureId];
				if (fallback === undefined) continue;
				if (contentProvider.GetAssetFetchStatus(textureId) === Enum.AssetFetchStatus.Success) continue;
				if (applyFallback(descendant, textureId, fallback)) retryApplied++;
			}
			if (retryApplied > 0) {
				logInfo(`[LobbyTextureFallback] applied late parts=${retryApplied}`);
			}
		});
	}

	lobby.DescendantAdded.Connect((descendant) => {
		if (!descendant.IsA("MeshPart") || appliedParts.has(descendant)) return;
		const textureId = descendant.TextureID as string;
		const fallback = FALLBACKS[textureId];
		if (fallback === undefined) return;
		if (contentProvider.GetAssetFetchStatus(textureId) === Enum.AssetFetchStatus.Success) return;
		if (applyFallback(descendant, textureId, fallback)) {
			lateAppliedCount++;
			// Streaming delivers the lobby's descendants in many small batches.
			// One coalesced summary keeps Output useful without hiding errors.
			if (!lateSummaryScheduled) {
				lateSummaryScheduled = true;
				task.delay(1, () => {
					logInfo(`[LobbyTextureFallback] applied streamed parts=${lateAppliedCount}`);
				});
			}
		}
	});

	if (appliedCount > 0) {
		logInfo(`[LobbyTextureFallback] applied parts=${appliedCount} textures=${appliedTextureIds.size()}`);
	}
}

// Wait for Workspace.Lobby asynchronously so this client module never blocks
// the gameplay composition root. The lobby is normally replicated before
// LocalScripts run, but a streaming client can deliver the model a frame later.
export function Start(): void {
	if (started) return;
	started = true;
	task.spawn(() => {
		let lobby: Instance | undefined;
		for (let attempt = 0; attempt < 60; attempt++) {
			lobby = workspace.FindFirstChild("Lobby");
			if (lobby !== undefined) break;
			task.wait(0.5);
		}
		if (lobby === undefined) {
			logInfo("[LobbyTextureFallback] Lobby not found; skipping fallback");
			return;
		}
		applyToLobby(lobby);
	});
}
