// Pure AFK decisions shared by ActivityTracker and its plain Node tests. Kept
// separate from the Roblox lifecycle module so the timeout and movement rules
// can be tested without Studio services, timers, or a live Player instance.
// The server remains the only authority: clients never send an AFK claim that
// can override these calculations.

/**
 * Returns true once a player has been inactive strictly longer than the
 * timeout. The boundary is exclusive because a player who acts at exactly the
 * timeout must still count as active; the sweep itself is throttled, so a
 * player may briefly remain marked active until the next sweep sees the
 * elapsed interval. Manual AFK is handled by isPlayerAfk instead.
 */
export function isInactivityAfk(nowSeconds: number, lastActiveSeconds: number, timeoutSeconds: number): boolean {
	return nowSeconds - lastActiveSeconds > timeoutSeconds;
}

/**
 * Combines the sticky manual override with the inactivity timeout. A manual
 * AFK flag always wins, so activity cannot silently clear an explicit "I am
 * away"; clearing manual AFK is a separate explicit action that also refreshes
 * the activity timestamp. Manual AFK is session-only and never persisted.
 */
export function isPlayerAfk(
	manualAfk: boolean,
	nowSeconds: number,
	lastActiveSeconds: number,
	timeoutSeconds: number,
): boolean {
	return manualAfk || isInactivityAfk(nowSeconds, lastActiveSeconds, timeoutSeconds);
}

/**
 * Measures whether the character moved far enough from the last anchor to
 * count as activity. Comparing squared distance avoids a square root in the
 * throttled polling loop; a non-positive threshold still requires actual
 * displacement so a stationary player is not marked active by a zero-length
 * check.
 */
export function movementExceedsThreshold(
	fromX: number,
	fromY: number,
	fromZ: number,
	toX: number,
	toY: number,
	toZ: number,
	threshold: number,
): boolean {
	const dx = toX - fromX;
	const dy = toY - fromY;
	const dz = toZ - fromZ;
	const distanceSquared = dx * dx + dy * dy + dz * dz;
	if (distanceSquared <= 0) {
		return false;
	}
	const safeThreshold = threshold > 0 ? threshold : 0;
	return distanceSquared > safeThreshold * safeThreshold;
}
