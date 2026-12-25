import { logInfo } from "shared/logger";

const storage = game.GetService("ReplicatedStorage");
const warned = new Set<string>();
let source: Model | undefined;
let fuse: Attachment | ParticleEmitter | undefined;

function reportMissing(name: string): void {
	if (warned.has(name)) return;
	warned.add(name);
	const contents = storage.GetChildren().map((child) => child.Name);
	warn(`[Bomb] Missing or invalid ${name}. ReplicatedStorage: ${contents.join(", ")}`);
}

function findBomb(): Model | undefined {
	if (source?.IsDescendantOf(game)) return source;
	// The artist previews the source in Workspace before moving it into storage.
	// Scan on a cache miss only, and rename every clone before parenting it so
	// another player's throw can never become the source of a second fuse.
	for (const item of game.GetDescendants()) {
		if (item.Name.lower() === "timebomb" && item.IsA("Model") && item.PrimaryPart && item.Archivable) {
			source = item;
			return item;
		}
	}
	reportMissing("TimeBomb");
	return undefined;
}

function findFuse(): Attachment | ParticleEmitter | undefined {
	if (fuse?.IsDescendantOf(storage)) return fuse;
	for (const item of storage.GetDescendants()) {
		const name = item.Name.lower();
		if ((name === "bombfuse" || name === "fuse") && item.Archivable) {
			if (item.IsA("ParticleEmitter") || item.IsA("Attachment")) {
				fuse = item;
				return item;
			}
		}
	}
	reportMissing("bombFuse");
	return undefined;
}

function attachFuse(model: Model): void {
	const tip = model.FindFirstChild("FuseTip", true);
	if (!tip?.IsA("Attachment")) return reportMissing("FuseTip");
	const template = findFuse();
	if (!template) return;

	// A shared continuous effect rides the server model. A second client listener
	// could double the sparks or outlive a cancelled throw. Keep an attachment's
	// internal beam endpoints together, but align its origin with the actual tip
	// so an offset from the artist's preview rig cannot displace the whole effect.
	const effect = template.Clone();
	if (effect.IsA("Attachment")) effect.CFrame = new CFrame();
	for (const item of [effect, ...effect.GetDescendants()]) {
		if (item.IsA("ParticleEmitter") || item.IsA("Beam") || item.IsA("Trail")) item.Enabled = true;
	}
	effect.Parent = tip;
	logInfo(`[Bomb] Attached ${template.GetFullName()} to ${tip.GetFullName()}`);
}

export function cloneBomb(): Model | undefined {
	const template = findBomb();
	if (!template) return undefined;
	const model = template.Clone();
	model.Name = "BombProjectile";
	attachFuse(model);

	// An anchored carrier keeps the server in control through walls and
	// floors. A physical throw could bounce off a wall and never land, while a queryable
	// carrier could still intercept another power's ray even with collision disabled.
	// Repeat this on every descendant so a newly imported mesh cannot block a racer.
	for (const part of model.GetDescendants()) {
		if (!part.IsA("BasePart")) continue;
		part.Anchored = true;
		part.CanCollide = false;
		part.CanTouch = false;
		part.CanQuery = false;
	}
	return model;
}
