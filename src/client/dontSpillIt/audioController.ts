// Client audio playback controller ported from the Studio-only
// `StarterPlayerScripts.DontSpillIt.AudioController` ModuleScript. The original
// source uses the Roblox Audio API (AudioPlayer -> Wire -> AudioDeviceOutput)
// rather than legacy Sound instances; this port keeps that routing and the
// per-event cooldowns/pitch jitter so repeated spills/bumps cannot stack into
// a loud pileup or sound mechanical.
//
// SoundConfig remains a shared data module; the client only creates runtime
// audio instances under SoundService, never touching place-authored assets.

import { SETTING_SFX_VOLUME_ATTRIBUTE } from "shared/constants";
import { SoundConfig } from "shared/dontSpillIt/soundConfig";

const players = game.GetService("Players");
const soundService = game.GetService("SoundService");

function readSfxScale(): number {
	const raw = players.LocalPlayer?.GetAttribute(SETTING_SFX_VOLUME_ATTRIBUTE);
	return typeIs(raw, "number") ? math.clamp(raw, 0, 1) : 0.65;
}

function applySfxVolumes(): void {
	const scale = readSfxScale();
	for (const [key, ap] of playersByKey) {
		if (ap.Parent !== undefined) {
			ap.Volume = isMuted ? 0 : (baseVolumes.get(key) ?? 0.65) * scale;
		}
	}
}

let audioRoot: Folder | undefined;
let outputNode: AudioDeviceOutput | undefined;
const playersByKey = new Map<string, AudioPlayer>();
const baseVolumes = new Map<string, number>();
const lastPlayed = new Map<string, number>();
let initialized = false;
let isMuted = false;

function init(): void {
	if (initialized) return;
	initialized = true;

	const existingRoot = soundService.FindFirstChild("DSI_ClientAudio");
	if (existingRoot !== undefined) {
		existingRoot.Destroy();
	}
	audioRoot = new Instance("Folder");
	audioRoot.Name = "DSI_ClientAudio";
	audioRoot.Parent = soundService;

	outputNode = new Instance("AudioDeviceOutput");
	outputNode.Name = "MainOutput";
	outputNode.Parent = audioRoot;

	for (const [key, spec] of SoundConfig) {
		const ap = new Instance("AudioPlayer");
		ap.Name = `AP_${key}`;
		const vol = spec.Volume ?? 0.65;
		baseVolumes.set(key, vol);
		ap.Volume = isMuted ? 0 : vol * readSfxScale();
		if (typeIs(spec.Asset, "string") && spec.Asset !== "") {
			ap.Asset = spec.Asset;
		}
		ap.Parent = audioRoot;

		const wire = new Instance("Wire");
		wire.Name = `Wire_${key}`;
		wire.SourceInstance = ap;
		wire.TargetInstance = outputNode;
		wire.Parent = ap;

		playersByKey.set(key, ap);
	}
	players.LocalPlayer?.GetAttributeChangedSignal(SETTING_SFX_VOLUME_ATTRIBUTE).Connect(applySfxVolumes);
}

function setMuted(muted: boolean): void {
	isMuted = muted === true;
	applySfxVolumes();
}

function play(key: string, pitchOverride?: number): void {
	if (!initialized) init();
	if (isMuted) return;
	const ap = playersByKey.get(key);
	if (ap === undefined || ap.Asset === "") return;
	const spec = SoundConfig.get(key);
	const cd = spec?.Cooldown ?? 0.14;
	const now = os.clock();
	const previous = lastPlayed.get(key);
	if (previous !== undefined && now - previous < cd) return;
	lastPlayed.set(key, now);

	const basePitch = pitchOverride ?? spec?.Pitch ?? 1.0;
	// Subtle natural pitch variation so repeated spills/bumps never sound
	// mechanical; the clamp keeps the original safe 0.5..2.0 playback range.
	const jitter = 1 + (math.random() * 0.1 - 0.05);
	pcall(() => {
		ap.PlaybackSpeed = math.clamp(basePitch * jitter, 0.5, 2.0);
	});
	ap.TimePosition = 0;
	ap.Play();
}

export const AudioController = {
	init,
	setMuted,
	play,
};
