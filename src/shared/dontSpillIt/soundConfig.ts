// Sound event table ported from the Studio-only
// `ReplicatedStorage.DontSpillIt.SoundConfig` ModuleScript. The asset ids were
// documented in the Studio source as verified free Roblox Creator Store audio
// assets with balanced volume, base pitch, and anti-spam cooldowns. Keeping the
// table shared lets AudioController build one AudioPlayer per event while the
// gameplay remotes continue to address the same event keys.

export interface SoundSpec {
	readonly Asset: string;
	readonly Volume: number;
	readonly Pitch: number;
	readonly Cooldown: number;
}

function buildSoundConfig(): ReadonlyMap<string, SoundSpec> {
	const sounds = new Map<string, SoundSpec>();
	sounds.set("CountdownTick", {
		Asset: "rbxassetid://119766976410441",
		Volume: 0.5,
		Pitch: 1.08,
		Cooldown: 0.25,
	});
	sounds.set("RoundStart", {
		Asset: "rbxassetid://105222816200689",
		Volume: 0.65,
		Pitch: 1.05,
		Cooldown: 0.5,
	});
	sounds.set("SoupSpill", {
		Asset: "rbxassetid://9125703162",
		Volume: 0.48,
		Pitch: 1.05,
		Cooldown: 0.4,
	});
	sounds.set("PunchHit", {
		Asset: "rbxassetid://74500363762909",
		Volume: 0.58,
		Pitch: 1.0,
		Cooldown: 0.22,
	});
	sounds.set("Bump", {
		Asset: "rbxassetid://79250961889338",
		Volume: 0.44,
		Pitch: 0.92,
		Cooldown: 0.42,
	});
	sounds.set("Pickup", {
		Asset: "rbxassetid://100809160609628",
		Volume: 0.52,
		Pitch: 1.24,
		Cooldown: 0.16,
	});
	sounds.set("Drop", {
		Asset: "rbxassetid://100809160609628",
		Volume: 0.44,
		Pitch: 0.78,
		Cooldown: 0.16,
	});
	sounds.set("ThrowWhoosh", {
		Asset: "rbxassetid://125346857027000",
		Volume: 0.5,
		Pitch: 1.04,
		Cooldown: 0.2,
	});
	sounds.set("TomatoSplash", {
		Asset: "rbxassetid://9125703162",
		Volume: 0.56,
		Pitch: 0.92,
		Cooldown: 0.24,
	});
	sounds.set("Checkpoint", {
		Asset: "rbxassetid://88861280914340",
		Volume: 0.62,
		Pitch: 1.05,
		Cooldown: 0.6,
	});
	sounds.set("Qualify", {
		Asset: "rbxassetid://105222816200689",
		Volume: 0.72,
		Pitch: 1.0,
		Cooldown: 0.6,
	});
	sounds.set("TournamentWin", {
		Asset: "rbxassetid://93219962075549",
		Volume: 0.78,
		Pitch: 1.0,
		Cooldown: 0.8,
	});
	sounds.set("Eliminated", {
		Asset: "rbxassetid://135106037914987",
		Volume: 0.6,
		Pitch: 0.95,
		Cooldown: 0.6,
	});
	sounds.set("Achievement", {
		Asset: "rbxassetid://88861280914340",
		Volume: 0.64,
		Pitch: 1.15,
		Cooldown: 0.45,
	});
	sounds.set("VoteClick", {
		Asset: "rbxassetid://100809160609628",
		Volume: 0.38,
		Pitch: 1.0,
		Cooldown: 0.12,
	});
	sounds.set("TrampolineBounce", {
		Asset: "rbxassetid://125346857027000",
		Volume: 0.62,
		Pitch: 1.42,
		Cooldown: 0.18,
	});
	sounds.set("QueueConfirm", {
		Asset: "rbxassetid://88861280914340",
		Volume: 0.52,
		Pitch: 1.22,
		Cooldown: 0.2,
	});
	return sounds;
}

export const SoundConfig: ReadonlyMap<string, SoundSpec> = buildSoundConfig();
