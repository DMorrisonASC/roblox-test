import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import { voteCaption } from "client/dontSpillIt/hudPresentation";
import type { VoteCounts } from "client/dontSpillIt/uiController";
import { DontSpillItConfig, MapOption } from "shared/dontSpillIt/config";
import { shadowOf } from "shared/ui/chunky-chrome";
import { illustrateCourse } from "shared/ui/illustrations";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, RAIL_FONT, SPACING, TYPOGRAPHY } from "shared/ui/scale";
import { applyElevation } from "shared/ui/shadow";
import { addTextSizeConstraint } from "shared/ui/text";

// Placeholder. One set of cards reflows into a list. The cards stay mounted
// so changing orientation preserves both input focus and the selected vote.
const POSTER_HEIGHT = 102;
const WIDE_CARD = UDim2.fromOffset(226, 240);
const LIST_CARD = UDim2.fromOffset(476, 118);
const HEADER = 64;

function buildMapThumbnail(parent: GuiObject, opt: MapOption): Frame {
	const thumb = new Instance("Frame");
	thumb.Size = new UDim2(1, -16, 0, POSTER_HEIGHT);
	thumb.Position = new UDim2(0, 8, 0, 8);
	// One illustration per course replaces the repeated soup bowl. Keep the
	// scene colour independent of the selection ring, so a red map can still
	// show the same mint confirmation as the rest of the ballot.
	thumb.BackgroundColor3 = Theme.CARD;
	thumb.ClipsDescendants = true;
	thumb.ZIndex = parent.ZIndex + 1;
	thumb.Parent = parent;
	Theme.AddCorner(thumb, 12);
	const tint = opt.Accent ?? Theme.GOLD;
	Theme.AddGradient(thumb, Theme.CARD, Theme.TROUGH, 55);

	if (opt.Available) {
		illustrateCourse(thumb, opt.Id);
		const accent = new Instance("Frame");
		accent.Name = "Ready";
		accent.BackgroundColor3 = tint;
		accent.BorderSizePixel = 0;
		accent.Position = new UDim2(0.1, 0, 1, -SPACING.xs);
		accent.Size = new UDim2(0.8, 0, 0, SPACING.xs);
		accent.ZIndex = thumb.ZIndex + 3;
		accent.Parent = thumb;
		Theme.AddCorner(accent, SPACING.xs);
		const tag = Theme.MakeText(
			thumb,
			opt.Badge,
			UDim2.fromOffset(55, 21),
			UDim2.fromOffset(SPACING.xs, SPACING.xs),
			RAIL_FONT,
			TYPOGRAPHY.overline.size,
			Theme.GOLD,
		);
		tag.Name = "MapBadge";
		tag.ZIndex = thumb.ZIndex + 3;
		tag.BackgroundColor3 = Theme.TROUGH;
		tag.BackgroundTransparency = 0.05;
		Theme.AddCorner(tag, SPACING.sm);
	} else {
		Theme.MakeText(
			thumb,
			"COMING SOON",
			new UDim2(1, 0, 0, 32),
			new UDim2(0, 0, 0.5, -16),
			Enum.Font.FredokaOne,
			18,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			thumb.ZIndex + 2,
		);
	}
	return thumb;
}

export function buildCourseBallot(gui: Frame, cast: (id: string) => void) {
	const voteFrame = new Instance("Frame");
	voteFrame.Name = "MapVotingFrame";
	voteFrame.AnchorPoint = new Vector2(0.5, 0.5);
	voteFrame.Position = new UDim2(0.5, 0, 0.55, 0);
	voteFrame.Size = new UDim2(0, 764, 0, 326);
	voteFrame.BackgroundColor3 = Theme.PANEL;
	voteFrame.Visible = false;
	voteFrame.ZIndex = 24;
	voteFrame.Parent = gui;
	Theme.AddCorner(voteFrame, 18);
	Theme.AddStroke(voteFrame, 5, Theme.DARK_OUTLINE);
	Theme.AddGradient(voteFrame, Theme.PANEL, Theme.TROUGH, 90);

	Theme.MakeText(
		voteFrame,
		"PICK A COURSE",
		new UDim2(0.75, 0, 0, 42),
		new UDim2(0, 24, 0, 10),
		Enum.Font.FredokaOne,
		TYPOGRAPHY.h5.size,
		Theme.GOLD,
		Enum.TextXAlignment.Left,
		3,
		Theme.DARK_OUTLINE,
		25,
	);
	// The countdown sits in the same corner as a primary action would, so
	// it must not wear a primary-button fill. A matte trough capsule with
	// red numerals reads as a timer at a glance while the three vote cards
	// below carry the only raised, glossy, press-feedback surfaces.
	const voteTimerPill = Theme.MakeText(
		voteFrame,
		"10s",
		new UDim2(0, 86, 0, 36),
		new UDim2(1, -108, 0, 12),
		Enum.Font.FredokaOne,
		22,
		Theme.GOLD,
		Enum.TextXAlignment.Center,
		2,
		Theme.DARK_OUTLINE,
		25,
	);
	voteTimerPill.BackgroundTransparency = 0;
	voteTimerPill.BackgroundColor3 = Theme.TROUGH;
	Theme.AddCorner(voteTimerPill, 12);
	Theme.AddStroke(voteTimerPill, 2.5, Theme.BORDER);

	applyElevation(voteFrame, "overlay");
	const ballotFit = new Instance("UIScale");
	ballotFit.Parent = voteFrame;
	voteFrame.Active = true;
	voteFrame.SelectionGroup = true;
	const deck = new Instance("Frame");
	deck.Name = "Courses";
	deck.BackgroundTransparency = 1;
	deck.Position = UDim2.fromOffset(0, HEADER);
	deck.Size = new UDim2(1, 0, 1, -HEADER - SPACING.xl);
	deck.ZIndex = 25;
	deck.Parent = voteFrame;
	const layout = new Instance("UIListLayout");
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	layout.VerticalAlignment = Enum.VerticalAlignment.Center;
	layout.Parent = deck;
	let first: TextButton | undefined;

	interface VoteCardInfo {
		card: TextButton;
		count: TextLabel;
		stroke: UIStroke;
		available: boolean;
	}
	const arrangeCards = new Array<(portrait: boolean) => void>();
	const voteCards = new Map<string, VoteCardInfo>();
	let selectedVoteId: string | undefined;
	// Vote totals and phase updates travel on separate remotes. Totals can
	// arrive before the next ballot opens, so refresh the caption and ring
	// together on both events. Otherwise "Yours" survives on a zero-vote
	// card even after the local selection has been cleared.
	let voteTotals: VoteCounts = {};
	const updateVotes = (counts: VoteCounts): void => {
		voteTotals = counts;
		for (const [id, info] of voteCards) {
			if (!info.available) continue;
			const picked = id === selectedVoteId;
			const n = counts[id] ?? 0;
			info.stroke.Color = picked ? Theme.GREEN : Theme.BORDER;
			info.stroke.Thickness = picked ? 4 : 1;
			info.count.BackgroundColor3 = picked ? Theme.GREEN : Theme.SURFACE;
			info.count.TextColor3 = picked ? Theme.TROUGH : Theme.TEXT_SECONDARY;
			info.count.Text = voteCaption(n, picked);
		}
	};
	for (let i = 1; i <= DontSpillItConfig.MAP_OPTIONS.size(); i++) {
		const opt = DontSpillItConfig.MAP_OPTIONS[i - 1];
		const card = new Instance("TextButton");
		card.Name = `VoteCard_${opt.Id}`;
		card.Size = WIDE_CARD;
		card.LayoutOrder = i;
		card.Interactable = opt.Available === true;
		card.Selectable = opt.Available === true;
		card.Active = opt.Available === true;
		if (opt.Available && first === undefined) first = card;
		card.BackgroundColor3 = opt.Available ? Theme.CARD : Theme.SURFACE;
		card.Text = "";
		// The shared press feedback owns the click response; leaving the
		// engine AutoButtonColor on would add a second, conflicting tint
		// language over the UIScale press.
		card.AutoButtonColor = false;
		card.ZIndex = 25;
		card.Parent = deck;
		Theme.AddCorner(card, 12);
		Theme.AddGradient(
			card,
			opt.Available ? Theme.CARD : Theme.SURFACE,
			opt.Available ? Theme.PANEL : Theme.TROUGH,
			90,
		);
		const stroke = Theme.AddStroke(card, 1, opt.Available ? Theme.BORDER : Theme.TEXT_DISABLED);

		// Interaction affordance lives on the whole card, the element that
		// actually receives Activated. Available cards get the full chunky
		// raised treatment: a short shadow, a narrow highlight and
		// hover/press UIScale feedback. Unavailable cards are static
		// previews, so they stay matte with no shadow or press cue. Before
		// this split the card was the flattest thing in the panel while
		// its read-only header, status tag and vote count wore the bright
		// fills - players read those labels as buttons and missed the card.
		if (opt.Available) {
			applyElevation(card, "control", shadowOf(Theme.CARD));
			Theme.AddGloss(card, 0.34, 0.74, 12);
			attachPressFeedback(card);
		}

		// The map name is a heading inside the pressable card, so it is a
		// transparent row beneath the illustrated map rather
		// than a filled red pill that competed with the card itself.
		const header = new Instance("Frame");
		header.Name = "TitleRow";
		header.Position = UDim2.fromOffset(0, 114);
		header.Size = new UDim2(1, 0, 0, 34);
		header.BackgroundTransparency = 1;
		header.BorderSizePixel = 0;
		header.ZIndex = 26;
		header.Parent = card;
		const title = Theme.MakeText(
			header,
			opt.Title,
			new UDim2(1, -10, 1, 0),
			new UDim2(0, 5, 0, 0),
			Enum.Font.FredokaOne,
			18,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			27,
		);
		title.TextScaled = true;
		title.TextWrapped = false;
		addTextSizeConstraint(title, TYPOGRAPHY.body2.size, TYPOGRAPHY.h6.size);
		const thumbnail = buildMapThumbnail(card, opt);

		const sub = Theme.MakeText(
			card,
			opt.Subtitle,
			new UDim2(1, -16, 0, 38),
			new UDim2(0, 8, 0, 144),
			FONT,
			TYPOGRAPHY.body1.size,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			26,
		);
		sub.TextWrapped = true;

		// The inset count is a live readout. Only the chosen card fills
		// it with mint, pairing a written confirmation with the border
		// so selection remains clear without relying on hue alone.
		const countPill = Theme.MakeText(
			card,
			opt.Available ? "0 votes" : "LOCKED",
			new UDim2(0.76, 0, 0, 32),
			new UDim2(0.12, 0, 1, -40),
			RAIL_FONT,
			TYPOGRAPHY.subtitle1.size,
			opt.Available ? Color3.fromRGB(255, 255, 255) : Theme.TEXT_DISABLED,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			26,
		);

		if (opt.Available) {
			countPill.BackgroundTransparency = 0;
			countPill.BackgroundColor3 = Theme.SURFACE;
			Theme.AddCorner(countPill, 16);
			card.Activated.Connect(() => {
				if (!voteFrame.Visible || selectedVoteId === opt.Id) return;
				selectedVoteId = opt.Id;
				cast(opt.Id);
				updateVotes(voteTotals);
			});
		}
		arrangeCards.push((portrait) => {
			card.Size = portrait ? LIST_CARD : WIDE_CARD;
			thumbnail.Size = portrait ? UDim2.fromOffset(144, POSTER_HEIGHT) : new UDim2(1, -16, 0, POSTER_HEIGHT);
			header.Size = new UDim2(1, portrait ? -158 : 0, 0, 34);
			header.Position = portrait ? UDim2.fromOffset(158, 4) : UDim2.fromOffset(0, 114);
			sub.Size = new UDim2(1, portrait ? -166 : -16, 0, 38);
			sub.Position = portrait ? UDim2.fromOffset(158, 32) : UDim2.fromOffset(8, 144);
			countPill.Size = portrait ? UDim2.fromOffset(230, 32) : new UDim2(0.76, 0, 0, 32);
			countPill.Position = portrait ? UDim2.fromOffset(201, 73) : new UDim2(0.12, 0, 1, -40);
		});
		voteCards.set(opt.Id, { card, count: countPill, stroke, available: opt.Available });
	}

	return {
		root: voteFrame,
		updateVotes,
		resize(portrait: boolean, width: number, height: number, scale: number, topMargin: number) {
			layout.FillDirection = portrait ? Enum.FillDirection.Vertical : Enum.FillDirection.Horizontal;
			layout.Padding = new UDim(0, portrait ? SPACING.md : SPACING.lg);
			ballotFit.Scale = scale;
			voteFrame.Size = UDim2.fromOffset(width, height);
			voteFrame.Position = new UDim2(0.5, 0, 0.5, topMargin / 2);
			for (const arrange of arrangeCards) arrange(portrait);
		},
		refresh(visible: boolean, timer: number, newBallot: boolean) {
			if (newBallot) {
				selectedVoteId = undefined;
				updateVotes(voteTotals);
			}
			voteTimerPill.Text = `${timer}s`;
			voteTimerPill.TextColor3 = timer <= 3 ? Theme.ERROR : Theme.GOLD;
			if (visible === voteFrame.Visible) return;
			voteFrame.Visible = visible;
			const focus = game.GetService("GuiService");
			if (visible && game.GetService("UserInputService").PreferredInput === Enum.PreferredInput.Gamepad) {
				focus.SelectedObject = first;
			} else if (!visible && focus.SelectedObject?.IsDescendantOf(voteFrame)) {
				focus.SelectedObject = undefined;
			}
		},
	};
}
