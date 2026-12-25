import { chunkyDarkTheme } from "shared/ui/theme";

// Native UI elevation. UIShadow is a modifier child of the GuiObject it
// shadows, not a GuiObject itself: moving or resizing the parent moves the
// shadow with it, UICorner shapes it automatically, and it is invisible to
// UIListLayout/UIGridLayout and AutomaticSize. That removes the failure mode
// of the old sibling shadow plates, where a face could grow, shrink or move
// independently and leave its plate stranded behind it.

export type Elevation = "flat" | "control" | "rail" | "overlay";

interface ElevationSpec {
	readonly enabled: boolean;
	readonly blurRadius: UDim;
	readonly offset: UDim2;
	readonly spread: UDim2;
	readonly color: Color3;
	readonly transparency: number;
}

// Placeholder. Starting elevation values for the Chunky Arcade look. Controls
// and rail cards use a hard offset with no blur to echo the hand-cut chunky
// plate; the top-level sheet gets the only soft shadow because it is a
// floating overlay rather than a pressable slab. These are tuning values, not
// visual facts to preserve blindly if Studio reads differently.
const THEME_SHADOW = chunkyDarkTheme().colors.shadow;
const ZERO_OFFSET = UDim2.fromOffset(0, 0);
const ZERO_SPREAD = UDim2.fromOffset(0, 0);

export const ELEVATION_LEVELS: Record<Elevation, ElevationSpec> = {
	flat: {
		enabled: false,
		blurRadius: new UDim(0, 0),
		offset: ZERO_OFFSET,
		spread: ZERO_SPREAD,
		color: THEME_SHADOW,
		transparency: 1,
	},
	control: {
		enabled: true,
		blurRadius: new UDim(0, 0),
		offset: UDim2.fromOffset(3, 3),
		spread: ZERO_SPREAD,
		color: THEME_SHADOW,
		transparency: 0.28,
	},
	rail: {
		enabled: true,
		blurRadius: new UDim(0, 0),
		offset: UDim2.fromOffset(4, 4),
		spread: ZERO_SPREAD,
		color: THEME_SHADOW,
		transparency: 0.28,
	},
	overlay: {
		enabled: true,
		blurRadius: new UDim(0, 16),
		offset: UDim2.fromOffset(0, 6),
		spread: ZERO_SPREAD,
		color: THEME_SHADOW,
		transparency: 0.54,
	},
};

const SHADOW_NAME = "ElevationShadow";

/**
 * The one place the shop creates a UIShadow. Attach it to the frame that
 * defines the geometry and corner to follow: a control's face, a rail card's
 * front, or a panel's positioned wrapper (whose matching UICorner exists only
 * to shape the shadow while its surface keeps any content clipping).
 *
 * The elevation table's colour is the theme's dark ink. Controls may pass the
 * caller's darker same-hue colour as an override so a card still casts a
 * coloured chunky shadow rather than a neutral black one; the override exists
 * so callers never need to hand-create a second UIShadow.
 *
 * Calling this repeatedly for the same frame updates the existing modifier
 * instead of stacking duplicates. Only base shape shadows are configured here:
 * Inset and Mode.Text are deliberately left at their released shape defaults
 * because the shop uses neither insets nor text shadows.
 */
export function applyElevation(frame: GuiObject, level: Elevation, colorOverride?: Color3): UIShadow {
	const spec = ELEVATION_LEVELS[level];
	const existing = frame.FindFirstChild(SHADOW_NAME);
	let shadow: UIShadow;

	if (existing !== undefined && existing.IsA("UIShadow")) {
		shadow = existing;
	} else {
		shadow = new Instance("UIShadow");
		shadow.Name = SHADOW_NAME;
		shadow.Parent = frame;
	}

	shadow.Mode = Enum.ApplyShadowMode.Shape;
	shadow.Inset = false;
	shadow.ShowBehindParent = true;
	shadow.Enabled = spec.enabled;
	shadow.BlurRadius = spec.blurRadius;
	shadow.Offset = spec.offset;
	shadow.Spread = spec.spread;
	shadow.Color = colorOverride ?? spec.color;
	shadow.Transparency = spec.transparency;

	return shadow;
}
