import Fusion from "@rbxts/fusion-3.0";
import { AudioController } from "client/dontSpillIt/audioController";
import { PhaseMusicController } from "client/dontSpillIt/phaseMusicController";
import type { GraphicsQuality } from "client/ui/types";

// The audio owners already know which runtime instances they created. Apply
// a session multiplier there so phase transitions keep their authored mix and
// the controls never edit shared templates or compete with map lighting.
export function createSettingsController(scope: Fusion.Scope<typeof Fusion>) {
	const musicVolume = Fusion.Value(scope, 1);
	const sfxVolume = Fusion.Value(scope, 1);
	const uiAnimations = Fusion.Value(scope, true);
	return {
		musicVolume,
		sfxVolume,
		uiAnimations,
		// Placeholder. Main has no camera shake switch or graphics profile API.
		// These controls explain availability and leave the scene unchanged.
		cameraShake: Fusion.Value(scope, false),
		graphicsQuality: Fusion.Value<GraphicsQuality>(scope, "High"),
		setMusicVolume: (volume: number) => {
			musicVolume.set(math.clamp(volume, 0, 1));
			PhaseMusicController.setVolume(Fusion.peek(musicVolume));
		},
		setSfxVolume: (volume: number) => {
			sfxVolume.set(math.clamp(volume, 0, 1));
			AudioController.setVolume(Fusion.peek(sfxVolume));
		},
		setUiAnimations: (enabled: boolean) => uiAnimations.set(enabled),
		playUiClick: () => AudioController.play("VoteClick"),
	};
}
