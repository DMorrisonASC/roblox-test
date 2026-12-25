import {
	BOMB_BLAST_ACTION_NAME,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	EMIT_COUNT_ATTRIBUTE,
} from "shared/constants";

const players = game.GetService("Players");
const storage = game.GetService("ReplicatedStorage");
const world = game.GetService("Workspace");
const debris = game.GetService("Debris");
const templateName = "bombBlast";
const visuals = new Map<Player, BasePart>();
let warned = false;
let started = false;
let cached: BasePart | undefined;

function findTemplate(): BasePart | undefined {
	if (cached?.IsDescendantOf(game)) return cached;
	// The artist can name the carrier or a nested attachment. Walk upward only
	// to the containing part so a match never clones an entire asset library.
	for (const item of game.GetDescendants()) {
		if (item.Name.lower() !== templateName.lower()) continue;
		const part = item.IsA("BasePart") ? item : item.FindFirstAncestorWhichIsA("BasePart");
		if (part?.FindFirstChildWhichIsA("ParticleEmitter", true)) {
			cached = part;
			return part;
		}
	}
	if (!warned) {
		warned = true;
		warn(`Missing VFX carrier with particles for ${templateName}`);
	}
	return undefined;
}

function showBlast(victim: Player): void {
	const root = victim.Character?.FindFirstChildOfClass("Humanoid")?.RootPart;
	if (!root) return;
	const template = findTemplate();
	if (!template) return;
	visuals.get(victim)?.Destroy();

	// Snapshot the struck root before knockback carries the victim away. A floor
	// ray would put an airborne hit on the course below, possibly several rooms away.
	const clone = template.Clone();
	clone.Name = "BombImpact";
	clone.Anchored = true;
	clone.CanCollide = false;
	clone.CanTouch = false;
	clone.CanQuery = false;
	clone.Transparency = 1;
	clone.CastShadow = false;
	clone.CFrame = new CFrame(root.Position);
	visuals.set(victim, clone);
	clone.Destroying.Connect(() => {
		if (visuals.get(victim) === clone) visuals.delete(victim);
	});
	clone.Parent = world;

	// The authored burst has no delay or sustained window. Emit each layer once
	// with its own count so the flash and smoke keep their relative densities.
	// Debris can start its lifetime clock at that same instant.
	const burstSeconds = 0;
	let maxLife = 0;
	for (const item of clone.GetDescendants()) {
		if (!item.IsA("ParticleEmitter")) continue;
		const count = item.GetAttribute(EMIT_COUNT_ATTRIBUTE);
		item.Emit(typeIs(count, "number") ? count : 1);
		maxLife = math.max(maxLife, item.Lifetime.Max);
	}
	debris.AddItem(clone, burstSeconds + maxLife);
}

function Start(): void {
	if (started) return;
	started = true;
	const remote = storage
		.WaitForChild(DONT_SPILL_IT_FOLDER_NAME)
		.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME)
		.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
	assert(remote.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
	remote.OnClientEvent.Connect((action: unknown, victimId: unknown, casterId: unknown) => {
		if (action !== BOMB_BLAST_ACTION_NAME || !typeIs(victimId, "number") || !typeIs(casterId, "number")) return;
		const victim = players.GetPlayerByUserId(victimId);
		if (victim) showBlast(victim);
	});
}

export const BombVfxController = { Start };
