// Shared bowl/liquid geometry and VFX builder ported from the Studio-only
// `ReplicatedStorage.DontSpillIt.SoupBuilder` ModuleScript. SoupManager uses it
// server-side to build the bowl/liquid instances, SoupVisualController drives
// its per-frame updates on every client, and UIThemeBuilder reuses it for the
// live 3D bowl preview. Keeping one builder is what keeps the server-created
// bowl and every client's liquid presentation using the same dimensions.
//
// The source geometry is intentionally left intact rather than redesigned:
// the hollow bowl is built from overlapping non-colliding staves, the liquid
// volume is bottom-aligned to INNER_BOTTOM_Y, and every CFrame operation keeps
// the same multiplication order so the slosh/tilt result is unchanged.

import { SOUP_STYLE_ID_ATTRIBUTE } from "shared/constants";
import { getBowlSkinSpec, getSoupStyleSpec } from "shared/dontSpillIt/cosmeticsCatalog";
import { sampleSoupVisualColors, SoupCosmeticTint } from "shared/dontSpillIt/soupVisualPalette";

function resolveCosmeticTint(styleId: string | undefined): SoupCosmeticTint | undefined {
	if (styleId === undefined || styleId === "" || styleId === "TomatoClassic") {
		return undefined;
	}
	return getSoupStyleSpec(styleId);
}

// Exact geometric constants (in studs, relative to BowlRoot where Y=Up, y=0 is
// outer foot).
export const INNER_BOTTOM_Y = 0.16;
export const INNER_TOP_Y = 0.96;
export const WALL_DEPTH = 0.8; // INNER_TOP_Y - INNER_BOTTOM_Y
export const R_BOTTOM = 0.64;
export const R_TOP = 0.98;
export const MAX_FILL_H = 0.72; // At 100%, surfaceY = 0.88 (0.08 below 0.96 rim)

export function getInnerRadiusAtY(y: number): number {
	const t = math.clamp((y - INNER_BOTTOM_Y) / WALL_DEPTH, 0, 1);
	return R_BOTTOM + (R_TOP - R_BOTTOM) * t;
}

function makeNonCollidingPart(
	name: string,
	size: Vector3,
	color: Color3,
	material?: Enum.Material,
	shape?: Enum.PartType,
): Part {
	const p = new Instance("Part");
	p.Name = name;
	p.Size = size;
	p.Color = color;
	p.Material = material ?? Enum.Material.SmoothPlastic;
	if (shape !== undefined) {
		p.Shape = shape;
	}
	p.Anchored = false;
	p.CanCollide = false;
	p.CanTouch = false;
	p.CanQuery = false;
	p.Massless = true;
	p.TopSurface = Enum.SurfaceType.Smooth;
	p.BottomSurface = Enum.SurfaceType.Smooth;
	return p;
}

function weld(part0: BasePart, part1: BasePart): WeldConstraint {
	const w = new Instance("WeldConstraint");
	w.Part0 = part0;
	w.Part1 = part1;
	w.Parent = part1;
	return w;
}

function findBasePart(parent: Instance, name: string): BasePart | undefined {
	const child = parent.FindFirstChild(name);
	if (child !== undefined && child.IsA("BasePart")) {
		return child;
	}
	return undefined;
}

function findParticleEmitter(parent: Instance, name: string): ParticleEmitter | undefined {
	const child = parent.FindFirstChild(name);
	if (child !== undefined && child.IsA("ParticleEmitter")) {
		return child;
	}
	return undefined;
}

function findFolder(parent: Instance, name: string): Folder | undefined {
	const child = parent.FindFirstChild(name);
	if (child !== undefined && child.IsA("Folder")) {
		return child;
	}
	return undefined;
}

// Build a TRUE HOLLOW Flared Ceramic Soup Bowl (16 smooth overlapping staves,
// separate from liquid!).
export function createHollowBowlModel(skinId: string): Model {
	const skin = getBowlSkinSpec(skinId);
	const bowl = new Instance("Model");
	bowl.Name = "SoupBowl";

	// Root anchor part (Y = Up!).
	const root = makeNonCollidingPart("BowlRoot", new Vector3(0.2, 0.2, 0.2), Color3.fromRGB(255, 255, 255));
	root.Transparency = 1;
	root.CastShadow = false;
	root.Parent = bowl;

	const holdAtt = new Instance("Attachment");
	holdAtt.Name = "BowlGripAttachment";
	holdAtt.CFrame = new CFrame(0, 0, 0);
	holdAtt.Parent = root;

	// Ceramic foot ring (y: 0.00 -> 0.08).
	const foot = makeNonCollidingPart(
		"BowlFoot",
		new Vector3(0.08, 1.18, 1.18),
		Color3.fromRGB(220, 212, 200),
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	foot.CFrame = root.CFrame.mul(new CFrame(0, 0.04, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
	foot.Parent = bowl;
	weld(root, foot);

	// Inner ceramic bottom (y: 0.08 -> 0.16, warm cream ceramic so empty hollow
	// bowl looks real!).
	const floor = makeNonCollidingPart(
		"BowlFloor",
		new Vector3(0.08, 1.38, 1.38),
		skin.FloorColor,
		skin.Material,
		Enum.PartType.Cylinder,
	);
	floor.CFrame = root.CFrame.mul(new CFrame(0, 0.12, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
	floor.Parent = bowl;
	weld(root, floor);

	// 16 Flared Ceramic Wall Staves (flares smoothly OUTWARD going UP like a
	// real bowl!).
	const segs = 16;
	const wallThick = 0.11;
	const dr = R_TOP - R_BOTTOM;
	const dy = WALL_DEPTH;
	const slantLen = math.sqrt(dr * dr + dy * dy) + 0.04;
	const tiltAngle = math.atan2(dr, dy);
	const midR = (R_BOTTOM + R_TOP) * 0.5 + wallThick * 0.5;
	const midY = INNER_BOTTOM_Y + dy * 0.5;
	const staveWidth = (2 * math.pi * (R_TOP + wallThick)) / segs + 0.05;

	for (let i = 1; i <= segs; i++) {
		const theta = (i - 1) * ((2 * math.pi) / segs);
		const dirXZ = new Vector3(math.cos(theta), 0, math.sin(theta));
		const pos = dirXZ.mul(midR).add(new Vector3(0, midY, 0));
		// CFrame.lookAt points local -Z along dirXZ (outward); -tiltAngle tilts
		// local +Y outward!
		const cf = CFrame.lookAt(pos, pos.add(dirXZ)).mul(CFrame.Angles(-tiltAngle, 0, 0));

		const wall = makeNonCollidingPart(
			string.format("BowlWall_%02d", i),
			new Vector3(staveWidth, slantLen, wallThick),
			skin.WallColor,
			skin.Material,
		);
		wall.Reflectance = 0.04;
		wall.CFrame = root.CFrame.mul(cf);
		wall.Parent = bowl;
		weld(root, wall);

		// Glazed rim lip flush with the flared top edge (y = INNER_TOP_Y).
		const rimPos = dirXZ.mul(R_TOP + wallThick * 0.5).add(new Vector3(0, INNER_TOP_Y, 0));
		const rimCF = CFrame.lookAt(rimPos, rimPos.add(dirXZ));
		const rim = makeNonCollidingPart(
			string.format("BowlRim_%02d", i),
			new Vector3(staveWidth * 1.03, 0.1, wallThick * 1.25),
			skin.RimColor,
			skin.Material,
		);
		rim.Reflectance = 0.06;
		rim.CFrame = root.CFrame.mul(rimCF);
		rim.Parent = bowl;
		weld(root, rim);

		// Warm terracotta-orange ceramic stripe hugging the outside upper rim.
		const bandY = INNER_TOP_Y - 0.15;
		const bandR = getInnerRadiusAtY(bandY) + wallThick + 0.012;
		const bandPos = dirXZ.mul(bandR).add(new Vector3(0, bandY, 0));
		const bandCF = CFrame.lookAt(bandPos, bandPos.add(dirXZ)).mul(CFrame.Angles(-tiltAngle, 0, 0));
		const band = makeNonCollidingPart(
			string.format("BowlBand_%02d", i),
			new Vector3(staveWidth * 0.99, 0.11, 0.025),
			skin.BandColor,
			Enum.Material.SmoothPlastic,
		);
		band.CFrame = root.CFrame.mul(bandCF);
		band.Parent = bowl;
		weld(root, band);
	}

	bowl.PrimaryPart = root;
	return bowl;
}

// Build the SEPARATE 3D Liquid Visual Model with dynamic Cyan-Blue ->
// Turquoise/Gold -> Deep Amber/Orange color progression and synchronized spill
// droplets/splash emitters.
export function createLiquidVisualModel(bowlRoot: BasePart, styleId: string): Model {
	const resolvedStyleId = styleId === "" ? "TomatoClassic" : styleId;
	const colors = sampleSoupVisualColors(100, resolveCosmeticTint(resolvedStyleId));
	const liqModel = new Instance("Model");
	liqModel.Name = "SoupLiquidVisual";
	liqModel.SetAttribute(SOUP_STYLE_ID_ATTRIBUTE, resolvedStyleId);

	const ref = new Instance("ObjectValue");
	ref.Name = "BowlRef";
	ref.Value = bowlRoot;
	ref.Parent = liqModel;

	// 1. Lower rich broth core (bottom strictly pinned at INNER_BOTTOM_Y!).
	const core = makeNonCollidingPart(
		"LiquidCore",
		new Vector3(0.68, 1.26, 1.26),
		colors.core,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	core.Transparency = 0;
	core.CastShadow = false;
	core.Anchored = true;
	core.Parent = liqModel;

	// 2. Upper flush tapered fill disc (matches exact inner bowl radius at
	// current soup height, zero gap!).
	const upper = makeNonCollidingPart(
		"LiquidUpper",
		new Vector3(0.12, 1.8, 1.8),
		colors.upper,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	upper.Transparency = 0;
	upper.CastShadow = false;
	upper.Anchored = true;
	upper.Parent = liqModel;

	// 3. Glossy dynamic liquid surface.
	const surf = makeNonCollidingPart(
		"LiquidSurface",
		new Vector3(0.05, 1.84, 1.84),
		colors.surface,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	surf.Reflectance = 0.04;
	surf.Transparency = 0.02;
	surf.CastShadow = false;
	surf.Anchored = true;
	surf.Parent = liqModel;

	// 4. Multi-layer dynamic surface ripples & meniscus crest (visibly deforms
	// and sloshes inside the bowl!).
	const sheen = makeNonCollidingPart(
		"LiquidSheen",
		new Vector3(0.022, 1.46, 1.46),
		colors.sheen,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	sheen.Reflectance = 0.04;
	sheen.Transparency = 0.5;
	sheen.CastShadow = false;
	sheen.Anchored = true;
	sheen.Parent = liqModel;

	const waveA = makeNonCollidingPart(
		"LiquidWaveA",
		new Vector3(0.028, 1.12, 1.12),
		colors.sheen,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	waveA.Reflectance = 0.04;
	waveA.Transparency = 0.54;
	waveA.CastShadow = false;
	waveA.Anchored = true;
	waveA.Parent = liqModel;

	const waveB = makeNonCollidingPart(
		"LiquidWaveB",
		new Vector3(0.024, 0.72, 0.72),
		colors.waveB,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	waveB.Reflectance = 0.05;
	waveB.Transparency = 0.58;
	waveB.CastShadow = false;
	waveB.Anchored = true;
	waveB.Parent = liqModel;

	const meniscus = makeNonCollidingPart(
		"LiquidMeniscus",
		new Vector3(0.055, 1.56, 1.56),
		colors.meniscus,
		Enum.Material.SmoothPlastic,
		Enum.PartType.Cylinder,
	);
	meniscus.Reflectance = 0.02;
	meniscus.Transparency = 0.22;
	meniscus.CastShadow = false;
	meniscus.Anchored = true;
	meniscus.Parent = liqModel;

	// 5. Floating visible soup ingredients (scallions/herbs, diced carrots,
	// tomato bits, cream swirls!).
	const ingredientsFolder = new Instance("Folder");
	ingredientsFolder.Name = "Ingredients";
	ingredientsFolder.Parent = liqModel;

	interface IngredientSpec {
		readonly name: string;
		readonly size: Vector3;
		readonly color: Color3;
		readonly angle: number;
		readonly radFrac: number;
		readonly shape: Enum.PartType;
	}
	const ingSpecs: readonly IngredientSpec[] = [
		{
			name: "Herb_1",
			size: new Vector3(0.16, 0.045, 0.11),
			color: Color3.fromRGB(48, 178, 44),
			angle: 0.4,
			radFrac: 0.36,
			shape: Enum.PartType.Block,
		},
		{
			name: "Herb_2",
			size: new Vector3(0.14, 0.045, 0.13),
			color: Color3.fromRGB(66, 198, 56),
			angle: 2.6,
			radFrac: 0.52,
			shape: Enum.PartType.Block,
		},
		{
			name: "Herb_3",
			size: new Vector3(0.12, 0.045, 0.1),
			color: Color3.fromRGB(42, 162, 38),
			angle: 4.9,
			radFrac: 0.25,
			shape: Enum.PartType.Block,
		},
		{
			name: "Carrot_1",
			size: new Vector3(0.15, 0.06, 0.15),
			color: Color3.fromRGB(255, 178, 32),
			angle: 1.4,
			radFrac: 0.44,
			shape: Enum.PartType.Block,
		},
		{
			name: "Carrot_2",
			size: new Vector3(0.13, 0.06, 0.13),
			color: Color3.fromRGB(255, 152, 20),
			angle: 4.1,
			radFrac: 0.34,
			shape: Enum.PartType.Block,
		},
		{
			name: "Tomato_1",
			size: new Vector3(0.17, 0.075, 0.17),
			color: Color3.fromRGB(214, 42, 18),
			angle: 5.5,
			radFrac: 0.48,
			shape: Enum.PartType.Ball,
		},
		{
			name: "Tomato_2",
			size: new Vector3(0.14, 0.065, 0.14),
			color: Color3.fromRGB(224, 52, 22),
			angle: 2.0,
			radFrac: 0.26,
			shape: Enum.PartType.Ball,
		},
		{
			name: "Cream_1",
			size: new Vector3(0.03, 0.28, 0.28),
			color: Color3.fromRGB(255, 244, 212),
			angle: 3.3,
			radFrac: 0.22,
			shape: Enum.PartType.Cylinder,
		},
		{
			name: "Cream_2",
			size: new Vector3(0.026, 0.19, 0.19),
			color: Color3.fromRGB(255, 242, 204),
			angle: 0.9,
			radFrac: 0.5,
			shape: Enum.PartType.Cylinder,
		},
	];
	for (const spec of ingSpecs) {
		const p = makeNonCollidingPart(spec.name, spec.size, spec.color, Enum.Material.SmoothPlastic, spec.shape);
		p.CastShadow = false;
		p.Anchored = true;
		p.SetAttribute("BaseAngle", spec.angle);
		p.SetAttribute("RadFrac", spec.radFrac);
		p.Parent = ingredientsFolder;
	}

	// 6. Gentle hot-soup steam wisps (disabled automatically at 0%).
	const steam = new Instance("ParticleEmitter");
	steam.Name = "SteamWisps";
	steam.Enabled = true;
	steam.Rate = 2.4;
	steam.Color = new ColorSequence(Color3.fromRGB(255, 248, 236));
	steam.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.92),
		new NumberSequenceKeypoint(0.35, 0.72),
		new NumberSequenceKeypoint(1, 1.0),
	]);
	steam.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.2), new NumberSequenceKeypoint(1, 0.62)]);
	steam.Lifetime = new NumberRange(0.8, 1.4);
	steam.Speed = new NumberRange(0.8, 1.5);
	steam.SpreadAngle = new Vector2(18, 18);
	steam.EmissionDirection = Enum.NormalId.Right;
	steam.Parent = surf;

	// 7. Soup Spill Droplets (emitted strictly on actual soup loss, scaled to
	// spill amount!).
	const drops = new Instance("ParticleEmitter");
	drops.Name = "SpillDroplets";
	drops.Enabled = false;
	drops.Color = new ColorSequence([
		new ColorSequenceKeypoint(0, colors.dropletStart),
		new ColorSequenceKeypoint(1, colors.dropletEnd),
	]);
	drops.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.04),
		new NumberSequenceKeypoint(0.75, 0.25),
		new NumberSequenceKeypoint(1, 1.0),
	]);
	drops.Size = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.24),
		new NumberSequenceKeypoint(0.6, 0.16),
		new NumberSequenceKeypoint(1, 0.05),
	]);
	drops.Lifetime = new NumberRange(0.32, 0.68);
	drops.Speed = new NumberRange(5.5, 11.5);
	drops.SpreadAngle = new Vector2(72, 72);
	drops.Acceleration = new Vector3(0, -42, 0);
	drops.EmissionDirection = Enum.NormalId.Right;
	drops.Parent = surf;

	// 8. Short-lived splash burst for spill events.
	const splash = new Instance("ParticleEmitter");
	splash.Name = "SpillSplash";
	splash.Enabled = false;
	splash.Color = new ColorSequence(colors.dropletStart, colors.dropletEnd);
	splash.Transparency = new NumberSequence([new NumberSequenceKeypoint(0, 0.18), new NumberSequenceKeypoint(1, 1.0)]);
	splash.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.36), new NumberSequenceKeypoint(1, 0.09)]);
	splash.Lifetime = new NumberRange(0.2, 0.38);
	splash.Speed = new NumberRange(3.5, 8.5);
	splash.SpreadAngle = new Vector2(82, 82);
	splash.Acceleration = new Vector3(0, -26, 0);
	splash.EmissionDirection = Enum.NormalId.Right;
	splash.Parent = surf;

	// 9. Crisp rim spray mist on spill events.
	const rimMist = new Instance("ParticleEmitter");
	rimMist.Name = "SpillRimMist";
	rimMist.Enabled = false;
	rimMist.Color = new ColorSequence(colors.sheen, colors.surface);
	rimMist.Transparency = new NumberSequence([
		new NumberSequenceKeypoint(0, 0.42),
		new NumberSequenceKeypoint(1, 1.0),
	]);
	rimMist.Size = new NumberSequence([new NumberSequenceKeypoint(0, 0.28), new NumberSequenceKeypoint(1, 0.56)]);
	rimMist.Lifetime = new NumberRange(0.18, 0.32);
	rimMist.Speed = new NumberRange(2.0, 5.0);
	rimMist.SpreadAngle = new Vector2(88, 88);
	rimMist.Acceleration = new Vector3(0, -10, 0);
	rimMist.EmissionDirection = Enum.NormalId.Right;
	rimMist.Parent = surf;

	liqModel.PrimaryPart = surf;
	return liqModel;
}

export function updateLiquidVisual(
	liqModel: Model,
	bowlRootCF: CFrame,
	soupPct?: number,
	sloshPitch?: number,
	sloshRoll?: number,
	sloshBob?: number,
	swirlTime?: number,
	sloshOffX?: number,
	sloshOffZ?: number,
	sloshEnergy?: number,
): void {
	const core = findBasePart(liqModel, "LiquidCore");
	const upper = findBasePart(liqModel, "LiquidUpper");
	const surf = findBasePart(liqModel, "LiquidSurface");
	const sheen = findBasePart(liqModel, "LiquidSheen");
	const waveA = findBasePart(liqModel, "LiquidWaveA");
	const waveB = findBasePart(liqModel, "LiquidWaveB");
	const meniscus = findBasePart(liqModel, "LiquidMeniscus");
	const ings = findFolder(liqModel, "Ingredients");
	if (core === undefined || upper === undefined || surf === undefined) {
		return;
	}

	const steam = findParticleEmitter(surf, "SteamWisps");
	const drops = findParticleEmitter(surf, "SpillDroplets");
	const splash = findParticleEmitter(surf, "SpillSplash");
	const rimMist = findParticleEmitter(surf, "SpillRimMist");
	const currentPct = math.clamp(soupPct ?? 0, 0, 100);
	const ratio = currentPct / 100;

	const styleAttr = liqModel.GetAttribute(SOUP_STYLE_ID_ATTRIBUTE);
	const colors = sampleSoupVisualColors(
		currentPct,
		resolveCosmeticTint(typeIs(styleAttr, "string") ? styleAttr : undefined),
	);
	core.Color = colors.core;
	upper.Color = colors.upper;
	surf.Color = colors.surface;
	if (sheen !== undefined) sheen.Color = colors.sheen;
	if (waveA !== undefined) waveA.Color = colors.sheen;
	if (waveB !== undefined) waveB.Color = colors.waveB;
	if (meniscus !== undefined) meniscus.Color = colors.meniscus;
	if (drops !== undefined) drops.Color = new ColorSequence(colors.dropletStart, colors.dropletEnd);
	if (splash !== undefined) splash.Color = new ColorSequence(colors.dropletStart, colors.dropletEnd);
	if (rimMist !== undefined) rimMist.Color = new ColorSequence(colors.sheen, colors.surface);

	if (ratio <= 0.005) {
		core.Transparency = 1;
		upper.Transparency = 1;
		surf.Transparency = 1;
		if (sheen !== undefined) sheen.Transparency = 1;
		if (waveA !== undefined) waveA.Transparency = 1;
		if (waveB !== undefined) waveB.Transparency = 1;
		if (meniscus !== undefined) meniscus.Transparency = 1;
		if (steam !== undefined) steam.Enabled = false;
		if (ings !== undefined) {
			for (const p of ings.GetChildren()) {
				if (p.IsA("BasePart")) {
					p.Transparency = 1;
				}
			}
		}
		surf.CFrame = bowlRootCF.mul(new CFrame(0, INNER_BOTTOM_Y, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));
		return;
	}

	const t = swirlTime ?? 0;
	const energy = math.clamp(sloshEnergy ?? 0.15, 0, 1.5);

	core.Transparency = 0;
	upper.Transparency = 0;
	surf.Transparency = 0.03;
	if (sheen !== undefined) sheen.Transparency = math.clamp(0.62 - energy * 0.14, 0.38, 0.64);
	if (waveA !== undefined) waveA.Transparency = math.clamp(0.7 - energy * 0.22, 0.36, 0.72);
	if (waveB !== undefined) waveB.Transparency = math.clamp(0.74 - energy * 0.2, 0.4, 0.76);
	if (meniscus !== undefined) meniscus.Transparency = math.clamp(0.46 - energy * 0.24, 0.14, 0.5);
	if (steam !== undefined) {
		steam.Enabled = ratio > 0.06;
		steam.Rate = 1.1 + 2.2 * ratio;
	}

	// Bottom-aligned liquid volume (bottom ALWAYS strictly pinned at
	// INNER_BOTTOM_Y = 0.16!).
	const baseH = 0.032 + (MAX_FILL_H - 0.032) * ratio;
	const bob = math.clamp(sloshBob ?? 0, -0.045, 0.045) * math.min(1, ratio * 2.5);
	const fillH = math.clamp(baseH + bob, 0.025, MAX_FILL_H + 0.035);
	const surfaceY = INNER_BOTTOM_Y + fillH;

	const maxTilt = ratio > 0.85 ? 0.2 : ratio < 0.15 ? 0.12 : 0.28;
	const pitch = math.clamp(sloshPitch ?? 0, -maxTilt, maxTilt);
	const roll = math.clamp(sloshRoll ?? 0, -maxTilt, maxTilt);
	const tiltMag = math.sqrt(pitch * pitch + roll * roll);

	// 1. Lower core cylinder (strictly pinned to INNER_BOTTOM_Y, never lifts!).
	const coreH = math.max(0.02, fillH - 0.035);
	const coreDiam = (R_BOTTOM - 0.015) * 2;
	core.Size = new Vector3(coreH, coreDiam, coreDiam);
	core.CFrame = bowlRootCF.mul(new CFrame(0, INNER_BOTTOM_Y + coreH * 0.5, 0)).mul(CFrame.Angles(0, 0, math.rad(90)));

	// 2. Upper flush fill disc matching exact flared inner wall at current soup
	// level (ZERO gaps, ZERO clipping!).
	const upperH = math.min(0.12, fillH * 0.85);
	const upperBottomY = math.max(INNER_BOTTOM_Y, surfaceY - upperH - 0.01);
	const innerRAtUpper = getInnerRadiusAtY(upperBottomY);
	const upperR = innerRAtUpper - 0.01 - tiltMag * 0.16;
	const upperDiam = math.max(0.4, upperR * 2);
	upper.Size = new Vector3(upperH, upperDiam, upperDiam);
	upper.CFrame = bowlRootCF
		.mul(new CFrame(0, surfaceY - upperH * 0.5 - 0.01, 0))
		.mul(CFrame.Angles(pitch * 0.48, 0, roll * 0.48))
		.mul(CFrame.Angles(0, 0, math.rad(90)));

	// 3. Glossy golden-orange tilting & sloshing liquid surface (clamped
	// strictly inside inner rim!).
	const innerRAtSurf = getInnerRadiusAtY(surfaceY - 0.015);
	const surfR = math.max(0.22, innerRAtSurf - 0.016 - tiltMag * 0.42);
	const surfDiam = surfR * 2;
	const maxLat = math.max(0, innerRAtSurf - surfR - 0.018);
	let offX = math.clamp(sloshOffX ?? 0, -maxLat, maxLat);
	let offZ = math.clamp(sloshOffZ ?? 0, -maxLat, maxLat);
	const offMag = math.sqrt(offX * offX + offZ * offZ);
	if (offMag > maxLat && offMag > 0.0001) {
		offX = offX * (maxLat / offMag);
		offZ = offZ * (maxLat / offMag);
	}

	surf.Size = new Vector3(0.048, surfDiam, surfDiam);
	const surfBaseCF = bowlRootCF.mul(new CFrame(offX, surfaceY, offZ)).mul(CFrame.Angles(pitch, 0, roll));
	surf.CFrame = surfBaseCF.mul(CFrame.Angles(0, 0, math.rad(90)));

	// 4. Multi-layer dynamic surface waves & slosh crest (visible organic liquid
	// ripple!).
	const rippleAmp = 0.012 + energy * 0.022;
	if (sheen !== undefined) {
		const sheenDiam = math.max(0.26, surfDiam * (0.7 + math.sin(t * 3.6) * 0.035 * (0.5 + energy)));
		sheen.Size = new Vector3(0.022, sheenDiam, sheenDiam);
		const sx = math.clamp(-roll * 0.36 + math.cos(t * 2.8) * 0.03, -surfR * 0.22, surfR * 0.22);
		const sz = math.clamp(pitch * 0.36 + math.sin(t * 2.4) * 0.03, -surfR * 0.22, surfR * 0.22);
		sheen.CFrame = surfBaseCF.mul(new CFrame(sx, 0.02, sz)).mul(CFrame.Angles(0, 0, math.rad(90)));
	}

	if (waveA !== undefined) {
		const wADiam = math.max(0.22, surfDiam * (0.52 + math.sin(t * 5.2) * 0.065 * (0.4 + energy)));
		waveA.Size = new Vector3(0.026, wADiam, wADiam);
		const wx = math.clamp(-roll * 0.48 + math.sin(t * 4.5) * rippleAmp * 2.2, -surfR * 0.28, surfR * 0.28);
		const wz = math.clamp(pitch * 0.48 + math.cos(t * 4.1) * rippleAmp * 2.2, -surfR * 0.28, surfR * 0.28);
		const wy = 0.024 + math.sin(t * 6.2) * (0.005 + energy * 0.01);
		waveA.CFrame = surfBaseCF
			.mul(new CFrame(wx, wy, wz))
			.mul(CFrame.Angles(pitch * 0.35, 0, roll * 0.35))
			.mul(CFrame.Angles(0, 0, math.rad(90)));
	}

	if (waveB !== undefined) {
		const wBDiam = math.max(0.16, surfDiam * (0.31 + math.cos(t * 6.8 + 1.2) * 0.075 * (0.4 + energy)));
		waveB.Size = new Vector3(0.022, wBDiam, wBDiam);
		const bx = math.clamp(roll * 0.26 + math.cos(t * 5.7) * rippleAmp * 1.8, -surfR * 0.3, surfR * 0.3);
		const bz = math.clamp(-pitch * 0.26 + math.sin(t * 5.3) * rippleAmp * 1.8, -surfR * 0.3, surfR * 0.3);
		const by = 0.027 + math.cos(t * 7.4 + 0.8) * (0.004 + energy * 0.01);
		waveB.CFrame = surfBaseCF
			.mul(new CFrame(bx, by, bz))
			.mul(CFrame.Angles(-pitch * 0.25, 0, -roll * 0.25))
			.mul(CFrame.Angles(0, 0, math.rad(90)));
	}

	if (meniscus !== undefined) {
		// Trailing meniscus crest rises subtly on the side liquid sloshes toward,
		// always strictly inside inner wall!
		const menR = math.max(0.2, surfR * 0.88);
		const maxMenOff = math.max(0, innerRAtSurf - menR - 0.024);
		const mx = math.clamp(-roll * 0.65, -maxMenOff, maxMenOff);
		const mz = math.clamp(pitch * 0.65, -maxMenOff, maxMenOff);
		const menLift = math.clamp(tiltMag * 0.14 + energy * 0.018, 0, 0.055);
		meniscus.Size = new Vector3(0.048, menR * 2, menR * 2);
		meniscus.CFrame = bowlRootCF
			.mul(new CFrame(mx, math.min(INNER_TOP_Y - 0.04, surfaceY + menLift * 0.5), mz))
			.mul(CFrame.Angles(pitch * 1.25, 0, roll * 1.25))
			.mul(CFrame.Angles(0, 0, math.rad(90)));
	}

	// 5. Floating ingredients drifting gently & riding the sloshing wave
	// surface!
	if (ings !== undefined) {
		const maxIngR = math.max(0.12, surfR - 0.16);
		const children = ings.GetChildren();
		for (let childIndex = 0; childIndex < children.size(); childIndex++) {
			const p = children[childIndex];
			if (!p.IsA("Part")) continue;
			// Luau's ipairs supplied a one-based index; keep that fallback value
			// when an older ingredient instance has no BaseAngle attribute.
			const idx = childIndex + 1;
			p.Transparency = 0;
			const baseAngleAttr = p.GetAttribute("BaseAngle");
			const baseAng = (typeIs(baseAngleAttr, "number") ? baseAngleAttr : idx) + t * (0.3 + energy * 0.45);
			const radFracAttr = p.GetAttribute("RadFrac");
			const radFrac = typeIs(radFracAttr, "number") ? radFracAttr : 0.35;
			const r = maxIngR * radFrac;
			let lx = math.cos(baseAng) * r - roll * (0.38 + energy * 0.2);
			let lz = math.sin(baseAng) * r + pitch * (0.38 + energy * 0.2);
			const dist = math.sqrt(lx * lx + lz * lz);
			if (dist > maxIngR) {
				lx = lx * (maxIngR / dist);
				lz = lz * (maxIngR / dist);
			}
			const bobY = 0.026 + math.sin(t * (2.6 + energy * 2.5) + idx * 1.35) * (0.008 + energy * 0.01);
			if (p.Shape === Enum.PartType.Cylinder) {
				p.CFrame = surfBaseCF.mul(new CFrame(lx, bobY, lz)).mul(CFrame.Angles(0, baseAng, math.rad(90)));
			} else {
				p.CFrame = surfBaseCF
					.mul(new CFrame(lx, bobY, lz))
					.mul(CFrame.Angles(pitch * 0.6, baseAng, roll * 0.6));
			}
		}
	}
}

export function emitSpill(liqModel: Model | undefined, spillAmount?: number): void {
	if (liqModel === undefined) return;
	const surf = findBasePart(liqModel, "LiquidSurface");
	if (surf === undefined) return;
	const drops = findParticleEmitter(surf, "SpillDroplets");
	const splash = findParticleEmitter(surf, "SpillSplash");
	const rimMist = findParticleEmitter(surf, "SpillRimMist");
	const amt = math.max(0.5, spillAmount ?? 2);
	if (drops !== undefined) {
		const count = math.clamp(math.floor(4 + amt * 1.4), 5, 28);
		drops.Speed = new NumberRange(4.5 + math.min(amt * 0.22, 4.5), 8.5 + math.min(amt * 0.5, 9.5));
		drops.Emit(count);
	}
	if (splash !== undefined) {
		const count = math.clamp(math.floor(2 + amt * 0.65), 2, 14);
		splash.Emit(count);
	}
	if (rimMist !== undefined) {
		const count = math.clamp(math.floor(2 + amt * 0.4), 2, 8);
		rimMist.Emit(count);
	}
}

export const SoupBuilder = {
	INNER_BOTTOM_Y,
	INNER_TOP_Y,
	WALL_DEPTH,
	R_BOTTOM,
	R_TOP,
	MAX_FILL_H,
	getInnerRadiusAtY,
	createHollowBowlModel,
	createLiquidVisualModel,
	updateLiquidVisual,
	emitSpill,
};
