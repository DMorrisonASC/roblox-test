import { COMPACT_SHEET, SHEET_ACTION, WIDE_SHEET } from "shared/ui/layoutMetrics";
import { addChunkyRing, applyChunkyChrome, ChunkyChrome, dimChunkyChrome, shadowOf } from "shared/ui/chunky-chrome";
import { buildChunkyPanel } from "shared/ui/chunky-panel";
import { PANEL_FOOTER_HEIGHT, PANEL_HEADER_HEIGHT, PanelFooter, PanelHeader } from "shared/ui/panel";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, PANEL_TYPE, SPACING } from "shared/ui/scale";
import { createPowerToken, PowerToken } from "shared/ui/swatches";
import { TAB_STRIP_HEIGHT, TabStrip } from "shared/ui/tabs";
import { createLabel } from "shared/ui/text";
import { chunkyDarkTheme } from "shared/ui/theme";
import { applyPanelScale, onSheetLayout } from "shared/ui/ui-scale";
import {
	descriptionForPower,
	FUSION_INPUT_COUNT,
	FUSION_TABLE,
	INVENTORY_PLACEHOLDER_POWERS,
	powerName,
	Rarity,
	rarityLabel,
	rarityOfPower,
} from "shared/shopConfig";

// Placeholder. Inventory geometry. The sheet combines header, tabs, collection and footer
// under one UIScale. The middle
// row divides into a gallery and a wider reading column, matching the shipped layout.
const INVENTORY_WIDTH = WIDE_SHEET;
const INVENTORY_ROW_HEIGHT = 344;
const INVENTORY_COLLECTION_FRACTION = 0.67;
const INVENTORY_GAP = SPACING.sm;
const INVENTORY_PANEL_HEIGHT = PANEL_HEADER_HEIGHT + TAB_STRIP_HEIGHT + INVENTORY_ROW_HEIGHT + PANEL_FOOTER_HEIGHT;
const INVENTORY_CARD_WIDTH = 102;
const INVENTORY_CARD_HEIGHT = 99;
const INVENTORY_TOKEN = 46;
const INVENTORY_PREVIEW_HEIGHT = 108;
const INVENTORY_PREVIEW_TOKEN = 68;
const FUSION_ROW_HEIGHT = SHEET_ACTION;
const FUSION_TOKEN = 20;
const FUSION_BUTTON_HEIGHT = SHEET_ACTION;
const FUSION_Z_INDEX = 5;
const BAND_Z_INDEX = FUSION_Z_INDEX + 2;
const CONTROL_Z_INDEX = FUSION_Z_INDEX + 3;
const LABEL_Z_INDEX = FUSION_Z_INDEX + 5;
const HAIRLINE = 1;

interface OwnedPower {
	readonly id: string;
	readonly count: number;
	readonly rarity: Rarity;
}

interface PowerCardEntry {
	readonly power: OwnedPower;
	readonly chrome: ChunkyChrome;
	readonly ring: Frame;
	readonly art: Frame;
	readonly nameLabel: TextLabel;
	readonly countLabel: TextLabel;
}

interface FusionRowEntry {
	readonly power: OwnedPower;
	readonly chrome: ChunkyChrome;
	readonly ring: Frame;
	readonly nameLabel: TextLabel;
	readonly countLabel: TextLabel;
}

function ownedPowers(): Array<OwnedPower> {
	const powers = new Array<OwnedPower>();
	for (const item of INVENTORY_PLACEHOLDER_POWERS) {
		const rarity = rarityOfPower(item.id);
		if (rarity === undefined) {
			continue;
		}
		powers.push({ id: item.id, count: item.count, rarity });
	}
	return powers;
}

function findPower(powers: Array<OwnedPower>, id: string | undefined): OwnedPower | undefined {
	if (id === undefined) {
		return undefined;
	}
	for (const power of powers) {
		if (power.id === id) {
			return power;
		}
	}
	return undefined;
}

function setRingThickness(ring: Frame, thickness: number): void {
	const stroke = ring.FindFirstChildOfClass("UIStroke");
	if (stroke !== undefined && stroke.IsA("UIStroke")) {
		stroke.Thickness = thickness;
	}
}

export function buildInventoryPanel(parent: Instance, onClose: () => void): Frame {
	const theme = chunkyDarkTheme();
	const owned = ownedPowers();
	const powerCards = new Array<PowerCardEntry>();
	const fusionRows = new Array<FusionRowEntry>();
	const row = new Instance("Frame");
	let inspectPowerId: string | undefined = owned.size() > 0 ? owned[0].id : undefined;
	let fusionMaterialId: string | undefined;
	let fusionEnabled = false;

	const panel = buildChunkyPanel({
		name: "Inventory",
		parent,
		size: UDim2.fromOffset(INVENTORY_WIDTH, INVENTORY_PANEL_HEIGHT),
		clipsDescendants: true,
		zIndex: FUSION_Z_INDEX,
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
	surfaceLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	surfaceLayout.Parent = surface;

	let footerLabel: TextLabel;
	let detailToken: PowerToken | undefined;
	let detailName: TextLabel | undefined;
	let detailMeta: TextLabel | undefined;
	let detailDescription: TextLabel | undefined;
	let fusionHeading: TextLabel | undefined;
	let fusionOdds: TextLabel | undefined;
	let fuseButton: TextButton | undefined;
	let powersView: Frame | undefined;
	let fusionView: Frame | undefined;

	function buildBase(): void {
		PanelHeader({ theme, parent: surface, title: "Inventory", onClose, zIndex: BAND_Z_INDEX });
		TabStrip({
			theme,
			parent: surface,
			tabs: ["Powers", "Fusion"],
			selected: "Powers",
			onSelect: selectInventoryTab,
		});
		row.Name = "InventoryContent";
		row.Size = new UDim2(1, 0, 0, INVENTORY_ROW_HEIGHT);
		row.BackgroundTransparency = 1;
		row.BorderSizePixel = 0;
		row.LayoutOrder = 3;
		row.ZIndex = BAND_Z_INDEX;
		row.Parent = surface;

		const rowLayout = new Instance("UIListLayout");
		rowLayout.FillDirection = Enum.FillDirection.Horizontal;
		rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		rowLayout.Padding = new UDim(0, INVENTORY_GAP);
		rowLayout.Parent = row;

		footerLabel = PanelFooter({
			theme,
			parent: surface,
			text: "Fusing spends both powers, win or lose.",
			zIndex: BAND_Z_INDEX,
			layoutOrder: 9,
		});
	}

	// Both tabs keep an independently scrollable collection. Stack the
	// detail pane below it in narrow layouts so descriptions never compete with
	// the gallery for a fraction of an already narrow display.
	function fitCollection(layout: UIListLayout, items: ScrollingFrame, details: Frame): void {
		onSheetLayout(panel.frame, (stacked) => {
			const height = stacked ? 684 : INVENTORY_ROW_HEIGHT;
			row.Size = new UDim2(1, 0, 0, height);
			panel.frame.Size = UDim2.fromOffset(
				stacked ? COMPACT_SHEET : INVENTORY_WIDTH,
				INVENTORY_PANEL_HEIGHT + height - INVENTORY_ROW_HEIGHT,
			);
			layout.FillDirection = stacked ? Enum.FillDirection.Vertical : Enum.FillDirection.Horizontal;
			items.Size = stacked
				? new UDim2(1, 0, 0, 330)
				: new UDim2(INVENTORY_COLLECTION_FRACTION, -INVENTORY_GAP / 2, 1, 0);
			details.Size = stacked
				? new UDim2(1, 0, 1, -330 - INVENTORY_GAP)
				: new UDim2(1 - INVENTORY_COLLECTION_FRACTION, -INVENTORY_GAP / 2, 1, 0);
		});
	}

	function buildCollectionWell(view: Frame, name: string): ScrollingFrame {
		const scroller = new Instance("ScrollingFrame");
		scroller.Name = name;
		scroller.Size = new UDim2(INVENTORY_COLLECTION_FRACTION, -INVENTORY_GAP / 2, 1, 0);
		scroller.BackgroundColor3 = theme.paint.surface.color;
		scroller.BackgroundTransparency = 0;
		scroller.BorderSizePixel = 0;
		scroller.ClipsDescendants = true;
		scroller.ScrollBarThickness = SPACING.xs;
		scroller.ScrollBarImageColor3 = theme.colors.border;
		scroller.ScrollingDirection = Enum.ScrollingDirection.Y;
		scroller.CanvasSize = UDim2.fromOffset(0, 0);
		scroller.AutomaticCanvasSize = Enum.AutomaticSize.Y;
		scroller.ElasticBehavior = Enum.ElasticBehavior.Never;
		scroller.LayoutOrder = 1;
		scroller.ZIndex = BAND_Z_INDEX;
		scroller.Parent = view;

		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(0, SPACING.sm);
		corner.Parent = scroller;

		return scroller;
	}

	function buildPowersView(): void {
		const view = new Instance("Frame");
		view.Name = "PowersView";
		view.Size = new UDim2(1, 0, 1, 0);
		view.BackgroundTransparency = 1;
		view.BorderSizePixel = 0;
		view.LayoutOrder = 1;
		view.ZIndex = BAND_Z_INDEX;
		view.Parent = row;
		powersView = view;

		const viewLayout = new Instance("UIListLayout");
		viewLayout.FillDirection = Enum.FillDirection.Horizontal;
		viewLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		viewLayout.Padding = new UDim(0, INVENTORY_GAP);
		viewLayout.Parent = view;

		const collection = buildCollectionWell(view, "Collection");
		const grid = new Instance("UIGridLayout");
		grid.CellSize = UDim2.fromOffset(INVENTORY_CARD_WIDTH, INVENTORY_CARD_HEIGHT);
		grid.CellPadding = UDim2.fromOffset(SPACING.xs, SPACING.xs);
		grid.SortOrder = Enum.SortOrder.LayoutOrder;
		grid.Parent = collection;

		const padding = new Instance("UIPadding");
		padding.PaddingTop = new UDim(0, SPACING.xs);
		padding.PaddingBottom = new UDim(0, SPACING.xs);
		padding.PaddingLeft = new UDim(0, SPACING.xs);
		padding.PaddingRight = new UDim(0, SPACING.xs);
		padding.Parent = collection;

		for (let index = 0; index < owned.size(); index++) {
			buildPowerCard(collection, owned[index], index + 1);
		}

		const detail = new Instance("Frame");
		detail.Name = "Detail";
		detail.Size = new UDim2(1 - INVENTORY_COLLECTION_FRACTION, -INVENTORY_GAP / 2, 1, 0);
		detail.BackgroundTransparency = 1;
		detail.BorderSizePixel = 0;
		detail.LayoutOrder = 2;
		detail.ZIndex = BAND_Z_INDEX;
		detail.Parent = view;
		fitCollection(viewLayout, collection, detail);

		const detailPadding = new Instance("UIPadding");
		detailPadding.PaddingTop = new UDim(0, SPACING.sm);
		detailPadding.PaddingBottom = new UDim(0, SPACING.sm);
		detailPadding.PaddingLeft = new UDim(0, SPACING.sm);
		detailPadding.PaddingRight = new UDim(0, SPACING.sm);
		detailPadding.Parent = detail;

		const detailLayout = new Instance("UIListLayout");
		detailLayout.FillDirection = Enum.FillDirection.Vertical;
		detailLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		detailLayout.Padding = new UDim(0, SPACING.sm);
		detailLayout.Parent = detail;

		const preview = new Instance("Frame");
		preview.Name = "Preview";
		preview.Size = new UDim2(1, 0, 0, INVENTORY_PREVIEW_HEIGHT);
		preview.BackgroundColor3 = theme.paint.trough.color;
		preview.BackgroundTransparency = 0;
		preview.BorderSizePixel = 0;
		preview.LayoutOrder = 1;
		preview.ZIndex = BAND_Z_INDEX + 1;
		preview.Parent = detail;

		const previewCorner = new Instance("UICorner");
		previewCorner.CornerRadius = new UDim(0, SPACING.sm);
		previewCorner.Parent = preview;

		const initialPower = findPower(owned, inspectPowerId);
		detailToken = createPowerToken({
			parent: preview,
			powerId: initialPower?.id,
			rarity: initialPower?.rarity ?? "common",
			size: INVENTORY_PREVIEW_TOKEN,
			zIndex: BAND_Z_INDEX + 2,
		});

		detailName = createLabel({
			name: "Name",
			text: "",
			size: new UDim2(1, 0, 0, PANEL_TYPE.h6.lineHeight),
			textSize: PANEL_TYPE.h6.size,
			color: theme.colors.textPrimary,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: detail,
		});

		detailMeta = createLabel({
			name: "Meta",
			text: "",
			size: new UDim2(1, 0, 0, PANEL_TYPE.body2.lineHeight),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.textSecondary,
			layoutOrder: 3,
			zIndex: LABEL_Z_INDEX,
			parent: detail,
		});

		detailDescription = createLabel({
			name: "Description",
			text: "",
			size: new UDim2(1, 0, 0, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.textSecondary,
			yAlignment: Enum.TextYAlignment.Top,
			wrap: true,
			layoutOrder: 4,
			zIndex: LABEL_Z_INDEX,
			parent: detail,
		});
		detailDescription.AutomaticSize = Enum.AutomaticSize.Y;

		const hint = createLabel({
			name: "Hint",
			text: "Fusing spends both powers, win or lose. Pick a power on the Fusion tab to see the odds.",
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.lineHeight * 3),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textSecondary,
			yAlignment: Enum.TextYAlignment.Top,
			wrap: true,
			layoutOrder: 5,
			zIndex: LABEL_Z_INDEX,
			parent: detail,
		});
		hint.TextWrapped = true;
	}

	function buildFusionView(): void {
		const view = new Instance("Frame");
		view.Name = "FusionView";
		view.Size = new UDim2(1, 0, 1, 0);
		view.BackgroundTransparency = 1;
		view.BorderSizePixel = 0;
		view.LayoutOrder = 2;
		view.Visible = false;
		view.ZIndex = BAND_Z_INDEX;
		view.Parent = row;
		fusionView = view;

		const viewLayout = new Instance("UIListLayout");
		viewLayout.FillDirection = Enum.FillDirection.Horizontal;
		viewLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		viewLayout.Padding = new UDim(0, INVENTORY_GAP);
		viewLayout.Parent = view;

		const materials = buildCollectionWell(view, "Materials");
		const listLayout = new Instance("UIListLayout");
		listLayout.FillDirection = Enum.FillDirection.Vertical;
		listLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		listLayout.Padding = new UDim(0, SPACING.xs);
		listLayout.Parent = materials;

		const padding = new Instance("UIPadding");
		padding.PaddingTop = new UDim(0, SPACING.xs);
		padding.PaddingBottom = new UDim(0, SPACING.xs);
		padding.PaddingLeft = new UDim(0, SPACING.xs);
		padding.PaddingRight = new UDim(0, SPACING.xs);
		padding.Parent = materials;

		for (let index = 0; index < owned.size(); index++) {
			buildFusionRow(materials, owned[index], index + 1);
		}

		const facts = new Instance("Frame");
		facts.Name = "FusionFacts";
		facts.Size = new UDim2(1 - INVENTORY_COLLECTION_FRACTION, -INVENTORY_GAP / 2, 1, 0);
		facts.BackgroundTransparency = 1;
		facts.BorderSizePixel = 0;
		facts.LayoutOrder = 2;
		facts.ZIndex = BAND_Z_INDEX;
		facts.Parent = view;
		fitCollection(viewLayout, materials, facts);

		const factsPadding = new Instance("UIPadding");
		factsPadding.PaddingTop = new UDim(0, SPACING.sm);
		factsPadding.PaddingBottom = new UDim(0, SPACING.sm);
		factsPadding.PaddingLeft = new UDim(0, SPACING.sm);
		factsPadding.PaddingRight = new UDim(0, SPACING.sm);
		factsPadding.Parent = facts;

		const factsLayout = new Instance("UIListLayout");
		factsLayout.FillDirection = Enum.FillDirection.Vertical;
		factsLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		factsLayout.Padding = new UDim(0, SPACING.sm);
		factsLayout.Parent = facts;

		fusionHeading = createLabel({
			name: "Heading",
			text: "Select a power",
			size: new UDim2(1, 0, 0, PANEL_TYPE.h6.lineHeight),
			textSize: PANEL_TYPE.h6.size,
			color: theme.colors.textPrimary,
			layoutOrder: 1,
			zIndex: LABEL_Z_INDEX,
			parent: facts,
		});

		fusionOdds = createLabel({
			name: "Odds",
			text: "Choose a power to see the fusion odds.",
			size: new UDim2(1, 0, 0, 0),
			textSize: PANEL_TYPE.body2.size,
			color: theme.colors.textSecondary,
			yAlignment: Enum.TextYAlignment.Top,
			wrap: true,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: facts,
		});
		fusionOdds.AutomaticSize = Enum.AutomaticSize.Y;

		const button = new Instance("TextButton");
		button.Name = "Fuse";
		button.Size = new UDim2(1, 0, 0, FUSION_BUTTON_HEIGHT);
		button.BorderSizePixel = 0;
		button.AutoButtonColor = false;
		button.Text = "";
		button.LayoutOrder = 3;
		button.ZIndex = CONTROL_Z_INDEX;
		button.Parent = facts;
		fuseButton = button;

		applyChunkyChrome(button, {
			color: theme.colors.accent,
			shadowColor: shadowOf(theme.colors.accent),
			zIndex: CONTROL_Z_INDEX,
			label: {
				text: "Fuse",
				textSize: PANEL_TYPE.button.size,
				color: theme.colors.onAccent,
				font: FONT,
				zIndex: LABEL_Z_INDEX,
			},
		});
		attachPressFeedback(button);
		button.Activated.Connect(() => {
			if (!fusionEnabled) {
				return;
			}
			footerLabel.Text = "Fusion preview — fusion is not wired yet.";
		});
	}

	function buildPowerCard(parent: Instance, power: OwnedPower, order: number): void {
		const tint = theme.colors.rarity[power.rarity];
		const selected = power.id === inspectPowerId;
		const artHeight = INVENTORY_CARD_HEIGHT - PANEL_TYPE.caption.lineHeight - SPACING.xs * 2;

		const card = new Instance("TextButton");
		card.Name = `Power_${power.id}`;
		card.Size = UDim2.fromOffset(INVENTORY_CARD_WIDTH, INVENTORY_CARD_HEIGHT);
		card.BorderSizePixel = 0;
		card.AutoButtonColor = false;
		card.Text = "";
		card.LayoutOrder = order;
		card.ZIndex = CONTROL_Z_INDEX;
		card.Parent = parent;

		const chrome = applyChunkyChrome(card, {
			color: selected ? theme.colors.accent : theme.paint.card.color,
			shadowColor: shadowOf(selected ? theme.colors.accent : theme.paint.card.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
		});
		const ring = addChunkyRing(chrome.face, tint, HAIRLINE);

		const art = new Instance("Frame");
		art.Name = "Art";
		art.Size = new UDim2(1, -SPACING.xs * 2, 0, artHeight);
		art.Position = UDim2.fromOffset(SPACING.xs, SPACING.xs);
		art.BackgroundColor3 = tint;
		art.BackgroundTransparency = selected ? 0.72 : 0.84;
		art.BorderSizePixel = 0;
		art.ZIndex = chrome.face.ZIndex + 2;
		art.Parent = chrome.face;

		const artCorner = new Instance("UICorner");
		artCorner.CornerRadius = new UDim(0, SPACING.xs);
		artCorner.Parent = art;

		createPowerToken({
			parent: art,
			powerId: power.id,
			rarity: power.rarity,
			size: INVENTORY_TOKEN,
			zIndex: art.ZIndex + 1,
		});

		const countLabel = createLabel({
			name: "Count",
			text: `x${power.count}`,
			size: UDim2.fromOffset(SPACING.xl + SPACING.xs, PANEL_TYPE.caption.lineHeight),
			textSize: PANEL_TYPE.caption.size,
			color: theme.colors.textPrimary,
			xAlignment: Enum.TextXAlignment.Right,
			yAlignment: Enum.TextYAlignment.Top,
			zIndex: art.ZIndex + 2,
			parent: art,
		});
		countLabel.AnchorPoint = new Vector2(1, 0);
		countLabel.Position = UDim2.fromScale(1, 0);

		const nameLabel = createLabel({
			name: "Name",
			text: powerName(power.id),
			size: new UDim2(1, 0, 0, PANEL_TYPE.caption.lineHeight),
			textSize: PANEL_TYPE.caption.size,
			color: selected ? theme.colors.onAccent : theme.colors.textPrimary,
			xAlignment: Enum.TextXAlignment.Center,
			yAlignment: Enum.TextYAlignment.Center,
			truncate: true,
			zIndex: chrome.face.ZIndex + 4,
			parent: chrome.face,
		});
		nameLabel.AnchorPoint = new Vector2(0, 1);
		nameLabel.Position = UDim2.fromScale(0, 1);

		attachPressFeedback(card);
		card.Activated.Connect(() => {
			inspectPowerId = power.id;
			refreshPowerSelection();
			refreshDetailPanel();
		});

		powerCards.push({ power, chrome, ring, art, nameLabel, countLabel });
	}

	function buildFusionRow(parent: Instance, power: OwnedPower, order: number): void {
		const tint = theme.colors.rarity[power.rarity];
		const selected = power.id === fusionMaterialId;
		const rowButton = new Instance("TextButton");
		rowButton.Name = `Fusion_${power.id}`;
		rowButton.Size = new UDim2(1, -SPACING.xs * 2, 0, FUSION_ROW_HEIGHT);
		rowButton.BorderSizePixel = 0;
		rowButton.AutoButtonColor = false;
		rowButton.Text = "";
		rowButton.LayoutOrder = order;
		rowButton.ZIndex = CONTROL_Z_INDEX;
		rowButton.Parent = parent;

		const chrome = applyChunkyChrome(rowButton, {
			color: selected ? theme.colors.accent : theme.paint.card.color,
			shadowColor: shadowOf(selected ? theme.colors.accent : theme.paint.card.color),
			zIndex: CONTROL_Z_INDEX,
			corner: SPACING.xs,
		});
		const ring = addChunkyRing(chrome.face, tint, HAIRLINE);

		// The rarity ring is a full-face overlay Frame. Putting the row's
		// UIListLayout directly on the face would make the layout measure that
		// full-size Ring as its first cell and push the token, name and count
		// off the right edge (leaving blank bars with clipped coloured squares
		// in Studio). Keep the overlay and the laid-out row content in sibling
		// subtrees so the layout only ever measures the content children.
		const content = new Instance("Frame");
		content.Name = "Content";
		content.Size = UDim2.fromScale(1, 1);
		content.BackgroundTransparency = 1;
		content.BorderSizePixel = 0;
		content.ZIndex = chrome.face.ZIndex + 1;
		content.Parent = chrome.face;

		const facePadding = new Instance("UIPadding");
		facePadding.PaddingLeft = new UDim(0, SPACING.sm);
		facePadding.PaddingRight = new UDim(0, SPACING.sm);
		facePadding.Parent = content;

		const faceLayout = new Instance("UIListLayout");
		faceLayout.FillDirection = Enum.FillDirection.Horizontal;
		faceLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		faceLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		faceLayout.Padding = new UDim(0, SPACING.sm);
		faceLayout.Parent = content;

		createPowerToken({
			parent: content,
			powerId: power.id,
			rarity: power.rarity,
			size: FUSION_TOKEN,
			zIndex: content.ZIndex + 1,
			centered: false,
			layoutOrder: 1,
		});
		const nameLabel = createLabel({
			name: "Name",
			text: powerName(power.id),
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.body2.size,
			color: selected ? theme.colors.onAccent : theme.colors.textPrimary,
			truncate: true,
			layoutOrder: 2,
			zIndex: LABEL_Z_INDEX,
			parent: content,
		});
		const nameFlex = new Instance("UIFlexItem");
		nameFlex.FlexMode = Enum.UIFlexMode.Fill;
		nameFlex.Parent = nameLabel;

		const countLabel = createLabel({
			name: "Count",
			text: `x${power.count}`,
			size: new UDim2(0, 0, 1, 0),
			textSize: PANEL_TYPE.caption.size,
			color: selected ? theme.colors.onAccent : theme.colors.textSecondary,
			xAlignment: Enum.TextXAlignment.Right,
			layoutOrder: 3,
			zIndex: LABEL_Z_INDEX,
			parent: content,
		});
		countLabel.AutomaticSize = Enum.AutomaticSize.X;

		attachPressFeedback(rowButton);
		rowButton.Activated.Connect(() => {
			fusionMaterialId = power.id;
			refreshFusionSelection();
			refreshFusionFacts();
		});

		fusionRows.push({ power, chrome, ring, nameLabel, countLabel });
	}

	function refreshPowerSelection(): void {
		for (const entry of powerCards) {
			const selected = entry.power.id === inspectPowerId;
			const fill = selected ? theme.colors.accent : theme.paint.card.color;
			entry.chrome.face.BackgroundColor3 = fill;
			entry.chrome.shadow.Color = shadowOf(fill);
			entry.art.BackgroundTransparency = selected ? 0.72 : 0.84;
			entry.nameLabel.TextColor3 = selected ? theme.colors.onAccent : theme.colors.textPrimary;
			entry.countLabel.TextColor3 = selected ? theme.colors.onAccent : theme.colors.textPrimary;
			setRingThickness(entry.ring, selected ? 2 : HAIRLINE);
		}
	}

	function refreshDetailPanel(): void {
		if (detailName === undefined || detailMeta === undefined || detailDescription === undefined) {
			return;
		}
		const power = findPower(owned, inspectPowerId);
		if (detailToken !== undefined) {
			detailToken.setPower(power?.id, power?.rarity ?? "common");
		}
		if (power === undefined) {
			detailName.Text = "No power selected";
			detailMeta.Text = "";
			detailDescription.Text = "";
			return;
		}
		detailName.Text = powerName(power.id);
		detailMeta.Text = `${rarityLabel(power.rarity)} · x${power.count}`;
		detailDescription.Text = descriptionForPower(power.id);
	}

	function refreshFusionSelection(): void {
		for (const entry of fusionRows) {
			const selected = entry.power.id === fusionMaterialId;
			const fill = selected ? theme.colors.accent : theme.paint.card.color;
			entry.chrome.face.BackgroundColor3 = fill;
			entry.chrome.shadow.Color = shadowOf(fill);
			entry.nameLabel.TextColor3 = selected ? theme.colors.onAccent : theme.colors.textPrimary;
			entry.countLabel.TextColor3 = selected ? theme.colors.onAccent : theme.colors.textSecondary;
			setRingThickness(entry.ring, selected ? 2 : HAIRLINE);
		}
	}

	function refreshFusionFacts(): void {
		if (fusionHeading === undefined || fusionOdds === undefined || fuseButton === undefined) {
			return;
		}
		const power = findPower(owned, fusionMaterialId);
		if (power === undefined) {
			fusionHeading.Text = "Select a power";
			fusionOdds.Text = "Choose a power to see the fusion odds.";
			fusionEnabled = false;
			fuseButton.Active = false;
			dimChunkyChrome(fuseButton, true);
			return;
		}

		fusionHeading.Text = `${powerName(power.id)} x${power.count}`;
		const rule = FUSION_TABLE[power.rarity];
		if (power.count < FUSION_INPUT_COUNT) {
			fusionOdds.Text = `Need ${FUSION_INPUT_COUNT}: you have ${power.count}`;
			fusionEnabled = false;
		} else if (rule === undefined) {
			fusionOdds.Text = "Top-tier powers cannot be fused.";
			fusionEnabled = false;
		} else {
			fusionOdds.Text = `${FUSION_INPUT_COUNT} become one ${rarityLabel(rule.nextRarity)} on a ${rule.successPercent}% roll. Both are spent either way.`;
			fusionEnabled = true;
		}
		fuseButton.Active = fusionEnabled;
		dimChunkyChrome(fuseButton, !fusionEnabled);
	}

	function selectInventoryTab(tab: string): void {
		const fusionSelected = tab === "Fusion";
		if (powersView !== undefined) {
			powersView.Visible = !fusionSelected;
		}
		if (fusionView !== undefined) {
			fusionView.Visible = fusionSelected;
		}
	}

	// roblox-ts compiles nested function declarations to `local function`
	// statements in source order rather than hoisting them like JavaScript.
	// Calling these before their declarations exist invokes nil, aborting the
	// client bootstrap after the blank Inventory panel was parented and leaving
	// no rail behind. Keep the entire initialisation block at the bottom, after
	// every function it calls has been declared and assigned.
	buildBase();
	buildPowersView();
	buildFusionView();
	refreshPowerSelection();
	refreshDetailPanel();
	refreshFusionSelection();
	refreshFusionFacts();

	return panel.frame;
}
