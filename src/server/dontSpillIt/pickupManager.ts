// Server kitchen-pickup authority ported from the Studio-only
// `ServerScriptService.DontSpillIt.PickupManager` ModuleScript. It owns the
// map pickup spawns and pads, the single free-hand slot, pickup/drop/throw
// validation, the thrown kitchen-item simulation, and the free-hand animation
// trigger attributes. The exported `PickupManager` object keeps the Studio
// PascalCase member names (`SpawnMapPickups`, `ClearPlayer`, `ClearAll`,
// `TriggerFreeHandAnim`, `IsCarrying`, `OnSoupHandChanged`, `Catalog`, ...) so
// TournamentManager and the other ported DontSpillIt managers can call it
// directly while the Studio place remains the live source of truth.
//
// The module reads the existing Studio-owned remotes under
// `ReplicatedStorage.DontSpillIt.Remotes` and never creates or renames one.
// The shared `PickupEntry` record is deliberately stored in both the world map
// and the carrying map: the Studio respawn timer mutates `entry.model` in
// place after a throw, and both maps must observe the replacement model.

import {
	CARRIED_ITEM_DISPLAY_NAME_ATTRIBUTE,
	CARRIED_ITEM_ID_ATTRIBUTE,
	CARRIED_ITEM_NAME_ATTRIBUTE,
	CARRIED_ITEM_TYPE_ATTRIBUTE,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	FREE_HAND_ACTION_SEQ_ATTRIBUTE,
	FREE_HAND_ACTION_TYPE_ATTRIBUTE,
	FROZEN_ATTRIBUTE,
	HELD_BY_USER_ID_ATTRIBUTE,
	HELD_HAND_ATTRIBUTE,
	IN_KITCHEN_ATTRIBUTE,
	IS_PICKABLE_ATTRIBUTE,
	ITEM_ID_ATTRIBUTE,
	ITEM_TYPE_ATTRIBUTE,
	PICKUP_ACTION_REMOTE_NAME,
	PICKUP_AVAILABLE_ATTRIBUTE,
} from "shared/constants";
import { CombatManager } from "server/dontSpillIt/combatManager";
import { PhysicsCharacterManager } from "server/dontSpillIt/physicsCharacterManager";
import { SoupManager } from "server/dontSpillIt/soupManager";
import type { HandSide } from "server/dontSpillIt/soupManager";

export interface PickupSpec {
	DisplayName: string;
	Spill: number;
	Knockback: number;
	Radius: number;
	SplashColor: Color3;
	HalfHeight: number;
	HoldOffset: CFrame;
}

// The Studio catalog was a string-keyed Luau table. Named keys keep the
// known item types strongly typed; the index signature models the source's
// `Catalog[itemType] or Catalog.Tomato` fallback lookup for unknown ids.
export interface PickupCatalog {
	WoodenSpoon: PickupSpec;
	Tomato: PickupSpec;
	ButterStick: PickupSpec;
	PepperShaker: PickupSpec;
	CheeseWedge: PickupSpec;
	[itemType: string]: PickupSpec | undefined;
}

export interface PickupManagerApi {
	MAX_PICKUP_DIST: number;
	THROW_SPEED: number;
	RESPAWN_TIME: number;
	Catalog: PickupCatalog;
	TriggerFreeHandAnim: (player: Player | undefined, animType: string) => void;
	SpawnMapPickups: (mapModel: Model | undefined) => void;
	ClearPlayer: (player: Player, dropToOrigin?: boolean) => void;
	ClearAll: () => void;
	IsCarrying: (player: Player) => boolean;
	OnSoupHandChanged: (player: Player, newBowlHand: HandSide) => void;
}

interface PickupEntry {
	readonly itemId: string;
	readonly itemType: string;
	model: Model;
	readonly originCF: CFrame;
	readonly originGround: Vector3;
	readonly padPart: Part;
}

interface KitchenSpawnPoint {
	readonly pos: Vector3;
	readonly itemType: string | undefined;
	readonly name?: string;
}

interface ActiveThrown {
	readonly model: Model;
	readonly shooter: Player;
	readonly spec: PickupSpec;
	pos: Vector3;
	vel: Vector3;
	spin: number;
	age: number;
}

interface InteractContext {
	readonly char: Model;
	readonly hrp: BasePart;
	readonly hum: Humanoid;
}

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const workspace = game.GetService("Workspace");
const replicatedStorage = game.GetService("ReplicatedStorage");

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const PickupAction = getRemoteEvent(PICKUP_ACTION_REMOTE_NAME);
const CombatAction = getRemoteEvent(COMBAT_ACTION_REMOTE_NAME);

const PICKUP_CATALOG: PickupCatalog = {
	WoodenSpoon: {
		DisplayName: "Wooden Spoon",
		Spill: 20,
		Knockback: 42,
		Radius: 7.0,
		SplashColor: Color3.fromRGB(248, 204, 88),
		HalfHeight: 0.45,
		HoldOffset: new CFrame(0, -0.1, -0.35).mul(CFrame.Angles(math.rad(-25), 0, 0)),
	},
	Tomato: {
		DisplayName: "Ripe Tomato",
		Spill: 18,
		Knockback: 36,
		Radius: 7.8,
		SplashColor: Color3.fromRGB(242, 62, 32),
		HalfHeight: 0.55,
		HoldOffset: new CFrame(0, -0.15, -0.15),
	},
	ButterStick: {
		DisplayName: "Butter Stick",
		Spill: 16,
		Knockback: 44,
		Radius: 7.2,
		SplashColor: Color3.fromRGB(255, 232, 92),
		HalfHeight: 0.36,
		HoldOffset: new CFrame(0, -0.1, -0.22).mul(CFrame.Angles(0, math.rad(15), 0)),
	},
	PepperShaker: {
		DisplayName: "Pepper Shaker",
		Spill: 22,
		Knockback: 38,
		Radius: 8.2,
		SplashColor: Color3.fromRGB(255, 126, 38),
		HalfHeight: 0.55,
		HoldOffset: new CFrame(0, -0.05, -0.12),
	},
	CheeseWedge: {
		DisplayName: "Cheese Wedge",
		Spill: 17,
		Knockback: 36,
		Radius: 7.4,
		SplashColor: Color3.fromRGB(255, 196, 42),
		HalfHeight: 0.42,
		HoldOffset: new CFrame(0, -0.1, -0.18),
	},
};

// Curated spawn points across Giant Kitchen Zones 1-6 and all 3 Playable
// Islands
const GIANT_KITCHEN_SPAWNS: Array<KitchenSpawnPoint> = [
	// Zone 1: Breakfast Launchpad (immediately accessible at round start!)
	{ pos: new Vector3(1386, 80, -32), itemType: "WoodenSpoon" },
	{ pos: new Vector3(1386, 80, -48), itemType: "Tomato" },
	// Zone 2: Splashy Sink Plaza
	{ pos: new Vector3(1320, 84, -34), itemType: "ButterStick" },
	{ pos: new Vector3(1302, 84, -46), itemType: "PepperShaker" },
	{ pos: new Vector3(1284, 84, -26), itemType: "CheeseWedge" },
	// Zone 3: Chopping Blocks & Cheese Shortcut
	{ pos: new Vector3(1214, 92, -24), itemType: "WoodenSpoon" },
	{ pos: new Vector3(1182, 92, -52), itemType: "PepperShaker" },
	{ pos: new Vector3(1156, 92, -22), itemType: "Tomato" },
	// Zone 4: Frosty Fridge Overpass & Giant Spoon Shortcut
	{ pos: new Vector3(1162, 102, 54), itemType: "ButterStick" },
	{ pos: new Vector3(1130, 102, 78), itemType: "CheeseWedge" },
	{ pos: new Vector3(1148, 102, 102), itemType: "PepperShaker" },
	// Zone 5: Sizzling Stovetop
	{ pos: new Vector3(1082, 110, 108), itemType: "WoodenSpoon" },
	{ pos: new Vector3(1048, 110, 108), itemType: "Tomato" },
	// Zone 6: Grand Feast Finale
	{ pos: new Vector3(1076, 120, 10), itemType: "PepperShaker" },
	{ pos: new Vector3(1052, 120, -14), itemType: "ButterStick" },
	// Playable Floating Islands
	{ pos: new Vector3(1214, 90, -124), itemType: "CheeseWedge" },
	{ pos: new Vector3(1248, 98, 76), itemType: "Tomato" },
	{ pos: new Vector3(958, 116, 42), itemType: "WoodenSpoon" },
];

let activePickupsFolder: Folder | undefined;
// [itemId] = {model, itemType, originCF, padPart}
const worldItemsById = new Map<string, PickupEntry>();
// [Player] = {itemId, model, itemType, originCF, padPart}
const carriedByPlayer = new Map<Player, PickupEntry>();
const lastActionTime = new Map<Player, number>();
const activeThrown: Array<ActiveThrown> = [];
let sessionGen = 0;

function isTruthyAttribute(value: AttributeValue | undefined): boolean {
	return value !== undefined && value !== false;
}

function isFiniteNumber(n: unknown): boolean {
	return typeIs(n, "number") && n === n && math.abs(n) < 1e6;
}

function isValidVector3(v: unknown): v is Vector3 {
	return (
		typeIs(v, "Vector3") && isFiniteNumber(v.X) && isFiniteNumber(v.Y) && isFiniteNumber(v.Z) && v.Magnitude > 0.01
	);
}

function getPickupSpec(itemType: string): PickupSpec {
	return PickupManager.Catalog[itemType] ?? PickupManager.Catalog.Tomato;
}

function makePart(name: string, size: Vector3, color: Color3, material?: Enum.Material, shape?: Enum.PartType): Part {
	const p = new Instance("Part");
	p.Name = name;
	p.Size = size;
	p.Color = color;
	p.Material = material ?? Enum.Material.SmoothPlastic;
	if (shape !== undefined) p.Shape = shape;
	p.Anchored = false;
	p.CanCollide = false;
	p.CanTouch = false;
	p.CanQuery = false;
	p.Massless = true;
	p.TopSurface = Enum.SurfaceType.Smooth;
	p.BottomSurface = Enum.SurfaceType.Smooth;
	return p;
}

function weld(a: BasePart, b: BasePart): WeldConstraint {
	const w = new Instance("WeldConstraint");
	w.Part0 = a;
	w.Part1 = b;
	w.Parent = b;
	return w;
}

function TriggerFreeHandAnim(player: Player | undefined, animType: string): void {
	if (player === undefined || player.Parent === undefined) return;
	const seqAttr = player.GetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE);
	const seq = (typeIs(seqAttr, "number") ? seqAttr : 0) + 1;
	player.SetAttribute(FREE_HAND_ACTION_TYPE_ATTRIBUTE, animType);
	player.SetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE, seq);
}

function buildItemModel(itemType: string, itemId: string | undefined): Model {
	const spec = getPickupSpec(itemType);
	const model = new Instance("Model");
	model.Name = itemId ?? `Pickup_${itemType}`;

	const root = makePart("ItemRoot", new Vector3(0.4, 0.4, 0.4), Color3.fromRGB(255, 255, 255));
	root.Transparency = 1;
	root.CastShadow = false;
	root.Parent = model;

	const grip = new Instance("Attachment");
	grip.Name = "GripAttachment";
	grip.CFrame = new CFrame(0, 0, 0);
	grip.Parent = root;

	if (itemType === "WoodenSpoon") {
		const handle = makePart("Handle", new Vector3(0.24, 0.14, 1.55), Color3.fromRGB(214, 154, 82));
		handle.CFrame = root.CFrame.mul(new CFrame(0, 0, -0.35));
		handle.Parent = model;
		weld(root, handle);

		const scoop = makePart(
			"Scoop",
			new Vector3(0.68, 0.16, 0.82),
			Color3.fromRGB(194, 134, 66),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Ball,
		);
		scoop.CFrame = root.CFrame.mul(new CFrame(0, 0.04, -1.25));
		scoop.Parent = model;
		weld(root, scoop);

		const accent = makePart("Stripe", new Vector3(0.26, 0.16, 0.16), Color3.fromRGB(238, 92, 34));
		accent.CFrame = root.CFrame.mul(new CFrame(0, 0, 0.25));
		accent.Parent = model;
		weld(root, accent);
	} else if (itemType === "Tomato") {
		const body = makePart(
			"TomatoBody",
			new Vector3(1.08, 0.96, 1.08),
			Color3.fromRGB(236, 46, 32),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Ball,
		);
		body.CFrame = root.CFrame;
		body.Parent = model;
		weld(root, body);

		const stem = makePart("Stem", new Vector3(0.36, 0.2, 0.36), Color3.fromRGB(48, 186, 52));
		stem.CFrame = root.CFrame.mul(new CFrame(0, 0.48, 0));
		stem.Parent = model;
		weld(root, stem);

		const leaf = makePart("Leaf", new Vector3(0.64, 0.1, 0.24), Color3.fromRGB(58, 202, 62));
		leaf.CFrame = root.CFrame.mul(new CFrame(0, 0.46, 0)).mul(CFrame.Angles(0, math.rad(45), 0));
		leaf.Parent = model;
		weld(root, leaf);
	} else if (itemType === "ButterStick") {
		const stick = makePart("ButterBar", new Vector3(0.62, 0.56, 1.32), Color3.fromRGB(255, 224, 72));
		stick.CFrame = root.CFrame;
		stick.Parent = model;
		weld(root, stick);

		const wrap = makePart("Wrapper", new Vector3(0.66, 0.6, 0.46), Color3.fromRGB(255, 248, 230));
		wrap.CFrame = root.CFrame.mul(new CFrame(0, 0, 0.1));
		wrap.Parent = model;
		weld(root, wrap);

		const stripe = makePart("LabelStripe", new Vector3(0.68, 0.16, 0.48), Color3.fromRGB(58, 152, 244));
		stripe.CFrame = root.CFrame.mul(new CFrame(0, 0.08, 0.1));
		stripe.Parent = model;
		weld(root, stripe);
	} else if (itemType === "PepperShaker") {
		const jar = makePart(
			"GlassJar",
			new Vector3(0.92, 0.72, 0.72),
			Color3.fromRGB(72, 54, 46),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Cylinder,
		);
		jar.CFrame = root.CFrame.mul(new CFrame(0, -0.05, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
		jar.Parent = model;
		weld(root, jar);

		const band = makePart(
			"LabelBand",
			new Vector3(0.38, 0.76, 0.76),
			Color3.fromRGB(246, 114, 28),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Cylinder,
		);
		band.CFrame = root.CFrame.mul(new CFrame(0, -0.05, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
		band.Parent = model;
		weld(root, band);

		const cap = makePart(
			"ChromeCap",
			new Vector3(0.28, 0.68, 0.68),
			Color3.fromRGB(224, 232, 242),
			Enum.Material.Metal,
			Enum.PartType.Cylinder,
		);
		cap.CFrame = root.CFrame.mul(new CFrame(0, 0.5, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
		cap.Parent = model;
		weld(root, cap);
	} else {
		// CheeseWedge
		const wedge = new Instance("WedgePart");
		wedge.Name = "CheeseBody";
		wedge.Size = new Vector3(0.84, 0.72, 1.18);
		wedge.Color = Color3.fromRGB(255, 198, 42);
		wedge.Material = Enum.Material.SmoothPlastic;
		wedge.Anchored = false;
		wedge.CanCollide = false;
		wedge.CanTouch = false;
		wedge.CanQuery = false;
		wedge.Massless = true;
		wedge.CFrame = root.CFrame;
		wedge.Parent = model;
		weld(root, wedge);

		const holeOffsets = [
			new Vector3(0.36, -0.06, 0.14),
			new Vector3(-0.36, 0.04, -0.12),
			new Vector3(0.36, -0.18, -0.24),
		];
		for (let index = 0; index < holeOffsets.size(); index++) {
			const offset = holeOffsets[index];
			const hole = makePart(
				`Hole_${index + 1}`,
				new Vector3(0.22, 0.22, 0.22),
				Color3.fromRGB(224, 152, 18),
				Enum.Material.SmoothPlastic,
				Enum.PartType.Ball,
			);
			hole.CFrame = root.CFrame.mul(new CFrame(offset));
			hole.Parent = model;
			weld(root, hole);
		}
	}

	model.PrimaryPart = root;
	model.SetAttribute(IS_PICKABLE_ATTRIBUTE, true);
	model.SetAttribute(ITEM_ID_ATTRIBUTE, itemId ?? "");
	model.SetAttribute(ITEM_TYPE_ATTRIBUTE, itemType);
	model.SetAttribute(CARRIED_ITEM_DISPLAY_NAME_ATTRIBUTE, spec.DisplayName);
	model.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, true);
	return model;
}

function getFreeHandAndGripCF(
	char: Model | undefined,
	freeSide: HandSide,
	itemType: string,
): [BasePart | undefined, CFrame | undefined] {
	if (char === undefined) return [undefined, undefined];
	const spec = getPickupSpec(itemType);
	const holdExtra = spec.HoldOffset ?? new CFrame();
	const isLeft = freeSide === "Left";

	const r15Hand = char.FindFirstChild(isLeft ? "LeftHand" : "RightHand");
	if (r15Hand !== undefined && r15Hand.IsA("BasePart")) {
		const sz = r15Hand.Size;
		const cf = new CFrame(0, -sz.Y * 0.4, -sz.Z * 0.45).mul(CFrame.Angles(-math.pi / 2, 0, 0)).mul(holdExtra);
		return [r15Hand, cf];
	}

	const r6Arm = char.FindFirstChild(isLeft ? "Left Arm" : "Right Arm");
	if (r6Arm !== undefined && r6Arm.IsA("BasePart")) {
		const sz = r6Arm.Size;
		const cf = new CFrame(0, -sz.Y * 0.46, -sz.Z * 0.42).mul(CFrame.Angles(-math.pi / 2, 0, 0)).mul(holdExtra);
		return [r6Arm, cf];
	}

	return [undefined, undefined];
}

function clearFreeHandAttachments(char: Model | undefined): void {
	if (char === undefined) return;
	for (const partName of ["RightHand", "LeftHand", "Right Arm", "Left Arm"] as const) {
		const p = char.FindFirstChild(partName);
		if (p !== undefined) {
			const att = p.FindFirstChild("FreeHandGripAttachment");
			if (att !== undefined) att.Destroy();
		}
	}
}

function clearPlayerCarryAttributes(player: Player | undefined): void {
	if (player === undefined || player.Parent === undefined) return;
	player.SetAttribute(CARRIED_ITEM_NAME_ATTRIBUTE, "");
	player.SetAttribute(CARRIED_ITEM_TYPE_ATTRIBUTE, "");
	player.SetAttribute(CARRIED_ITEM_ID_ATTRIBUTE, "");
}

function snapToDeckCFrame(pos: Vector3, halfHeight: number): [CFrame, Vector3] {
	const params = new RaycastParams();
	params.FilterType = Enum.RaycastFilterType.Exclude;
	const excl: Array<Instance> = [];
	if (activePickupsFolder !== undefined) excl.push(activePickupsFolder);
	for (const plr of players.GetPlayers()) {
		if (plr.Character !== undefined) excl.push(plr.Character);
	}
	params.FilterDescendantsInstances = excl;

	const origin = pos.add(new Vector3(0, 8, 0));
	const res = workspace.Raycast(origin, new Vector3(0, -24, 0), params);
	if (res !== undefined && res.Instance !== undefined && res.Instance.CanCollide) {
		return [new CFrame(res.Position.add(new Vector3(0, halfHeight + 0.14, 0))), res.Position];
	}
	return [new CFrame(pos.add(new Vector3(0, halfHeight + 0.14, 0))), pos];
}

function makePickupPad(groundPos: Vector3, itemId: string): Part {
	const pad = new Instance("Part");
	pad.Name = `${itemId}_Pad`;
	pad.Shape = Enum.PartType.Cylinder;
	pad.Size = new Vector3(0.12, 2.5, 2.5);
	pad.Color = Color3.fromRGB(255, 224, 72);
	pad.Material = Enum.Material.Neon;
	pad.Transparency = 0.45;
	pad.Anchored = true;
	pad.CanCollide = false;
	pad.CanTouch = false;
	pad.CanQuery = false;
	pad.CastShadow = false;
	pad.CFrame = new CFrame(groundPos.add(new Vector3(0, 0.08, 0))).mul(CFrame.Angles(0, 0, math.rad(90)));
	return pad;
}

function attachItemToFreeHand(player: Player, entry: PickupEntry): boolean {
	const char = player.Character;
	if (char === undefined) return false;
	const freeSide = SoupManager.GetFreeHand(player);
	clearFreeHandAttachments(char);

	const [handPart, gripCF] = getFreeHandAndGripCF(char, freeSide, entry.itemType);
	if (handPart === undefined || gripCF === undefined) return false;

	const holdAtt = new Instance("Attachment");
	holdAtt.Name = "FreeHandGripAttachment";
	holdAtt.CFrame = gripCF;
	holdAtt.Parent = handPart;

	const model = entry.model;
	const root = model.PrimaryPart;
	if (root === undefined) return false;

	const oldRC = root.FindFirstChild("FreeHandConstraint");
	if (oldRC !== undefined) oldRC.Destroy();

	root.Anchored = false;
	model.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, false);
	model.SetAttribute(HELD_BY_USER_ID_ATTRIBUTE, player.UserId);
	model.SetAttribute(HELD_HAND_ATTRIBUTE, freeSide);
	model.Parent = char;

	const itemGripInstance = root.FindFirstChild("GripAttachment");
	const itemGrip =
		itemGripInstance !== undefined && itemGripInstance.IsA("Attachment") ? itemGripInstance : undefined;
	root.CFrame = handPart.CFrame.mul(holdAtt.CFrame);

	const rc = new Instance("RigidConstraint");
	rc.Name = "FreeHandConstraint";
	rc.Attachment0 = holdAtt;
	rc.Attachment1 = itemGrip;
	rc.Parent = root;

	if (entry.padPart.Parent !== undefined) {
		entry.padPart.Transparency = 1;
	}

	const spec = PickupManager.Catalog[entry.itemType];
	player.SetAttribute(CARRIED_ITEM_NAME_ATTRIBUTE, spec !== undefined ? spec.DisplayName : entry.itemType);
	player.SetAttribute(CARRIED_ITEM_TYPE_ATTRIBUTE, entry.itemType);
	player.SetAttribute(CARRIED_ITEM_ID_ATTRIBUTE, entry.itemId);
	return true;
}

function SpawnMapPickups(mapModel: Model | undefined): void {
	PickupManager.ClearAll();
	sessionGen += 1;
	if (mapModel === undefined) return;

	const folder = new Instance("Folder");
	folder.Name = "Pickups";
	folder.Parent = mapModel;
	activePickupsFolder = folder;

	// Prefer pickup points stored in the map, so moving or replacing a map
	// cannot strand items at old coordinates.
	let spawnList: Array<KitchenSpawnPoint> = GIANT_KITCHEN_SPAWNS;
	const mapSpawns = mapModel.FindFirstChild("PickupSpawns");
	if (mapSpawns !== undefined) {
		const list: Array<KitchenSpawnPoint> = [];
		for (const p of mapSpawns.GetChildren()) {
			if (p.IsA("BasePart")) {
				const itemTypeAttr = p.GetAttribute(ITEM_TYPE_ATTRIBUTE);
				const itemType = typeIs(itemTypeAttr, "string") ? itemTypeAttr : undefined;
				list.push({ pos: p.Position, itemType, name: p.Name });
			}
		}
		list.sort((a, b) => {
			const nameA = a.name ?? "";
			const nameB = b.name ?? "";
			return nameA < nameB;
		});
		spawnList = list;
	}

	for (let i = 0; i < spawnList.size(); i++) {
		const sp = spawnList[i];
		const itemType = sp.itemType;
		if (itemType === undefined) continue;
		const spec = PickupManager.Catalog[itemType];
		if (spec !== undefined) {
			const itemId = string.format("Pickup_%02d_%s", i + 1, itemType);
			const [itemCF, groundPos] = snapToDeckCFrame(sp.pos, spec.HalfHeight);
			const model = buildItemModel(itemType, itemId);
			const modelRoot = model.PrimaryPart;
			assert(modelRoot !== undefined, "Pickup item model is missing its PrimaryPart");
			modelRoot.Anchored = true;
			model.PivotTo(itemCF);
			model.Parent = folder;

			const pad = makePickupPad(groundPos, itemId);
			pad.Parent = folder;

			worldItemsById.set(itemId, {
				itemId,
				itemType,
				model,
				originCF: itemCF,
				originGround: groundPos,
				padPart: pad,
			});
		}
	}
}

function ClearPlayer(player: Player, dropToOrigin?: boolean): void {
	const entry = carriedByPlayer.get(player);
	carriedByPlayer.delete(player);
	clearPlayerCarryAttributes(player);
	if (player.Character !== undefined) {
		clearFreeHandAttachments(player.Character);
	}
	if (entry !== undefined && entry.model.Parent !== undefined) {
		const root = entry.model.PrimaryPart;
		if (root !== undefined) {
			const rc = root.FindFirstChild("FreeHandConstraint");
			if (rc !== undefined) rc.Destroy();
		}
		const folder = activePickupsFolder;
		if (dropToOrigin && folder !== undefined && folder.Parent !== undefined) {
			if (root !== undefined) root.Anchored = true;
			entry.model.PivotTo(entry.originCF);
			entry.model.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, true);
			entry.model.SetAttribute(HELD_BY_USER_ID_ATTRIBUTE, 0);
			entry.model.Parent = folder;
			if (entry.padPart.Parent !== undefined) {
				entry.padPart.Transparency = 0.45;
			}
		} else {
			entry.model.Destroy();
		}
	}
}

function ClearAll(): void {
	sessionGen += 1;
	const carriedPlayers: Array<Player> = [];
	carriedByPlayer.forEach((_entry, plr) => {
		carriedPlayers.push(plr);
	});
	for (const plr of carriedPlayers) {
		PickupManager.ClearPlayer(plr, false);
	}
	carriedByPlayer.clear();
	worldItemsById.clear();

	for (let i = activeThrown.size() - 1; i >= 0; i--) {
		const p = activeThrown[i];
		if (p.model.Parent !== undefined) p.model.Destroy();
		activeThrown.remove(i);
	}

	if (activePickupsFolder !== undefined && activePickupsFolder.Parent !== undefined) {
		activePickupsFolder.Destroy();
	}
	activePickupsFolder = undefined;

	for (const plr of players.GetPlayers()) {
		clearPlayerCarryAttributes(plr);
		if (plr.Character !== undefined) clearFreeHandAttachments(plr.Character);
	}
}

function IsCarrying(player: Player): boolean {
	return carriedByPlayer.get(player) !== undefined;
}

// Automatically transfer carried item to the new free hand when the player
// switches soup hand!
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function OnSoupHandChanged(player: Player, _newBowlHand: HandSide): void {
	const entry = carriedByPlayer.get(player);
	if (entry === undefined) return;
	if (entry.model.Parent === undefined || player.Character === undefined) {
		PickupManager.ClearPlayer(player, true);
		return;
	}
	attachItemToFreeHand(player, entry);
}

// Hook SoupManager hand-switch callback
SoupManager.OnHandChanged = (player, newBowlHand) => {
	PickupManager.OnSoupHandChanged(player, newBowlHand);
};

function canInteract(player: Player): InteractContext | undefined {
	if (player.Parent === undefined) return undefined;
	if (!isTruthyAttribute(player.GetAttribute(IN_KITCHEN_ATTRIBUTE))) return undefined;
	if (isTruthyAttribute(player.GetAttribute(FROZEN_ATTRIBUTE))) return undefined;
	const st = SoupManager.GetState(player);
	if (st === undefined || st.eliminated || st.qualified) return undefined;
	const char = player.Character;
	const hrpInstance = char?.FindFirstChild("HumanoidRootPart");
	const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
	const hum = char?.FindFirstChildOfClass("Humanoid");
	if (char === undefined || hrp === undefined || hum === undefined || hum.Health <= 0) return undefined;
	return { char, hrp, hum };
}

function handlePickup(player: Player, itemId: unknown): void {
	if (!typeIs(itemId, "string")) return;
	const context = canInteract(player);
	if (context === undefined) return;
	const { char, hrp } = context;
	if (carriedByPlayer.get(player) !== undefined) return; // Only 1 object in free hand!

	const entry = worldItemsById.get(itemId);
	if (entry === undefined || entry.model.Parent === undefined) return;
	if (entry.model.GetAttribute(PICKUP_AVAILABLE_ATTRIBUTE) !== true) return;

	const root = entry.model.PrimaryPart;
	if (root === undefined) return;

	// Server distance validation
	const dist = root.Position.sub(hrp.Position).Magnitude;
	if (dist > PickupManager.MAX_PICKUP_DIST) return;

	// Server line-of-sight wall check (cannot pick up through solid walls!)
	const rayOrigin = hrp.Position.add(new Vector3(0, 1.2, 0));
	const rayTarget = root.Position.add(new Vector3(0, 0.35, 0));
	const rayDir = rayTarget.sub(rayOrigin);
	if (rayDir.Magnitude > 0.25) {
		const params = new RaycastParams();
		params.FilterType = Enum.RaycastFilterType.Exclude;
		params.RespectCanCollide = true;
		const excl: Array<Instance> = [char];
		if (activePickupsFolder !== undefined) excl.push(activePickupsFolder);
		params.FilterDescendantsInstances = excl;
		const res = workspace.Raycast(rayOrigin, rayDir, params);
		if (res !== undefined && res.Instance !== undefined) {
			return; // Blocked by solid wall/geometry!
		}
	}

	if (attachItemToFreeHand(player, entry)) {
		carriedByPlayer.set(player, entry);
		PickupManager.TriggerFreeHandAnim(player, "Pickup");
	}
}

function handleDrop(player: Player): void {
	const entry = carriedByPlayer.get(player);
	if (entry === undefined) return;
	const char = player.Character;
	const hrpInstance = char?.FindFirstChild("HumanoidRootPart");
	const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;

	carriedByPlayer.delete(player);
	clearPlayerCarryAttributes(player);
	if (char !== undefined) clearFreeHandAttachments(char);

	const folder = activePickupsFolder;
	if (entry.model.Parent === undefined || folder === undefined || folder.Parent === undefined) {
		return;
	}

	const root = entry.model.PrimaryPart;
	if (root !== undefined) {
		const rc = root.FindFirstChild("FreeHandConstraint");
		if (rc !== undefined) rc.Destroy();
		root.Anchored = true;
	}

	const spec = getPickupSpec(entry.itemType);
	let targetCF = entry.originCF;
	let padGround: Vector3 | undefined = entry.originGround;

	if (hrp !== undefined && char !== undefined) {
		const dropOrigin = hrp.Position.add(hrp.CFrame.LookVector.mul(3.0)).add(new Vector3(0, 2.5, 0));
		const params = new RaycastParams();
		params.FilterType = Enum.RaycastFilterType.Exclude;
		const excl: Array<Instance> = [char, folder];
		for (const other of players.GetPlayers()) {
			if (other.Character !== undefined) excl.push(other.Character);
		}
		params.FilterDescendantsInstances = excl;
		const res = workspace.Raycast(dropOrigin, new Vector3(0, -18, 0), params);
		if (res !== undefined && res.Instance !== undefined && res.Instance.CanCollide) {
			targetCF = new CFrame(res.Position.add(new Vector3(0, spec.HalfHeight + 0.14, 0)));
			padGround = res.Position;
		}
	}

	entry.model.Parent = folder;
	entry.model.PivotTo(targetCF);
	entry.model.SetAttribute(HELD_BY_USER_ID_ATTRIBUTE, 0);
	entry.model.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, false);

	if (entry.padPart.Parent !== undefined && padGround !== undefined) {
		entry.padPart.CFrame = new CFrame(padGround.add(new Vector3(0, 0.08, 0))).mul(
			CFrame.Angles(0, 0, math.rad(90)),
		);
		entry.padPart.Transparency = 0.45;
	}

	PickupManager.TriggerFreeHandAnim(player, "Drop");

	const gen = sessionGen;
	task.delay(0.3, () => {
		if (gen === sessionGen && entry.model.Parent === activePickupsFolder) {
			entry.model.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, true);
		}
	});
}

function handleThrow(player: Player, aimPayload: unknown): void {
	const entry = carriedByPlayer.get(player);
	if (entry === undefined) return;
	if (!CombatManager.CombatEnabled) return;
	const context = canInteract(player);
	if (context === undefined) return;
	const { char, hrp } = context;

	let aimDir = hrp.CFrame.LookVector;
	if (isValidVector3(aimPayload)) {
		const u = aimPayload.Unit;
		aimDir = new Vector3(u.X, math.clamp(u.Y, -0.35, 0.55), u.Z).Unit;
	}

	const itemType = entry.itemType;
	const spec = getPickupSpec(itemType);
	const originCF = entry.originCF;
	const originGround = entry.originGround;
	const itemId = entry.itemId;

	// Remove from free hand
	carriedByPlayer.delete(player);
	clearPlayerCarryAttributes(player);
	clearFreeHandAttachments(char);
	if (entry.model.Parent !== undefined) {
		entry.model.Destroy();
	}

	PickupManager.TriggerFreeHandAnim(player, "Throw");

	// Spawn physical spinning 3D projectile of the thrown kitchen item!
	const freeSide = SoupManager.GetFreeHand(player);
	const sideOffset = freeSide === "Left" ? hrp.CFrame.RightVector.mul(-1.1) : hrp.CFrame.RightVector.mul(1.1);
	const launchPos = hrp.Position.add(new Vector3(0, 1.35, 0))
		.add(sideOffset)
		.add(aimDir.mul(1.8));

	const projModel = buildItemModel(itemType, `Thrown_${itemType}`);
	projModel.SetAttribute(IS_PICKABLE_ATTRIBUTE, false);
	projModel.SetAttribute(PICKUP_AVAILABLE_ATTRIBUTE, false);
	const projRoot = projModel.PrimaryPart;
	assert(projRoot !== undefined, "Thrown item model is missing its PrimaryPart");
	projRoot.Anchored = true;
	projModel.PivotTo(new CFrame(launchPos));
	projModel.Parent = workspace;

	activeThrown.push({
		model: projModel,
		shooter: player,
		spec,
		pos: launchPos,
		vel: aimDir.mul(PickupManager.THROW_SPEED).add(new Vector3(0, 13, 0)),
		spin: 0,
		age: 0,
	});

	CombatAction.FireAllClients("ThrowLaunch", player, launchPos);

	// Respawn pickup cleanly on its map pad after RESPAWN_TIME
	const gen = sessionGen;
	task.delay(PickupManager.RESPAWN_TIME, () => {
		if (gen !== sessionGen) return;
		const folder = activePickupsFolder;
		if (folder === undefined || folder.Parent === undefined) return;
		const respawned = buildItemModel(itemType, itemId);
		const respawnedRoot = respawned.PrimaryPart;
		assert(respawnedRoot !== undefined, "Respawned pickup model is missing its PrimaryPart");
		respawnedRoot.Anchored = true;
		respawned.PivotTo(originCF);
		respawned.Parent = folder;
		entry.model = respawned;
		if (entry.padPart.Parent !== undefined && originGround !== undefined) {
			entry.padPart.CFrame = new CFrame(originGround.add(new Vector3(0, 0.08, 0))).mul(
				CFrame.Angles(0, 0, math.rad(90)),
			);
			entry.padPart.Transparency = 0.45;
		}
	});
}

// Step active thrown kitchen objects
runService.Heartbeat.Connect((dt) => {
	if (activeThrown.size() === 0) return;
	for (let i = activeThrown.size() - 1; i >= 0; i--) {
		const p = activeThrown[i];
		p.age += dt;
		if (p.age > 3.5 || !(p.model.Parent !== undefined && p.model.PrimaryPart !== undefined)) {
			if (p.model.Parent !== undefined) p.model.Destroy();
			activeThrown.remove(i);
		} else {
			p.vel = p.vel.add(new Vector3(0, -56 * dt, 0));
			p.spin += dt * 11;
			const nextPos = p.pos.add(p.vel.mul(dt));
			let hitPoint: Vector3 | undefined;

			for (const other of players.GetPlayers()) {
				const otherChar = other.Character;
				if (other !== p.shooter && otherChar !== undefined) {
					const ost = SoupManager.GetState(other);
					if (ost !== undefined && !ost.eliminated && !ost.qualified) {
						const ohrpInstance = otherChar.FindFirstChild("HumanoidRootPart");
						if (
							ohrpInstance !== undefined &&
							ohrpInstance.IsA("BasePart") &&
							ohrpInstance.Position.sub(nextPos).Magnitude <= 3.6
						) {
							hitPoint = ohrpInstance.Position;
							break;
						}
					}
				}
			}

			if (hitPoint === undefined) {
				const params = new RaycastParams();
				params.FilterType = Enum.RaycastFilterType.Exclude;
				const excl: Array<Instance> = [p.model];
				if (p.shooter.Character !== undefined) excl.push(p.shooter.Character);
				if (activePickupsFolder !== undefined) excl.push(activePickupsFolder);
				params.FilterDescendantsInstances = excl;
				const res = workspace.Raycast(p.pos, nextPos.sub(p.pos), params);
				if (res !== undefined && res.Instance !== undefined && res.Instance.CanCollide) {
					hitPoint = res.Position;
				}
			}

			if (hitPoint !== undefined) {
				if (CombatManager.CombatEnabled) {
					for (const other of players.GetPlayers()) {
						const otherChar = other.Character;
						if (other !== p.shooter && otherChar !== undefined) {
							const ohrpInstance = otherChar.FindFirstChild("HumanoidRootPart");
							if (ohrpInstance === undefined || !ohrpInstance.IsA("BasePart")) continue;
							const ohrp = ohrpInstance;
							if (ohrp.Position.sub(hitPoint).Magnitude <= p.spec.Radius) {
								const reason = `Hit by ${p.shooter.DisplayName}'s ${p.spec.DisplayName}`;
								SoupManager.SpillSoup(other, p.spec.Spill, reason);
								const pushDir = ohrp.Position.sub(hitPoint).add(p.vel.mul(0.12));
								let horiz = new Vector3(pushDir.X, 0, pushDir.Z);
								if (horiz.Magnitude < 0.01) horiz = new Vector3(0, 0, 1);
								const unit = horiz.Unit;
								PhysicsCharacterManager.ApplyImpact(
									other,
									unit.mul(p.spec.Knockback).add(new Vector3(0, 19, 0)),
									new Vector3(-unit.Z, 0.6, unit.X).mul(6.8),
									1.0,
									reason,
								);
								if (CombatManager.OnCombatHit !== undefined) {
									CombatManager.OnCombatHit(p.shooter, other, "Throw");
								}
							}
						}
					}
				}
				CombatAction.FireAllClients("ItemSplash", hitPoint, p.spec.SplashColor, p.spec.Radius + 1.2);
				p.model.Destroy();
				activeThrown.remove(i);
			} else {
				p.pos = nextPos;
				p.model.PivotTo(new CFrame(nextPos).mul(CFrame.Angles(p.spin, p.spin * 0.65, 0)));
			}
		}
	}
});

PickupAction.OnServerEvent.Connect((player, ...args) => {
	const action = args[0];
	const payload = args[1];
	if (!typeIs(action, "string")) return;
	const now = os.clock();
	const lastAction = lastActionTime.get(player);
	if (lastAction !== undefined && now - lastAction < 0.15) return;
	lastActionTime.set(player, now);

	if (action === "Pickup") {
		handlePickup(player, payload);
	} else if (action === "Drop") {
		handleDrop(player);
	} else if (action === "Throw") {
		handleThrow(player, payload);
	}
});

players.PlayerAdded.Connect((player) => {
	clearPlayerCarryAttributes(player);
	player.SetAttribute(FREE_HAND_ACTION_TYPE_ATTRIBUTE, "");
	player.SetAttribute(FREE_HAND_ACTION_SEQ_ATTRIBUTE, 0);
	player.CharacterAdded.Connect((char) => {
		const hum = char.WaitForChild("Humanoid", 5);
		if (hum !== undefined && hum.IsA("Humanoid")) {
			hum.Died.Connect(() => {
				PickupManager.ClearPlayer(player, true);
			});
		}
	});
});

players.PlayerRemoving.Connect((player) => {
	PickupManager.ClearPlayer(player, true);
	lastActionTime.delete(player);
});

export const PickupManager: PickupManagerApi = {
	MAX_PICKUP_DIST: 12.5,
	THROW_SPEED: 78,
	RESPAWN_TIME: 12.0,
	Catalog: PICKUP_CATALOG,
	TriggerFreeHandAnim,
	SpawnMapPickups,
	ClearPlayer,
	ClearAll,
	IsCarrying,
	OnSoupHandChanged,
};
