// Client camera/lighting theme controller ported from the Studio-only
// `StarterPlayerScripts.DontSpillIt.CameraController` ModuleScript. It owns the
// transition between the lobby, Giant Kitchen, SpaceStation and Supermarket.
// Capture the place's original daylight before applying the shared lobby and
// kitchen light levels. Supermarket needs that original open-sky profile, and
// leaving SpaceStation must always restore the authored sky and atmosphere.
//
// The palette values marked Placeholder. in the Studio source were matched by
// eye to the modelled maps. The lobby reuses the kitchen's existing light
// levels, while keeping its outdoor clock, atmosphere and colour effects.

import { ACTIVE_MAP_THEME_ATTRIBUTE, IN_KITCHEN_ATTRIBUTE } from "shared/constants";

interface LightingSnapshot {
	readonly Brightness: number;
	readonly ClockTime: number;
	readonly Ambient: Color3;
	readonly OutdoorAmbient: Color3;
	readonly ExposureCompensation: number;
	readonly EnvironmentDiffuseScale: number;
	readonly EnvironmentSpecularScale: number;
	readonly AtmDensity: number;
}

interface AtmosphereSnapshot {
	readonly Haze: number;
	readonly Glare: number;
	readonly Offset: number;
	readonly Color: Color3;
	readonly Decay: Color3;
}

const players = game.GetService("Players");
const workspace = game.GetService("Workspace");
const lighting = game.GetService("Lighting");
const replicatedStorage = game.GetService("ReplicatedStorage");

const GAMEPLAY_FOV = 70;
const DEFAULT_FOV = 70;

const initialAtmosphere = lighting.FindFirstChildOfClass("Atmosphere");
const lobbyLighting: LightingSnapshot = {
	Brightness: lighting.Brightness,
	ClockTime: lighting.ClockTime,
	Ambient: lighting.Ambient,
	OutdoorAmbient: lighting.OutdoorAmbient,
	ExposureCompensation: lighting.ExposureCompensation,
	EnvironmentDiffuseScale: lighting.EnvironmentDiffuseScale,
	EnvironmentSpecularScale: lighting.EnvironmentSpecularScale,
	AtmDensity: initialAtmosphere?.Density ?? 0.16,
};

function getOrCreateKitchenColorCorrection(): ColorCorrectionEffect {
	const existing = lighting.FindFirstChild("DSI_KitchenColorCorrection");
	if (existing !== undefined && existing.IsA("ColorCorrectionEffect")) {
		return existing;
	}
	const createdCC = new Instance("ColorCorrectionEffect");
	createdCC.Name = "DSI_KitchenColorCorrection";
	createdCC.TintColor = Color3.fromRGB(255, 252, 246);
	createdCC.Saturation = 0.22;
	createdCC.Contrast = 0.1;
	createdCC.Brightness = 0.0;
	createdCC.Enabled = false;
	createdCC.Parent = lighting;
	return createdCC;
}
const kitchenColorCorrection = getOrCreateKitchenColorCorrection();

// The first sync must also run for a lobby spawn. Starting this flag at
// false would skip that transition until the player completed a round.
let isKitchenActive: boolean | undefined;
let started = false;

// The space map needs a dark starry sky, but Lighting holds the lobby's sky.
// It is swapped out here on the client and always put back first, so leaving
// the map can never strand the lobby at night.
const lobbySky = lighting.FindFirstChildOfClass("Sky");
let spaceSky: Sky | undefined;
// The Atmosphere still paints the horizon with its own colour at zero density,
// so the lobby's pale blue haze turned the lower half of space sky-blue. These
// are swapped with the sky and restored with it.
// Placeholder. Matched by eye to the modelled map.
const SPACE_ATMOSPHERE: AtmosphereSnapshot = {
	Haze: 1.6,
	Glare: 0,
	Offset: 0,
	Color: Color3.fromRGB(92, 48, 104),
	Decay: Color3.fromRGB(60, 28, 72),
};
let lobbyAtmosphere: AtmosphereSnapshot | undefined;

function captureAtmosphere(atmosphere: Atmosphere): AtmosphereSnapshot {
	return {
		Haze: atmosphere.Haze,
		Glare: atmosphere.Glare,
		Offset: atmosphere.Offset,
		Color: atmosphere.Color,
		Decay: atmosphere.Decay,
	};
}

function applyAtmosphere(atmosphere: Atmosphere, snapshot: AtmosphereSnapshot): void {
	atmosphere.Haze = snapshot.Haze;
	atmosphere.Glare = snapshot.Glare;
	atmosphere.Offset = snapshot.Offset;
	atmosphere.Color = snapshot.Color;
	atmosphere.Decay = snapshot.Decay;
}

function setSpaceSky(on: boolean): void {
	const atmosphere = lighting.FindFirstChildOfClass("Atmosphere");
	if (on) {
		if (atmosphere !== undefined && lobbyAtmosphere === undefined) {
			lobbyAtmosphere = captureAtmosphere(atmosphere);
			applyAtmosphere(atmosphere, SPACE_ATMOSPHERE);
		}
		if (spaceSky === undefined) {
			spaceSky = new Instance("Sky");
			spaceSky.Name = "SpaceSky";
			spaceSky.StarCount = 5000;
			spaceSky.CelestialBodiesShown = false;
		}
		if (lobbySky !== undefined) lobbySky.Parent = undefined;
		spaceSky.Parent = lighting;
	} else if (spaceSky !== undefined && spaceSky.Parent !== undefined) {
		spaceSky.Parent = undefined;
		if (lobbySky !== undefined) lobbySky.Parent = lighting;
		if (atmosphere !== undefined && lobbyAtmosphere !== undefined) {
			applyAtmosphere(atmosphere, lobbyAtmosphere);
		}
		lobbyAtmosphere = undefined;
	}
}

// Reflective surfaces in both the kitchen and lobby can clip to white in
// the full sky light used by the supermarket. Keep these levels together so
// the two scenes match on first spawn and on every return from a course.
// This only affects illumination. Mesh and texture access still belongs to
// the place, and a failed asset fetch cannot be corrected by a colour filter.
function applyKitchenLightLevels(): void {
	lighting.Brightness = 1.7;
	lighting.EnvironmentDiffuseScale = 0.25;
	lighting.EnvironmentSpecularScale = 0.25;
	lighting.Ambient = Color3.fromRGB(98, 95, 96);
	lighting.OutdoorAmbient = Color3.fromRGB(98, 95, 96);
	lighting.ExposureCompensation = -0.35;
}

function applyLightingProfile(inKitchen: boolean): void {
	const isSpace = inKitchen && replicatedStorage.GetAttribute(ACTIVE_MAP_THEME_ATTRIBUTE) === "Space";
	setSpaceSky(isSpace);
	const atmosphere = lighting.FindFirstChildOfClass("Atmosphere");
	const toyboxCC = lighting.FindFirstChild("ToyboxStyleCC");
	if (isSpace) {
		// Placeholder: matched by eye to the modelled map. Night sky, with strong
		// lavender fill so the platforms stay bright.
		lighting.ClockTime = 0;
		lighting.Brightness = 3;
		lighting.EnvironmentDiffuseScale = 0.2;
		lighting.EnvironmentSpecularScale = 0.2;
		lighting.Ambient = Color3.fromRGB(196, 186, 218);
		lighting.OutdoorAmbient = Color3.fromRGB(196, 186, 218);
		lighting.ExposureCompensation = 0.45;
		if (atmosphere !== undefined) atmosphere.Density = 0;
		kitchenColorCorrection.Enabled = false;
	} else if (inKitchen && replicatedStorage.GetAttribute(ACTIVE_MAP_THEME_ATTRIBUTE) !== "Supermarket") {
		// Supermarket uses the saved daylight below. The Giant Kitchen is an
		// enclosed hall lit by its own warm lamps. The old open-sky profile
		// (bright, blue ambient, full sky reflections) bleached its grey steel to
		// white, so sky light is turned well down here.
		// Placeholder. These values were matched by eye to the approved model
		// renders.
		applyKitchenLightLevels();
		lighting.ClockTime = 14.0;
		if (atmosphere !== undefined) atmosphere.Density = 0.15;
		kitchenColorCorrection.TintColor = Color3.fromRGB(255, 252, 246);
		kitchenColorCorrection.Saturation = 0.22;
		kitchenColorCorrection.Contrast = 0.1;
		kitchenColorCorrection.Brightness = 0.0;
		kitchenColorCorrection.Enabled = toyboxCC === undefined;
	} else {
		if (inKitchen) {
			// Only Supermarket reaches this branch while on a course.
			lighting.Brightness = lobbyLighting.Brightness;
			lighting.Ambient = lobbyLighting.Ambient;
			lighting.OutdoorAmbient = lobbyLighting.OutdoorAmbient;
			lighting.ExposureCompensation = lobbyLighting.ExposureCompensation;
			lighting.EnvironmentDiffuseScale = lobbyLighting.EnvironmentDiffuseScale;
			lighting.EnvironmentSpecularScale = lobbyLighting.EnvironmentSpecularScale;
		} else {
			applyKitchenLightLevels();
		}
		lighting.ClockTime = lobbyLighting.ClockTime;
		if (atmosphere !== undefined) atmosphere.Density = lobbyLighting.AtmDensity;
		kitchenColorCorrection.Enabled = false;
	}
}

function start(): void {
	if (started) return;
	started = true;
	const player = players.LocalPlayer;

	const syncMode = () => {
		const inKitchen = player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
		const camera = workspace.CurrentCamera;
		if (inKitchen !== isKitchenActive) {
			isKitchenActive = inKitchen;
			applyLightingProfile(inKitchen);
		}
		if (camera === undefined) return;
		// Classic Roblox third-person camera (full 360° control, ideal for
		// open-sky vertical courses!).
		camera.CameraType = Enum.CameraType.Custom;
		camera.FieldOfView = inKitchen ? GAMEPLAY_FOV : DEFAULT_FOV;
		const character = player.Character;
		const humanoid = character?.FindFirstChildOfClass("Humanoid");
		if (humanoid !== undefined) {
			camera.CameraSubject = humanoid;
		}
		// Align initial camera behind player facing down the course with wider
		// hero framing!
		if (inKitchen && character !== undefined) {
			const root = character.FindFirstChild("HumanoidRootPart");
			if (root !== undefined && root.IsA("BasePart")) {
				const behind = root.Position.sub(root.CFrame.LookVector.mul(18)).add(new Vector3(0, 8.5, 0));
				camera.CFrame = CFrame.lookAt(
					behind,
					root.Position.add(root.CFrame.LookVector.mul(14)).add(new Vector3(0, 2.5, 0)),
				);
			}
		}
	};

	player.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(syncMode);
	// If the theme arrives after the player does, light the map again.
	replicatedStorage.GetAttributeChangedSignal(ACTIVE_MAP_THEME_ATTRIBUTE).Connect(() => {
		if (isKitchenActive) applyLightingProfile(true);
	});
	player.CharacterAdded.Connect(() => task.defer(syncMode));
	syncMode();
}

export const CameraController = {
	start,
};
