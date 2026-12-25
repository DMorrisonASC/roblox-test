import Fusion from "@rbxts/fusion-3.0";
import type { GraphicsQuality } from "client/ui/types";
import {
	SETTING_CAMERA_SHAKE_ATTRIBUTE,
	SETTING_GRAPHICS_QUALITY_ATTRIBUTE,
	SETTING_MUSIC_VOLUME_ATTRIBUTE,
	SETTING_SFX_VOLUME_ATTRIBUTE,
	SETTING_UI_ANIMATIONS_ATTRIBUTE,
} from "shared/constants";

const lighting = game.GetService("Lighting");
const players = game.GetService("Players");
const soundService = game.GetService("SoundService");

const DEFAULT_MUSIC_VOLUME = 0.65;
const DEFAULT_SFX_VOLUME = 0.65;

export interface SettingsController {
	readonly musicVolume: Fusion.Value<number>;
	readonly sfxVolume: Fusion.Value<number>;
	readonly cameraShake: Fusion.Value<boolean>;
	readonly uiAnimations: Fusion.Value<boolean>;
	readonly graphicsQuality: Fusion.Value<GraphicsQuality>;
	readonly setMusicVolume: (volume: number) => void;
	readonly setSfxVolume: (volume: number) => void;
	readonly setCameraShake: (enabled: boolean) => void;
	readonly setUiAnimations: (enabled: boolean) => void;
	readonly setGraphicsQuality: (quality: GraphicsQuality) => void;
	readonly playUiClick: () => void;
}

// Owns client audio volume scaling, UI animation preferences, camera-shake
// preference flags, and real Lighting graphics fidelity adjustments.
// Connecting settings directly to ReplicatedStorage.assets.audio and Lighting
// ensures every control on Screen 08 (Settings) produces immediate observable
// changes in Studio without inventing a parallel sound system.
export function createSettingsController(scope: Fusion.Scope<typeof Fusion>): SettingsController {
	const localPlayer = players.LocalPlayer;

	const musicVolume = Fusion.Value(scope, DEFAULT_MUSIC_VOLUME);
	const sfxVolume = Fusion.Value(scope, DEFAULT_SFX_VOLUME);
	const cameraShake = Fusion.Value(scope, true);
	const uiAnimations = Fusion.Value(scope, true);
	const graphicsQuality = Fusion.Value<GraphicsQuality>(scope, "High");

	// Capture baseline Lighting effects so toggling Low/Medium/High cleanly
	// restores Studio's authored Atmosphere/Bloom/SunRays/GlobalShadows.
	const initialGlobalShadows = lighting.GlobalShadows;
	const baselineEffects = new Map<PostEffect, boolean>();
	for (const child of lighting.GetChildren()) {
		if (child.IsA("PostEffect")) {
			baselineEffects.set(child, child.Enabled);
		}
	}

	let sfxGroup = soundService.FindFirstChild("DontSpillItSfxGroup");
	if (sfxGroup === undefined || !sfxGroup.IsA("SoundGroup")) {
		const g = new Instance("SoundGroup");
		g.Name = "DontSpillItSfxGroup";
		g.Parent = soundService;
		sfxGroup = g;
	}

	// Lightweight client UI click sound scaled by the SFX slider so
	// adjusting SFX immediately gives audible feedback without mutating
	// ReplicatedStorage.assets.audio templates.
	const uiClickSound = new Instance("Sound");
	uiClickSound.Name = "UiClickFeedback";
	uiClickSound.SoundId = "rbxassetid://6895079853";
	uiClickSound.Volume = 0.35;
	uiClickSound.SoundGroup = sfxGroup as SoundGroup;
	uiClickSound.Parent = soundService;
	scope.push(uiClickSound);

	const applyAudioSettings = (): void => {
		const mVol = Fusion.peek(musicVolume);
		const sVol = Fusion.peek(sfxVolume);
		(sfxGroup as SoundGroup).Volume = sVol;
		localPlayer.SetAttribute(SETTING_MUSIC_VOLUME_ATTRIBUTE, mVol);
		localPlayer.SetAttribute(SETTING_SFX_VOLUME_ATTRIBUTE, sVol);
	};

	const applyPlayerAttributes = (): void => {
		localPlayer.SetAttribute(SETTING_CAMERA_SHAKE_ATTRIBUTE, Fusion.peek(cameraShake));
		localPlayer.SetAttribute(SETTING_UI_ANIMATIONS_ATTRIBUTE, Fusion.peek(uiAnimations));
		localPlayer.SetAttribute(SETTING_GRAPHICS_QUALITY_ATTRIBUTE, Fusion.peek(graphicsQuality));
		localPlayer.SetAttribute(SETTING_MUSIC_VOLUME_ATTRIBUTE, Fusion.peek(musicVolume));
		localPlayer.SetAttribute(SETTING_SFX_VOLUME_ATTRIBUTE, Fusion.peek(sfxVolume));
	};

	const applyGraphicsQuality = (quality: GraphicsQuality): void => {
		if (quality === "Low") {
			lighting.GlobalShadows = false;
			for (const [effect] of baselineEffects) {
				if (effect.Parent !== undefined) {
					effect.Enabled = false;
				}
			}
		} else if (quality === "Medium") {
			lighting.GlobalShadows = initialGlobalShadows;
			for (const [effect, wasEnabled] of baselineEffects) {
				if (effect.Parent !== undefined) {
					// Disable heavy screen-space bloom/DOF on Medium while preserving color grading.
					effect.Enabled =
						wasEnabled && !effect.IsA("BloomEffect") && !effect.IsA("DepthOfFieldEffect");
				}
			}
		} else {
			lighting.GlobalShadows = initialGlobalShadows;
			for (const [effect, wasEnabled] of baselineEffects) {
				if (effect.Parent !== undefined) {
					effect.Enabled = wasEnabled;
				}
			}
		}
	};

	applyAudioSettings();
	applyPlayerAttributes();
	applyGraphicsQuality(Fusion.peek(graphicsQuality));

	return {
		musicVolume,
		sfxVolume,
		cameraShake,
		uiAnimations,
		graphicsQuality,
		setMusicVolume: (volume) => {
			musicVolume.set(math.clamp(volume, 0, 1));
			applyAudioSettings();
		},
		setSfxVolume: (volume) => {
			sfxVolume.set(math.clamp(volume, 0, 1));
			applyAudioSettings();
		},
		setCameraShake: (enabled) => {
			cameraShake.set(enabled);
			applyPlayerAttributes();
		},
		setUiAnimations: (enabled) => {
			uiAnimations.set(enabled);
			applyPlayerAttributes();
		},
		setGraphicsQuality: (quality) => {
			graphicsQuality.set(quality);
			applyPlayerAttributes();
			applyGraphicsQuality(quality);
		},
		playUiClick: () => {
			if (Fusion.peek(sfxVolume) <= 0.01) {
				return;
			}
			uiClickSound.Volume = 0.35 * Fusion.peek(sfxVolume);
			uiClickSound.Play();
		},
	};
}
