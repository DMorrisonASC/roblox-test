// Placeholder. This whitelist is intentionally hardcoded and requires a server
// rebuild to change; add trusted numeric Roblox UserIds here before shipping a
// production build. Outside Studio only these UserIds receive admin access.
export const ADMIN_WHITELIST_USER_IDS: ReadonlyArray<number> = [];

export const ADMIN_REMOTES_FOLDER_NAME = "Remotes";
export const ADMIN_CHECK_ACCESS_REMOTE_NAME = "AdminCheckAccess";
export const ADMIN_SET_FLY_REMOTE_NAME = "AdminSetFly";
export const ADMIN_SET_FLY_SPEED_REMOTE_NAME = "AdminSetFlySpeed";
export const ADMIN_SET_FLY_DIRECTION_REMOTE_NAME = "AdminSetFlyDirection";
export const ADMIN_SET_WALK_SPEED_REMOTE_NAME = "AdminSetWalkSpeed";
export const ADMIN_SET_ROUND_PAUSED_REMOTE_NAME = "AdminSetRoundPaused";
export const ADMIN_SET_ROUND_PHASE_REMOTE_NAME = "AdminSetRoundPhase";

// Placeholder. Initial values and safety bounds for the admin speed controls;
// tune these once movement design is settled. The server clamps everything it
// receives to these bounds so a forged remote call cannot inject NaN, negative
// speeds, or extreme velocities.
export const DEFAULT_FLY_SPEED = 50;
export const MIN_FLY_SPEED = 1;
export const MAX_FLY_SPEED = 500;
export const DEFAULT_WALK_SPEED = 16;
export const MIN_WALK_SPEED = 1;
export const MAX_WALK_SPEED = 200;

export const ADMIN_POWER_ACTIONS = [
	"usePower",
	"grantPower",
	"resetPowerCooldown",
	"clearPowerBuffs",
	"applyPowerBuff",
	"testKnockback",
	"grantTestCoins",
	"testSpill",
] as const;
export type AdminPowerAction = (typeof ADMIN_POWER_ACTIONS)[number];
