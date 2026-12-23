// Pure persistence naming helpers for the ported Studio profile manager. This
// file deliberately has no Roblox globals so it follows the same pattern as
// `shared/economyLedger.ts`: the production store name and key prefix stay in
// one import-free place and can be inspected from plain Node tests/tooling.
//
// Production keeps `DSI_PlayerData_v1` and `User_<UserId>` byte-for-byte so
// existing saved cosmetics, achievements, and lifetime counters remain valid.
// Studio gets its own store because the original Studio-only script did not
// split environments: opening Studio with API access enabled could read and
// overwrite live player profiles. The split intentionally makes existing
// Studio test data under the production name invisible in Studio; that is the
// same trade-off EconomyService already documents for `PlayerCoins_Studio`.
export const PRODUCTION_PLAYER_DATASTORE_NAME = "DSI_PlayerData_v1";
export const STUDIO_PLAYER_DATASTORE_NAME = "DSI_PlayerData_v1_Studio";
export const PLAYER_DATA_KEY_PREFIX = "User_";

export function selectPlayerDataStoreName(isStudio: boolean): string {
	return isStudio ? STUDIO_PLAYER_DATASTORE_NAME : PRODUCTION_PLAYER_DATASTORE_NAME;
}

// Right-to-be-forgotten metadata and automated erasure depend on the stable
// numeric UserId key. Never derive this from DisplayName or a random session id.
export function makePlayerDataKey(userId: number): string {
	return `${PLAYER_DATA_KEY_PREFIX}${userId}`;
}
