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
	readonly PUNCH_COOLDOWN: number;
	readonly PUNCH_RANGE: number;
	readonly PUNCH_SPILL: number;
	readonly PUNCH_KNOCKBACK: number;
	readonly THROW_COOLDOWN: number;
	readonly THROW_SPEED: number;
	readonly THROW_SPILL: number;
	readonly THROW_KNOCKBACK: number;
	readonly THROW_RADIUS: number;
	readonly HAZARD_SPILL: HazardSpillConfig;
}

export const DontSpillItConfig: DontSpillItConfigShape = {
	// Tournament & Round Settings
	MAX_PLAYERS: 12,
	MIN_PLAYERS: 1,
	ROUNDS_PER_TOURNAMENT: 3,
	INTERMISSION_TIME: 8,
	VOTING_TIME: 10,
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
	// Normal walking / starting / stopping stays below this = 0 spill!
	SAFE_ACCEL_THRESHOLD: 115,
	// Spill on sharp direction reversals / sudden velocity spikes.
	ACCEL_SPILL_RATE: 0.045,
	// Downward impact speed that triggers splash. Must stay above JUMP_POWER: a
	// jump on level ground lands at that speed, and the kitchen course needs too
	// many jumps to charge soup for each one.
	HARD_LANDING_SPEED: 60,
	// Placeholder. Landing speed that wobbles the player; between JUMP_POWER and
	// HARD_LANDING_SPEED.
	STUMBLE_LANDING_SPEED: 56,
	// Spill on hard landing.
	HARD_LANDING_SPILL: 7,
	// Spill penalty when falling off island to checkpoint.
	FALL_OFF_PENALTY: 15,
	// Holding Steady reduces movement spill by 65%.
	STEADY_SPILL_FACTOR: 0.35,

	// Combat Settings (Server-Validated)
	PUNCH_COOLDOWN: 1.5,
	PUNCH_RANGE: 8.5,
	PUNCH_SPILL: 14,
	PUNCH_KNOCKBACK: 46,

	THROW_COOLDOWN: 2.8,
	THROW_SPEED: 92,
	THROW_SPILL: 18,
	THROW_KNOCKBACK: 40,
	THROW_RADIUS: 5.5,

	// Obstacle Hazard Spill Values
	HAZARD_SPILL: {
		RotatingSpatula: 18,
		RollingCan: 20,
		SlidingKnife: 22,
		HammerPress: 25,
		SaucePuddle: 6,
		BananaPeel: 12,
		StoveBurner: 18,
	},
};
