// These leaf queries do not import the dispatcher. Soup and physics can therefore reject a
// shielded hit before changing balance, spilling, or sending an impulse without a require cycle.
// Checking only at the attacking power would leave a shield that blocks bombs but not bumps.
import { SHIELD_ACTIVE_ATTRIBUTE } from "shared/constants";

const shields = new Map<Player, number>();
export function IsImmune(player: Player): boolean {
	const deadline = shields.get(player);
	return deadline !== undefined && os.clock() < deadline;
}
export function setShield(player: Player, deadline?: number): void {
	if (deadline === undefined) shields.delete(player);
	else shields.set(player, deadline);
	// The replicated presentation fact is written in the same call that owns the
	// immunity deadline, so no cleanup path can drop the map entry while leaving
	// clients drawing a shield that no longer exists (or the reverse). Every
	// deactivate route — expiry, death, character removal, leaving, round end,
	// and admin clear — ends in setShield with no deadline, so all of them clear
	// the attribute at the same moment they clear immunity. IsImmune itself is
	// deliberately untouched: presentation reads this fact, gameplay still
	// reads the authoritative deadline above.
	player.SetAttribute(SHIELD_ACTIVE_ATTRIBUTE, deadline !== undefined);
}

type Stat = "WalkSpeed" | "JumpHeight" | "JumpPower";
const bonuses = new Map<Humanoid, Map<Stat, { base: number; bonus: number }>>();

// Steady, freeze and admin speed edits can all change the base during a buff. Write the
// sum here so expiry restores the current base, not a pre-freeze or pre-Steady snapshot.
export function setMovementBase(hum: Humanoid, stat: Stat, base: number): void {
	const entry = bonuses.get(hum)?.get(stat);
	if (entry !== undefined) entry.base = base;
	hum[stat] = base === 0 ? 0 : base + (entry?.bonus ?? 0);
}
export function addMovementBonus(hum: Humanoid, stat: Stat, bonus: number): void {
	let stats = bonuses.get(hum);
	if (!stats) {
		stats = new Map();
		bonuses.set(hum, stats);
	}
	const base = hum[stat];
	stats.set(stat, { base, bonus });
	setMovementBase(hum, stat, base);
}
export function removeMovementBonus(hum: Humanoid, stat: Stat): void {
	const stats = bonuses.get(hum);
	const entry = stats?.get(stat);
	if (!stats || !entry) return;
	stats.delete(stat);
	if (stats.size() === 0) bonuses.delete(hum);
	if (hum.Parent !== undefined) hum[stat] = entry.base;
}
