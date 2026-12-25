// Shared gameplay configuration reverse-engineered from the Studio-only
// `ReplicatedStorage.DontSpillIt.Config` ModuleScript. Keeping the values and
// field names in one shared module lets the server authority (spill/combat/
// obstacle calculations) and the client HUD/vote cards read the same contract;
// duplicating any of these numbers in a server or client service would let the
// displayed rules drift from the rules being enforced.
//
// The port intentionally keeps the Studio field names (including the optional
// per-map keys) instead of renaming them to a new schema. That preserves the
// behaviour of every reverse-engineered consumer and makes a source-to-source
// comparison possible while the Studio stack is still the live runtime.

export interface MapOption {
	readonly Id: string;
	readonly MapModelName: string;
	readonly Title: string;
	readonly Subtitle: string;
	readonly Badge: string;
	readonly Available: boolean;
	readonly Accent: Color3;
	readonly ThumbBg: Color3;
	readonly ObstacleSpeed: number;
	readonly SpillMultiplier: number;
	// Optional keys used by later maps; the Kitchen omits them and keeps the
	// shared defaults documented beside the original config fields.
	readonly ThumbFloor?: Color3;
	readonly RoundTime?: number;
	readonly FallReason?: string;
	readonly Theme?: string;
}

export interface HazardSpillConfig {
	readonly RotatingSpatula: number;
	readonly RollingCan: number;
	readonly SlidingKnife: number;
	readonly HammerPress: number;
	readonly SaucePuddle: number;
	readonly BananaPeel: number;
	readonly StoveBurner: number;
	// Placeholder. SpaceStation's native-Part moving assemblies were imported
	// without hazard tuning attributes, so these defaults stand in until the
	// course is playtested and balanced.
	readonly SweepRotor: number;
	readonly Impeller: number;
	readonly Piston: number;
}

export interface DontSpillItConfigShape {
	readonly MAX_PLAYERS: number;
	readonly MIN_PLAYERS: number;
	readonly ROUNDS_PER_TOURNAMENT: number;
	readonly INTERMISSION_TIME: number;
	readonly VOTING_TIME: number;
	readonly COUNTDOWN_TIME: number;
	readonly ROUND_TIME: number;
	readonly RESULTS_TIME: number;
	readonly MAP_OPTIONS: readonly MapOption[];
	readonly NORMAL_WALK_SPEED: number;
	readonly STEADY_WALK_SPEED: number;
	readonly JUMP_POWER: number;
	readonly MAX_SOUP: number;
	readonly SAFE_ACCEL_THRESHOLD: number;
	readonly ACCEL_SPILL_RATE: number;
	readonly HARD_LANDING_SPEED: number;
	readonly STUMBLE_LANDING_SPEED: number;
	readonly HARD_LANDING_SPILL: number;
	readonly FALL_OFF_PENALTY: number;
	readonly STEADY_SPILL_FACTOR: number;
	// Placeholder. Per-player seconds a round participant must be without a
	// held power before the server grants one. There is no global clock and no
	// shared pad: each player's timer is independent, so a slow or fast player
	// cannot starve another player of items.
	readonly ITEM_GRANT_COOLDOWN: number;
	// Placeholder. Minimum server-time gap between accepted UsePower consumes.
	// This blocks a spammed RemoteEvent from consuming two items in one press
	// burst, especially when hold-at-ready immediately replaces a consumed item.
	readonly POWER_USE_RATE_LIMIT: number;
	// Placeholder. Slap is the basic server-authoritative combat action: it
	// replaces Punch (which spilled and knocked back) and is deliberately
	// spill-free. These values are first tuning numbers, not playtested facts.
	readonly SLAP_COOLDOWN: number;
	readonly SLAP_CONTACT_TIME: number;
	readonly SLAP_FORWARD_OFFSET: number;
	readonly SLAP_BOX_SIZE: Vector3;
	readonly SLAP_STUN_DURATION: number;
	readonly HAZARD_SPILL: HazardSpillConfig;
}

export const DontSpillItConfig: DontSpillItConfigShape = {
	// Tournament & Round Settings
	MAX_PLAYERS: 12,
	MIN_PLAYERS: 1,
	ROUNDS_PER_TOURNAMENT: 3,
	INTERMISSION_TIME: 8,
	VOTING_TIME: 12,
	COUNTDOWN_TIME: 4,
	ROUND_TIME: 120,
	RESULTS_TIME: 10,

	// Map Voting Catalog (Giant Kitchen, Space Station and Supermarket are all
	// playable; the vote panel is laid out for three cards).
	MAP_OPTIONS: [
		{
			Id: "GiantKitchen",
			MapModelName: "GiantKitchen",
			Title: "THE GIANT KITCHEN",
			Subtitle: "5-Stage Obstacle Course • 12 Players",
			Badge: "MAP 01",
			Available: true,
			Accent: Color3.fromRGB(246, 134, 28),
			ThumbBg: Color3.fromRGB(255, 224, 174),
			ObstacleSpeed: 1.0,
			SpillMultiplier: 1.0,
		},
		{
			// Optional keys this map uses: RoundTime replaces ROUND_TIME because
			// this course is much longer than the Kitchen's; FallReason is the
			// message shown after falling; Theme switches the client's sky and
			// lighting; ThumbFloor is the floor colour of the vote card picture.
			// Placeholder. RoundTime is estimated from the route length and has
			// not been playtested.
			Id: "SpaceStation",
			MapModelName: "SpaceStation",
			Title: "SPACE STATION",
			Subtitle: "Long Space Course • 12 Players",
			Badge: "MAP 02",
			Available: true,
			Accent: Color3.fromRGB(147, 80, 230),
			ThumbBg: Color3.fromRGB(58, 42, 118),
			ThumbFloor: Color3.fromRGB(167, 147, 230),
			ObstacleSpeed: 1.0,
			SpillMultiplier: 1.0,
			RoundTime: 240,
			FallReason: "Drifted into space!",
			Theme: "Space",
		},
		{
			// Theme "Supermarket" keeps the lobby's daylight: this map is open to
			// the sky, and the kitchen's indoor lighting made for an enclosed hall
			// would dull its colours. It takes the slot of the old locked "Next
			// Map" card.
			// Placeholder. It uses the default round time, which has not been
			// playtested on this course.
			Id: "Supermarket",
			MapModelName: "Supermarket",
			Title: "SUPERMARKET",
			Subtitle: "3 Routes, 1 Finish • 12 Players",
			Badge: "MAP 03",
			Available: true,
			Accent: Color3.fromRGB(238, 28, 63),
			ThumbBg: Color3.fromRGB(150, 206, 250),
			ThumbFloor: Color3.fromRGB(245, 52, 189),
			ObstacleSpeed: 1.0,
			SpillMultiplier: 1.0,
			FallReason: "Fell off the shelves!",
			Theme: "Supermarket",
		},
	],

	// Player Movement & Balance
	NORMAL_WALK_SPEED: 18,
	STEADY_WALK_SPEED: 11.5,
	JUMP_POWER: 52,

	// Core Soup Physics Settings (Server-Authoritative)
	MAX_SOUP: 100,
	// Legacy port fields retained for schema parity; the live monitor does not
	// read these two. Sharp-turn and acceleration tuning lives in the named
	// SHARP_TURN_* constants in soupManager.ts so walking cannot trip them.
	SAFE_ACCEL_THRESHOLD: 115,
	ACCEL_SPILL_RATE: 0.045,
	// Placeholder. Downward impact speed that triggers a hard-landing spill.
	// A level jump with JUMP_POWER under the place's 196.2 gravity lands at
	// about JUMP_POWER itself; 85 leaves a 33 studs/s margin for landing-frame
	// overshoot, slopes, and stepping off low geometry. The kitchen course
	// needs too many jumps to charge soup for every level landing; only a real
	// drop (roughly 18 studs of free fall at this gravity) should spill.
	HARD_LANDING_SPEED: 85,
	// Placeholder. Landing speed that triggers the client wobble/stumble
	// report; must stay above a level jump's landing speed and below
	// HARD_LANDING_SPEED so a small drop can wobble without charging soup
	// while a long drop escalates to the hard-landing spill. A level-ground
	// jump must never reach this threshold.
	STUMBLE_LANDING_SPEED: 72,
	// Spill on hard landing.
	HARD_LANDING_SPILL: 7,
	// Spill penalty when falling off island to checkpoint.
	FALL_OFF_PENALTY: 15,
	// Holding Steady reduces movement spill by 65%.
	STEADY_SPILL_FACTOR: 0.35,

	// Placeholder. Per-player held-power cadence. The starting value reuses the
	// retired item respawn cadence and has not been playtested against power
	// strength because no power effects exist yet.
	ITEM_GRANT_COOLDOWN: 12,
	// Placeholder. Consume rate limit is a tiny server-side debounce against
	// duplicate RemoteEvent presses, not a gameplay cooldown.
	POWER_USE_RATE_LIMIT: 0.25,

	// Combat Settings (Server-Validated)
	// Placeholder. Longer than the old Punch cooldown because a hit lands a
	// full stun without any soup loss; the contact delay gives the future
	// slap animation time to reach its hit marker without making the mechanic
	// depend on an animation asset today. The box is centered forward of the
	// attacker's root and spans roughly from 1.5 to 7 studs ahead; it is
	// oriented with the root so it is already frontal without a separate cone.
	SLAP_COOLDOWN: 1.25,
	SLAP_CONTACT_TIME: 0.2,
	SLAP_FORWARD_OFFSET: 4.25,
	SLAP_BOX_SIZE: new Vector3(6.5, 7.0, 5.5),
	SLAP_STUN_DURATION: 1.0,

	// Obstacle Hazard Spill Values
	HAZARD_SPILL: {
		RotatingSpatula: 18,
		RollingCan: 20,
		SlidingKnife: 22,
		HammerPress: 25,
		SaucePuddle: 6,
		BananaPeel: 12,
		StoveBurner: 18,
		SweepRotor: 18,
		Impeller: 16,
		Piston: 22,
	},
};
