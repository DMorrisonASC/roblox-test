// Placeholder. Shared display and balance data, not authority to grant or use a power.
export const PASSIVE_POWER_DURATION = 10;
export const POWER_IDS = ["shield", "super_speed", "super_jump", "reversal", "bomb", "smite"] as const;
export type PowerId = (typeof POWER_IDS)[number];
export type PowerKind = "passive" | "active";
export type PowerMetadata = { id: PowerId; displayName: string } & (
	{ kind: "passive"; durationSeconds: number } | { kind: "active"; durationSeconds?: undefined }
);

export const POWER_METADATA: { [K in PowerId]: PowerMetadata & { id: K } } = {
	shield: { id: "shield", displayName: "Shield", kind: "passive", durationSeconds: PASSIVE_POWER_DURATION },
	super_speed: {
		id: "super_speed",
		displayName: "Super Speed",
		kind: "passive",
		durationSeconds: PASSIVE_POWER_DURATION,
	},
	super_jump: {
		id: "super_jump",
		displayName: "Super Jump",
		kind: "passive",
		durationSeconds: PASSIVE_POWER_DURATION,
	},
	reversal: { id: "reversal", displayName: "Reversal", kind: "active" },
	bomb: { id: "bomb", displayName: "Bomb", kind: "active" },
	smite: { id: "smite", displayName: "Smite", kind: "active" },
};

export function isPowerId(value: unknown): value is PowerId {
	return POWER_IDS.some((id) => id === value);
}
