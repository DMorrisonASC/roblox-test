import {
	defaultAudioSettings,
	normalizeAudioSettings,
	readVolumeSetting,
	sanitizeVolumeSetting,
	SMITE_THUNDER_VOLUME_SETTING,
} from "../src/shared/dontSpillIt/audioSettings";
import {
	SMITE_THUNDER_DEFAULT_VOLUME,
	SMITE_THUNDER_SETTING_KEY,
	SMITE_THUNDER_VOLUME_ATTRIBUTE,
	SMITE_THUNDER_VOLUME_MAX,
	SMITE_THUNDER_VOLUME_MIN,
} from "../src/shared/constants";

test("smiteThunder defaults to 0.5 with a 0-1 range and its own replicated attribute", () => {
	expect(SMITE_THUNDER_DEFAULT_VOLUME).toBe(0.5);
	expect(SMITE_THUNDER_VOLUME_MIN).toBe(0);
	expect(SMITE_THUNDER_VOLUME_MAX).toBe(1);
	expect(SMITE_THUNDER_VOLUME_SETTING.key).toBe(SMITE_THUNDER_SETTING_KEY);
	expect(SMITE_THUNDER_VOLUME_SETTING.attribute).toBe(SMITE_THUNDER_VOLUME_ATTRIBUTE);
	expect(defaultAudioSettings().smiteThunder).toBe(0.5);
});

test("missing or invalid replicated attribute values fall back to the default", () => {
	expect(readVolumeSetting(undefined, SMITE_THUNDER_VOLUME_SETTING)).toBe(0.5);
	expect(readVolumeSetting(Number.NaN, SMITE_THUNDER_VOLUME_SETTING)).toBe(0.5);
	expect(readVolumeSetting(Number.POSITIVE_INFINITY, SMITE_THUNDER_VOLUME_SETTING)).toBe(0.5);
	expect(readVolumeSetting("loud", SMITE_THUNDER_VOLUME_SETTING)).toBe(0.5);
});

test("saved volume values are validated and clamped to 0-1", () => {
	expect(readVolumeSetting(0.25, SMITE_THUNDER_VOLUME_SETTING)).toBe(0.25);
	expect(readVolumeSetting(-1, SMITE_THUNDER_VOLUME_SETTING)).toBe(0);
	expect(readVolumeSetting(2, SMITE_THUNDER_VOLUME_SETTING)).toBe(1);
	expect(sanitizeVolumeSetting(undefined, SMITE_THUNDER_VOLUME_SETTING)).toBeUndefined();
});

test("profile settings normalize missing, old, and partial AudioSettings records", () => {
	expect(defaultAudioSettings()).toEqual({ smiteThunder: 0.5 });
	expect(normalizeAudioSettings(undefined)).toEqual({ smiteThunder: 0.5 });
	expect(normalizeAudioSettings({ smiteThunder: 0.75 })).toEqual({ smiteThunder: 0.75 });
	expect(normalizeAudioSettings({ smiteThunder: 2 })).toEqual({ smiteThunder: 1 });
	expect(normalizeAudioSettings({ smiteThunder: "loud" as unknown as number })).toEqual({
		smiteThunder: 0.5,
	});
});
