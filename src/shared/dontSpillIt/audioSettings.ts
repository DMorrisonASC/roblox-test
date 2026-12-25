// Pure audio-setting schema/normalization shared by the profile persistence
// layer, the replicated Player attribute, and the client Smite VFX. One sound
// setting lives in this slice today; adding another sound setting is one new
// VolumeSettingSpec entry plus its constants/attribute, not a new store, remote,
// or normalization path.
//
// Values are 0-1 multipliers applied to the Studio-authored sound template's
// base Volume, so re-tuning the template in Studio does not change what the
// player's saved slider means. Missing, malformed, or non-finite saved values
// fall back to the default rather than trusting the DataStore blindly.

import {
	SMITE_THUNDER_DEFAULT_VOLUME,
	SMITE_THUNDER_SETTING_KEY,
	SMITE_THUNDER_VOLUME_ATTRIBUTE,
	SMITE_THUNDER_VOLUME_MAX,
	SMITE_THUNDER_VOLUME_MIN,
} from "../constants";

export {
	SMITE_THUNDER_DEFAULT_VOLUME,
	SMITE_THUNDER_SETTING_KEY,
	SMITE_THUNDER_VOLUME_ATTRIBUTE,
	SMITE_THUNDER_VOLUME_MAX,
	SMITE_THUNDER_VOLUME_MIN,
};

export interface VolumeSettingSpec {
	readonly key: string;
	readonly attribute: string;
	readonly defaultValue: number;
	readonly min: number;
	readonly max: number;
}

export const SMITE_THUNDER_VOLUME_SETTING: VolumeSettingSpec = {
	key: SMITE_THUNDER_SETTING_KEY,
	attribute: SMITE_THUNDER_VOLUME_ATTRIBUTE,
	defaultValue: SMITE_THUNDER_DEFAULT_VOLUME,
	min: SMITE_THUNDER_VOLUME_MIN,
	max: SMITE_THUNDER_VOLUME_MAX,
};

export const VOLUME_SETTINGS: ReadonlyArray<VolumeSettingSpec> = [SMITE_THUNDER_VOLUME_SETTING];

export interface PlayerAudioSettings {
	[key: string]: number;
}

function isFiniteNumber(value: unknown): value is number {
	// Written without the Roblox `math` global so this module remains a plain
	// Node Jest target; 1/0 and -1/0 are infinities in both JavaScript and Lua.
	return typeIs(value, "number") && value === value && value !== 1 / 0 && value !== -1 / 0;
}

export function clampVolumeSetting(value: number, spec: VolumeSettingSpec): number {
	if (value < spec.min) return spec.min;
	if (value > spec.max) return spec.max;
	return value;
}

export function sanitizeVolumeSetting(value: unknown, spec: VolumeSettingSpec): number | undefined {
	if (!isFiniteNumber(value)) return undefined;
	return clampVolumeSetting(value, spec);
}

export function readVolumeSetting(value: unknown, spec: VolumeSettingSpec): number {
	const sanitized = sanitizeVolumeSetting(value, spec);
	return sanitized !== undefined ? sanitized : spec.defaultValue;
}

export function defaultAudioSettings(): PlayerAudioSettings {
	const settings: PlayerAudioSettings = {};
	for (const spec of VOLUME_SETTINGS) {
		settings[spec.key] = spec.defaultValue;
	}
	return settings;
}

export function normalizeAudioSettings(saved: unknown): PlayerAudioSettings {
	const settings = defaultAudioSettings();
	if (!typeIs(saved, "table")) return settings;
	const raw = saved as { [key: string]: unknown };
	for (const spec of VOLUME_SETTINGS) {
		const value = raw[spec.key];
		if (isFiniteNumber(value)) {
			settings[spec.key] = clampVolumeSetting(value, spec);
		}
	}
	return settings;
}
