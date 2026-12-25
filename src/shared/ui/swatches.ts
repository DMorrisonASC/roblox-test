import { illustrate } from "shared/ui/illustrations";
import { colorForPower, Rarity } from "shared/shopConfig";
import { chunkyDarkTheme } from "shared/ui/theme";

// Placeholder. The store and inventory have no imported power or coin art in
// this checkout. Round icons look like the reference project's sphere tokens,
// while this game's rewards are undecided powers/buffs, so a power is a
// rounded square token: dark rim, saturated face, and a small pill highlight.
// The layered Frames stay inside the same hand-built chunky vocabulary as the
// sheet. When real art lands, this module is the single seam to replace in
// every card, preview and price row.

const ROUND = new UDim(1, 0);
const RIM_FRACTION = 0.08;
const MIN_RIM_PIXELS = 1;
const CORNER_FRACTION = 0.28;
const MIN_CORNER_PIXELS = 4;
const HIGHLIGHT_TRANSPARENCY = 0.9;
const COIN_RIM_COLOR = Color3.fromRGB(154, 100, 20);
const COIN_STAMP_COLOR = Color3.fromRGB(214, 157, 46);
const COIN_SHINE_COLOR = Color3.fromRGB(255, 248, 210);
const WHITE = Color3.fromRGB(255, 255, 255);

function scaleColor(color: Color3, factor: number): Color3 {
	return Color3.fromRGB(
		math.clamp(math.floor(color.R * 255 * factor + 0.5), 0, 255),
		math.clamp(math.floor(color.G * 255 * factor + 0.5), 0, 255),
		math.clamp(math.floor(color.B * 255 * factor + 0.5), 0, 255),
	);
}

function fullRoundCorner(parent: Instance): void {
	const corner = new Instance("UICorner");
	corner.CornerRadius = ROUND;
	corner.Parent = parent;
}

function roundedCorner(parent: Instance, radius: number): void {
	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, radius);
	corner.Parent = parent;
}

export interface PowerTokenOptions {
	readonly parent: Instance;
	readonly powerId?: string;
	readonly rarity: Rarity;
	readonly size: number;
	readonly zIndex: number;
	/**
	 * Cards and the detail preview centre the token inside an art well, while
	 * a fusion row's token is a normal child of a horizontal list. Centring is
	 * the default because most call sites are overlays; a layout child opts
	 * out so the list owns its position and its layout order.
	 */
	readonly centered?: boolean;
	readonly layoutOrder?: number;
}

export interface PowerToken {
	readonly frame: Frame;
	readonly setPower: (powerId: string | undefined, rarity: Rarity) => void;
}

export function createPowerToken(options: PowerTokenOptions): PowerToken {
	const theme = chunkyDarkTheme();
	const rimPixels = math.max(MIN_RIM_PIXELS, math.floor(options.size * RIM_FRACTION));
	const cornerPixels = math.max(MIN_CORNER_PIXELS, math.floor(options.size * CORNER_FRACTION));
	const coreCornerPixels = math.max(2, cornerPixels - rimPixels);

	const frame = new Instance("Frame");
	frame.Name = "PowerToken";
	if (options.centered !== false) {
		frame.AnchorPoint = new Vector2(0.5, 0.5);
		frame.Position = UDim2.fromScale(0.5, 0.5);
	}
	frame.Size = UDim2.fromOffset(options.size, options.size);
	frame.BorderSizePixel = 0;
	frame.ZIndex = options.zIndex;
	if (options.layoutOrder !== undefined) {
		frame.LayoutOrder = options.layoutOrder;
	}
	frame.Parent = options.parent;
	roundedCorner(frame, cornerPixels);

	const core = new Instance("Frame");
	core.Name = "Core";
	core.Position = UDim2.fromOffset(rimPixels, rimPixels);
	core.Size = new UDim2(1, -rimPixels * 2, 1, -rimPixels * 2);
	core.BorderSizePixel = 0;
	core.ZIndex = options.zIndex + 1;
	core.Parent = frame;
	roundedCorner(core, coreCornerPixels);

	const highlight = new Instance("Frame");
	highlight.Name = "Highlight";
	highlight.AnchorPoint = new Vector2(0.5, 0.5);
	highlight.Position = UDim2.fromScale(0.36, 0.3);
	highlight.Size = UDim2.fromScale(0.34, 0.22);
	highlight.BackgroundColor3 = WHITE;
	highlight.BackgroundTransparency = HIGHLIGHT_TRANSPARENCY;
	highlight.BorderSizePixel = 0;
	highlight.ZIndex = options.zIndex + 2;
	highlight.Parent = core;
	fullRoundCorner(highlight);

	// A silhouette inside the token distinguishes items even when their
	// catalogue colours are close. Update the existing mark on selection so
	// the detail view and Fusion slots never retain the previous item's icon.
	// Draw at token scale instead of relying on a font's optional symbol
	// coverage. Small Fusion tokens and large detail art share the same shapes.
	let shown: string | undefined;
	const setPower = (powerId: string | undefined, rarity: Rarity): void => {
		const fill =
			powerId !== undefined ? (colorForPower(powerId) ?? theme.colors.rarity[rarity]) : theme.colors.textDisabled;
		// A darker rim gives the token a silhouette against both the tinted art
		// wash and the trough preview without adding a second outline to the
		// enclosing card. The highlight stays soft: at card size a hard white
		// specular reads as a separate dot rather than a sheen.
		frame.BackgroundColor3 = scaleColor(fill, 0.62);
		if (shown !== powerId) {
			shown = powerId;
			core.FindFirstChild("Illustration")?.Destroy();
			if (powerId !== undefined) {
				illustrate(core, powerId, math.floor(options.size * 0.72), options.zIndex + 3, fill);
			}
		}
		core.BackgroundColor3 = fill;
	};
	setPower(options.powerId, options.rarity);

	return { frame, setPower };
}

export interface CoinIconOptions {
	readonly parent: Instance;
	readonly size: number;
	readonly layoutOrder: number;
	readonly zIndex: number;
}

/**
 * A coin built from the same layered geometry as the power tokens: a dark
 * amber rim, bright gold face, muted centre stamp and small shine. The rim is
 * what keeps the icon legible when it sits on a saturated purchase button
 * instead of a dark trough pill.
 */
export function createCoinIcon(options: CoinIconOptions): Frame {
	const theme = chunkyDarkTheme();
	const rimPixels = math.max(MIN_RIM_PIXELS, math.floor(options.size * 0.1));

	const coin = new Instance("Frame");
	coin.Name = "Coin";
	coin.Size = UDim2.fromOffset(options.size, options.size);
	coin.BackgroundColor3 = COIN_RIM_COLOR;
	coin.BorderSizePixel = 0;
	coin.LayoutOrder = options.layoutOrder;
	coin.ZIndex = options.zIndex;
	coin.Parent = options.parent;
	fullRoundCorner(coin);

	const face = new Instance("Frame");
	face.Name = "Face";
	face.Position = UDim2.fromOffset(rimPixels, rimPixels);
	face.Size = new UDim2(1, -rimPixels * 2, 1, -rimPixels * 2);
	face.BackgroundColor3 = theme.colors.coin;
	face.BorderSizePixel = 0;
	face.ZIndex = options.zIndex + 1;
	face.Parent = coin;
	fullRoundCorner(face);

	const stamp = new Instance("Frame");
	stamp.Name = "Stamp";
	stamp.AnchorPoint = new Vector2(0.5, 0.5);
	stamp.Position = UDim2.fromScale(0.5, 0.5);
	stamp.Size = UDim2.fromScale(0.46, 0.46);
	stamp.BackgroundColor3 = COIN_STAMP_COLOR;
	stamp.BorderSizePixel = 0;
	stamp.ZIndex = options.zIndex + 2;
	stamp.Parent = face;
	fullRoundCorner(stamp);

	const shine = new Instance("Frame");
	shine.Name = "Shine";
	shine.AnchorPoint = new Vector2(0.5, 0.5);
	shine.Position = UDim2.fromScale(0.32, 0.28);
	shine.Size = UDim2.fromScale(0.24, 0.16);
	shine.BackgroundColor3 = COIN_SHINE_COLOR;
	shine.BackgroundTransparency = 0.3;
	shine.BorderSizePixel = 0;
	shine.ZIndex = options.zIndex + 3;
	shine.Parent = face;
	fullRoundCorner(shine);

	return coin;
}
