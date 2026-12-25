import { COMPACT_SHEET, SHEET_ACTION, WIDE_SHEET } from "shared/ui/layoutMetrics";
import { illustrate } from "shared/ui/illustrations";
import { addChunkyRing, applyChunkyChrome, dimChunkyChrome, shadowOf } from "shared/ui/chunky-chrome";
import { buildChunkyPanel } from "shared/ui/chunky-panel";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, PANEL_TYPE, SPACING } from "shared/ui/scale";
import { createCoinIcon, createPowerToken } from "shared/ui/swatches";
import { createLabel } from "shared/ui/text";
import { chunkyDarkTheme } from "shared/ui/theme";
import { applyPanelScale, onSheetLayout } from "shared/ui/ui-scale";
import {
	COIN_CHEST_COST,
	ChestOdd,
	coinChestOdds,
	formatCoins,
	formatPercent,
	MAX_BULK_OPEN,
	perPowerPercent,
	PLACEHOLDER_COIN_BALANCE,
	POWER_POOL,
	powerName,
	premiumChestOdds,
	RARITIES,
	Rarity,
	RARITY_WEIGHTS,
	rarityLabel,
	ROBUX_CHEST_WEIGHTS,
	ROBUX_CHEST_PRICE,
	ROBUX_CHEST_BUNDLE_PRICE,
} from "shared/shopConfig";

// Placeholder. Store geometry from the shipped Chunky Arcade composition.
// The store is auto-height and 880 px wide; the fixed inventory sheet is
// defined beside its own builder. Fixed values are design-size tokens, then
// the whole composition is drawn through one UIScale.
const STORE_MAX_WIDTH = WIDE_SHEET;
const SHEET_INSET = SPACING.md;
const BAND_GAP = SPACING.xs + 2;
const HEADER_HEIGHT = SHEET_ACTION + SPACING.sm;
const SECTION_TITLE_HEIGHT = 24;
const PREVIEW_ROW_HEIGHT = 116;
const CHEST_SQUARE = 108;
const PRIZE_HEADER_HEIGHT = SHEET_ACTION;
const PRIZE_HEADER_VIEW_ALL_WIDTH = 96;
const SHELF_HEIGHT = 82;
const CARD_WIDTH = 100;
const CARD_HEIGHT = 78;
const CARD_ART = 46;
const BUTTON_ROW_HEIGHT = SHEET_ACTION;
const COIN_SIZE = 20;
const SHELF_SCROLL_SPEED = 26;
const SECTION_STROKE_THICKNESS = 1;
const HAIRLINE = 1;
const STORE_Z_INDEX = 5;
const BAND_Z_INDEX = STORE_Z_INDEX + 2;
const CONTROL_Z_INDEX = STORE_Z_INDEX + 3;
const LABEL_Z_INDEX = STORE_Z_INDEX + 5;
const PRIZE_GRID_VIEWPORT_FRACTION = 0.42;
const PRIZE_GRID_MIN_HEIGHT = 180;
const PRIZE_GRID_MAX_HEIGHT = 340;
const PRIZE_CARD_WIDTH = 96;
const PRIZE_CARD_HEIGHT = 100;
const PRIZE_CARD_ART = 52;
const PRIZE_CARD_SWATCH = 36;
const PRIZE_BACK_HEIGHT = SHEET_ACTION;
const PRIZE_BACK_WIDTH = 88;
const PRIZE_CHEST_BLOCK = 44;
const PRIZE_TITLE_HEIGHT = 22;
const ODDS_SEPARATOR = "  ·  ";
const SECTION_COLUMN_GAP = SPACING.sm;

type ChestKind = "coin" | "premium";

interface ChestSpec {
	readonly kind: ChestKind;
	readonly title: string;
	readonly rarities: Array<Rarity>;
	readonly weights: Record<Rarity, number>;
	readonly odds: Array<ChestOdd>;
}

interface PurchaseButton {
	readonly button: TextButton;
	readonly priceLabel: TextLabel;
	readonly price: number;
	readonly count: number;
	readonly coinPrice: boolean;
}

export interface StorePanelHandle {
	readonly frame: Frame;
	readonly update: (dt: number) => void;
}

function chestSpec(kind: ChestKind): ChestSpec {
	if (kind === "premium") {
		return {
			kind,
			title: "Premium Chest",
			rarities: ["rare", "epic", "legendary"],
			weights: ROBUX_CHEST_WEIGHTS,
			odds: premiumChestOdds(),
		};
	}
	return {
		kind,
		title: "Coin Chest",
		rarities: [RARITIES[0], RARITIES[1], RARITIES[2], RARITIES[3]],
		weights: RARITY_WEIGHTS,
		odds: coinChestOdds(),
	};
}

export function buildStorePanel(parent: Instance, onClose: () => void): StorePanelHandle {
	const theme = chunkyDarkTheme();
	const shelves = new Array<ScrollingFrame>();
	const purchaseButtons = new Array<PurchaseButton>();
	const prizeCards = new Array<TextButton>();

	let storeContent: Frame | undefined;
	let prizeView: Frame | undefined;
	let prizeGrid: ScrollingFrame | undefined;
	let prizeEmpty: TextLabel | undefined;
	let prizeChestBlock: Frame | undefined;
	let prizeChestName: TextLabel | undefined;
	let prizeOddsLabel: TextLabel | undefined;
	let prizeCountLabel: TextLabel | undefined;
	let statusLabel: TextLabel | undefined;
	let expandedChest: ChestKind | undefined;
	let lastPrizeButton: TextButton | undefined;
	const focus = game.GetService("GuiService");
	const input = game.GetService("UserInputService");

	const coinBalance = PLACEHOLDER_COIN_BALANCE;

	const setStatus = (message: string) => {
		if (statusLabel !== undefined) {
			statusLabel.Text = message;
		}
	};

	const panel = buildChunkyPanel({
		name: "Store",
		parent,
		size: UDim2.fromOffset(STORE_MAX_WIDTH, 0),
		autoHeight: true,
		cornerRadius: SPACING.md,
		// The safe-area viewport owns clipping and vertical overflow.
		clipsDescendants: false,
		zIndex: STORE_Z_INDEX,
	});
	// The controller owns visibility. Keeping the frame hidden while it is
	// being built prevents a half-built sheet from flashing as a blank charcoal
	// rectangle if a future content builder throws.
	panel.frame.Visible = false;
	const surface = panel.surface;
	applyPanelScale(panel.frame);

	const surfaceLayout = new Instance("UIListLayout");
	surfaceLayout.FillDirection = Enum.FillDirection.Vertical;
	surfaceLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	surfaceLayout.Padding = new UDim(0, BAND_GAP);
	surfaceLayout.Parent = surface;

	const surfacePadding = new Instance("UIPadding");
	surfacePadding.PaddingTop = new UDim(0, SHEET_INSET);
	surfacePadding.PaddingBottom = new UDim(0, SHEET_INSET);
	surfacePadding.PaddingLeft = new UDim(0, SHEET_INSET);
	surfacePadding.PaddingRight = new UDim(0, SHEET_INSET);
	surfacePadding.Parent = surface;

	const buildHeader = () => {
		const header = new Instance("Frame");
		header.Name = "Header";
		header.Size = new UDim2(1, 0, 0, HEADER_HEIGHT);
		header.BackgroundTransparency = 1;
		header.BorderSizePixel = 0;
		header.LayoutOrder = 1;
		header.ZIndex = BAND_Z_INDEX;
		header.Parent = surface;

		const layout = new Instance("UIListLayout");
		layout.FillDirection = Enum.FillDirection.Horizontal;
		layout.VerticalAlignment = Enum.VerticalAlignment.Center;
		layout.SortOrder = Enum.SortOrder.LayoutOrder;
		layout.Padding = new UDim(0, SPACING.sm);
		layout.Parent = header;

		const title = createLabel({
			name: "Title",
			text: "Store",
			font: Enum.Font.FredokaOne,
			size: new UDim2(0, 0, 1, 0),
			textSize: 26,
			color: theme.colors.gold,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: header,
		});
		title.AutomaticSize = Enum.AutomaticSize.X;
		title.TextYAlignment = Enum.TextYAlignment.Center;

		const spacer = new Instance("Frame");
		spacer.Name = "Spacer";
		spacer.Size = new UDim2(0, 0, 1, 0);
		spacer.BackgroundTransparency = 1;
		spacer.LayoutOrder = 2;
		spacer.Parent = header;
		const spacerFlex = new Instance("UIFlexItem");
		spacerFlex.FlexMode = Enum.UIFlexMode.Fill;
		spacerFlex.Parent = spacer;

		const pill = new Instance("Frame");
		pill.Name = "Coins";
		pill.Size = new UDim2(0, 0, 0, COIN_SIZE + SPACING.md);
		pill.AutomaticSize = Enum.AutomaticSize.X;
		pill.BackgroundColor3 = theme.paint.trough.color;
		pill.BackgroundTransparency = 0;
		pill.BorderSizePixel = 0;
		pill.LayoutOrder = 3;
		pill.ZIndex = BAND_Z_INDEX;
		pill.Parent = header;

		const pillCorner = new Instance("UICorner");
		pillCorner.CornerRadius = new UDim(0, SPACING.sm);
		pillCorner.Parent = pill;

		const pillPadding = new Instance("UIPadding");
		pillPadding.PaddingLeft = new UDim(0, SPACING.sm);
		pillPadding.PaddingRight = new UDim(0, SPACING.sm);
		pillPadding.Parent = pill;

		const pillLayout = new Instance("UIListLayout");
		pillLayout.FillDirection = Enum.FillDirection.Horizontal;
		pillLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		pillLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		pillLayout.Padding = new UDim(0, SPACING.xs);
		pillLayout.Parent = pill;

		createCoinIcon({ parent: pill, size: COIN_SIZE, layoutOrder: 1, zIndex: LABEL_Z_INDEX });
		const balance = createLabel({
			name: "Balance",
			text: formatCoins(coinBalance),
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.h6.size,
			color: theme.colors.textPrimary,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX + 1,
			parent: pill,
		});
		balance.AutomaticSize = Enum.AutomaticSize.X;
		balance.TextYAlignment = Enum.TextYAlignment.Center;

		const close = new Instance("TextButton");
		close.Name = "Close";
		close.Size = UDim2.fromOffset(SHEET_ACTION, SHEET_ACTION);
		close.LayoutOrder = 4;
		close.BorderSizePixel = 0;
		close.AutoButtonColor = false;
		close.Text = "";
		close.ZIndex = CONTROL_Z_INDEX;
		close.Parent = header;
		applyChunkyChrome(close, {
			color: theme.paint.trough.color,
			shadowColor: shadowOf(theme.paint.trough.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
			label: {
				text: "X",
				textSize: PANEL_TYPE.h6.size,
				color: theme.colors.textPrimary,
				font: FONT,
				zIndex: LABEL_Z_INDEX,
			},
		});
		attachPressFeedback(close);
		close.Activated.Connect(onClose);
	};

	const buildStatRow = (statParent: Instance, rarity: Rarity, percent: number, order: number) => {
		const row = new Instance("Frame");
		row.Name = `Stat_${rarity}`;
		row.Size = new UDim2(1, 0, 0, PANEL_TYPE.body2.size + SPACING.xs);
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = order;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = statParent;

		const rowLayout = new Instance("UIListLayout");
		rowLayout.FillDirection = Enum.FillDirection.Horizontal;
		rowLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		rowLayout.Parent = row;

		const label = createLabel({
			name: "Rarity",
			text: rarityLabel(rarity),
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.textSecondary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: row,
		});
		label.TextYAlignment = Enum.TextYAlignment.Center;
		const labelFlex = new Instance("UIFlexItem");
		labelFlex.FlexMode = Enum.UIFlexMode.Fill;
		labelFlex.Parent = label;

		const value = createLabel({
			name: "Percent",
			text: formatPercent(percent),
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.rarity[rarity],
			xAlignment: Enum.TextXAlignment.Right,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: row,
		});
		value.AutomaticSize = Enum.AutomaticSize.X;
		value.TextYAlignment = Enum.TextYAlignment.Center;
	};

	const buildPreviewRow = (sectionParent: Instance, order: number, spec: ChestSpec) => {
		const row = new Instance("Frame");
		row.Name = "PreviewRow";
		row.Size = new UDim2(1, 0, 0, PREVIEW_ROW_HEIGHT);
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = order;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = sectionParent;

		const layout = new Instance("UIListLayout");
		layout.FillDirection = Enum.FillDirection.Horizontal;
		layout.VerticalAlignment = Enum.VerticalAlignment.Center;
		layout.SortOrder = Enum.SortOrder.LayoutOrder;
		layout.Padding = new UDim(0, SPACING.md);
		layout.Parent = row;

		const preview = new Instance("Frame");
		preview.Name = "ChestPreview";
		preview.Size = UDim2.fromOffset(CHEST_SQUARE, CHEST_SQUARE);
		preview.BackgroundColor3 = theme.paint.trough.color;
		preview.BackgroundTransparency = 0;
		preview.BorderSizePixel = 0;
		preview.LayoutOrder = 1;
		preview.ZIndex = BAND_Z_INDEX;
		preview.Parent = row;

		const previewCorner = new Instance("UICorner");
		previewCorner.CornerRadius = new UDim(0, SPACING.sm);
		previewCorner.Parent = preview;

		const previewStroke = new Instance("UIStroke");
		previewStroke.Color = theme.colors.border;
		previewStroke.Thickness = HAIRLINE;
		previewStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
		previewStroke.Parent = preview;

		illustrate(preview, spec.kind, CHEST_SQUARE - SPACING.sm, LABEL_Z_INDEX);

		const stats = new Instance("Frame");
		stats.Name = "RarityStats";
		stats.Size = new UDim2(1, -CHEST_SQUARE - SPACING.md, 1, 0);
		stats.BackgroundTransparency = 1;
		stats.BorderSizePixel = 0;
		stats.LayoutOrder = 2;
		stats.ZIndex = BAND_Z_INDEX;
		stats.Parent = row;

		const statsLayout = new Instance("UIListLayout");
		statsLayout.FillDirection = Enum.FillDirection.Vertical;
		statsLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		statsLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		statsLayout.Padding = new UDim(0, SPACING.xs);
		statsLayout.Parent = stats;

		for (let index = 0; index < spec.odds.size(); index++) {
			buildStatRow(stats, spec.odds[index].rarity, spec.odds[index].percent, index + 1);
		}
	};

	const buildPrizeHeaderRow = (sectionParent: Instance, order: number, kind: ChestKind) => {
		const row = new Instance("Frame");
		row.Name = "PrizeHeader";
		row.Size = new UDim2(1, 0, 0, PRIZE_HEADER_HEIGHT);
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = order;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = sectionParent;

		const layout = new Instance("UIListLayout");
		layout.FillDirection = Enum.FillDirection.Horizontal;
		layout.VerticalAlignment = Enum.VerticalAlignment.Center;
		layout.SortOrder = Enum.SortOrder.LayoutOrder;
		layout.Parent = row;

		const left = createLabel({
			name: "PrizePreview",
			text: "Prize Preview",
			size: new UDim2(1, -PRIZE_HEADER_VIEW_ALL_WIDTH - SPACING.sm, 1, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.textPrimary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: row,
		});
		left.TextYAlignment = Enum.TextYAlignment.Center;

		const right = new Instance("Frame");
		right.Name = "Actions";
		right.Size = new UDim2(0, PRIZE_HEADER_VIEW_ALL_WIDTH, 1, 0);
		right.BackgroundTransparency = 1;
		right.BorderSizePixel = 0;
		right.LayoutOrder = 2;
		right.ZIndex = BAND_Z_INDEX;
		right.Parent = row;

		const rightLayout = new Instance("UIListLayout");
		rightLayout.FillDirection = Enum.FillDirection.Horizontal;
		rightLayout.HorizontalAlignment = Enum.HorizontalAlignment.Right;
		rightLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		rightLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		rightLayout.Parent = right;

		const viewAll = new Instance("TextButton");
		viewAll.Name = "ViewAll";
		viewAll.Size = UDim2.fromOffset(PRIZE_HEADER_VIEW_ALL_WIDTH, PRIZE_HEADER_HEIGHT);
		viewAll.BorderSizePixel = 0;
		viewAll.AutoButtonColor = false;
		viewAll.Text = "";
		viewAll.LayoutOrder = 1;
		viewAll.ZIndex = CONTROL_Z_INDEX;
		viewAll.Parent = right;
		applyChunkyChrome(viewAll, {
			color: theme.paint.trough.color,
			shadowColor: shadowOf(theme.paint.trough.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
			label: {
				text: "View All",
				textSize: PANEL_TYPE.body2.size,
				color: theme.colors.textPrimary,
				font: FONT,
				zIndex: LABEL_Z_INDEX,
			},
		});
		attachPressFeedback(viewAll);
		viewAll.Activated.Connect(() => {
			lastPrizeButton = viewAll;
			showPrizeView(kind);
		});
	};

	const buildPrizeShelf = (sectionParent: Instance, order: number): ScrollingFrame => {
		const shelf = new Instance("ScrollingFrame");
		shelf.Name = "PrizeShelf";
		shelf.Size = new UDim2(1, 0, 0, SHELF_HEIGHT);
		shelf.BackgroundColor3 = theme.paint.surface.color;
		shelf.BackgroundTransparency = 0;
		shelf.BorderSizePixel = 0;
		shelf.ClipsDescendants = true;
		shelf.ScrollBarThickness = 0;
		shelf.ScrollingDirection = Enum.ScrollingDirection.X;
		shelf.CanvasSize = UDim2.fromOffset(0, 0);
		shelf.AutomaticCanvasSize = Enum.AutomaticSize.X;
		shelf.ElasticBehavior = Enum.ElasticBehavior.Never;
		shelf.ScrollingEnabled = false;
		shelf.LayoutOrder = order;
		shelf.ZIndex = BAND_Z_INDEX;
		shelf.Parent = sectionParent;

		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(0, SPACING.sm);
		corner.Parent = shelf;

		const layout = new Instance("UIListLayout");
		layout.FillDirection = Enum.FillDirection.Horizontal;
		layout.VerticalAlignment = Enum.VerticalAlignment.Center;
		layout.SortOrder = Enum.SortOrder.LayoutOrder;
		layout.Padding = new UDim(0, SPACING.xs);
		layout.Parent = shelf;

		const padding = new Instance("UIPadding");
		padding.PaddingLeft = new UDim(0, SPACING.xs);
		padding.PaddingRight = new UDim(0, SPACING.xs);
		padding.Parent = shelf;

		shelves.push(shelf);
		return shelf;
	};

	const buildPrizeCard = (shelf: ScrollingFrame, powerId: string, rarity: Rarity, order: number, kind: ChestKind) => {
		const tint = theme.colors.rarity[rarity];
		const card = new Instance("TextButton");
		card.Name = `Prize_${powerId}_${order}`;
		card.Size = UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT);
		card.BorderSizePixel = 0;
		card.AutoButtonColor = false;
		card.Text = "";
		card.LayoutOrder = order;
		card.ZIndex = CONTROL_Z_INDEX;
		card.Parent = shelf;

		const chrome = applyChunkyChrome(card, {
			color: theme.paint.card.color,
			shadowColor: shadowOf(theme.paint.card.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
		});
		addChunkyRing(chrome.face, tint, HAIRLINE);

		const art = new Instance("Frame");
		art.Name = "Art";
		art.Size = new UDim2(1, -SPACING.xs * 2, 0, CARD_ART);
		art.Position = UDim2.fromOffset(SPACING.xs, SPACING.xs);
		art.BackgroundColor3 = tint;
		art.BackgroundTransparency = 0.84;
		art.BorderSizePixel = 0;
		art.ZIndex = chrome.face.ZIndex + 2;
		art.Parent = chrome.face;

		const artCorner = new Instance("UICorner");
		artCorner.CornerRadius = new UDim(0, SPACING.xs);
		artCorner.Parent = art;

		createPowerToken({ parent: art, powerId, rarity, size: 36, zIndex: art.ZIndex + 1 });

		const name = createLabel({
			name: "Name",
			text: powerName(powerId),
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.lineHeight),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textPrimary,
			xAlignment: Enum.TextXAlignment.Center,
			yAlignment: Enum.TextYAlignment.Center,
			truncate: true,
			zIndex: chrome.face.ZIndex + 4,
			parent: chrome.face,
		});
		name.AnchorPoint = new Vector2(0.5, 1);
		name.Position = UDim2.fromScale(0.5, 1);

		attachPressFeedback(card);
		card.Activated.Connect(() => showPrizeView(kind));
	};

	const fillPrizeShelf = (shelf: ScrollingFrame, spec: ChestSpec) => {
		let order = 1;
		for (let pass = 0; pass < 2; pass++) {
			for (const rarity of spec.rarities) {
				for (const powerId of POWER_POOL[rarity]) {
					buildPrizeCard(shelf, powerId, rarity, order, spec.kind);
					order++;
				}
			}
		}
	};

	const buildPurchaseButton = (
		row: Instance,
		kind: ChestKind,
		action: string,
		price: number,
		priceText: string,
		order: number,
		count: number,
	) => {
		const button = new Instance("TextButton");
		button.Name = `Open${count}`;
		button.Size = new UDim2(0.5, -SPACING.xs, 1, 0);
		button.BorderSizePixel = 0;
		button.AutoButtonColor = false;
		button.Text = "";
		button.LayoutOrder = order;
		button.ZIndex = CONTROL_Z_INDEX;
		button.Parent = row;

		const faceColor = kind === "premium" ? theme.colors.premium : theme.colors.accent;
		const chrome = applyChunkyChrome(button, {
			color: faceColor,
			shadowColor: shadowOf(faceColor),
			zIndex: CONTROL_Z_INDEX,
		});
		attachPressFeedback(button);
		button.Activated.Connect(() => setStatus("Preview build — purchases are not wired yet."));

		const faceLayout = new Instance("UIListLayout");
		faceLayout.FillDirection = Enum.FillDirection.Vertical;
		faceLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
		faceLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		faceLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		faceLayout.Padding = new UDim(0, SPACING.xs);
		faceLayout.Parent = chrome.face;

		createLabel({
			name: "Action",
			text: action,
			size: new UDim2(1, 0, 0, PANEL_TYPE.body1.size),
			textSize: PANEL_TYPE.body1.size,
			color: theme.colors.onAccent,
			xAlignment: Enum.TextXAlignment.Center,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: chrome.face,
		});

		const priceRow = new Instance("Frame");
		priceRow.Name = "Price";
		priceRow.Size = new UDim2(0, 0, 0, COIN_SIZE + SPACING.xs);
		priceRow.AutomaticSize = Enum.AutomaticSize.X;
		priceRow.BackgroundTransparency = 1;
		priceRow.BorderSizePixel = 0;
		priceRow.LayoutOrder = 2;
		priceRow.ZIndex = LABEL_Z_INDEX;
		priceRow.Parent = chrome.face;

		const priceLayout = new Instance("UIListLayout");
		priceLayout.FillDirection = Enum.FillDirection.Horizontal;
		priceLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		priceLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		priceLayout.Padding = new UDim(0, SPACING.xs);
		priceLayout.Parent = priceRow;

		const amount = createLabel({
			name: "Amount",
			text: priceText,
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.onAccent,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: priceRow,
		});
		amount.AutomaticSize = Enum.AutomaticSize.X;
		amount.TextYAlignment = Enum.TextYAlignment.Center;

		if (kind === "coin") {
			createCoinIcon({ parent: priceRow, size: COIN_SIZE, layoutOrder: 2, zIndex: LABEL_Z_INDEX + 1 });
		}

		purchaseButtons.push({
			button,
			priceLabel: amount,
			price,
			count,
			coinPrice: kind === "coin",
		});
	};

	const buildPurchaseRow = (sectionParent: Instance, order: number, kind: ChestKind) => {
		const row = new Instance("Frame");
		row.Name = "PurchaseButtons";
		row.Size = new UDim2(1, 0, 0, BUTTON_ROW_HEIGHT);
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = order;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = sectionParent;

		const layout = new Instance("UIListLayout");
		layout.FillDirection = Enum.FillDirection.Horizontal;
		layout.VerticalAlignment = Enum.VerticalAlignment.Center;
		layout.SortOrder = Enum.SortOrder.LayoutOrder;
		layout.Padding = new UDim(0, SPACING.sm);
		layout.Parent = row;

		if (kind === "premium") {
			buildPurchaseButton(row, kind, "Open 1", ROBUX_CHEST_PRICE, `${ROBUX_CHEST_PRICE} R$`, 1, 1);
			buildPurchaseButton(
				row,
				kind,
				`Open ${MAX_BULK_OPEN}`,
				ROBUX_CHEST_BUNDLE_PRICE,
				`${ROBUX_CHEST_BUNDLE_PRICE} R$`,
				2,
				MAX_BULK_OPEN,
			);
		} else {
			buildPurchaseButton(row, kind, "Open 1", COIN_CHEST_COST, tostring(COIN_CHEST_COST), 1, 1);
			buildPurchaseButton(
				row,
				kind,
				`Open ${MAX_BULK_OPEN}`,
				COIN_CHEST_COST * MAX_BULK_OPEN,
				tostring(COIN_CHEST_COST * MAX_BULK_OPEN),
				2,
				MAX_BULK_OPEN,
			);
		}
	};

	const buildChestSection = (row: Instance, kind: ChestKind, order: number) => {
		const spec = chestSpec(kind);
		const section = new Instance("Frame");
		section.Name = kind === "premium" ? "PremiumChestSection" : "CoinChestSection";
		section.Size = new UDim2(0.5, -SECTION_COLUMN_GAP / 2, 0, 0);
		section.AutomaticSize = Enum.AutomaticSize.Y;
		section.BackgroundColor3 = theme.paint.surface.color;
		section.BackgroundTransparency = 0;
		section.BorderSizePixel = 0;
		section.LayoutOrder = order;
		section.ZIndex = BAND_Z_INDEX;
		section.Parent = row;

		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(0, SPACING.md);
		corner.Parent = section;

		const stroke = new Instance("UIStroke");
		stroke.Color = kind === "premium" ? theme.colors.premium : theme.colors.accent;
		stroke.Thickness = SECTION_STROKE_THICKNESS;
		stroke.Transparency = 0.48;
		stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
		stroke.Parent = section;

		const padding = new Instance("UIPadding");
		padding.PaddingTop = new UDim(0, SPACING.sm);
		padding.PaddingBottom = new UDim(0, SPACING.sm);
		padding.PaddingLeft = new UDim(0, SPACING.sm);
		padding.PaddingRight = new UDim(0, SPACING.sm);
		padding.Parent = section;

		const sectionLayout = new Instance("UIListLayout");
		sectionLayout.FillDirection = Enum.FillDirection.Vertical;
		sectionLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		sectionLayout.Padding = new UDim(0, BAND_GAP);
		sectionLayout.Parent = section;

		const titleRow = new Instance("Frame");
		titleRow.Name = "TitleRow";
		titleRow.Size = new UDim2(1, 0, 0, SECTION_TITLE_HEIGHT);
		titleRow.BackgroundTransparency = 1;
		titleRow.BorderSizePixel = 0;
		titleRow.LayoutOrder = 1;
		titleRow.ZIndex = BAND_Z_INDEX;
		titleRow.Parent = section;

		const titleLayout = new Instance("UIListLayout");
		titleLayout.FillDirection = Enum.FillDirection.Horizontal;
		titleLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		titleLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		titleLayout.Padding = new UDim(0, SPACING.sm);
		titleLayout.Parent = titleRow;

		const title = createLabel({
			name: "SectionTitle",
			text: spec.title,
			font: Enum.Font.FredokaOne,
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.h6.size,
			color: theme.colors.textPrimary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: titleRow,
		});
		title.AutomaticSize = Enum.AutomaticSize.X;
		title.TextYAlignment = Enum.TextYAlignment.Center;

		if (kind === "premium") {
			const badge = createLabel({
				name: "RobuxBadge",
				text: "R$",
				size: new UDim2(0, 0, 0, 24),
				textSize: PANEL_TYPE.caption.size,
				color: theme.colors.premium,
				xAlignment: Enum.TextXAlignment.Center,
				yAlignment: Enum.TextYAlignment.Center,
				layoutOrder: 2,
				zIndex: LABEL_Z_INDEX,
				parent: titleRow,
			});
			badge.AutomaticSize = Enum.AutomaticSize.X;
			badge.BackgroundColor3 = theme.paint.card.color;
			badge.BackgroundTransparency = 0.85;
			badge.BorderSizePixel = 0;
			const badgeCorner = new Instance("UICorner");
			badgeCorner.CornerRadius = new UDim(0, SPACING.xs);
			badgeCorner.Parent = badge;
			const badgePadding = new Instance("UIPadding");
			badgePadding.PaddingLeft = new UDim(0, SPACING.xs);
			badgePadding.PaddingRight = new UDim(0, SPACING.xs);
			badgePadding.Parent = badge;
		}

		buildPreviewRow(section, 2, spec);
		buildPrizeHeaderRow(section, 3, kind);
		const shelf = buildPrizeShelf(section, 4);
		fillPrizeShelf(shelf, spec);
		buildPurchaseRow(section, 5, kind);

		if (kind === "premium") {
			// Placeholder. The policy note exists in the shipped layout but
			// no policy gate is wired in this visual build, so it stays hidden
			// and takes no measured space.
			const policyNote = createLabel({
				name: "PolicyNote",
				text: "",
				size: new UDim2(1, 0, 0, 18),
				textSize: PANEL_TYPE.caption.size,
				color: theme.colors.textSecondary,
				layoutOrder: 6,
				zIndex: LABEL_Z_INDEX,
				parent: section,
			});
			policyNote.Visible = false;
		}
		return section;
	};

	const buildContent = () => {
		const content = new Instance("Frame");
		content.Name = "Content";
		content.Size = new UDim2(1, 0, 0, 0);
		content.AutomaticSize = Enum.AutomaticSize.Y;
		content.BackgroundTransparency = 1;
		content.BorderSizePixel = 0;
		content.LayoutOrder = 2;
		content.ZIndex = BAND_Z_INDEX;
		content.Parent = surface;

		const contentLayout = new Instance("UIListLayout");
		contentLayout.FillDirection = Enum.FillDirection.Vertical;
		contentLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		contentLayout.Padding = new UDim(0, SPACING.sm);
		contentLayout.Parent = content;

		const row = new Instance("Frame");
		row.Name = "ChestRow";
		row.Size = new UDim2(1, 0, 0, 0);
		row.AutomaticSize = Enum.AutomaticSize.Y;
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = 1;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = content;

		const rowLayout = new Instance("UIListLayout");
		rowLayout.FillDirection = Enum.FillDirection.Horizontal;
		rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		rowLayout.Padding = new UDim(0, SECTION_COLUMN_GAP);
		rowLayout.Parent = row;

		const coin = buildChestSection(row, "coin", 1);
		const premium = buildChestSection(row, "premium", 2);
		onSheetLayout(panel.frame, (stacked) => {
			panel.frame.Size = UDim2.fromOffset(stacked ? COMPACT_SHEET : STORE_MAX_WIDTH, 0);
			rowLayout.FillDirection = stacked ? Enum.FillDirection.Vertical : Enum.FillDirection.Horizontal;
			const column = stacked ? UDim2.fromScale(1, 0) : new UDim2(0.5, -SECTION_COLUMN_GAP / 2, 0, 0);
			coin.Size = column;
			premium.Size = column;
		});

		return content;
	};

	const fillPrizeView = (spec: ChestSpec) => {
		for (const card of prizeCards) {
			card.Destroy();
		}
		prizeCards.clear();

		if (prizeChestName !== undefined) {
			prizeChestName.Text = spec.title;
		}
		if (prizeOddsLabel !== undefined) {
			const parts = new Array<string>();
			for (const row of spec.odds) {
				parts.push(`${rarityLabel(row.rarity)} ${formatPercent(row.percent)}`);
			}
			prizeOddsLabel.Text = parts.join(ODDS_SEPARATOR);
		}
		if (prizeChestBlock !== undefined) {
			const tint = spec.kind === "premium" ? theme.colors.premium : theme.colors.accent;
			prizeChestBlock.FindFirstChild("Illustration")?.Destroy();
			illustrate(prizeChestBlock, spec.kind, PRIZE_CHEST_BLOCK, LABEL_Z_INDEX);
			prizeChestBlock.BackgroundColor3 = tint;
			prizeChestBlock.BackgroundTransparency = 0.85;
		}

		const grid = prizeGrid;
		const empty = prizeEmpty;
		if (grid === undefined || empty === undefined) {
			return;
		}

		let order = 1;
		for (const rarity of spec.rarities) {
			for (const powerId of POWER_POOL[rarity]) {
				prizeCards.push(buildPrizeCatalogCard(grid, powerId, rarity, order, spec));
				order++;
			}
		}

		const count = prizeCards.size();
		if (prizeCountLabel !== undefined) {
			prizeCountLabel.Text = count === 1 ? "1 item" : `${count} items`;
		}
		grid.Visible = count > 0;
		empty.Visible = count === 0;
		empty.Text = count === 0 ? "This chest has no prizes configured." : "";
	};

	const buildPrizeCatalogCard = (
		grid: ScrollingFrame,
		powerId: string,
		rarity: Rarity,
		order: number,
		spec: ChestSpec,
	): TextButton => {
		const tint = theme.colors.rarity[rarity];
		const card = new Instance("TextButton");
		card.Name = `Catalog_${powerId}`;
		card.Size = UDim2.fromOffset(PRIZE_CARD_WIDTH, PRIZE_CARD_HEIGHT);
		card.BorderSizePixel = 0;
		card.AutoButtonColor = false;
		card.Text = "";
		card.LayoutOrder = order;
		card.ZIndex = CONTROL_Z_INDEX;
		card.Parent = grid;

		const chrome = applyChunkyChrome(card, {
			color: theme.paint.card.color,
			shadowColor: shadowOf(theme.paint.card.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
		});
		addChunkyRing(chrome.face, tint, HAIRLINE);

		const art = new Instance("Frame");
		art.Name = "Art";
		art.Size = new UDim2(1, -SPACING.xs * 2, 0, PRIZE_CARD_ART);
		art.Position = UDim2.fromOffset(SPACING.xs, SPACING.xs);
		art.BackgroundColor3 = tint;
		art.BackgroundTransparency = 0.84;
		art.BorderSizePixel = 0;
		art.ZIndex = chrome.face.ZIndex + 2;
		art.Parent = chrome.face;

		const artCorner = new Instance("UICorner");
		artCorner.CornerRadius = new UDim(0, SPACING.xs);
		artCorner.Parent = art;

		createPowerToken({ parent: art, powerId, rarity, size: PRIZE_CARD_SWATCH, zIndex: art.ZIndex + 1 });

		const name = createLabel({
			name: "Name",
			text: powerName(powerId),
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.lineHeight),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textPrimary,
			xAlignment: Enum.TextXAlignment.Center,
			yAlignment: Enum.TextYAlignment.Center,
			truncate: true,
			zIndex: chrome.face.ZIndex + 4,
			parent: chrome.face,
		});
		name.AnchorPoint = new Vector2(0.5, 1);
		name.Position = new UDim2(0.5, 0, 1, -PANEL_TYPE.overline.lineHeight - SPACING.xs / 2);

		const chance = createLabel({
			name: "Chance",
			text: formatPercent(perPowerPercent(spec.weights, rarity)),
			size: new UDim2(1, 0, 0, PANEL_TYPE.overline.lineHeight),
			textSize: PANEL_TYPE.overline.size,
			color: tint,
			xAlignment: Enum.TextXAlignment.Center,
			yAlignment: Enum.TextYAlignment.Center,
			truncate: true,
			zIndex: chrome.face.ZIndex + 4,
			parent: chrome.face,
		});
		chance.AnchorPoint = new Vector2(0.5, 1);
		chance.Position = UDim2.fromScale(0.5, 1);

		attachPressFeedback(card);
		card.Activated.Connect(() => showPrizeView(spec.kind));
		return card;
	};

	const buildPrizeView = () => {
		const view = new Instance("Frame");
		view.Name = "PrizeView";
		view.Size = new UDim2(1, 0, 0, 0);
		view.AutomaticSize = Enum.AutomaticSize.Y;
		view.BackgroundTransparency = 1;
		view.BorderSizePixel = 0;
		view.LayoutOrder = 2;
		view.Visible = false;
		view.ZIndex = BAND_Z_INDEX;
		view.Parent = surface;

		const viewLayout = new Instance("UIListLayout");
		viewLayout.FillDirection = Enum.FillDirection.Vertical;
		viewLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		viewLayout.Padding = new UDim(0, BAND_GAP);
		viewLayout.Parent = view;

		const backRow = new Instance("Frame");
		backRow.Name = "BackRow";
		backRow.Size = new UDim2(1, 0, 0, PRIZE_BACK_HEIGHT);
		backRow.BackgroundTransparency = 1;
		backRow.BorderSizePixel = 0;
		backRow.LayoutOrder = 1;
		backRow.ZIndex = BAND_Z_INDEX;
		backRow.Parent = view;

		const backLayout = new Instance("UIListLayout");
		backLayout.FillDirection = Enum.FillDirection.Horizontal;
		backLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		backLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		backLayout.Parent = backRow;

		const back = new Instance("TextButton");
		back.Name = "Back";
		back.Size = UDim2.fromOffset(PRIZE_BACK_WIDTH, PRIZE_BACK_HEIGHT);
		back.BorderSizePixel = 0;
		back.AutoButtonColor = false;
		back.Text = "";
		back.LayoutOrder = 1;
		back.ZIndex = CONTROL_Z_INDEX;
		back.Parent = backRow;
		applyChunkyChrome(back, {
			color: theme.paint.trough.color,
			shadowColor: shadowOf(theme.paint.trough.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
			label: {
				text: "<  Back",
				textSize: PANEL_TYPE.body2.size,
				color: theme.colors.textPrimary,
				font: FONT,
				zIndex: LABEL_Z_INDEX,
			},
		});
		attachPressFeedback(back);
		back.Activated.Connect(backToChests);

		const chestBand = new Instance("Frame");
		chestBand.Name = "ChestBand";
		chestBand.Size = new UDim2(1, 0, 0, PRIZE_CHEST_BLOCK);
		chestBand.BackgroundTransparency = 1;
		chestBand.BorderSizePixel = 0;
		chestBand.LayoutOrder = 2;
		chestBand.ZIndex = BAND_Z_INDEX;
		chestBand.Parent = view;

		const bandLayout = new Instance("UIListLayout");
		bandLayout.FillDirection = Enum.FillDirection.Horizontal;
		bandLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		bandLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		bandLayout.Padding = new UDim(0, SPACING.sm);
		bandLayout.Parent = chestBand;

		const block = new Instance("Frame");
		block.Name = "ChestBlock";
		block.Size = UDim2.fromOffset(PRIZE_CHEST_BLOCK, PRIZE_CHEST_BLOCK);
		block.BackgroundColor3 = theme.paint.trough.color;
		block.BorderSizePixel = 0;
		block.LayoutOrder = 1;
		block.ZIndex = BAND_Z_INDEX;
		block.Parent = chestBand;
		prizeChestBlock = block;

		const blockCorner = new Instance("UICorner");
		blockCorner.CornerRadius = new UDim(0, SPACING.xs);
		blockCorner.Parent = block;

		const details = new Instance("Frame");
		details.Name = "Details";
		details.Size = new UDim2(1, -PRIZE_CHEST_BLOCK - SPACING.sm, 1, 0);
		details.BackgroundTransparency = 1;
		details.BorderSizePixel = 0;
		details.LayoutOrder = 2;
		details.ZIndex = BAND_Z_INDEX;
		details.Parent = chestBand;

		const detailsLayout = new Instance("UIListLayout");
		detailsLayout.FillDirection = Enum.FillDirection.Vertical;
		detailsLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		detailsLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		detailsLayout.Padding = new UDim(0, 2);
		detailsLayout.Parent = details;

		prizeChestName = createLabel({
			name: "ChestName",
			text: "",
			size: new UDim2(1, 0, 0, PANEL_TYPE.h6.size),
			textSize: PANEL_TYPE.h6.size,
			color: theme.colors.textPrimary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: details,
		});
		prizeOddsLabel = createLabel({
			name: "Odds",
			text: "",
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.size),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textSecondary,
			truncate: true,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: details,
		});

		const titleBand = new Instance("Frame");
		titleBand.Name = "TitleBand";
		titleBand.Size = new UDim2(1, 0, 0, PRIZE_TITLE_HEIGHT);
		titleBand.BackgroundTransparency = 1;
		titleBand.BorderSizePixel = 0;
		titleBand.LayoutOrder = 3;
		titleBand.ZIndex = BAND_Z_INDEX;
		titleBand.Parent = view;

		const titleLayout = new Instance("UIListLayout");
		titleLayout.FillDirection = Enum.FillDirection.Horizontal;
		titleLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		titleLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		titleLayout.Parent = titleBand;

		const allPrizes = createLabel({
			name: "AllPrizes",
			text: "All Prizes",
			size: new UDim2(1, 0, 1, 0),
			textSize: PANEL_TYPE.body1.size,
			color: theme.colors.textPrimary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: titleBand,
		});
		allPrizes.TextYAlignment = Enum.TextYAlignment.Center;
		const allPrizesFlex = new Instance("UIFlexItem");
		allPrizesFlex.FlexMode = Enum.UIFlexMode.Fill;
		allPrizesFlex.Parent = allPrizes;

		prizeCountLabel = createLabel({
			name: "Count",
			text: "",
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textSecondary,
			xAlignment: Enum.TextXAlignment.Right,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: titleBand,
		});
		prizeCountLabel.AutomaticSize = Enum.AutomaticSize.X;
		prizeCountLabel.TextYAlignment = Enum.TextYAlignment.Center;

		const grid = new Instance("ScrollingFrame");
		grid.Name = "PrizeGrid";
		grid.Size = new UDim2(1, 0, 0, PRIZE_GRID_MIN_HEIGHT);
		grid.BackgroundColor3 = theme.paint.surface.color;
		grid.BackgroundTransparency = 0;
		grid.BorderSizePixel = 0;
		grid.ClipsDescendants = true;
		grid.ScrollBarThickness = SPACING.xs;
		grid.ScrollBarImageColor3 = theme.colors.border;
		grid.ScrollingDirection = Enum.ScrollingDirection.Y;
		grid.CanvasSize = UDim2.fromOffset(0, 0);
		grid.AutomaticCanvasSize = Enum.AutomaticSize.Y;
		grid.ElasticBehavior = Enum.ElasticBehavior.Never;
		grid.LayoutOrder = 4;
		grid.ZIndex = BAND_Z_INDEX;
		grid.Parent = view;
		prizeGrid = grid;

		const gridCorner = new Instance("UICorner");
		gridCorner.CornerRadius = new UDim(0, SPACING.sm);
		gridCorner.Parent = grid;

		const gridLayout = new Instance("UIGridLayout");
		gridLayout.CellSize = UDim2.fromOffset(PRIZE_CARD_WIDTH, PRIZE_CARD_HEIGHT);
		gridLayout.CellPadding = UDim2.fromOffset(SPACING.xs, SPACING.xs);
		gridLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		gridLayout.FillDirectionMaxCells = 0;
		gridLayout.Parent = grid;

		const gridPadding = new Instance("UIPadding");
		gridPadding.PaddingTop = new UDim(0, SPACING.xs);
		gridPadding.PaddingBottom = new UDim(0, SPACING.xs);
		gridPadding.PaddingLeft = new UDim(0, SPACING.xs);
		gridPadding.PaddingRight = new UDim(0, SPACING.xs);
		gridPadding.Parent = grid;

		prizeEmpty = createLabel({
			name: "PrizeEmpty",
			text: "",
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.size),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textDisabled,
			xAlignment: Enum.TextXAlignment.Center,
			yAlignment: Enum.TextYAlignment.Center,
			layoutOrder: 5,
			zIndex: LABEL_Z_INDEX,
			parent: view,
		});
		prizeEmpty.Visible = false;

		return view;
	};

	const screen = panel.frame.FindFirstAncestorWhichIsA("ScreenGui");
	const applyPrizeGridHeight = () => {
		const grid = prizeGrid;
		if (grid === undefined) {
			return;
		}
		const viewportY = screen?.AbsoluteSize.Y ?? PRIZE_GRID_MIN_HEIGHT * 2;
		const height = math.clamp(
			viewportY * PRIZE_GRID_VIEWPORT_FRACTION,
			PRIZE_GRID_MIN_HEIGHT,
			PRIZE_GRID_MAX_HEIGHT,
		);
		grid.Size = new UDim2(1, 0, 0, height);
	};

	const showPrizeView = (kind: ChestKind) => {
		if (prizeView === undefined || expandedChest === kind) {
			return;
		}
		expandedChest = kind;
		fillPrizeView(chestSpec(kind));
		if (storeContent !== undefined) {
			storeContent.Visible = false;
		}
		prizeView.Visible = true;
		const viewport = panel.frame.Parent;
		if (viewport?.IsA("ScrollingFrame")) viewport.CanvasPosition = Vector2.zero;
		const back = prizeView.FindFirstChild("Back", true);
		if (input.PreferredInput === Enum.PreferredInput.Gamepad && back?.IsA("TextButton")) focus.SelectedObject = back;
		for (const shelf of shelves) {
			shelf.CanvasPosition = new Vector2(0, 0);
		}
	};

	const backToChests = () => {
		if (prizeView === undefined || expandedChest === undefined) {
			return;
		}
		expandedChest = undefined;
		prizeView.Visible = false;
		if (storeContent !== undefined) {
			storeContent.Visible = true;
			if (input.PreferredInput === Enum.PreferredInput.Gamepad) focus.SelectedObject = lastPrizeButton;
		}
	};

	buildHeader();
	storeContent = buildContent();
	prizeView = buildPrizeView();
	statusLabel = createLabel({
		name: "Status",
		text: "",
		size: new UDim2(1, 0, 0, PANEL_TYPE.caption.lineHeight + SPACING.xs),
		textSize: PANEL_TYPE.caption.size,
		color: theme.colors.textSecondary,
		xAlignment: Enum.TextXAlignment.Center,
		yAlignment: Enum.TextYAlignment.Center,
		layoutOrder: 4,
		zIndex: LABEL_Z_INDEX,
		parent: surface,
	});

	const refreshAffordability = () => {
		for (const entry of purchaseButtons) {
			if (!entry.coinPrice) {
				continue;
			}
			const affordable = coinBalance >= entry.price;
			entry.priceLabel.Text = affordable ? tostring(entry.price) : `${formatCoins(coinBalance)}/${entry.price}`;
			dimChunkyChrome(entry.button, !affordable);
		}
	};
	refreshAffordability();
	applyPrizeGridHeight();

	const viewportConnection = screen?.GetPropertyChangedSignal("AbsoluteSize").Connect(applyPrizeGridHeight);
	panel.frame.Destroying.Connect(() => viewportConnection?.Disconnect());

	return {
		frame: panel.frame,
		update: (dt: number) => {
			if (!panel.frame.Visible || expandedChest !== undefined) {
				return;
			}
			for (const shelf of shelves) {
				if (!shelf.Visible) {
					continue;
				}
				const half = shelf.AbsoluteCanvasSize.X / 2;
				if (half <= shelf.AbsoluteSize.X) {
					shelf.CanvasPosition = new Vector2(0, 0);
					continue;
				}
				let x = shelf.CanvasPosition.X + SHELF_SCROLL_SPEED * dt;
				while (x >= half) {
					x -= half;
				}
				shelf.CanvasPosition = new Vector2(x, shelf.CanvasPosition.Y);
			}
		},
	};
}
