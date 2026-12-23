// Don't Spill It! 1:1 Cartoon UI Theme & Component Builder
// Builds crisp, zero-broken-asset stylized icons, glossy capsules, logo, and live 3D ViewportFrame bowl previews.
//
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.UIThemeBuilder`
// ModuleScript. The Studio source required `ReplicatedStorage.DontSpillIt.SoupBuilder`
// at runtime; in the roblox-ts tree `SoupBuilder` lives in the shared source
// module so the preview and the live bowl/liquid presentation keep using one
// geometry builder. Every size, position, color, gradient rotation, z-index,
// and string is carried over unchanged so the HUD and menu silhouettes match
// the Studio UI without an art-asset dependency.

import { createHollowBowlModel, createLiquidVisualModel, updateLiquidVisual } from "shared/dontSpillIt/soupBuilder";
import { FONT, RAIL_FONT } from "shared/ui/scale";
import { chunkyDarkTheme } from "shared/ui/theme";

// The HUD originally carried its own warm cartoon palette. It now draws from
// the shared Chunky UI theme so the HUD, locker, store, inventory and admin
// drawer share one cool-charcoal surface ladder, one black outline and one set
// of saturated arcade accents. Keeping the adapter here preserves the layout
// and call-site contracts of the ported UI while changing the visual language
// in one place instead of drifting per panel.
const CHUNKY = chunkyDarkTheme();
const DARK_OUTLINE = CHUNKY.colors.outline;
const DEEP_MAROON = CHUNKY.paint.panel.color;
const CREAM_RIM = Color3.fromRGB(232, 234, 244);
const DARK_SLATE_TOP = CHUNKY.paint.panel.color;
const DARK_SLATE_BOT = CHUNKY.paint.trough.color;
const DARK_WARM_TOP = CHUNKY.paint.card.color;
const DARK_WARM_BOT = CHUNKY.paint.panel.color;
// Top/bottom pairs stay close in value: the old cartoon controls used
// high-contrast glossy ramps, while chunky faces are nearly flat with only a
// faint bevel so the thick outline and hard shadow carry the depth.
const RED_TOP = Color3.fromRGB(240, 84, 84);
const RED_BOT = CHUNKY.colors.red;
const YELLOW_TOP = Color3.fromRGB(252, 204, 90);
const YELLOW_BOT = CHUNKY.colors.gold;
const GREEN_TOP = Color3.fromRGB(66, 198, 136);
const GREEN_BOT = CHUNKY.colors.green;
const PURPLE_TOP = Color3.fromRGB(186, 140, 255);
const PURPLE_BOT = CHUNKY.colors.violet;
const BLUE_TOP = Color3.fromRGB(84, 162, 240);
const BLUE_BOT = CHUNKY.colors.blue;
const SURFACE = CHUNKY.paint.surface.color;
const PANEL = CHUNKY.paint.panel.color;
const CARD = CHUNKY.paint.card.color;
const TROUGH = CHUNKY.paint.trough.color;
const BORDER = CHUNKY.colors.border;
const TEXT_SECONDARY = CHUNKY.colors.textSecondary;
const TEXT_DISABLED = CHUNKY.colors.textDisabled;
const RED = CHUNKY.colors.red;
const ERROR = CHUNKY.colors.error;
const BLUE = CHUNKY.colors.blue;
const GREEN = CHUNKY.colors.green;
const GOLD = CHUNKY.colors.gold;
const ORANGE = CHUNKY.colors.orange;
const VIOLET = CHUNKY.colors.violet;
const CYAN = CHUNKY.colors.cyan;

// The Studio helper accepted any Instance as parent because Luau does not
// type the parameter; several HUD calls parent directly to the ScreenGui. A
// ScreenGui has no ZIndex property, so only the fallback path needs a
// GuiObject; every call that omits zIndex under a GuiObject keeps the exact
// parent.ZIndex + offset layering, and calls under a ScreenGui pass zIndex
// explicitly so the fallback branch is never reached in normal use.
function parentZIndex(parent: Instance, offset: number): number {
	return parent.IsA("GuiObject") ? parent.ZIndex + offset : offset;
}

function AddCorner(inst: Instance, px?: number): UICorner {
	const c = new Instance("UICorner");
	c.CornerRadius = new UDim(0, px ?? 10);
	c.Parent = inst;
	return c;
}

function AddStroke(inst: Instance, thickness?: number, color?: Color3, mode?: Enum.ApplyStrokeMode): UIStroke {
	const s = new Instance("UIStroke");
	s.Thickness = thickness ?? 3;
	s.Color = color ?? DARK_OUTLINE;
	s.ApplyStrokeMode = mode ?? Enum.ApplyStrokeMode.Border;
	s.LineJoinMode = Enum.LineJoinMode.Round;
	s.Parent = inst;
	return s;
}

function AddGradient(inst: Instance, topColor: Color3, bottomColor: Color3, rotation?: number): UIGradient {
	// Ensure GuiObjects use pure white base so UIGradient renders at 100% true vibrant reference color!
	if (inst.IsA("GuiObject") && !inst.IsA("TextLabel")) {
		inst.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
	}
	const g = new Instance("UIGradient");
	g.Color = new ColorSequence(topColor, bottomColor);
	g.Rotation = rotation ?? 90;
	g.Parent = inst;
	return g;
}

function AddGloss(parent: Instance, heightScale?: number, transparency?: number, cornerPx?: number): Frame {
	// The glossy top strip is the player's visual shorthand for "this is a
	// button": in the map-voting panel, flat status chips, headings and timer
	// pills were painted with the same bright fills and highlights as the
	// vote cards, so every label looked pressable while the actual card did
	// not. Gloss therefore belongs only on real controls, and when it is used
	// it must be strong enough to read at a glance. Non-interactive headings,
	// badges and progress fills must stay matte (no AddGloss); keeping the
	// original translucent strip rather than the earlier global flattening
	// restores the pressable cue without repainting every surface as a button.
	const gloss = new Instance("Frame");
	gloss.Name = "Gloss";
	gloss.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
	gloss.BackgroundTransparency = math.clamp(transparency ?? 0.72, 0.62, 0.86);
	gloss.BorderSizePixel = 0;
	gloss.Position = new UDim2(0.07, 0, 0.065, 0);
	gloss.Size = new UDim2(0.86, 0, math.clamp(heightScale ?? 0.36, 0.18, 0.42), 0);
	gloss.ZIndex = parentZIndex(parent, 1);
	gloss.Parent = parent;
	AddCorner(gloss, math.max(2, (cornerPx ?? 10) - 4));
	return gloss;
}

function MakeText(
	parent: Instance,
	text: string,
	size: UDim2,
	pos: UDim2,
	font?: Enum.Font,
	textSize?: number,
	color?: Color3,
	xAlign?: Enum.TextXAlignment,
	strokeThick?: number,
	strokeColor?: Color3,
	zIndex?: number,
): TextLabel {
	const l = new Instance("TextLabel");
	l.BackgroundTransparency = 1;
	l.Size = size;
	l.Position = pos;
	l.Text = text;
	const resolvedTextSize = textSize ?? 20;
	// Every ported HUD call passed the old rounded display face. Route those
	// through the shared Chunky typography table (heavy Gotham for headings,
	// medium Gotham below the heading threshold) while preserving any caller
	// that explicitly requests another Roblox face.
	l.Font = font === undefined || font === Enum.Font.FredokaOne ? (resolvedTextSize >= 16 ? RAIL_FONT : FONT) : font;
	l.TextSize = resolvedTextSize;
	l.TextColor3 = color ?? Color3.fromRGB(255, 255, 255);
	l.TextXAlignment = xAlign ?? Enum.TextXAlignment.Center;
	l.TextYAlignment = Enum.TextYAlignment.Center;
	l.ZIndex = zIndex ?? parentZIndex(parent, 1);
	l.Parent = parent;
	const resolvedStrokeThick = strokeThick ?? 0;
	if (resolvedStrokeThick > 0) {
		const st = new Instance("UIStroke");
		st.Thickness = resolvedStrokeThick;
		st.Color = strokeColor ?? DARK_OUTLINE;
		st.LineJoinMode = Enum.LineJoinMode.Round;
		st.Parent = l;
	}
	return l;
}

// Cute white puffed Chef Hat icon matching the reference Top-Center & Main Menu
function BuildChefHatIcon(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 3);
	const wrap = new Instance("Frame");
	wrap.Name = "ChefHatIcon";
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, sizePx);
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.Rotation = -10;
	wrap.ZIndex = z;
	wrap.Parent = parent;

	const puff = (nx: number, ny: number, nw: number, nh: number): Frame => {
		const p = new Instance("Frame");
		p.Size = new UDim2(nw, 0, nh, 0);
		p.Position = new UDim2(nx, 0, ny, 0);
		p.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		p.ZIndex = z + 1;
		p.Parent = wrap;
		AddCorner(p, 999);
		AddStroke(p, math.max(2, math.floor(sizePx * 0.055)), DARK_OUTLINE);
		AddGradient(p, Color3.fromRGB(255, 255, 255), Color3.fromRGB(230, 238, 250));
		return p;
	};

	puff(0.06, 0.14, 0.44, 0.48);
	puff(0.48, 0.14, 0.44, 0.48);
	puff(0.24, 0.02, 0.52, 0.54);

	// Hat band
	const band = new Instance("Frame");
	band.Size = new UDim2(0.62, 0, 0.34, 0);
	band.Position = new UDim2(0.19, 0, 0.54, 0);
	band.BackgroundColor3 = Color3.fromRGB(244, 247, 252);
	band.ZIndex = z + 2;
	band.Parent = wrap;
	AddCorner(band, math.max(4, math.floor(sizePx * 0.12)));
	AddStroke(band, math.max(2, math.floor(sizePx * 0.055)), DARK_OUTLINE);
	AddGradient(band, Color3.fromRGB(255, 255, 255), Color3.fromRGB(218, 228, 242));

	// Inner blend patch to hide inner puff seam
	const seam = new Instance("Frame");
	seam.Size = new UDim2(0.56, 0, 0.32, 0);
	seam.Position = new UDim2(0.22, 0, 0.24, 0);
	seam.BackgroundColor3 = Color3.fromRGB(250, 252, 255);
	seam.BorderSizePixel = 0;
	seam.ZIndex = z + 2;
	seam.Parent = wrap;
	AddCorner(seam, 999);

	return wrap;
}

// Cute Cartoon Stopwatch/Clock Icon (Top-Right Timer)
function BuildClockIcon(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 2);
	const wrap = new Instance("Frame");
	wrap.Name = "ClockIcon";
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, sizePx);
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.ZIndex = z;
	wrap.Parent = parent;

	// Top button stem
	const btn = new Instance("Frame");
	btn.AnchorPoint = new Vector2(0.5, 0);
	btn.Position = new UDim2(0.5, 0, 0, 0);
	btn.Size = new UDim2(0.32, 0, 0.16, 0);
	btn.BackgroundColor3 = Color3.fromRGB(255, 206, 48);
	btn.ZIndex = z;
	btn.Parent = wrap;
	AddCorner(btn, 4);
	AddStroke(btn, 2.5, DARK_OUTLINE);

	// Outer red ring
	const outer = new Instance("Frame");
	outer.AnchorPoint = new Vector2(0.5, 1);
	outer.Position = new UDim2(0.5, 0, 1, 0);
	outer.Size = new UDim2(0.88, 0, 0.88, 0);
	outer.BackgroundColor3 = Color3.fromRGB(246, 78, 52);
	outer.ZIndex = z + 1;
	outer.Parent = wrap;
	AddCorner(outer, 999);
	AddStroke(outer, 3, DARK_OUTLINE);

	// White clock face
	const face = new Instance("Frame");
	face.AnchorPoint = new Vector2(0.5, 0.5);
	face.Position = new UDim2(0.5, 0, 0.5, 0);
	face.Size = new UDim2(0.76, 0, 0.76, 0);
	face.BackgroundColor3 = Color3.fromRGB(255, 252, 244);
	face.ZIndex = z + 2;
	face.Parent = outer;
	AddCorner(face, 999);
	AddStroke(face, 2, Color3.fromRGB(162, 54, 32));

	// Clock hands
	const h1 = new Instance("Frame");
	h1.AnchorPoint = new Vector2(0.5, 1);
	h1.Position = new UDim2(0.5, 0, 0.54, 0);
	h1.Size = new UDim2(0, 3, 0.34, 0);
	h1.BackgroundColor3 = DARK_OUTLINE;
	h1.BorderSizePixel = 0;
	h1.ZIndex = z + 3;
	h1.Parent = face;
	AddCorner(h1, 2);

	const h2 = new Instance("Frame");
	h2.AnchorPoint = new Vector2(0, 0.5);
	h2.Position = new UDim2(0.48, 0, 0.52, 0);
	h2.Size = new UDim2(0.28, 0, 0, 3);
	h2.BackgroundColor3 = DARK_OUTLINE;
	h2.BorderSizePixel = 0;
	h2.ZIndex = z + 3;
	h2.Parent = face;
	AddCorner(h2, 2);

	const pin = new Instance("Frame");
	pin.AnchorPoint = new Vector2(0.5, 0.5);
	pin.Position = new UDim2(0.5, 0, 0.52, 0);
	pin.Size = new UDim2(0, 5, 0, 5);
	pin.BackgroundColor3 = Color3.fromRGB(236, 48, 36);
	pin.ZIndex = z + 4;
	pin.Parent = face;
	AddCorner(pin, 999);

	return wrap;
}

// Cartoon Open Palm Hand Icon (Bottom-Right HOLD SOUP header)
function BuildHandIcon(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 3);
	const wrap = new Instance("Frame");
	wrap.Name = "HandIcon";
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, sizePx);
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.Rotation = -8;
	wrap.ZIndex = z;
	wrap.Parent = parent;

	const skinTop = Color3.fromRGB(255, 224, 194);
	const skinBot = Color3.fromRGB(242, 186, 146);

	// 4 upright fingers + thumb
	const fingers = [
		{ x: 0.22, y: 0.14, w: 0.16, h: 0.44, r: -6 },
		{ x: 0.37, y: 0.06, w: 0.16, h: 0.5, r: -2 },
		{ x: 0.52, y: 0.08, w: 0.16, h: 0.48, r: 3 },
		{ x: 0.67, y: 0.18, w: 0.15, h: 0.4, r: 8 },
		{ x: 0.06, y: 0.44, w: 0.2, h: 0.34, r: -38 },
	];
	for (const f of fingers) {
		const p = new Instance("Frame");
		p.Size = new UDim2(f.w, 0, f.h, 0);
		p.Position = new UDim2(f.x, 0, f.y, 0);
		p.Rotation = f.r;
		p.BackgroundColor3 = skinTop;
		p.ZIndex = z + 1;
		p.Parent = wrap;
		AddCorner(p, 999);
		AddStroke(p, 2.5, DARK_OUTLINE);
	}

	const palm = new Instance("Frame");
	palm.Size = new UDim2(0.62, 0, 0.46, 0);
	palm.Position = new UDim2(0.2, 0, 0.44, 0);
	palm.BackgroundColor3 = skinTop;
	palm.ZIndex = z + 2;
	palm.Parent = wrap;
	AddCorner(palm, math.floor(sizePx * 0.24));
	AddStroke(palm, 2.5, DARK_OUTLINE);
	AddGradient(palm, skinTop, skinBot);

	// Inner seamless cover
	const cover = new Instance("Frame");
	cover.Size = new UDim2(0.54, 0, 0.34, 0);
	cover.Position = new UDim2(0.24, 0, 0.42, 0);
	cover.BackgroundColor3 = skinTop;
	cover.BorderSizePixel = 0;
	cover.ZIndex = z + 3;
	cover.Parent = wrap;
	AddCorner(cover, 8);

	return wrap;
}

// Cute Golden Crown Icon (Leaderboard #1)
function BuildCrownIcon(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 3);
	const wrap = new Instance("Frame");
	wrap.Name = "CrownIcon";
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, math.floor(sizePx * 0.78));
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.Rotation = -14;
	wrap.ZIndex = z;
	wrap.Parent = parent;

	const base = new Instance("Frame");
	base.Size = new UDim2(0.86, 0, 0.46, 0);
	base.Position = new UDim2(0.07, 0, 0.48, 0);
	base.BackgroundColor3 = Color3.fromRGB(255, 206, 36);
	base.ZIndex = z + 2;
	base.Parent = wrap;
	AddCorner(base, 4);
	AddStroke(base, 2, DARK_OUTLINE);

	for (const px of [0.1, 0.39, 0.68]) {
		const pt = new Instance("Frame");
		pt.Size = new UDim2(0.24, 0, 0.48, 0);
		pt.Position = new UDim2(px, 0, 0.14, 0);
		pt.BackgroundColor3 = Color3.fromRGB(255, 224, 68);
		pt.ZIndex = z + 1;
		pt.Parent = wrap;
		AddCorner(pt, 4);
		AddStroke(pt, 2, DARK_OUTLINE);
	}
	return wrap;
}

// Green Circular Checkmark Badge (HOLD SOUP selected & Cosmetics equipped)
function BuildCheckBadge(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 4);
	const badge = new Instance("Frame");
	badge.Name = "CheckBadge";
	badge.Size = new UDim2(0, sizePx, 0, sizePx);
	badge.Position = pos ?? new UDim2(1, -sizePx - 4, 0.5, -sizePx * 0.5);
	badge.BackgroundColor3 = Color3.fromRGB(56, 214, 68);
	badge.ZIndex = z;
	badge.Parent = parent;
	AddCorner(badge, 999);
	AddStroke(badge, 2.5, Color3.fromRGB(24, 86, 28));
	AddGradient(badge, Color3.fromRGB(98, 244, 92), Color3.fromRGB(34, 182, 48));

	MakeText(
		badge,
		"✓",
		new UDim2(1, 0, 1, 0),
		new UDim2(0, 0, 0, -1),
		Enum.Font.FredokaOne,
		math.floor(sizePx * 0.72),
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Center,
		1.5,
		Color3.fromRGB(20, 76, 24),
		z + 1,
	);
	return badge;
}

// Golden Trophy Icon (Tournament Winner Screen)
function BuildTrophyIcon(parent: Instance, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 4);
	const wrap = new Instance("Frame");
	wrap.Name = "TrophyIcon";
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, sizePx);
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.ZIndex = z;
	wrap.Parent = parent;

	// Handles
	for (const side of [-1, 1]) {
		const h = new Instance("Frame");
		h.AnchorPoint = new Vector2(0.5, 0.5);
		h.Position = new UDim2(0.5 + side * 0.3, 0, 0.36, 0);
		h.Size = new UDim2(0.28, 0, 0.34, 0);
		h.BackgroundTransparency = 1;
		h.ZIndex = z;
		h.Parent = wrap;
		AddCorner(h, 999);
		AddStroke(h, 5, Color3.fromRGB(255, 192, 24));
	}

	// Cup body
	const cup = new Instance("Frame");
	cup.AnchorPoint = new Vector2(0.5, 0);
	cup.Position = new UDim2(0.5, 0, 0.08, 0);
	cup.Size = new UDim2(0.58, 0, 0.52, 0);
	cup.BackgroundColor3 = Color3.fromRGB(255, 214, 42);
	cup.ZIndex = z + 2;
	cup.Parent = wrap;
	AddCorner(cup, math.floor(sizePx * 0.22));
	AddStroke(cup, 3.5, DARK_OUTLINE);
	AddGradient(cup, Color3.fromRGB(255, 242, 112), Color3.fromRGB(240, 152, 14));
	AddGloss(cup, 0.32, 0.55, 10);

	// Stem
	const stem = new Instance("Frame");
	stem.AnchorPoint = new Vector2(0.5, 0);
	stem.Position = new UDim2(0.5, 0, 0.56, 0);
	stem.Size = new UDim2(0.2, 0, 0.2, 0);
	stem.BackgroundColor3 = Color3.fromRGB(242, 166, 18);
	stem.ZIndex = z + 1;
	stem.Parent = wrap;
	AddStroke(stem, 3, DARK_OUTLINE);

	// Pedestal base
	const ped = new Instance("Frame");
	ped.AnchorPoint = new Vector2(0.5, 1);
	ped.Position = new UDim2(0.5, 0, 0.96, 0);
	ped.Size = new UDim2(0.56, 0, 0.22, 0);
	ped.BackgroundColor3 = Color3.fromRGB(255, 198, 28);
	ped.ZIndex = z + 2;
	ped.Parent = wrap;
	AddCorner(ped, 6);
	AddStroke(ped, 3, DARK_OUTLINE);
	AddGradient(ped, Color3.fromRGB(255, 224, 72), Color3.fromRGB(218, 132, 12));

	return wrap;
}

// Exact 1:1 DON'T SPILL IT! Stylized Game Logo (Top-Left HUD & Hero Main Menu)
function BuildGameLogo(
	parent: Instance,
	scale?: number,
	showChefHat?: boolean,
	pos?: UDim2,
	anchor?: Vector2,
	zIndex?: number,
): Frame {
	const sc = scale ?? 1.0;
	const z = zIndex ?? parentZIndex(parent, 2);
	const W = math.floor(210 * sc);
	const H = math.floor(96 * sc);

	const logo = new Instance("Frame");
	logo.Name = "DontSpillItLogo";
	logo.BackgroundTransparency = 1;
	logo.AnchorPoint = anchor ?? new Vector2(0, 0);
	logo.Position = pos ?? new UDim2(0, 12, 0, 6);
	logo.Size = new UDim2(0, W, 0, H);
	logo.Rotation = -5;
	logo.ZIndex = z;
	logo.Parent = parent;

	if (showChefHat) {
		BuildChefHatIcon(logo, math.floor(68 * sc), new UDim2(0, math.floor(-6 * sc), 0, math.floor(-8 * sc)), z + 4);
	}

	// Mini stylized orange soup bowl tucked snugly beside "DON'T"!
	const miniBowl = new Instance("Frame");
	miniBowl.Size = new UDim2(0, math.floor(54 * sc), 0, math.floor(32 * sc));
	miniBowl.Position = new UDim2(1, math.floor(-66 * sc), 0, math.floor(10 * sc));
	miniBowl.Rotation = -10;
	miniBowl.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
	miniBowl.ZIndex = z + 3;
	miniBowl.Parent = logo;
	AddCorner(miniBowl, math.floor(14 * sc));
	AddStroke(miniBowl, math.max(2.5, 3.2 * sc), DARK_OUTLINE);
	AddGradient(miniBowl, Color3.fromRGB(255, 166, 36), Color3.fromRGB(224, 78, 12));

	const soupRim = new Instance("Frame");
	soupRim.Size = new UDim2(0.84, 0, 0.36, 0);
	soupRim.Position = new UDim2(0.08, 0, 0.08, 0);
	soupRim.BackgroundColor3 = Color3.fromRGB(255, 224, 62);
	soupRim.ZIndex = z + 4;
	soupRim.Parent = miniBowl;
	AddCorner(soupRim, 999);
	AddStroke(soupRim, math.max(1.5, 2 * sc), DARK_OUTLINE);

	// Glossy soup splash droplets bursting from mini bowl & bottom
	const splashDroplets = [
		{ x: 0.88, y: 0.2, w: 14, h: 10, r: 24 },
		{ x: 0.56, y: 0.8, w: 26, h: 11, r: -6 },
		{ x: 0.72, y: 0.78, w: 12, h: 10, r: 18 },
	];
	for (const sp of splashDroplets) {
		const drop = new Instance("Frame");
		drop.Position = new UDim2(sp.x, 0, sp.y, 0);
		drop.Size = new UDim2(0, math.floor(sp.w * sc), 0, math.floor(sp.h * sc));
		drop.Rotation = sp.r;
		drop.BackgroundColor3 = Color3.fromRGB(255, 198, 28);
		drop.ZIndex = z + 4;
		drop.Parent = logo;
		AddCorner(drop, 999);
		AddStroke(drop, math.max(2, 2.5 * sc), DARK_OUTLINE);
	}

	// Top line: "DON'T" (crisp white, thick maroon outline)
	const dontX = showChefHat ? math.floor(24 * sc) : math.floor(14 * sc);
	const dontLbl = MakeText(
		logo,
		"DON'T",
		new UDim2(0.76, 0, 0, math.floor(38 * sc)),
		new UDim2(0, dontX, 0, math.floor(4 * sc)),
		Enum.Font.FredokaOne,
		math.floor(30 * sc),
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Left,
		math.max(3.5, 4.5 * sc),
		DARK_OUTLINE,
		z + 5,
	);
	dontLbl.TextScaled = false;

	// Bottom line: "SPILL IT!" (massive yellow-to-orange gradient, chunky dark outline)
	const spillLbl = MakeText(
		logo,
		"SPILL IT!",
		new UDim2(1, 0, 0, math.floor(54 * sc)),
		new UDim2(0, math.floor(4 * sc), 0, math.floor(34 * sc)),
		Enum.Font.FredokaOne,
		math.floor(42 * sc),
		Color3.fromRGB(255, 255, 255),
		Enum.TextXAlignment.Center,
		math.max(4.5, 5.5 * sc),
		DARK_OUTLINE,
		z + 6,
	);
	AddGradient(spillLbl, Color3.fromRGB(255, 246, 108), Color3.fromRGB(255, 138, 14), 90);

	return logo;
}

// Crisp Vector-Style Action & Navigation Icons (Zero broken external images!)
function BuildIcon(parent: Instance, kind: string, sizePx: number, pos?: UDim2, zIndex?: number): Frame {
	const z = zIndex ?? parentZIndex(parent, 2);
	const wrap = new Instance("Frame");
	wrap.Name = "Icon_" + kind;
	wrap.BackgroundTransparency = 1;
	wrap.Size = new UDim2(0, sizePx, 0, sizePx);
	wrap.Position = pos ?? new UDim2(0, 0, 0, 0);
	wrap.ZIndex = z;
	wrap.Parent = parent;

	if (kind === "Shop") {
		// Golden Shopping Basket
		const handle = new Instance("Frame");
		handle.AnchorPoint = new Vector2(0.5, 0);
		handle.Position = new UDim2(0.5, 0, 0.08, 0);
		handle.Size = new UDim2(0.46, 0, 0.34, 0);
		handle.BackgroundTransparency = 1;
		handle.ZIndex = z;
		handle.Parent = wrap;
		AddCorner(handle, 999);
		AddStroke(handle, 4, Color3.fromRGB(255, 212, 62));

		const body = new Instance("Frame");
		body.Position = new UDim2(0.1, 0, 0.34, 0);
		body.Size = new UDim2(0.8, 0, 0.56, 0);
		body.BackgroundColor3 = Color3.fromRGB(255, 198, 42);
		body.ZIndex = z + 1;
		body.Parent = wrap;
		AddCorner(body, 8);
		AddStroke(body, 3, DARK_OUTLINE);
		AddGradient(body, Color3.fromRGB(255, 224, 82), Color3.fromRGB(234, 142, 18));

		for (const gx of [0.25, 0.48, 0.71]) {
			const bar = new Instance("Frame");
			bar.Position = new UDim2(gx, 0, 0.22, 0);
			bar.Size = new UDim2(0.08, 0, 0.56, 0);
			bar.BackgroundColor3 = Color3.fromRGB(168, 86, 16);
			bar.BorderSizePixel = 0;
			bar.ZIndex = z + 2;
			bar.Parent = body;
			AddCorner(bar, 2);
		}
	} else if (kind === "Cosmetics") {
		// Pink & Cream Cartoon Shirt/Apron Icon (matches reference!)
		const sleeves = new Instance("Frame");
		sleeves.Position = new UDim2(0.06, 0, 0.16, 0);
		sleeves.Size = new UDim2(0.88, 0, 0.34, 0);
		sleeves.BackgroundColor3 = Color3.fromRGB(255, 134, 198);
		sleeves.ZIndex = z;
		sleeves.Parent = wrap;
		AddCorner(sleeves, 10);
		AddStroke(sleeves, 3, DARK_OUTLINE);

		const torso = new Instance("Frame");
		torso.Position = new UDim2(0.2, 0, 0.16, 0);
		torso.Size = new UDim2(0.6, 0, 0.74, 0);
		torso.BackgroundColor3 = Color3.fromRGB(255, 158, 212);
		torso.ZIndex = z + 1;
		torso.Parent = wrap;
		AddCorner(torso, 10);
		AddStroke(torso, 3, DARK_OUTLINE);
		AddGradient(torso, Color3.fromRGB(255, 204, 232), Color3.fromRGB(242, 92, 168));

		const collar = new Instance("Frame");
		collar.AnchorPoint = new Vector2(0.5, 0);
		collar.Position = new UDim2(0.5, 0, 0.12, 0);
		collar.Size = new UDim2(0.28, 0, 0.18, 0);
		collar.BackgroundColor3 = Color3.fromRGB(122, 54, 34);
		collar.ZIndex = z + 2;
		collar.Parent = wrap;
		AddCorner(collar, 999);
	} else if (kind === "Tasks") {
		// Clipboard Icon (matches reference!)
		const board = new Instance("Frame");
		board.Position = new UDim2(0.16, 0, 0.16, 0);
		board.Size = new UDim2(0.68, 0, 0.78, 0);
		board.BackgroundColor3 = Color3.fromRGB(255, 246, 228);
		board.ZIndex = z + 1;
		board.Parent = wrap;
		AddCorner(board, 8);
		AddStroke(board, 3, DARK_OUTLINE);

		const clip = new Instance("Frame");
		clip.AnchorPoint = new Vector2(0.5, 0);
		clip.Position = new UDim2(0.5, 0, 0.06, 0);
		clip.Size = new UDim2(0.36, 0, 0.2, 0);
		clip.BackgroundColor3 = Color3.fromRGB(246, 152, 42);
		clip.ZIndex = z + 2;
		clip.Parent = wrap;
		AddCorner(clip, 5);
		AddStroke(clip, 2.5, DARK_OUTLINE);

		const taskLineYs = [0.34, 0.56, 0.76];
		for (let i = 0; i < taskLineYs.size(); i++) {
			const ly = taskLineYs[i];
			const ln = new Instance("Frame");
			ln.Position = new UDim2(0.18, 0, ly, 0);
			ln.Size = new UDim2(i === 2 ? 0.44 : 0.64, 0, 0.1, 0);
			ln.BackgroundColor3 = Color3.fromRGB(196, 146, 98);
			ln.BorderSizePixel = 0;
			ln.ZIndex = z + 2;
			ln.Parent = board;
			AddCorner(ln, 3);
		}
	} else if (kind === "Settings") {
		// Crisp White Gear Icon (matches reference!)
		for (let rot = 0; rot <= 135; rot += 45) {
			const tooth = new Instance("Frame");
			tooth.AnchorPoint = new Vector2(0.5, 0.5);
			tooth.Position = new UDim2(0.5, 0, 0.5, 0);
			tooth.Size = new UDim2(0.24, 0, 0.88, 0);
			tooth.Rotation = rot;
			tooth.BackgroundColor3 = Color3.fromRGB(248, 250, 255);
			tooth.ZIndex = z + 1;
			tooth.Parent = wrap;
			AddCorner(tooth, 4);
			AddStroke(tooth, 2.5, DARK_OUTLINE);
		}
		const hub = new Instance("Frame");
		hub.AnchorPoint = new Vector2(0.5, 0.5);
		hub.Position = new UDim2(0.5, 0, 0.5, 0);
		hub.Size = new UDim2(0.62, 0, 0.62, 0);
		hub.BackgroundColor3 = Color3.fromRGB(248, 250, 255);
		hub.ZIndex = z + 2;
		hub.Parent = wrap;
		AddCorner(hub, 999);
		AddStroke(hub, 2.5, DARK_OUTLINE);

		const hole = new Instance("Frame");
		hole.AnchorPoint = new Vector2(0.5, 0.5);
		hole.Position = new UDim2(0.5, 0, 0.5, 0);
		hole.Size = new UDim2(0.46, 0, 0.46, 0);
		hole.BackgroundColor3 = Color3.fromRGB(92, 46, 26);
		hole.ZIndex = z + 3;
		hole.Parent = hub;
		AddCorner(hole, 999);
		AddStroke(hole, 2, DARK_OUTLINE);
	} else if (kind === "Pickup") {
		// Crisp white cartoon open grabbing hand (zero Unicode font issues!)
		const palm = new Instance("Frame");
		palm.Position = new UDim2(0.2, 0, 0.44, 0);
		palm.Size = new UDim2(0.6, 0, 0.44, 0);
		palm.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		palm.BorderSizePixel = 0;
		palm.ZIndex = z + 2;
		palm.Parent = wrap;
		AddCorner(palm, 6);
		const fingers = [
			{ x: 0.2, y: 0.14, w: 0.14, h: 0.4 },
			{ x: 0.36, y: 0.08, w: 0.14, h: 0.46 },
			{ x: 0.52, y: 0.1, w: 0.14, h: 0.44 },
			{ x: 0.68, y: 0.2, w: 0.13, h: 0.36 },
			{ x: 0.06, y: 0.42, w: 0.2, h: 0.28 },
		];
		for (const f of fingers) {
			const fp = new Instance("Frame");
			fp.Position = new UDim2(f.x, 0, f.y, 0);
			fp.Size = new UDim2(f.w, 0, f.h, 0);
			fp.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
			fp.BorderSizePixel = 0;
			fp.ZIndex = z + 1;
			fp.Parent = wrap;
			AddCorner(fp, 999);
		}
	} else if (kind === "Drop") {
		// Crisp white downward arrow + drop tray line (matches reference Drop icon!)
		const stem = new Instance("Frame");
		stem.AnchorPoint = new Vector2(0.5, 0);
		stem.Position = new UDim2(0.5, 0, 0.1, 0);
		stem.Size = new UDim2(0.24, 0, 0.46, 0);
		stem.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		stem.BorderSizePixel = 0;
		stem.ZIndex = z + 1;
		stem.Parent = wrap;
		AddCorner(stem, 3);

		const leftWing = new Instance("Frame");
		leftWing.Position = new UDim2(0.22, 0, 0.42, 0);
		leftWing.Size = new UDim2(0.36, 0, 0.18, 0);
		leftWing.Rotation = 42;
		leftWing.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		leftWing.BorderSizePixel = 0;
		leftWing.ZIndex = z + 1;
		leftWing.Parent = wrap;
		AddCorner(leftWing, 3);

		const rightWing = new Instance("Frame");
		rightWing.Position = new UDim2(0.42, 0, 0.42, 0);
		rightWing.Size = new UDim2(0.36, 0, 0.18, 0);
		rightWing.Rotation = -42;
		rightWing.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		rightWing.BorderSizePixel = 0;
		rightWing.ZIndex = z + 1;
		rightWing.Parent = wrap;
		AddCorner(rightWing, 3);

		const tray = new Instance("Frame");
		tray.AnchorPoint = new Vector2(0.5, 1);
		tray.Position = new UDim2(0.5, 0, 0.92, 0);
		tray.Size = new UDim2(0.76, 0, 0.16, 0);
		tray.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		tray.BorderSizePixel = 0;
		tray.ZIndex = z + 1;
		tray.Parent = wrap;
		AddCorner(tray, 4);
	} else if (kind === "Throw") {
		// Crisp white flying paper-plane / motion arrow (matches reference Throw icon!)
		const shaft = new Instance("Frame");
		shaft.AnchorPoint = new Vector2(0.5, 0.5);
		shaft.Position = new UDim2(0.48, 0, 0.52, 0);
		shaft.Size = new UDim2(0.72, 0, 0.22, 0);
		shaft.Rotation = -35;
		shaft.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		shaft.BorderSizePixel = 0;
		shaft.ZIndex = z + 1;
		shaft.Parent = wrap;
		AddCorner(shaft, 4);

		const topTip = new Instance("Frame");
		topTip.Position = new UDim2(0.44, 0, 0.18, 0);
		topTip.Size = new UDim2(0.44, 0, 0.18, 0);
		topTip.Rotation = 0;
		topTip.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		topTip.BorderSizePixel = 0;
		topTip.ZIndex = z + 2;
		topTip.Parent = wrap;
		AddCorner(topTip, 4);

		const sideTip = new Instance("Frame");
		sideTip.Position = new UDim2(0.68, 0, 0.18, 0);
		sideTip.Size = new UDim2(0.18, 0, 0.44, 0);
		sideTip.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		sideTip.BorderSizePixel = 0;
		sideTip.ZIndex = z + 2;
		sideTip.Parent = wrap;
		AddCorner(sideTip, 4);
	} else if (kind === "Bowls") {
		const b = new Instance("Frame");
		b.Position = new UDim2(0.1, 0, 0.34, 0);
		b.Size = new UDim2(0.8, 0, 0.54, 0);
		b.BackgroundColor3 = Color3.fromRGB(255, 252, 245);
		b.ZIndex = z + 1;
		b.Parent = wrap;
		AddCorner(b, 9);
		AddStroke(b, 2, DARK_OUTLINE);
		const s = new Instance("Frame");
		s.Position = new UDim2(0.12, 0, 0.14, 0);
		s.Size = new UDim2(0.76, 0, 0.34, 0);
		s.BackgroundColor3 = Color3.fromRGB(255, 136, 22);
		s.ZIndex = z + 2;
		s.Parent = b;
		AddCorner(s, 999);
	} else if (kind === "Effects") {
		// Crisp 4-point sparkle icon made from clean Frames
		const vBar = new Instance("Frame");
		vBar.AnchorPoint = new Vector2(0.5, 0.5);
		vBar.Position = new UDim2(0.5, 0, 0.5, 0);
		vBar.Size = new UDim2(0.22, 0, 0.8, 0);
		vBar.BackgroundColor3 = Color3.fromRGB(255, 246, 198);
		vBar.BorderSizePixel = 0;
		vBar.ZIndex = z + 1;
		vBar.Parent = wrap;
		AddCorner(vBar, 999);
		const hBar = new Instance("Frame");
		hBar.AnchorPoint = new Vector2(0.5, 0.5);
		hBar.Position = new UDim2(0.5, 0, 0.5, 0);
		hBar.Size = new UDim2(0.8, 0, 0.22, 0);
		hBar.BackgroundColor3 = Color3.fromRGB(255, 246, 198);
		hBar.BorderSizePixel = 0;
		hBar.ZIndex = z + 1;
		hBar.Parent = wrap;
		AddCorner(hBar, 999);
	} else if (kind === "Trails") {
		const trailYs = [0.24, 0.46, 0.68];
		for (let i = 0; i < trailYs.size(); i++) {
			const yOff = trailYs[i];
			const ln = new Instance("Frame");
			ln.Position = new UDim2(0.1 + i * 0.08, 0, yOff, 0);
			ln.Size = new UDim2(0.72 - i * 0.1, 0, 0.14, 0);
			ln.Rotation = -10;
			ln.BackgroundColor3 = Color3.fromRGB(186, 236, 255);
			ln.BorderSizePixel = 0;
			ln.ZIndex = z + 1;
			ln.Parent = wrap;
			AddCorner(ln, 999);
		}
	} else if (kind === "Emotes") {
		const face = new Instance("Frame");
		face.Position = new UDim2(0.12, 0, 0.12, 0);
		face.Size = new UDim2(0.76, 0, 0.76, 0);
		face.BackgroundColor3 = Color3.fromRGB(255, 252, 245);
		face.ZIndex = z + 1;
		face.Parent = wrap;
		AddCorner(face, 999);
		AddStroke(face, 2, DARK_OUTLINE);
		// Cute two eyes + smile
		for (const ex of [0.28, 0.6]) {
			const eye = new Instance("Frame");
			eye.Position = new UDim2(ex, 0, 0.3, 0);
			eye.Size = new UDim2(0.14, 0, 0.16, 0);
			eye.BackgroundColor3 = Color3.fromRGB(54, 42, 72);
			eye.BorderSizePixel = 0;
			eye.ZIndex = z + 2;
			eye.Parent = face;
			AddCorner(eye, 999);
		}
		const smile = new Instance("Frame");
		smile.Position = new UDim2(0.26, 0, 0.62, 0);
		smile.Size = new UDim2(0.48, 0, 0.14, 0);
		smile.BackgroundColor3 = Color3.fromRGB(54, 42, 72);
		smile.BorderSizePixel = 0;
		smile.ZIndex = z + 2;
		smile.Parent = face;
		AddCorner(smile, 999);
	}

	return wrap;
}

// Live 3D ViewportFrame rendering an actual SoupBuilder Bowl + Golden-Orange Soup!
// The Studio source returned three Lua values (viewport, bowl, camera); the
// roblox-ts port returns a tuple in that same order so callers can destructure
// the same way without losing the camera reference used for the Locker spin.
function BuildBowlViewport(
	parent: Instance,
	skinId?: string,
	soupStyleId?: string,
	sizeUDim?: UDim2,
	posUDim?: UDim2,
	zIndex?: number,
): [ViewportFrame, Model, Camera] {
	const vp = new Instance("ViewportFrame");
	vp.Name = "BowlViewport";
	vp.BackgroundTransparency = 1;
	vp.Size = sizeUDim ?? new UDim2(1, 0, 1, 0);
	vp.Position = posUDim ?? new UDim2(0, 0, 0, 0);
	vp.Ambient = Color3.fromRGB(235, 224, 212);
	vp.LightColor = Color3.fromRGB(255, 248, 236);
	vp.LightDirection = new Vector3(-0.6, -1.0, -0.5);
	vp.ZIndex = zIndex ?? parentZIndex(parent, 1);
	vp.Parent = parent;

	const world = new Instance("WorldModel");
	world.Parent = vp;

	const bowl = createHollowBowlModel(skinId ?? "ClassicCeramic");
	bowl.Parent = world;
	const root = bowl.PrimaryPart;
	if (root !== undefined) {
		root.Anchored = true;
		root.CFrame = new CFrame(0, 0, 0);
		const liq = createLiquidVisualModel(root, soupStyleId ?? "TomatoClassic");
		liq.Parent = world;
		updateLiquidVisual(liq, root.CFrame, 94, 0.04, -0.03, 0, 0.8, 0, 0, 0.25);
	}

	const cam = new Instance("Camera");
	cam.FieldOfView = 34;
	cam.CFrame = CFrame.lookAt(new Vector3(0, 2.55, 3.25), new Vector3(0, 0.44, 0));
	cam.Parent = vp;
	vp.CurrentCamera = cam;

	return [vp, bowl, cam];
}

export const Theme = {
	DARK_OUTLINE,
	DEEP_MAROON,
	CREAM_RIM,
	DARK_SLATE_TOP,
	DARK_SLATE_BOT,
	DARK_WARM_TOP,
	DARK_WARM_BOT,
	RED_TOP,
	RED_BOT,
	YELLOW_TOP,
	YELLOW_BOT,
	GREEN_TOP,
	GREEN_BOT,
	PURPLE_TOP,
	PURPLE_BOT,
	BLUE_TOP,
	BLUE_BOT,
	SURFACE,
	PANEL,
	CARD,
	TROUGH,
	BORDER,
	TEXT_SECONDARY,
	TEXT_DISABLED,
	RED,
	ERROR,
	BLUE,
	GREEN,
	GOLD,
	ORANGE,
	VIOLET,
	CYAN,
	AddCorner,
	AddStroke,
	AddGradient,
	AddGloss,
	MakeText,
	BuildChefHatIcon,
	BuildClockIcon,
	BuildHandIcon,
	BuildCrownIcon,
	BuildCheckBadge,
	BuildTrophyIcon,
	BuildGameLogo,
	BuildIcon,
	BuildBowlViewport,
};
