import { RACE_ACTION, SECTION_CLOSE, touchDockScale } from "shared/ui/layoutMetrics";
// Don't Spill It! Game HUD, tournament flow and post-race screens.
// Layout is based on the safe area. Each major surface owns its own controls.
import { buildCourseBallot } from "client/dontSpillIt/courseBallot";
import { hudFit, resolveHud } from "client/dontSpillIt/hudPresentation";
import { buildTournamentTicket, TICKET_HEIGHT } from "client/dontSpillIt/tournamentTicket";
import { buildPreferences } from "client/dontSpillIt/settingsControls";
import { buildLobbyTools } from "client/dontSpillIt/lobbyTools";
import { addTextSizeConstraint } from "shared/ui/text";

import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import {
	AVATAR_REQUEST_ATTRIBUTE,
	HUD_MODAL_ATTRIBUTE,
	LOCKER_OPEN_ATTRIBUTE,
	SHEET_OPEN_ATTRIBUTE,
	CAST_VOTE_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	PARTICIPATION_STATUS_ATTRIBUTE,
	RETURN_TO_LOBBY_REMOTE_NAME,
	SET_TOURNAMENT_OPT_IN_REMOTE_NAME,
	SOUP_HAND_ATTRIBUTE,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	WINS_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { attachPanelReveal, attachPressFeedback } from "shared/ui/press";
import { applyElevation } from "shared/ui/shadow";

const players = game.GetService("Players");
const tweenService = game.GetService("TweenService");
const replicatedStorage = game.GetService("ReplicatedStorage");

// The place owns `ReplicatedStorage.DontSpillIt.Remotes`; client code only
// resolves the existing RemoteEvents by their registry names so a missing
// remote is a loud startup error instead of a silent dead button. Nothing here
// creates or renames remotes, matching the server port's ownership contract.
const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const CastVote = getRemoteEvent(CAST_VOTE_REMOTE_NAME);
const ReturnToLobby = getRemoteEvent(RETURN_TO_LOBBY_REMOTE_NAME);
const SetTournamentOptIn = getRemoteEvent(SET_TOURNAMENT_OPT_IN_REMOTE_NAME);

// Profile payload delivered by PlayerProfileUpdate. Every field is optional
// because the UI also receives partial placeholder profiles while the player
// loads, and the Tasks/Shop views only need the fields they read.
export interface UnlockMap {
	[id: string]: boolean | undefined;
}

export interface UIProfileData {
	readonly EquippedBowlSkin?: string;
	readonly EquippedSoupStyle?: string;
	readonly EquippedTrail?: string;
	readonly EquippedEmote?: string;
	readonly UnlockedBowls?: UnlockMap;
	readonly UnlockedSoups?: UnlockMap;
	readonly UnlockedTrails?: UnlockMap;
	readonly UnlockedEmotes?: UnlockMap;
	readonly Achievements?: UnlockMap;
	readonly Wins?: number;
	readonly Qualifications?: number;
	readonly TournamentsCompleted?: number;
}

export interface LeaderboardEntry {
	readonly UserId: number;
	readonly Name: string;
	readonly Soup: number;
	readonly Qualified: boolean;
	readonly Eliminated: boolean;
	readonly IsLocal: boolean;
}

// Replicated GameStateChanged payload. The fields stay optional because the
// Studio broadcaster omits none of them today but the HUD's `or` fallbacks
// always existed and tolerate an older/newer server shape.
export interface GameStateData {
	readonly Phase?: string;
	readonly Timer?: number;
	readonly Round?: number;
	readonly TotalRounds?: number;
	readonly MapTitle?: string;
	readonly AliveCount?: number;
	readonly QualifiedCount?: number;
	readonly TotalCount?: number;
	readonly PlayerCount?: number;
	readonly QueuedCount?: number;
	readonly RosterCount?: number;
	readonly TournamentActive?: boolean;
	readonly MinPlayers?: number;
	readonly RoundTime?: number;
	readonly StatusText?: string;
}

export interface VoteCounts {
	[mapId: string]: number;
}

export interface ResultsRow {
	readonly Name: string;
	readonly Status: string;
	readonly Qualified: boolean;
	readonly Soup: number;
	readonly RoundPoints: number;
	readonly TotalPoints: number;
}

export interface ResultsPayload {
	readonly Round?: number;
	readonly TotalRounds?: number;
	readonly IsTournamentEnd?: boolean;
	readonly Champion?: string;
	readonly ChampionUserId?: number;
	readonly ChampionWins?: number;
	readonly Rows?: ReadonlyArray<ResultsRow>;
}

export interface UIControllerCallbacks {
	readonly OnSlap?: () => void;
	readonly OnSteady?: (active: boolean) => void;
	readonly OnSelectHand?: (hand: string) => void;
	readonly OnOpenCosmetics?: () => void;
	readonly OnToggleMute?: (muted: boolean) => void;
	readonly OnUIClick?: () => void;
}

export interface UIControllerApi {
	SetHandState(soupHand: string | undefined): void;
	SetInputHints(mode?: Enum.PreferredInput): void;
	SetRagdollState(ragState: string | undefined): void;
	StartCooldown(kind: string, duration: number): void;
	SetSteadyVisual(active: boolean): void;
	SetProfile(profile: UIProfileData | undefined): void;
	UpdateLeaderboard(entries?: ReadonlyArray<LeaderboardEntry>): void;
	RefreshParticipation(pulse?: boolean): void;
	OpenSubModal(name: string): void;
	UpdateState(data: GameStateData): void;
	ShowMilestoneBanner(text: string, color?: Color3): void;
	UpdateVotes(counts: VoteCounts): void;
	UpdateSoup(pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean): void;
	ShowResults(payload: ResultsPayload): void;
	PushToast(text: string, kind?: string): void;
}

// Thumbnail lookups are cached per (UserId, thumbnail type) so the three
// leaderboard rows and the winner screen never re-request the same image every
// refresh tick. Failed lookups are not cached so the next update can retry.
const avatarCache = new Map<string, string>();

function loadAvatarAsync(imgLabel: ImageLabel, userId: number | undefined, thumbType?: Enum.ThumbnailType): void {
	const key = `${tostring(userId)}_${tostring(thumbType)}`;
	// Results and ranks can change while GetUserThumbnailAsync is yielding.
	imgLabel.SetAttribute(AVATAR_REQUEST_ATTRIBUTE, key);
	imgLabel.Image = "";
	if (userId === undefined || userId <= 0) return;
	const cached = avatarCache.get(key);
	if (cached !== undefined) {
		imgLabel.Image = cached;
		return;
	}
	task.spawn(() => {
		const [ok, url] = pcall(() => {
			const [thumbnailUrl] = players.GetUserThumbnailAsync(
				userId,
				thumbType ?? Enum.ThumbnailType.HeadShot,
				Enum.ThumbnailSize.Size180x180,
			);
			return thumbnailUrl;
		});
		if (ok && typeIs(url, "string") && url !== "") {
			avatarCache.set(key, url);
			if (imgLabel.Parent !== undefined && imgLabel.GetAttribute(AVATAR_REQUEST_ATTRIBUTE) === key) {
				imgLabel.Image = url;
			}
		}
	});
}

export const UIController = {
	Build(callbacks: UIControllerCallbacks): UIControllerApi {
		const player = players.LocalPlayer;
		const playerGui = player.WaitForChild("PlayerGui");
		const existing = playerGui.FindFirstChild("DontSpillItHUD");
		if (existing !== undefined) existing.Destroy();

		const screen = new Instance("ScreenGui");
		screen.Name = "DontSpillItHUD";
		screen.ResetOnSpawn = false;
		screen.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets;
		screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
		screen.Parent = playerGui;

		// UIScale transforms a GuiObject. Read the unscaled ScreenGui to avoid
		// feeding the transformed size back into layout when the camera changes.
		const gui = new Instance("Frame");
		gui.Name = "HudCanvas";
		gui.BackgroundTransparency = 1;
		gui.Parent = screen;
		const uiScale = new Instance("UIScale");
		uiScale.Parent = gui;
		let portrait = false;
		let applyTouchLayout: (() => void) | undefined;

		// =========================================================================
		// 1. TOP-LEFT: DON'T SPILL IT! LOGO
		// =========================================================================
		// The old HUD carried a MAIN MENU button beneath this logo that reopened
		// the full-screen start screen after PLAY. That entry point is retired
		// together with the initial menu gate: the player must land directly in
		// the live game instead of being asked to dismiss a cover screen first.
		const logo = Theme.BuildGameLogo(gui, 0.78, false, new UDim2(0, 12, 0, 6), new Vector2(0, 0), 8);

		// =========================================================================
		// 2. TOP-CENTER: RACE TICKET (MAP TITLE | ROUND + DOTS | TIMER)
		// =========================================================================
		const topCluster = new Instance("Frame");
		topCluster.Name = "TopHeaderCluster";
		topCluster.AnchorPoint = new Vector2(0.5, 0);
		topCluster.Position = new UDim2(0.5, 0, 0, 12);
		topCluster.Size = new UDim2(0, 734, 0, 78);
		topCluster.BackgroundTransparency = 0;
		topCluster.BackgroundColor3 = Theme.PANEL;
		Theme.AddCorner(topCluster, 18);
		topCluster.ZIndex = 8;
		topCluster.Parent = gui;
		Theme.AddStroke(topCluster, 3, Theme.DARK_OUTLINE);
		applyElevation(topCluster, "overlay");

		// 2A. Map title and objective
		const titleOuter = new Instance("Frame");
		titleOuter.Name = "MapTitlePanel";
		titleOuter.Position = new UDim2(0, 16, 0, 6);
		titleOuter.Size = new UDim2(0, 322, 0, 68);
		titleOuter.BackgroundColor3 = Theme.PANEL;
		titleOuter.ZIndex = 9;
		titleOuter.Parent = topCluster;
		Theme.AddCorner(titleOuter, 16);
		Theme.AddStroke(titleOuter, 4, Theme.DARK_OUTLINE);
		Theme.AddGradient(titleOuter, Theme.PANEL, Theme.TROUGH, 90);

		// The map title is a heading, not a control. A solid red glossy cap
		// looked like a clickable pill (players tried to press it), so the
		// heading now sits on a matte charcoal face inside the outlined HUD
		// panel; colour belongs to the map icon and the objective copy instead.
		const redTitleBanner = new Instance("Frame");
		redTitleBanner.Name = "RedTitleBanner";
		redTitleBanner.Position = new UDim2(0, 0, 0, -4);
		redTitleBanner.Size = new UDim2(1, 0, 0, 40);
		redTitleBanner.BackgroundColor3 = Theme.CARD;
		redTitleBanner.ZIndex = 11;
		redTitleBanner.Parent = titleOuter;
		Theme.AddCorner(redTitleBanner, 18);
		Theme.AddStroke(redTitleBanner, 3.5, Theme.DARK_OUTLINE);
		Theme.AddGradient(redTitleBanner, Theme.CARD, Theme.PANEL, 90);

		Theme.BuildChefHatIcon(titleOuter, 36, new UDim2(0, 0, 0, 0), 15);

		const phaseLabel = Theme.MakeText(
			redTitleBanner,
			"THE GIANT KITCHEN",
			new UDim2(1, -40, 1, 0),
			new UDim2(0, 30, 0, 0),
			Enum.Font.FredokaOne,
			22,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3,
			Theme.DARK_OUTLINE,
			13,
		);
		phaseLabel.TextScaled = true;
		phaseLabel.TextWrapped = false;
		addTextSizeConstraint(phaseLabel, 16, 24);
		// These containers retain their label geometry and event references.
		// One continuous ticket behind them replaces three nested frames.
		const flatten = (plate: Frame) => {
			plate.BackgroundTransparency = 1;
			const border = plate.FindFirstChildOfClass("UIStroke");
			if (border) border.Enabled = false;
		};
		flatten(titleOuter);
		flatten(redTitleBanner);
		const statusLabel = Theme.MakeText(
			titleOuter,
			"Carry your soup to the FINISH!",
			new UDim2(1, -24, 0, 24),
			new UDim2(0, 12, 1, -27),
			Enum.Font.GothamBlack,
			14,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			12,
		);

		statusLabel.TextTruncate = Enum.TextTruncate.AtEnd;
		// 2B. Round status and progress markers
		const roundCapsule = new Instance("Frame");
		roundCapsule.Name = "RoundStatusPanel";
		roundCapsule.Position = new UDim2(0, 348, 0, 4);
		roundCapsule.Size = new UDim2(0, 202, 0, 62);
		roundCapsule.BackgroundColor3 = Theme.PANEL;
		roundCapsule.ZIndex = 9;
		roundCapsule.Parent = topCluster;
		Theme.AddCorner(roundCapsule, 14);
		Theme.AddStroke(roundCapsule, 3.5, Theme.BORDER);
		flatten(roundCapsule);

		const roundBadge = Theme.MakeText(
			roundCapsule,
			"ROUND 1 / 3",
			new UDim2(1, -12, 0, 28),
			new UDim2(0, 6, 0, 5),
			Enum.Font.FredokaOne,
			21,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			2.5,
			Theme.TROUGH,
			11,
		);
		const aliveLabel = Theme.MakeText(
			roundCapsule,
			"1 left   •   0 safe",
			new UDim2(1, -12, 0, 22),
			new UDim2(0, 6, 0, 34),
			Enum.Font.GothamBold,
			14,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Center,
			1.5,
			Theme.TROUGH,
			11,
		);

		// Connected round markers directly beneath Round Panel
		const progTrack = new Instance("Frame");
		progTrack.Name = "RoundProgressDots";
		progTrack.Position = new UDim2(0, 376, 0, 62);
		progTrack.Size = new UDim2(0, 146, 0, 10);
		progTrack.BackgroundTransparency = 1;
		progTrack.ZIndex = 10;
		progTrack.Parent = topCluster;

		const progLine = new Instance("Frame");
		progLine.AnchorPoint = new Vector2(0.5, 0.5);
		progLine.Position = new UDim2(0.5, 0, 0.5, 0);
		progLine.Size = new UDim2(1, 0, 0, 2);
		progLine.BackgroundColor3 = Theme.BORDER;
		progLine.ZIndex = 10;
		progLine.Parent = progTrack;
		Theme.AddCorner(progLine, 4);
		const routeProgress = new Instance("Frame");
		routeProgress.Name = "Completed";
		routeProgress.BackgroundColor3 = Theme.GREEN;
		routeProgress.Size = UDim2.fromScale(0, 1);
		routeProgress.BorderSizePixel = 0;
		routeProgress.ZIndex = 11;
		routeProgress.Parent = progLine;

		// The round marker loop is kept 1-based here while the backing
		// array is 0-based, so every `i === 1` first-dot highlight and
		// `progressDots[i - 1]` write maps to the same dot as the Studio UI.
		const progressDots: Array<Frame> = [];
		for (let i = 1; i <= DontSpillItConfig.ROUNDS_PER_TOURNAMENT; i++) {
			const dot = new Instance("Frame");
			dot.Name = `Dot_${i}`;
			dot.AnchorPoint = new Vector2(0.5, 0.5);
			dot.Position = new UDim2((i - 1) / math.max(1, DontSpillItConfig.ROUNDS_PER_TOURNAMENT - 1), 0, 0.5, 0);
			dot.Size = new UDim2(0, 10, 0, 10);
			dot.BackgroundColor3 = i === 1 ? Theme.GOLD : Theme.TEXT_DISABLED;
			dot.ZIndex = 12;
			dot.Parent = progTrack;
			Theme.AddCorner(dot, 999);
			Theme.AddStroke(dot, 3, Theme.DARK_OUTLINE);
			progressDots.push(dot);
		}

		// 2C. Mango stopwatch inset
		const timerOuter = new Instance("Frame");
		timerOuter.Name = "TimerOuter";
		timerOuter.Position = new UDim2(0, 560, 0, 4);
		timerOuter.Size = new UDim2(0, 170, 0, 66);
		timerOuter.BackgroundColor3 = Theme.PANEL;
		timerOuter.ZIndex = 9;
		timerOuter.Parent = topCluster;
		Theme.AddCorner(timerOuter, 14);
		Theme.AddStroke(timerOuter, 4, Theme.DARK_OUTLINE);
		flatten(timerOuter);

		const timerInner = new Instance("Frame");
		timerInner.AnchorPoint = new Vector2(0.5, 0.5);
		timerInner.Position = new UDim2(0.5, 0, 0.5, 0);
		timerInner.Size = new UDim2(1, -10, 1, -10);
		// The countdown is read-only HUD information. A red glossy capsule
		// matched the silhouette and highlight of the action buttons; a matte
		// charcoal face lets the stopwatch icon carry the urgency and leaves
		// gloss reserved for controls the player can actually press.
		timerInner.BackgroundColor3 = Theme.CARD;
		timerInner.ZIndex = 10;
		timerInner.Parent = timerOuter;
		Theme.AddCorner(timerInner, 20);
		const timerRim = Theme.AddStroke(timerInner, 2, Theme.BORDER);

		Theme.BuildClockIcon(timerInner, 44, new UDim2(0, 6, 0.5, -23), 12);
		const timerText = Theme.MakeText(
			timerInner,
			"0:00",
			new UDim2(1, -56, 1, 0),
			new UDim2(0, 52, 0, 0),
			Enum.Font.FredokaOne,
			34,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			0,
			Theme.DARK_OUTLINE,
			12,
		);

		// =========================================================================
		// 2D. TOP-CENTER COMPACT TOURNAMENT OPT-IN / AFK BAR (Lobby & Non-Obby!)
		// =========================================================================
		const ticket = buildTournamentTicket(screen, () => {
			const curQueued = player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
			SetTournamentOptIn.FireServer(!curQueued);
			if (callbacks.OnUIClick !== undefined) callbacks.OnUIClick();
		});

		// =========================================================================
		// 3. LEFT SIDE: LIVE 3-ROW LEADERBOARD (Crown, Real Avatars, Live Soup %)
		// =========================================================================
		const leaderboardFrame = new Instance("Frame");
		leaderboardFrame.Name = "LiveLeaderboard";
		leaderboardFrame.Position = new UDim2(0, 14, 0, 142);
		leaderboardFrame.Size = new UDim2(0, 224, 0, 128);
		leaderboardFrame.BackgroundTransparency = 1;
		leaderboardFrame.Visible = false;
		leaderboardFrame.ZIndex = 10;
		leaderboardFrame.Parent = gui;

		const standings = new Instance("UIListLayout");
		standings.Padding = new UDim(0, 7);
		standings.SortOrder = Enum.SortOrder.LayoutOrder;
		standings.Parent = leaderboardFrame;
		interface LeaderboardRow {
			row: Frame;
			stroke: UIStroke;
			grad: UIGradient;
			crown: Frame | undefined;
			rankBadge: Frame;
			rankTxt: TextLabel;
			avImg: ImageLabel;
			nameLbl: TextLabel;
			pctLbl: TextLabel;
			fill: Frame;
			lastUserId: number;
		}
		const lbRows: Array<LeaderboardRow> = [];
		for (let i = 1; i <= 3; i++) {
			const row = new Instance("Frame");
			row.Name = `LeaderboardRow_${i}`;
			row.LayoutOrder = i;
			row.Size = new UDim2(1, 0, 0, 38);
			row.BackgroundColor3 = Theme.CARD;
			row.Visible = false;
			row.ZIndex = 10;
			row.Parent = leaderboardFrame;
			Theme.AddCorner(row, 11);
			const rowStroke = Theme.AddStroke(row, 1.5, Theme.BORDER);
			const rowGrad = Theme.AddGradient(row, Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT, 90);

			let crown: Frame | undefined;
			if (i === 1) {
				crown = Theme.BuildCrownIcon(row, 22, new UDim2(0, -8, 0, -10), 14);
			}

			const rankBadge = new Instance("Frame");
			rankBadge.Position = new UDim2(0, 8, 0.5, -11);
			rankBadge.Size = new UDim2(0, 22, 0, 22);
			rankBadge.BackgroundColor3 = i === 1 ? Theme.GOLD : Theme.TEXT_SECONDARY;
			rankBadge.ZIndex = 12;
			rankBadge.Parent = row;
			Theme.AddCorner(rankBadge, 999);
			Theme.AddStroke(rankBadge, 2, Theme.DARK_OUTLINE);
			const rankTxt = Theme.MakeText(
				rankBadge,
				tostring(i),
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				Enum.Font.FredokaOne,
				14,
				Theme.DARK_OUTLINE,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				13,
			);

			const avWrap = new Instance("Frame");
			avWrap.Position = new UDim2(0, 36, 0.5, -13);
			avWrap.Size = new UDim2(0, 26, 0, 26);
			avWrap.BackgroundColor3 = Theme.CARD;
			avWrap.ClipsDescendants = true;
			avWrap.ZIndex = 12;
			avWrap.Parent = row;
			Theme.AddCorner(avWrap, 999);
			Theme.AddStroke(avWrap, 2, Color3.fromRGB(255, 255, 255));

			const avImg = new Instance("ImageLabel");
			avImg.Size = new UDim2(1, 0, 1, 0);
			avImg.BackgroundTransparency = 1;
			avImg.ZIndex = 13;
			avImg.Parent = avWrap;

			const nameLbl = Theme.MakeText(
				row,
				"",
				new UDim2(0, 96, 1, 0),
				new UDim2(0, 68, 0, 0),
				Enum.Font.GothamBold,
				14,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Left,
				1.5,
				Theme.DARK_OUTLINE,
				12,
			);
			nameLbl.TextTruncate = Enum.TextTruncate.AtEnd;

			const pctLbl = Theme.MakeText(
				row,
				"100%",
				new UDim2(0, 56, 1, 0),
				new UDim2(1, -62, 0, 0),
				Enum.Font.FredokaOne,
				17,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Right,
				2,
				Theme.DARK_OUTLINE,
				12,
			);

			const track = new Instance("Frame");
			track.Name = "RemainingSoup";
			track.Position = new UDim2(0, 66, 1, -6);
			track.Size = new UDim2(1, -76, 0, 3);
			track.BackgroundColor3 = Theme.TROUGH;
			track.BorderSizePixel = 0;
			track.ZIndex = 12;
			track.Parent = row;
			Theme.AddCorner(track, 2);
			const fill = new Instance("Frame");
			fill.Size = UDim2.fromScale(1, 1);
			fill.BorderSizePixel = 0;
			fill.ZIndex = 13;
			fill.Parent = track;
			Theme.AddCorner(fill, 2);
			lbRows.push({
				fill,
				row,
				stroke: rowStroke,
				grad: rowGrad,
				crown,
				rankBadge,
				rankTxt,
				avImg,
				nameLbl,
				pctLbl,
				lastUserId: 0,
			});
		}

		// =========================================================================
		// 4. RIGHT SIDE: SLAP & STEADY ACTION CONTROLS
		// =========================================================================
		// Pickup/Drop/Throw and the old basic strike were removed from the HUD
		// with their server systems. Slap replaces the basic action and shares
		// this two-button dock with Steady; both stay full-width 46 px controls
		// so their key/gamepad/touch hints remain reachable and legible without
		// leaving an orphaned gap where the three removed buttons used to sit.
		const actionDock = new Instance("Frame");
		actionDock.Name = "ActionDock";
		actionDock.AnchorPoint = new Vector2(1, 0.5);
		actionDock.Position = new UDim2(1, -16, 0.42, 0);
		actionDock.Size = new UDim2(0, 176, 0, 100);
		actionDock.BackgroundTransparency = 1;
		actionDock.Visible = false;
		actionDock.ZIndex = 10;
		actionDock.Parent = gui;

		interface ControlHandle {
			button: TextButton;
			stroke: UIStroke;
			grad: UIGradient;
			keyLbl: TextLabel;
			label: TextLabel;
			cd: Frame;
		}

		const makeActionBtn = (name: string, keyStr: string, labelText: string, yPos: number): ControlHandle => {
			const btn = new Instance("TextButton");
			btn.Name = name;
			btn.Position = new UDim2(0, 0, 0, yPos);
			btn.Size = new UDim2(1, 0, 0, RACE_ACTION);
			btn.BackgroundColor3 = Theme.CARD;
			btn.Text = "";
			btn.AutoButtonColor = false;
			btn.ClipsDescendants = true;
			btn.ZIndex = 10;
			btn.Parent = actionDock;
			Theme.AddCorner(btn, 14);
			const stroke = Theme.AddStroke(btn, 3, Theme.TEXT_SECONDARY);
			const grad = Theme.AddGradient(btn, Theme.DARK_WARM_TOP, Theme.DARK_WARM_BOT, 90);
			// The glossy top strip is the HUD's button signal; every clickable
			// action carries it, while static readouts stay matte.
			Theme.AddGloss(btn, 0.34, 0.76, 12);
			attachPressFeedback(btn);
			applyElevation(btn, "control");

			const cd = new Instance("Frame");
			cd.Name = "CooldownOverlay";
			cd.AnchorPoint = new Vector2(0, 1);
			cd.Position = new UDim2(0, 0, 1, 0);
			cd.Size = new UDim2(1, 0, 0, 0);
			cd.BackgroundColor3 = Theme.TROUGH;
			cd.BackgroundTransparency = 0.42;
			cd.ZIndex = 14;
			cd.Parent = btn;
			Theme.AddCorner(cd, 12);

			// Chunky white keyboard/controller keycap.
			const keycap = new Instance("Frame");
			keycap.Position = new UDim2(0, 7, 0.5, -17);
			keycap.Size = new UDim2(0, 34, 0, 34);
			keycap.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
			keycap.ZIndex = 12;
			keycap.Parent = btn;
			Theme.AddCorner(keycap, 9);
			Theme.AddStroke(keycap, 2.5, Theme.DARK_OUTLINE);
			Theme.AddGradient(keycap, Theme.CREAM_RIM, Theme.CREAM_RIM, 90);
			const keyLbl = Theme.MakeText(
				keycap,
				keyStr,
				new UDim2(1, 0, 1, 0),
				new UDim2(0, 0, 0, 0),
				Enum.Font.FredokaOne,
				22,
				Theme.TROUGH,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				13,
			);

			const textLbl = Theme.MakeText(
				btn,
				labelText,
				new UDim2(1, -56, 1, 0),
				new UDim2(0, 48, 0, 0),
				Enum.Font.FredokaOne,
				21,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				2,
				Theme.DARK_OUTLINE,
				12,
			);

			return { button: btn, stroke, grad, keyLbl, label: textLbl, cd };
		};

		const btnSlap = makeActionBtn("SlapBtn", "F", "Slap", 0);
		btnSlap.grad.Color = new ColorSequence(Theme.RED, Theme.ORANGE);
		btnSlap.stroke.Color = Theme.PANEL;
		const btnSteady = makeActionBtn("SteadyBtn", "SHF", "Steady", 54);

		btnSlap.button.Activated.Connect(() => {
			if (callbacks.OnSlap !== undefined) callbacks.OnSlap();
		});
		// Only release a hold that began on this button. Moving a cursor
		// across it must not cancel a keyboard or trigger hold.
		let holdingButton = false;
		const holdSteady = (active: boolean) => {
			if (holdingButton === active) return;
			holdingButton = active;
			callbacks.OnSteady?.(active);
		};
		btnSteady.button.MouseButton1Down.Connect(() => holdSteady(true));
		btnSteady.button.MouseButton1Up.Connect(() => holdSteady(false));
		btnSteady.button.MouseLeave.Connect(() => holdSteady(false));
		btnSteady.button.InputEnded.Connect((input) => {
			if (
				input.UserInputType === Enum.UserInputType.Touch ||
				input.UserInputType === Enum.UserInputType.MouseButton1
			) {
				holdSteady(false);
			}
		});

		// =========================================================================
		// 5. BOTTOM-CENTER: ICONIC SOUP METER (3D Bowl Medallion + Fill Bar + Giant %)
		// =========================================================================
		const soupPanel = new Instance("Frame");
		soupPanel.Name = "SoupPanel";
		soupPanel.AnchorPoint = new Vector2(0.5, 1);
		soupPanel.Position = new UDim2(0.5, 0, 1, -20);
		soupPanel.Size = new UDim2(0, 490, 0, 74);
		soupPanel.BackgroundTransparency = 1;
		soupPanel.Visible = false;
		soupPanel.ZIndex = 10;
		soupPanel.Parent = gui;

		// Outer amber-orange glossy shell
		const meterShell = new Instance("Frame");
		meterShell.Name = "MeterShell";
		meterShell.Position = new UDim2(0, 38, 0, 14);
		meterShell.Size = new UDim2(1, -38, 0, 54);
		meterShell.BackgroundColor3 = Theme.PANEL;
		meterShell.ZIndex = 10;
		meterShell.Parent = soupPanel;
		Theme.AddCorner(meterShell, 16);
		Theme.AddStroke(meterShell, 4, Theme.DARK_OUTLINE);
		Theme.AddGradient(meterShell, Theme.PANEL, Theme.TROUGH, 90);

		const meterInner = new Instance("Frame");
		meterInner.AnchorPoint = new Vector2(0.5, 0.5);
		meterInner.Position = new UDim2(0.5, 0, 0.5, 0);
		meterInner.Size = new UDim2(1, -10, 1, -10);
		meterInner.BackgroundColor3 = Theme.TROUGH;
		meterInner.ZIndex = 11;
		meterInner.Parent = meterShell;
		Theme.AddCorner(meterInner, 20);
		Theme.AddStroke(meterInner, 0, Theme.DARK_OUTLINE);

		// Golden splash accents on upper-right edge of Soup Meter
		const splashAccents = [
			{ x: 0.94, y: -0.14, w: 18, h: 10, r: -22 },
			{ x: 0.99, y: 0.06, w: 12, h: 10, r: 14 },
		];
		for (const sp of splashAccents) {
			const d = new Instance("Frame");
			d.Position = new UDim2(sp.x, 0, sp.y, 0);
			d.Size = new UDim2(0, sp.w, 0, sp.h);
			d.Rotation = sp.r;
			d.BackgroundColor3 = Theme.GOLD;
			d.ZIndex = 14;
			d.Parent = meterShell;
			Theme.AddCorner(d, 999);
			Theme.AddStroke(d, 2.5, Theme.DARK_OUTLINE);
		}

		// Progress bar groove
		const barBg = new Instance("Frame");
		barBg.Name = "BarTrack";
		barBg.Position = new UDim2(0, 44, 0.5, -13);
		barBg.Size = new UDim2(1, -158, 0, 26);
		barBg.BackgroundColor3 = Theme.TROUGH;
		barBg.ClipsDescendants = true;
		barBg.ZIndex = 12;
		barBg.Parent = meterInner;
		Theme.AddCorner(barBg, 13);
		Theme.AddStroke(barBg, 3, Theme.BORDER);

		const barFill = new Instance("Frame");
		barFill.Name = "BarFill";
		barFill.Size = new UDim2(1, 0, 1, 0);
		barFill.BackgroundColor3 = Theme.GREEN;
		barFill.BorderSizePixel = 0;
		barFill.ZIndex = 13;
		barFill.Parent = barBg;
		Theme.AddCorner(barFill, 11);
		// A percentage bar is a readout, not a button: the liquid-level
		// gradient alone communicates the value without adding the white
		// glossy strip that now means "pressable" everywhere else in the HUD.
		const barGrad = Theme.AddGradient(barFill, Theme.GREEN, Theme.GOLD, 0);
		// Fixed divisions make losses readable even without colour.
		for (let division = 1; division < 10; division++) {
			const tick = new Instance("Frame");
			tick.Name = "Division";
			tick.AnchorPoint = new Vector2(0.5, 1);
			tick.Position = UDim2.fromScale(division / 10, 1);
			tick.Size = new UDim2(0, 2, division === 5 ? 1 : 0.42, 0);
			tick.BackgroundColor3 = Theme.TROUGH;
			tick.BackgroundTransparency = 0.38;
			tick.BorderSizePixel = 0;
			tick.ZIndex = 14;
			tick.Parent = barBg;
		}

		const soupPctLabel = Theme.MakeText(
			meterInner,
			"100%",
			new UDim2(0, 110, 1, 0),
			new UDim2(1, -112, 0, -1),
			Enum.Font.FredokaOne,
			34,
			Theme.CREAM_RIM,
			Enum.TextXAlignment.Center,
			0,
			Theme.DARK_OUTLINE,
			14,
		);

		// Floating Spill Delta Badge (-X%) that pops upward on actual soup loss!
		const spillDeltaLbl = Theme.MakeText(
			soupPanel,
			"",
			new UDim2(0, 120, 0, 32),
			new UDim2(1, -116, 0, -24),
			Enum.Font.FredokaOne,
			26,
			Theme.ERROR,
			Enum.TextXAlignment.Center,
			3.5,
			Theme.DARK_OUTLINE,
			19,
		);
		spillDeltaLbl.Visible = false;

		// Center Milestone Pop Banner (Checkpoint / Qualified / Eliminated)
		const milestoneBanner = Theme.MakeText(
			gui,
			"",
			new UDim2(0, 560, 0, 62),
			new UDim2(0.5, -280, 0.24, 0),
			Enum.Font.FredokaOne,
			42,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			4.5,
			Theme.DARK_OUTLINE,
			26,
		);
		milestoneBanner.AnchorPoint = new Vector2(0.5, 0.5);
		milestoneBanner.TextScaled = true;
		milestoneBanner.TextWrapped = false;
		addTextSizeConstraint(milestoneBanner, 18, 40);
		milestoneBanner.Visible = false;
		const milestoneScale = new Instance("UIScale");
		milestoneScale.Parent = milestoneBanner;

		// Overlapping "SOUP" title perched above left of meter
		Theme.MakeText(
			soupPanel,
			"SOUP",
			new UDim2(0, 110, 0, 28),
			new UDim2(0, 82, 0, -2),
			Enum.Font.FredokaOne,
			24,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Left,
			3.5,
			Theme.DARK_OUTLINE,
			16,
		);

		// Oversized Left Medallion with LIVE 3D Soup Bowl Viewport!
		const bowlMedallion = new Instance("Frame");
		bowlMedallion.Name = "BowlMedallion";
		bowlMedallion.Position = new UDim2(0, 0, 0.5, -36);
		bowlMedallion.Size = new UDim2(0, 78, 0, 78);
		bowlMedallion.BackgroundColor3 = Theme.TROUGH;
		bowlMedallion.ZIndex = 15;
		bowlMedallion.Parent = soupPanel;
		Theme.AddCorner(bowlMedallion, 999);
		Theme.AddStroke(bowlMedallion, 4.5, Theme.DARK_OUTLINE);
		Theme.AddGradient(bowlMedallion, Theme.CARD, Theme.PANEL, 90);
		const medalViewportHolder = new Instance("Frame");
		medalViewportHolder.Size = new UDim2(1, 0, 1, 0);
		medalViewportHolder.BackgroundTransparency = 1;
		medalViewportHolder.ZIndex = 16;
		medalViewportHolder.Parent = bowlMedallion;
		Theme.BuildBowlViewport(
			medalViewportHolder,
			"ClassicCeramic",
			"TomatoClassic",
			new UDim2(0.92, 0, 0.92, 0),
			new UDim2(0.04, 0, 0.04, 0),
			16,
		);

		// Balance readouts are informational feedback, not actions, so they
		// use a matte dark capsule with semantic text/border colour instead
		// of solid bright fills that looked like buttons sitting on the soup
		// meter.
		const steadyBadge = Theme.MakeText(
			soupPanel,
			"STEADY BALANCE",
			new UDim2(0, 164, 0, 24),
			new UDim2(0.5, -82, 0, -14),
			Enum.Font.FredokaOne,
			14,
			Theme.GREEN,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			18,
		);
		steadyBadge.BackgroundTransparency = 0;
		steadyBadge.BackgroundColor3 = Theme.TROUGH;
		steadyBadge.Visible = false;
		Theme.AddCorner(steadyBadge, 8);
		Theme.AddStroke(steadyBadge, 2.5, Theme.GREEN);

		// Clear non-intrusive Balance / Stumble / Ragdoll status pill above Soup Meter (keeps HUD readable during tumbles!)
		const balanceStateBadge = Theme.MakeText(
			soupPanel,
			"WHOA! OFF BALANCE!",
			new UDim2(0, 210, 0, 26),
			new UDim2(0.5, -105, 0, -18),
			Enum.Font.FredokaOne,
			15,
			Theme.ORANGE,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			19,
		);
		balanceStateBadge.BackgroundTransparency = 0;
		balanceStateBadge.BackgroundColor3 = Theme.TROUGH;
		balanceStateBadge.Visible = false;
		Theme.AddCorner(balanceStateBadge, 9);
		const balanceStateBadgeStroke = Theme.AddStroke(balanceStateBadge, 2.5, Theme.ORANGE);

		// =========================================================================
		// 6. BOTTOM-RIGHT: HOLD SOUP HAND SELECTOR (Exact 1:1 Match!)
		// =========================================================================
		// This panel is the soup-hand selector, not a free-hand pickup HUD:
		// SetSoupHand / SOUP_HAND_ATTRIBUTE switching is independent of the
		// retired pickup system, so the LEFT/RIGHT soup controls stay. Only
		// the old pickup-only FreeHandBar underneath was removed; shrinking
		// the panel to the two 46 px hand buttons leaves no empty slot where
		// it sat.
		const handsOuter = new Instance("Frame");
		handsOuter.Name = "HandsPanel";
		handsOuter.AnchorPoint = new Vector2(1, 1);
		handsOuter.Position = new UDim2(1, -16, 1, -14);
		handsOuter.Size = new UDim2(0, 278, 0, 84);
		handsOuter.BackgroundColor3 = Theme.PANEL;
		handsOuter.ZIndex = 10;
		handsOuter.Parent = gui;
		Theme.AddCorner(handsOuter, 24);
		Theme.AddStroke(handsOuter, 4, Theme.DARK_OUTLINE);

		const handsInner = new Instance("Frame");
		handsInner.AnchorPoint = new Vector2(0.5, 0.5);
		handsInner.Position = new UDim2(0.5, 0, 0.5, 0);
		handsInner.Size = new UDim2(1, -10, 1, -10);
		handsInner.BackgroundColor3 = Theme.TROUGH;
		handsInner.ZIndex = 11;
		handsInner.Parent = handsOuter;
		Theme.AddCorner(handsInner, 19);
		flatten(handsOuter);
		Theme.AddGradient(handsInner, Theme.PANEL, Theme.TROUGH, 90);

		// Top overlapping header with Cartoon Hand Icon + HOLD SOUP
		const holdHeader = new Instance("Frame");
		holdHeader.AnchorPoint = new Vector2(0.5, 0.5);
		holdHeader.Position = new UDim2(0.5, 4, 0, -2);
		holdHeader.Size = new UDim2(0, 186, 0, 32);
		holdHeader.BackgroundColor3 = Theme.CARD;
		holdHeader.ZIndex = 14;
		holdHeader.Parent = handsOuter;
		Theme.AddCorner(holdHeader, 12);
		Theme.AddStroke(holdHeader, 3, Theme.DARK_OUTLINE);
		Theme.BuildHandIcon(holdHeader, 44, new UDim2(0, -14, 0.5, -24), 16);
		Theme.MakeText(
			holdHeader,
			"HOLD SOUP",
			new UDim2(1, -34, 1, 0),
			new UDim2(0, 32, 0, 0),
			Enum.Font.FredokaOne,
			20,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3,
			Theme.DARK_OUTLINE,
			15,
		);

		interface HandButtonHandle {
			btn: TextButton;
			stroke: UIStroke;
			grad: UIGradient;
			label: TextLabel;
			labelStroke: UIStroke | undefined;
			check: Frame;
		}

		const makeHandBtn = (name: string, labelText: string, xPos: number): HandButtonHandle => {
			const b = new Instance("TextButton");
			b.Name = name;
			b.Position = new UDim2(0, xPos, 0, 22);
			b.Size = new UDim2(0, 120, 0, 46);
			b.BackgroundColor3 = Theme.TROUGH;
			b.Text = "";
			b.ZIndex = 12;
			b.Parent = handsInner;
			Theme.AddCorner(b, 14);
			const st = Theme.AddStroke(b, 3, Theme.BORDER);
			const gr = Theme.AddGradient(b, Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT, 90);
			b.AutoButtonColor = false;
			attachPressFeedback(b);
			Theme.AddGloss(b, 0.34, 0.76, 14);
			const lbl = Theme.MakeText(
				b,
				labelText,
				new UDim2(1, -10, 1, 0),
				new UDim2(0, 5, 0, 0),
				Enum.Font.FredokaOne,
				21,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				2.5,
				Theme.DARK_OUTLINE,
				14,
			);
			const lblStroke = lbl.FindFirstChildOfClass("UIStroke");
			const chk = Theme.BuildCheckBadge(b, 24, new UDim2(1, -28, 0.5, -12), 15);
			chk.Visible = false;
			return { btn: b, stroke: st, grad: gr, label: lbl, labelStroke: lblStroke, check: chk };
		};

		const leftHandBtn = makeHandBtn("LeftHandBtn", "LEFT", 10);
		const rightHandBtn = makeHandBtn("RightHandBtn", "RIGHT", 138);

		leftHandBtn.btn.Activated.Connect(() => {
			if (callbacks.OnSelectHand !== undefined) callbacks.OnSelectHand("Left");
		});
		rightHandBtn.btn.Activated.Connect(() => {
			if (callbacks.OnSelectHand !== undefined) callbacks.OnSelectHand("Right");
		});

		// =========================================================================
		// 7. CENTER COUNTDOWN BANNER (With Crisp Spring-Pop Scale Animation!)
		// =========================================================================
		const countdownLabel = Theme.MakeText(
			gui,
			"",
			new UDim2(0, 520, 0, 106),
			new UDim2(0.5, -260, 0.21, 0),
			Enum.Font.FredokaOne,
			54,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			5,
			Theme.DARK_OUTLINE,
			25,
		);
		countdownLabel.AnchorPoint = new Vector2(0.5, 0.5);
		countdownLabel.Position = UDim2.fromScale(0.5, 0.29);
		countdownLabel.TextScaled = true;
		countdownLabel.TextWrapped = false;
		addTextSizeConstraint(countdownLabel, 20, 54);
		countdownLabel.Visible = false;
		const countdownScale = new Instance("UIScale");
		countdownScale.Parent = countdownLabel;
		let lastCountdownText = "";

		// =========================================================================
		// 8. MAP VOTING PANEL (Chunky hybrid: pressable cards, matte readouts)
		// =========================================================================
		const ballot = buildCourseBallot(gui, (id) => {
			CastVote.FireServer(id);
			callbacks.OnUIClick?.();
		});

		// The retired start screen used to own all three entry points. Keep
		// them accessible in the lobby without building a hidden menu or
		// running its animation for the lifetime of the client.
		// =========================================================================
		// 9B. FUNCTIONAL SUB-MODALS FOR SHOP, TASKS & SETTINGS
		// =========================================================================
		const subBackdrop = new Instance("Frame");
		subBackdrop.Name = "SubModalBackdrop";
		subBackdrop.Size = new UDim2(1, 0, 1, 0);
		subBackdrop.BackgroundColor3 = Theme.TROUGH;
		subBackdrop.BackgroundTransparency = 0.42;
		subBackdrop.Visible = false;
		subBackdrop.ZIndex = 45;
		subBackdrop.Active = true;
		subBackdrop.Parent = gui;

		const subOuter = new Instance("Frame");
		subOuter.AnchorPoint = new Vector2(0.5, 0.5);
		subOuter.Position = new UDim2(0.5, 0, 0.52, 0);
		subOuter.Size = new UDim2(0, 620, 0, 410);
		subOuter.BackgroundColor3 = Theme.CARD;
		subOuter.ZIndex = 46;
		subOuter.Parent = subBackdrop;
		Theme.AddCorner(subOuter, 26);
		Theme.AddStroke(subOuter, 4.5, Theme.DARK_OUTLINE);

		const subInner = new Instance("Frame");
		subInner.AnchorPoint = new Vector2(0.5, 0.5);
		subInner.Position = new UDim2(0.5, 0, 0.5, 0);
		subInner.Size = new UDim2(1, -12, 1, -12);
		subInner.BackgroundColor3 = Theme.PANEL;
		subInner.ZIndex = 47;
		subInner.Parent = subOuter;
		Theme.AddCorner(subInner, 22);
		Theme.AddGradient(subInner, Theme.PANEL, Theme.TROUGH, 90);

		const subHeader = new Instance("Frame");
		subHeader.Position = new UDim2(0, 16, 0, -22);
		subHeader.Size = new UDim2(0, 232, 0, 52);
		subHeader.BackgroundColor3 = Theme.PANEL;
		subHeader.ZIndex = 50;
		subHeader.Parent = subOuter;
		Theme.AddCorner(subHeader, 20);
		Theme.AddStroke(subHeader, 4, Theme.DARK_OUTLINE);
		const subTitleLbl = Theme.MakeText(
			subHeader,
			"TASKS",
			new UDim2(1, -16, 1, 0),
			new UDim2(0, 8, 0, 0),
			Enum.Font.FredokaOne,
			26,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			3,
			Theme.DARK_OUTLINE,
			51,
		);

		const subClose = new Instance("TextButton");
		subClose.Position = new UDim2(1, -44, 0, -20);
		subClose.Size = UDim2.fromOffset(SECTION_CLOSE, SECTION_CLOSE);
		subClose.BackgroundColor3 = Theme.RED;
		subClose.Text = "";
		subClose.AutoButtonColor = false;
		attachPressFeedback(subClose);
		subClose.ZIndex = 50;
		subClose.Parent = subOuter;
		Theme.AddCorner(subClose, 999);
		Theme.AddStroke(subClose, 4, Theme.BORDER);
		Theme.AddGradient(subClose, Theme.RED_TOP, Theme.RED_BOT, 90);
		Theme.MakeText(
			subClose,
			"X",
			new UDim2(1, 0, 1, 0),
			new UDim2(0, 0, 0, -1),
			Enum.Font.FredokaOne,
			26,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3,
			Theme.DARK_OUTLINE,
			51,
		);
		subClose.Activated.Connect(() => {
			subBackdrop.Visible = false;
		});

		const subScroll = new Instance("ScrollingFrame");
		subScroll.Position = new UDim2(0, 18, 0, 44);
		subScroll.Size = new UDim2(1, -36, 1, -60);
		subScroll.BackgroundTransparency = 1;
		subScroll.ScrollBarThickness = 5;
		subScroll.CanvasSize = new UDim2(0, 0, 0, 0);
		subScroll.AutomaticCanvasSize = Enum.AutomaticSize.Y;
		subScroll.Selectable = true;
		subScroll.ZIndex = 48;
		subScroll.Parent = subInner;
		const subListLayout = new Instance("UIListLayout");
		subListLayout.Padding = new UDim(0, 10);
		subListLayout.Parent = subScroll;

		let currentProfile: UIProfileData | undefined;
		let soundMuted = false;
		let updatePreferences: ((side: string, input: Enum.PreferredInput) => void) | undefined;
		const refreshPreferences = () => {
			const side = player.GetAttribute(SOUP_HAND_ATTRIBUTE);
			updatePreferences?.(side === "Left" ? "Left" : "Right", game.GetService("UserInputService").PreferredInput);
		};

		const openSubModal = (kind: string): void => {
			updatePreferences = undefined;
			subScroll.CanvasPosition = Vector2.zero;
			for (const c of subScroll.GetChildren()) {
				if (c.IsA("Frame")) c.Destroy();
			}
			subTitleLbl.Text = string.upper(kind);
			subBackdrop.Visible = true;

			const prof: UIProfileData = currentProfile ?? {
				Achievements: {},
				UnlockedBowls: { ClassicCeramic: true },
				Wins: 0,
				Qualifications: 0,
			};

			if (kind === "Tasks") {
				const keys: Array<string> = [];
				for (const [k] of CosmeticsCatalog.Achievements) keys.push(k);
				keys.sort(
					(a, b) =>
						(CosmeticsCatalog.Achievements.get(a)?.Order ?? 99) <
						(CosmeticsCatalog.Achievements.get(b)?.Order ?? 99),
				);
				for (const id of keys) {
					const ach = CosmeticsCatalog.Achievements.get(id);
					if (ach === undefined) continue;
					const done = prof.Achievements !== undefined && prof.Achievements[id] === true;
					const row = new Instance("Frame");
					row.Size = new UDim2(1, -8, 0, 94);
					row.BackgroundColor3 = done ? Theme.PANEL : Theme.CARD;
					row.ZIndex = 49;
					row.Parent = subScroll;
					Theme.AddCorner(row, 14);
					Theme.AddStroke(row, 2.5, done ? Theme.GREEN : Theme.BORDER);

					const name = Theme.MakeText(
						row,
						ach.Name,
						new UDim2(1, -116, 0, 30),
						new UDim2(0, 14, 0, 6),
						Enum.Font.FredokaOne,
						20,
						Theme.GOLD,
						Enum.TextXAlignment.Left,
						2,
						Theme.DARK_OUTLINE,
						50,
					);
					name.TextScaled = true;
					name.TextWrapped = false;
					addTextSizeConstraint(name, 12, 20);
					const d = Theme.MakeText(
						row,
						`${ach.Description} • ${ach.RewardText}`,
						new UDim2(1, -28, 0, 48),
						new UDim2(0, 14, 0, 38),
						Enum.Font.GothamBold,
						14,
						Theme.TEXT_SECONDARY,
						Enum.TextXAlignment.Left,
						0,
						undefined,
						50,
					);
					d.TextWrapped = true;

					const badge = Theme.MakeText(
						row,
						done ? "DONE ✓" : "ACTIVE",
						new UDim2(0, 82, 0, 26),
						new UDim2(1, -94, 0, 8),
						Enum.Font.FredokaOne,
						15,
						Color3.fromRGB(255, 255, 255),
						Enum.TextXAlignment.Center,
						2,
						Theme.DARK_OUTLINE,
						50,
					);
					badge.BackgroundTransparency = 0;
					badge.BackgroundColor3 = done ? Theme.GREEN : Theme.CARD;
					Theme.AddCorner(badge, 10);
				}
			} else if (kind === "Shop") {
				// Honest Unlock Shop showing all Bowls & Soup Styles earned by playing (zero pay-to-win!)
				const intro = new Instance("Frame");
				intro.Size = new UDim2(1, -8, 0, 48);
				intro.BackgroundColor3 = Theme.CARD;
				intro.ZIndex = 49;
				intro.Parent = subScroll;
				Theme.AddCorner(intro, 12);
				const introLbl = Theme.MakeText(
					intro,
					"Earn Bowls, Soup Effects, Trails & Emotes by completing Tasks and winning Tournaments!",
					new UDim2(1, -16, 1, 0),
					new UDim2(0, 8, 0, 0),
					Enum.Font.GothamBold,
					13,
					Theme.GOLD,
					Enum.TextXAlignment.Center,
					0,
					undefined,
					50,
				);
				introLbl.TextWrapped = true;

				const keys: Array<string> = [];
				for (const [k] of CosmeticsCatalog.BowlSkins) keys.push(k);
				keys.sort(
					(a, b) =>
						(CosmeticsCatalog.BowlSkins.get(a)?.Order ?? 99) <
						(CosmeticsCatalog.BowlSkins.get(b)?.Order ?? 99),
				);
				for (const id of keys) {
					const item = CosmeticsCatalog.BowlSkins.get(id);
					if (item === undefined) continue;
					const unlocked = prof.UnlockedBowls !== undefined && prof.UnlockedBowls[id] === true;
					const row = new Instance("Frame");
					row.Size = new UDim2(1, -8, 0, 68);
					row.BackgroundColor3 = Theme.CARD;
					row.ZIndex = 49;
					row.Parent = subScroll;
					Theme.AddCorner(row, 14);
					Theme.AddStroke(row, 2.5, unlocked ? Theme.GREEN : Theme.BORDER);

					Theme.BuildBowlViewport(
						row,
						id,
						"TomatoClassic",
						new UDim2(0, 58, 0, 58),
						new UDim2(0, 8, 0.5, -29),
						50,
					);
					Theme.MakeText(
						row,
						item.Name,
						new UDim2(0.54, 0, 0, 26),
						new UDim2(0, 74, 0, 8),
						Enum.Font.FredokaOne,
						20,
						Color3.fromRGB(255, 255, 255),
						Enum.TextXAlignment.Left,
						2,
						Theme.DARK_OUTLINE,
						50,
					);
					Theme.MakeText(
						row,
						unlocked ? "Owned — Equip in Cosmetics!" : item.UnlockHint,
						new UDim2(0.54, 0, 0, 22),
						new UDim2(0, 74, 0, 36),
						Enum.Font.GothamBold,
						12,
						Theme.TEXT_SECONDARY,
						Enum.TextXAlignment.Left,
						0,
						undefined,
						50,
					);

					const goBtn = new Instance("TextButton");
					goBtn.Position = new UDim2(1, -118, 0.5, -18);
					goBtn.Size = new UDim2(0, 106, 0, 36);
					goBtn.BackgroundColor3 = unlocked ? Theme.GREEN : Theme.GOLD;
					goBtn.Text = unlocked ? "EQUIP" : "VIEW TASK";
					goBtn.Font = Enum.Font.FredokaOne;
					goBtn.TextSize = 15;
					goBtn.TextColor3 = unlocked ? Color3.fromRGB(255, 255, 255) : Theme.DARK_OUTLINE;
					goBtn.ZIndex = 50;
					goBtn.Parent = row;
					Theme.AddCorner(goBtn, 10);
					Theme.AddStroke(goBtn, 2.5, Theme.DARK_OUTLINE);
					goBtn.Activated.Connect(() => {
						subBackdrop.Visible = false;
						if (unlocked) {
							if (callbacks.OnOpenCosmetics !== undefined) callbacks.OnOpenCosmetics();
						} else {
							openSubModal("Tasks");
						}
					});
				}
			} else if (kind === "Settings") {
				updatePreferences = buildPreferences(subScroll, callbacks, soundMuted, (muted) => {
					soundMuted = muted;
					callbacks.OnToggleMute?.(muted);
				});
				refreshPreferences();
			}
		};
		const tools = buildLobbyTools(gui, (id) => {
			callbacks.OnUIClick?.();
			if (id === "Cosmetics") callbacks.OnOpenCosmetics?.();
			else openSubModal(id);
		});
		const tasksBadgeLbl = tools.taskCount;
		const handChanged = player.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(refreshPreferences);
		// =========================================================================
		// 10. BETWEEN-ROUND RESULTS MODAL
		// =========================================================================
		const resultsFrame = new Instance("Frame");
		resultsFrame.Name = "ResultsFrame";
		resultsFrame.AnchorPoint = new Vector2(0.5, 0.5);
		resultsFrame.Position = UDim2.fromScale(0.5, 0.5);
		resultsFrame.Size = new UDim2(0, 636, 0, 418);
		resultsFrame.BackgroundColor3 = Theme.PANEL;
		resultsFrame.Visible = false;
		resultsFrame.ZIndex = 26;
		resultsFrame.Parent = gui;
		Theme.AddCorner(resultsFrame, 24);
		Theme.AddStroke(resultsFrame, 5, Theme.DARK_OUTLINE);
		Theme.AddGradient(resultsFrame, Theme.PANEL, Theme.TROUGH, 90);

		const resultsTitle = Theme.MakeText(
			resultsFrame,
			"ROUND RESULTS",
			new UDim2(1, 0, 0, 42),
			new UDim2(0, 0, 0, 12),
			Enum.Font.FredokaOne,
			32,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			3.5,
			Theme.DARK_OUTLINE,
			27,
		);
		const resultsSub = Theme.MakeText(
			resultsFrame,
			"",
			new UDim2(1, 0, 0, 26),
			new UDim2(0, 0, 0, 52),
			Enum.Font.FredokaOne,
			18,
			Theme.GREEN,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			27,
		);

		const listScroll = new Instance("ScrollingFrame");
		listScroll.Position = new UDim2(0, 22, 0, 86);
		listScroll.Size = new UDim2(1, -44, 1, -156);
		listScroll.BackgroundTransparency = 1;
		listScroll.ScrollBarThickness = 6;
		listScroll.CanvasSize = new UDim2(0, 0, 0, 0);
		listScroll.AutomaticCanvasSize = Enum.AutomaticSize.Y;
		listScroll.ZIndex = 27;
		listScroll.Parent = resultsFrame;
		const listLayout = new Instance("UIListLayout");
		listLayout.Padding = new UDim(0, 8);
		listLayout.Parent = listScroll;

		const returnBtn = new Instance("TextButton");
		returnBtn.Name = "ReturnToLobbyButton";
		returnBtn.AnchorPoint = new Vector2(0.5, 1);
		returnBtn.Position = new UDim2(0.5, 0, 1, -14);
		returnBtn.Size = new UDim2(0, 240, 0, 46);
		returnBtn.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		returnBtn.Text = "";
		returnBtn.ZIndex = 28;
		returnBtn.Parent = resultsFrame;
		Theme.AddCorner(returnBtn, 16);
		Theme.AddStroke(returnBtn, 3.5, Theme.DARK_OUTLINE);
		Theme.AddGradient(returnBtn, Theme.GREEN_TOP, Theme.GREEN_BOT, 90);
		Theme.AddGloss(returnBtn, 0.36, 0.68, 12);
		returnBtn.AutoButtonColor = false;
		attachPressFeedback(returnBtn);
		const returnBtnLbl = Theme.MakeText(
			returnBtn,
			"RETURN TO LOBBY",
			new UDim2(1, 0, 1, 0),
			new UDim2(0, 0, 0, 0),
			Enum.Font.FredokaOne,
			20,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			2.5,
			Theme.DARK_OUTLINE,
			30,
		);
		returnBtn.Activated.Connect(() => {
			ReturnToLobby.FireServer();
			// ReturnToLobby teleports the player out of the kitchen immediately,
			// but the tournament phase can still be RESULTS for the rest of the
			// results timer. The phase-bound updateState cleanup therefore does
			// not run yet, leaving this modal floating over the lobby until the
			// timer advances. Close it on the click that confirms the intent;
			// showResults resets the label for the next round.
			resultsFrame.Visible = false;
			returnBtnLbl.Text = "RETURN TO LOBBY";
		});

		// =========================================================================
		// 11. 1:1 TOURNAMENT WINNER CELEBRATION SCREEN (Bottom-Right Reference!)
		// =========================================================================
		const winnerScreen = new Instance("Frame");
		winnerScreen.Name = "TournamentWinnerScreen";
		winnerScreen.AnchorPoint = new Vector2(0.5, 0.5);
		winnerScreen.Position = UDim2.fromScale(0.5, 0.5);
		winnerScreen.Size = new UDim2(0, 680, 0, 476);
		winnerScreen.BackgroundColor3 = Theme.PANEL;
		winnerScreen.ClipsDescendants = true;
		winnerScreen.Visible = false;
		winnerScreen.ZIndex = 34;
		winnerScreen.Parent = gui;
		Theme.AddCorner(winnerScreen, 28);
		Theme.AddStroke(winnerScreen, 5, Theme.DARK_OUTLINE);
		Theme.AddGradient(winnerScreen, Theme.PANEL, Theme.TROUGH, 115);

		// Radiant Golden Sunburst Glow & Rays behind Champion!
		const burstOuter = new Instance("Frame");
		burstOuter.AnchorPoint = new Vector2(0.5, 0.5);
		burstOuter.Position = new UDim2(0.5, 0, 0.52, 0);
		burstOuter.Size = new UDim2(0, 440, 0, 440);
		burstOuter.BackgroundColor3 = Theme.GOLD;
		burstOuter.BackgroundTransparency = 0.87;
		burstOuter.BorderSizePixel = 0;
		burstOuter.ZIndex = 35;
		burstOuter.Parent = winnerScreen;
		Theme.AddCorner(burstOuter, 999);

		const burstInner = new Instance("Frame");
		burstInner.AnchorPoint = new Vector2(0.5, 0.5);
		burstInner.Position = new UDim2(0.5, 0, 0.52, 0);
		burstInner.Size = new UDim2(0, 290, 0, 290);
		burstInner.BackgroundColor3 = Theme.GOLD;
		burstInner.BackgroundTransparency = 0.65;
		burstInner.BorderSizePixel = 0;
		burstInner.ZIndex = 36;
		burstInner.Parent = winnerScreen;
		Theme.AddCorner(burstInner, 999);

		// Sunburst golden rays
		for (let r = 0; r <= 150; r += 30) {
			const ray = new Instance("Frame");
			ray.AnchorPoint = new Vector2(0.5, 0.5);
			ray.Position = new UDim2(0.5, 0, 0.52, 0);
			ray.Size = new UDim2(0, 42, 0, 480);
			ray.Rotation = r;
			ray.BackgroundColor3 = Theme.GOLD;
			ray.BackgroundTransparency = 0.84;
			ray.BorderSizePixel = 0;
			ray.ZIndex = 35;
			ray.Parent = winnerScreen;
		}

		// Colorful Confetti & Sparkle Stars scattered across celebration card!
		const confettiSpecs = [
			{ x: 0.08, y: 0.16, w: 16, h: 10, r: 28, c: Theme.GOLD },
			{ x: 0.16, y: 0.34, w: 14, h: 14, r: 12, c: Theme.CYAN },
			{ x: 0.86, y: 0.22, w: 16, h: 10, r: -32, c: Theme.VIOLET },
			{ x: 0.9, y: 0.44, w: 16, h: 10, r: 18, c: Theme.GREEN },
			{ x: 0.12, y: 0.62, w: 14, h: 10, r: -20, c: Theme.ORANGE },
			{ x: 0.84, y: 0.66, w: 16, h: 10, r: 34, c: Theme.GOLD },
			{ x: 0.24, y: 0.12, w: 12, h: 8, r: 45, c: Theme.GREEN },
			{ x: 0.76, y: 0.14, w: 14, h: 8, r: -25, c: Theme.CYAN },
		];
		for (const cf of confettiSpecs) {
			const p = new Instance("Frame");
			p.Position = new UDim2(cf.x, 0, cf.y, 0);
			p.Size = new UDim2(0, cf.w, 0, cf.h);
			p.Rotation = cf.r;
			p.BackgroundColor3 = cf.c;
			p.BorderSizePixel = 0;
			p.ZIndex = 37;
			p.Parent = winnerScreen;
			Theme.AddCorner(p, 3);
		}
		const starSpecs = [
			{ x: 0.1, y: 0.44, s: 30 },
			{ x: 0.84, y: 0.34, s: 32 },
			{ x: 0.18, y: 0.22, s: 22 },
			{ x: 0.78, y: 0.56, s: 24 },
		];
		for (const st of starSpecs) {
			Theme.MakeText(
				winnerScreen,
				"★",
				new UDim2(0, st.s, 0, st.s),
				new UDim2(st.x, 0, st.y, 0),
				Enum.Font.FredokaOne,
				st.s,
				Theme.GOLD,
				Enum.TextXAlignment.Center,
				2.5,
				Theme.DARK_OUTLINE,
				38,
			);
		}

		// Top Golden Trophy + TOURNAMENT WINNER! Heading
		Theme.BuildTrophyIcon(winnerScreen, 68, new UDim2(0.5, -34, 0, 8), 39);
		Theme.MakeText(
			winnerScreen,
			"TOURNAMENT",
			new UDim2(1, 0, 0, 32),
			new UDim2(0, 0, 0, 68),
			Enum.Font.FredokaOne,
			27,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			4,
			Theme.DARK_OUTLINE,
			40,
		);
		const winnerBigLbl = Theme.MakeText(
			winnerScreen,
			"WINNER!",
			new UDim2(1, 0, 0, 54),
			new UDim2(0, 0, 0, 94),
			Enum.Font.FredokaOne,
			50,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			5,
			Theme.DARK_OUTLINE,
			40,
		);
		Theme.AddGradient(winnerBigLbl, Theme.GOLD, Theme.ORANGE, 90);

		// Golden laurel leaf accents flanking the champion avatar (matches bottom-right reference!)
		for (const side of [-1, 1]) {
			for (let idx = 0; idx <= 3; idx++) {
				const leaf = new Instance("Frame");
				leaf.AnchorPoint = new Vector2(0.5, 0.5);
				const lx = side * (96 + math.abs(idx - 1.5) * 6);
				const ly = 26 - idx * 24;
				leaf.Position = new UDim2(0.5, lx, 0.54, ly);
				leaf.Size = new UDim2(0, 36, 0, 18);
				leaf.Rotation = side * (32 - idx * 14);
				leaf.ZIndex = 37;
				leaf.Parent = winnerScreen;
				Theme.AddCorner(leaf, 999);
				Theme.AddStroke(leaf, 2.5, Theme.DARK_OUTLINE);
				Theme.AddGradient(leaf, Theme.GOLD, Theme.ORANGE, 90);
			}
		}

		// Center Winning Player Real Avatar Bust + Chef Hat!
		const winnerAvCircle = new Instance("Frame");
		winnerAvCircle.AnchorPoint = new Vector2(0.5, 0.5);
		winnerAvCircle.Position = new UDim2(0.5, 0, 0.54, 0);
		winnerAvCircle.Size = new UDim2(0, 156, 0, 156);
		winnerAvCircle.BackgroundColor3 = Theme.GOLD;
		winnerAvCircle.ZIndex = 38;
		winnerAvCircle.Parent = winnerScreen;
		Theme.AddCorner(winnerAvCircle, 999);
		Theme.AddStroke(winnerAvCircle, 5, Theme.DARK_OUTLINE);

		const winnerAvClip = new Instance("Frame");
		winnerAvClip.Size = new UDim2(1, -8, 1, -8);
		winnerAvClip.Position = new UDim2(0, 4, 0, 4);
		winnerAvClip.BackgroundTransparency = 1;
		winnerAvClip.ClipsDescendants = true;
		winnerAvClip.ZIndex = 39;
		winnerAvClip.Parent = winnerAvCircle;
		Theme.AddCorner(winnerAvClip, 999);

		const winnerAvatarImg = new Instance("ImageLabel");
		winnerAvatarImg.Size = new UDim2(1, 0, 1, 0);
		winnerAvatarImg.BackgroundTransparency = 1;
		winnerAvatarImg.ZIndex = 40;
		winnerAvatarImg.Parent = winnerAvClip;

		Theme.BuildChefHatIcon(winnerScreen, 64, new UDim2(0.5, -32, 0.54, -104), 41);

		// Cream-Gold Winner Nameplate Banner
		const namePlate = new Instance("Frame");
		namePlate.AnchorPoint = new Vector2(0.5, 0.5);
		namePlate.Position = new UDim2(0.5, 0, 0.74, 0);
		namePlate.Size = new UDim2(0, 340, 0, 66);
		namePlate.BackgroundColor3 = Theme.GOLD;
		namePlate.ZIndex = 40;
		namePlate.Parent = winnerScreen;
		Theme.AddCorner(namePlate, 18);
		Theme.AddStroke(namePlate, 3.5, Theme.DARK_OUTLINE);
		Theme.AddGradient(namePlate, Theme.GOLD, Theme.GOLD, 90);

		const winnerNameLbl = Theme.MakeText(
			namePlate,
			"Champion",
			new UDim2(1, -16, 0, 34),
			new UDim2(0, 8, 0, 4),
			Enum.Font.FredokaOne,
			28,
			Theme.DARK_OUTLINE,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			41,
		);
		const winnerWinsLbl = Theme.MakeText(
			namePlate,
			"Wins: 1",
			new UDim2(1, -16, 0, 22),
			new UDim2(0, 8, 0, 38),
			Enum.Font.GothamBlack,
			15,
			Theme.TROUGH,
			Enum.TextXAlignment.Center,
			0,
			undefined,
			41,
		);

		// Both former green and gold actions queued the player. Offer one
		// explicit next-race action alongside returning to the lobby.
		winnerNameLbl.TextScaled = true;
		winnerNameLbl.TextWrapped = false;
		addTextSizeConstraint(winnerNameLbl, 16, 28);
		const winBtnRow = new Instance("Frame");
		winBtnRow.AnchorPoint = new Vector2(0.5, 1);
		winBtnRow.Position = new UDim2(0.5, 0, 1, -18);
		winBtnRow.Size = new UDim2(1, -36, 0, 56);
		winBtnRow.BackgroundTransparency = 1;
		winBtnRow.ZIndex = 41;
		winBtnRow.Parent = winnerScreen;
		const winnerLayout = new Instance("UIListLayout");
		winnerLayout.FillDirection = Enum.FillDirection.Horizontal;
		winnerLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
		winnerLayout.Padding = new UDim(0, 18);
		winnerLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		winnerLayout.Parent = winBtnRow;

		const makeWinnerBtn = (
			name: string,
			text: string,
			order: number,
			topC: Color3,
			botC: Color3,
			txtCol: Color3,
			strokeCol: Color3 | undefined,
		): TextButton => {
			const b = new Instance("TextButton");
			b.Name = name;
			b.LayoutOrder = order;
			b.Size = new UDim2(0.5, -16, 1, 0);
			b.BackgroundColor3 = topC;
			b.Text = "";
			b.ZIndex = 41;
			b.Parent = winBtnRow;
			b.AutoButtonColor = false;
			attachPressFeedback(b);
			Theme.AddCorner(b, 18);
			Theme.AddStroke(b, 4, Theme.DARK_OUTLINE);
			Theme.AddGradient(b, topC, botC, 90);
			Theme.AddGloss(b, 0.36, 0.68, 14);
			Theme.MakeText(
				b,
				text,
				new UDim2(1, -10, 1, 0),
				new UDim2(0, 5, 0, 0),
				Enum.Font.FredokaOne,
				20,
				txtCol,
				Enum.TextXAlignment.Center,
				strokeCol !== undefined ? 2.5 : 0,
				strokeCol,
				43,
			);
			return b;
		};

		const btnPlayAgain = makeWinnerBtn(
			"PlayAgainBtn",
			"JOIN NEXT RACE",
			1,
			Theme.GREEN,
			Theme.GREEN_TOP,
			Theme.TROUGH,
			undefined,
		);
		const btnWinLobby = makeWinnerBtn(
			"WinnerLobbyBtn",
			"BACK TO LOBBY",
			2,
			Theme.CARD,
			Theme.PANEL,
			Theme.TEXT_SECONDARY,
			Theme.TROUGH,
		);

		btnPlayAgain.Activated.Connect(() => {
			winnerScreen.Visible = false;
			resultsFrame.Visible = false;
			SetTournamentOptIn.FireServer(true);
			if (callbacks.OnUIClick !== undefined) callbacks.OnUIClick();
		});
		btnWinLobby.Activated.Connect(() => {
			winnerScreen.Visible = false;
			resultsFrame.Visible = false;
			SetTournamentOptIn.FireServer(false);
			ReturnToLobby.FireServer();
			if (callbacks.OnUIClick !== undefined) callbacks.OnUIClick();
		});

		// =========================================================================
		applyElevation(resultsFrame, "overlay");
		applyElevation(winnerScreen, "overlay");
		applyElevation(subOuter, "overlay");
		attachPanelReveal(subOuter, subBackdrop);
		attachPanelReveal(resultsFrame);
		attachPanelReveal(winnerScreen);
		// 12. NOTIFICATION TOAST FEED (Top-Right below Timer clearance)
		// =========================================================================
		const toastFeed = new Instance("Frame");
		toastFeed.Name = "ToastFeed";
		toastFeed.AnchorPoint = new Vector2(1, 0);
		toastFeed.Position = new UDim2(1, -14, 0, 102);
		toastFeed.Size = new UDim2(0, 260, 0, 200);
		toastFeed.BackgroundTransparency = 1;
		toastFeed.ZIndex = 20;
		toastFeed.Parent = gui;
		const toastLayout = new Instance("UIListLayout");
		toastLayout.Padding = new UDim(0, 6);
		toastLayout.HorizontalAlignment = Enum.HorizontalAlignment.Right;
		toastLayout.Parent = toastFeed;

		// =========================================================================
		// PUBLIC API (100% Backwards-Compatible + New 1:1 Screen Hooks)
		// =========================================================================
		let currentSoupHand: "Left" | "Right" = "Right";
		let lastPhaseSeen: string | undefined = "";

		const setHandState = (soupHand: string | undefined): void => {
			currentSoupHand = soupHand === "Left" ? "Left" : "Right";
			const isLeft = currentSoupHand === "Left";

			const styleHand = (h: HandButtonHandle, selected: boolean): void => {
				h.grad.Color = selected
					? new ColorSequence(Theme.YELLOW_TOP, Theme.YELLOW_BOT)
					: new ColorSequence(Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT);
				h.stroke.Color = selected ? Theme.GOLD : Theme.BORDER;
				h.label.TextColor3 = selected ? Theme.DARK_OUTLINE : Color3.fromRGB(255, 255, 255);
				h.label.Position = selected ? new UDim2(0, -10, 0, 0) : new UDim2(0, 5, 0, 0);
				if (h.labelStroke !== undefined) {
					h.labelStroke.Thickness = selected ? 0 : 0.6;
				}
				h.check.Visible = selected;
			};

			styleHand(leftHandBtn, isLeft);
			styleHand(rightHandBtn, !isLeft);
		};

		const input = game.GetService("UserInputService");
		const focus = game.GetService("GuiService");
		let currentInputMode = input.PreferredInput;
		// Fixed illustrated compositions each fit as a unit. The action
		// controls retain the larger touch scale independently of these
		// wide panels, avoiding tiny keys and overlapping soup controls.
		const raceFit = new Instance("UIScale");
		raceFit.Parent = topCluster;
		let resultsRows = 1;
		const winnerFit = new Instance("UIScale");
		winnerFit.Parent = winnerScreen;
		const resultsFit = new Instance("UIScale");
		resultsFit.Parent = resultsFrame;
		const sectionFit = new Instance("UIScale");
		sectionFit.Parent = subOuter;
		const handFit = new Instance("UIScale");
		handFit.Parent = handsOuter;
		const standingsFit = new Instance("UIScale");
		standingsFit.Parent = leaderboardFrame;
		const dockFit = new Instance("UIScale");
		dockFit.Parent = actionDock;
		applyTouchLayout = (): void => {
			const vp = screen.AbsoluteSize;
			if (vp.X <= 24 || vp.Y <= 24) return;
			const fit = hudFit(vp.X, vp.Y);
			portrait = fit.portrait;
			uiScale.Scale = fit.scale;
			const width = vp.X / fit.scale;
			gui.Size = UDim2.fromOffset(width, vp.Y / fit.scale);
			const logoGutter = (vp.X - fit.ticketWidth * fit.ticketScale) / 2;
			logo.Visible = !portrait && width >= 1120 && logoGutter >= 190 * fit.scale;
			ticket.resize(fit.ticketWidth, fit.ticketScale);
			const belowTicket = (22 + TICKET_HEIGHT * fit.ticketScale) / fit.scale;
			tools.resize(portrait, belowTicket, fit.scale);
			const sectionScale = math.min(1.12, (vp.X - 32) / 350, (vp.Y - 72) / 228);
			sectionFit.Scale = sectionScale / fit.scale;
			subOuter.Size = UDim2.fromOffset(
				math.min(620, (vp.X - 32) / sectionScale),
				math.min(410, (vp.Y - 72) / sectionScale),
			);
			// Stack the progress strip below the course name in portrait.
			// In landscape grow the header independently of the thumb controls.
			raceFit.Scale = portrait ? 1 : math.min(1.35, (width - 40) / 734);
			topCluster.Size = portrait ? UDim2.fromOffset(520, 112) : UDim2.fromOffset(734, 78);
			timerOuter.Position = UDim2.fromOffset(portrait ? 342 : 560, 4);
			roundCapsule.Position = portrait ? UDim2.fromOffset(12, 72) : UDim2.fromOffset(348, 4);
			roundCapsule.Size = portrait ? UDim2.fromOffset(496, 32) : UDim2.fromOffset(202, 62);
			roundBadge.Position = portrait ? UDim2.fromOffset(0, 0) : UDim2.fromOffset(6, 5);
			roundBadge.Size = portrait ? UDim2.fromOffset(168, 30) : new UDim2(1, -12, 0, 28);
			roundBadge.TextSize = portrait ? 18 : 21;
			aliveLabel.Position = portrait ? UDim2.fromOffset(314, 0) : UDim2.fromOffset(6, 34);
			aliveLabel.Size = portrait ? UDim2.fromOffset(180, 30) : new UDim2(1, -12, 0, 22);
			progTrack.Position = portrait ? UDim2.fromOffset(192, 82) : UDim2.fromOffset(376, 62);
			progTrack.Size = UDim2.fromOffset(portrait ? 114 : 146, 10);
			logo.Visible = logo.Visible && (!topCluster.Visible || width >= 734 * raceFit.Scale + 380);
			standingsFit.Scale = math.clamp(0.8 / fit.scale, 1, portrait ? 1.1 : 1.4);
			const touch = currentInputMode === Enum.PreferredInput.Touch;
			dockFit.Scale = touch ? touchDockScale(fit.scale) : 1;
			handFit.Scale = touch && portrait ? dockFit.Scale : 1;
			// Reserve space for the right-hand controls even with a full feed.
			// Keep transient messages centred between the header and actions.
			const messageCenter = portrait ? UDim2.fromOffset(width / 2, 182) : UDim2.fromScale(0.5, 0.32);
			const messageWidth = portrait ? 502 : math.min(520, width - 2 * (32 + 176 * dockFit.Scale));
			countdownLabel.Position = messageCenter;
			countdownLabel.Size = UDim2.fromOffset(messageWidth, 86);
			milestoneBanner.Position = messageCenter;
			milestoneBanner.Size = UDim2.fromOffset(messageWidth, 62);
			const toastTop = portrait ? (topCluster.Visible ? 140 : belowTicket + 102) : math.max(130, belowTicket);
			toastFeed.Position = new UDim2(1, portrait ? -14 : -36 - 176 * dockFit.Scale, 0, toastTop);
			const touchHeight = touch ? math.max(46, math.ceil(44 / (fit.scale * handFit.Scale))) : 46;
			handsOuter.Size = UDim2.fromOffset(278, 38 + touchHeight);
			for (const hand of [leftHandBtn, rightHandBtn]) hand.btn.Size = UDim2.fromOffset(120, touchHeight);
			winnerFit.Scale = math.min(1.12, (vp.X - 32) / 680, (vp.Y - 32) / 510) / fit.scale;
			const actionHeight = math.max(56, math.ceil(44 / (winnerFit.Scale * fit.scale)));
			winBtnRow.Size = new UDim2(1, -36, 0, actionHeight);
			winnerScreen.Size = UDim2.fromOffset(680, 420 + actionHeight);
			namePlate.Position = new UDim2(0.5, 0, 0, 352);
			const resultsScale = math.min(1.12, (vp.X - 32) / 636, (vp.Y - 32) / 350);
			resultsFit.Scale = resultsScale / fit.scale;
			const footerHeight = math.max(46, math.ceil(44 / resultsScale));
			resultsFrame.Size = UDim2.fromOffset(
				636,
				math.min((vp.Y - 32) / resultsScale, 118 + footerHeight + resultsRows * 52),
			);
			returnBtn.Size = UDim2.fromOffset(274, footerHeight);
			listScroll.Size = new UDim2(1, -44, 1, -110 - footerHeight);
			ballot.resize(portrait, fit.ballotWidth, fit.ballotHeight, fit.ballotScale / fit.scale, 80 / fit.scale);
			if (currentInputMode === Enum.PreferredInput.Touch) {
				btnSlap.keyLbl.Text = "TAP";
				btnSteady.keyLbl.Text = "HOLD";
				btnSlap.keyLbl.TextSize = 13;
				btnSteady.keyLbl.TextSize = 10;
				actionDock.Position = new UDim2(1, -14, portrait ? 0.39 : 0.38, 0);

				// Dynamically clear Roblox's TouchGui JumpButton on both Phones and Tablets!
				let rightClear = 196;
				const touchGui = playerGui.FindFirstChild("TouchGui");
				const tf = touchGui !== undefined ? touchGui.FindFirstChild("TouchControlFrame") : undefined;
				const jb = tf !== undefined ? tf.FindFirstChild("JumpButton") : undefined;
				if (jb !== undefined && jb.IsA("GuiObject") && jb.AbsoluteSize.X > 10 && uiScale.Scale > 0.1) {
					const safeRight = gui.AbsolutePosition.X + gui.AbsoluteSize.X;
					if (safeRight > 100) {
						const pxFromRight = safeRight - jb.AbsolutePosition.X + 14;
						rightClear = math.clamp(math.ceil(pxFromRight / uiScale.Scale), 156, 236);
					}
				}
				handsOuter.Position = new UDim2(1, -rightClear, 1, -14);
				const soupCentre = math.min(width * 0.4, width - rightClear - 278 - 245 - 16);
				soupPanel.Position = new UDim2(0, soupCentre, 1, -14);
			} else if (currentInputMode === Enum.PreferredInput.Gamepad) {
				btnSlap.keyLbl.Text = "X";
				btnSteady.keyLbl.Text = "LT";
				btnSlap.keyLbl.TextSize = 22;
				btnSteady.keyLbl.TextSize = 18;
				actionDock.Position = new UDim2(1, -16, 0.42, 0);
				soupPanel.Position = new UDim2(0.5, 0, 1, -20);
				handsOuter.Position = new UDim2(1, -16, 1, -14);
			} else {
				btnSlap.keyLbl.Text = "F";
				btnSteady.keyLbl.Text = "SHF";
				btnSlap.keyLbl.TextSize = 22;
				btnSteady.keyLbl.TextSize = 12;
				actionDock.Position = new UDim2(1, -16, 0.42, 0);
				soupPanel.Position = new UDim2(0.5, 0, 1, -20);
				handsOuter.Position = new UDim2(1, -16, 1, -14);
			}
			handsOuter.AnchorPoint = new Vector2(portrait ? 0.5 : 1, 1);
			if (portrait) {
				soupPanel.Position = new UDim2(0.5, 0, 1, -156 - 112 * handFit.Scale);
				handsOuter.Position = new UDim2(0.5, 0, 1, -142);
			}
		};

		const touchAdded = playerGui.ChildAdded.Connect((child) => {
			if (child.Name === "TouchGui") {
				task.delay(0.2, () => {
					if (applyTouchLayout !== undefined) applyTouchLayout();
				});
			}
		});
		screen.GetPropertyChangedSignal("AbsoluteSize").Connect(() => {
			applyTouchLayout?.();
			if (currentInputMode === Enum.PreferredInput.Touch) task.delay(0.15, () => applyTouchLayout?.());
		});
		applyTouchLayout();

		const setInputHints = (mode?: Enum.PreferredInput): void => {
			currentInputMode = mode ?? Enum.PreferredInput.KeyboardAndMouse;
			refreshPreferences();
			if (applyTouchLayout !== undefined) applyTouchLayout();
			if (currentInputMode === Enum.PreferredInput.Touch) {
				task.delay(0.25, () => {
					if (applyTouchLayout !== undefined) applyTouchLayout();
				});
			}
		};

		let steadyActive = false;
		const setRagdollState = (ragState: string | undefined): void => {
			if (ragState === "Stumble") {
				balanceStateBadge.Text = "WHOA! OFF BALANCE!";
				balanceStateBadge.TextColor3 = Theme.ORANGE;
				balanceStateBadgeStroke.Color = Theme.ORANGE;
				balanceStateBadge.Visible = true;
				steadyBadge.Visible = false;
			} else if (ragState === "Ragdoll") {
				balanceStateBadge.Text = "TUMBLED! GETTING UP...";
				balanceStateBadge.TextColor3 = Theme.RED;
				balanceStateBadgeStroke.Color = Theme.RED;
				balanceStateBadge.Visible = true;
				steadyBadge.Visible = false;
			} else if (ragState === "Recovering") {
				balanceStateBadge.Text = "RECOVERING...";
				balanceStateBadge.TextColor3 = Theme.CYAN;
				balanceStateBadgeStroke.Color = Theme.CYAN;
				balanceStateBadge.Visible = true;
				steadyBadge.Visible = false;
			} else {
				balanceStateBadge.Visible = false;
				steadyBadge.Visible = steadyActive;
			}
		};

		const startCooldown = (kind: string, duration: number): void => {
			if (kind !== "Slap") return;
			btnSlap.cd.Size = new UDim2(1, 0, 1, 0);
			tweenService
				.Create(btnSlap.cd, new TweenInfo(duration, Enum.EasingStyle.Linear), { Size: new UDim2(1, 0, 0, 0) })
				.Play();
		};

		const setSteadyVisual = (active: boolean): void => {
			steadyActive = active;
			steadyBadge.Visible = active && !balanceStateBadge.Visible;
			btnSteady.stroke.Color = active ? Theme.GREEN : Theme.BORDER;
			btnSteady.grad.Color = active
				? new ColorSequence(Theme.GREEN_TOP, Theme.GREEN_BOT)
				: new ColorSequence(Theme.CARD, Theme.PANEL);
		};

		const setProfile = (profile: UIProfileData | undefined): void => {
			currentProfile = profile;
			// Refresh 3D Soup Meter Medallion to match player's equipped Bowl Skin + Soup Style!
			if (profile !== undefined) {
				for (const c of medalViewportHolder.GetChildren()) c.Destroy();
				Theme.BuildBowlViewport(
					medalViewportHolder,
					profile.EquippedBowlSkin ?? "ClassicCeramic",
					profile.EquippedSoupStyle ?? "TomatoClassic",
					new UDim2(0.92, 0, 0.92, 0),
					new UDim2(0.04, 0, 0.04, 0),
					16,
				);

				if (tasksBadgeLbl !== undefined) {
					let total = 0;
					let done = 0;
					for (const [id] of CosmeticsCatalog.Achievements) {
						total += 1;
						if (profile.Achievements !== undefined && profile.Achievements[id]) done += 1;
					}
					const left = math.max(0, total - done);
					tasksBadgeLbl.Text = tostring(left);
					tasksBadgeLbl.Visible = left > 0;
				}
			}
		};

		const soupColor = (value: number) => (value > 55 ? Theme.GREEN : value > 25 ? Theme.GOLD : Theme.ERROR);
		const updateLeaderboard = (entries?: ReadonlyArray<LeaderboardEntry>): void => {
			// Displays up to 3 REAL players live (never generates fake rows!)
			for (let i = 1; i <= 3; i++) {
				const slot = lbRows[i - 1];
				const e = entries !== undefined ? entries[i - 1] : undefined;
				if (e !== undefined) {
					slot.row.Visible = true;
					slot.nameLbl.Text = e.Name;
					const value = e.Eliminated ? 0 : math.clamp(e.Soup, 0, 100);
					const color = e.Qualified ? Theme.GREEN : soupColor(value);
					slot.pctLbl.Text = e.Eliminated ? "OUT" : e.Qualified ? "SAFE" : string.format("%d%%", value);
					slot.pctLbl.TextColor3 = color;
					slot.fill.Size = UDim2.fromScale(value / 100, 1);
					slot.fill.BackgroundColor3 = color;
					if (e.IsLocal) {
						slot.grad.Color = new ColorSequence(Theme.CARD, Theme.PANEL);
						slot.stroke.Color = Theme.CYAN;
					} else {
						slot.grad.Color = new ColorSequence(Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT);
						slot.stroke.Color = i === 1 ? Theme.GOLD : Theme.BORDER;
					}
					if (slot.lastUserId !== e.UserId) {
						slot.lastUserId = e.UserId;
						loadAvatarAsync(slot.avImg, e.UserId, Enum.ThumbnailType.HeadShot);
					}
				} else {
					slot.row.Visible = false;
				}
			}
		};

		let lastStateData: GameStateData = {
			Phase: "INTERMISSION",
			Timer: 0,
			Round: 1,
			TotalRounds: 3,
			QueuedCount: 0,
			MinPlayers: 1,
			TournamentActive: false,
		};
		let lastQueuedVisual: boolean | undefined;

		// The shop is a higher DisplayOrder layer. Suppress it before a
		// mandatory ballot/result appears, and never reopen a dismissed sheet.
		const syncLayers = () => {
			const mandatory = ballot.root.Visible || resultsFrame.Visible || winnerScreen.Visible;
			if (mandatory || topCluster.Visible) subBackdrop.Visible = false;
			const blocking = mandatory || subBackdrop.Visible;
			const deployed = topCluster.Visible || player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
			playerGui.SetAttribute(HUD_MODAL_ATTRIBUTE, blocking || deployed);
			const lockerOpen = playerGui.GetAttribute(LOCKER_OPEN_ATTRIBUTE) === true;
			const sheetOpen = playerGui.GetAttribute(SHEET_OPEN_ATTRIBUTE) === true;
			const lobby =
				!topCluster.Visible &&
				!lockerOpen &&
				!sheetOpen &&
				!subBackdrop.Visible &&
				!resultsFrame.Visible &&
				!winnerScreen.Visible;
			ticket.root.Visible = lobby;
			tools.root.Visible = lobby && !ballot.root.Visible && !deployed;
			const announcement = milestoneBanner.Visible || countdownLabel.Visible;
			if (milestoneBanner.Visible && countdownLabel.Visible) countdownLabel.Visible = false;
			leaderboardFrame.Visible = topCluster.Visible && !announcement;
			toastFeed.Visible = !blocking && !lockerOpen && !sheetOpen && !announcement;
		};
		milestoneBanner.GetPropertyChangedSignal("Visible").Connect(syncLayers);
		countdownLabel.GetPropertyChangedSignal("Visible").Connect(syncLayers);
		const lockerChanged = playerGui.GetAttributeChangedSignal(LOCKER_OPEN_ATTRIBUTE).Connect(() => {
			syncLayers();
			if (tools.root.Visible && input.PreferredInput === Enum.PreferredInput.Gamepad)
				focus.SelectedObject = tools.lastTool();
		});
		const sheetChanged = playerGui.GetAttributeChangedSignal(SHEET_OPEN_ATTRIBUTE).Connect(syncLayers);
		for (const surface of [subBackdrop, winnerScreen, resultsFrame]) {
			surface.GetPropertyChangedSignal("Visible").Connect(() => {
				syncLayers();
				if (input.PreferredInput !== Enum.PreferredInput.Gamepad) return;
				if (surface.Visible) {
					focus.SelectedObject =
						surface === subBackdrop ? subClose : surface === winnerScreen ? btnPlayAgain : returnBtn;
				} else if (tools.root.Visible && !ballot.root.Visible) {
					focus.SelectedObject = surface === subBackdrop ? tools.lastTool() : ticket.action;
				}
			});
		}
		const back = input.InputBegan.Connect((key) => {
			if (key.KeyCode === Enum.KeyCode.ButtonB && subBackdrop.Visible) subBackdrop.Visible = false;
		});
		screen.Destroying.Connect(() => {
			applyTouchLayout = undefined;
			touchAdded.Disconnect();
			back.Disconnect();
			handChanged.Disconnect();
			lockerChanged.Disconnect();
			sheetChanged.Disconnect();
			playerGui.SetAttribute(HUD_MODAL_ATTRIBUTE, undefined);
		});

		const refreshParticipation = (pulse = false, newBallot = false): void => {
			const queued = player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
			const status = player.GetAttribute(PARTICIPATION_STATUS_ATTRIBUTE);
			const phase = lastStateData.Phase ?? "INTERMISSION";
			const view = resolveHud({
				phase,
				queued,
				round: lastStateData.Round,
				status: typeIs(status, "string") ? status : undefined,
				deployed: player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true,
				inTournament: player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) === true,
			});
			const timer = lastStateData.Timer ?? 0;
			if (topCluster.Visible !== view.racing) {
				topCluster.Visible = view.racing;
				applyTouchLayout?.();
			}
			soupPanel.Visible = view.racing;
			handsOuter.Visible = view.racing;
			actionDock.Visible = view.actions;
			if (!view.actions) holdSteady(false);
			if (!view.racing) countdownLabel.Visible = false;
			ballot.refresh(view.voting, timer, newBallot);
			syncLayers();

			const clock = string.format("%d:%02d", math.floor(timer / 60), timer % 60);
			const count = lastStateData.QueuedCount ?? 0;
			const round = lastStateData.Round ?? 1;
			const waiting = phase === "INTERMISSION" && timer <= 0;
			const heading =
				phase === "MAP_VOTING"
					? "Map vote"
					: phase === "RESULTS"
						? `Results  ${clock}`
						: phase === "ROUND_ACTIVE" || phase === "COUNTDOWN"
							? `R${round} live  ${clock}`
							: waiting
								? "Waiting"
								: `Next  ${clock}`;
			const detail = waiting ? `${count} / ${lastStateData.MinPlayers ?? 1} queued` : `${count} queued`;
			ticket.update(
				view.status,
				heading,
				detail,
				view.action,
				queued,
				pulse || (lastQueuedVisual !== undefined && queued !== lastQueuedVisual),
			);
			lastQueuedVisual = queued;
		};

		const updateState = (data: GameStateData): void => {
			lastStateData = data;
			const timerValue = data.Timer ?? 0;
			const mins = math.floor(timerValue / 60);
			const secs = timerValue % 60;
			timerText.Text = string.format("%d:%02d", mins, secs);
			const urgent = data.Phase === "ROUND_ACTIVE" && timerValue <= 10;
			timerText.TextColor3 = urgent ? Theme.ERROR : Theme.GOLD;
			timerRim.Color = urgent ? Theme.RED : Theme.BORDER;

			const roundNum = data.Round ?? 1;
			const totalRounds = data.TotalRounds ?? 3;
			roundBadge.Text = string.format("ROUND %d / %d", roundNum, totalRounds);
			statusLabel.Text = data.StatusText ?? "Carry your soup to the FINISH!";

			const progress = math.clamp((roundNum - 1) / math.max(1, totalRounds - 1), 0, 1);
			routeProgress.Size = UDim2.fromScale(progress, 1);
			for (let i = 1; i <= progressDots.size(); i++) {
				const current = i === roundNum;
				progressDots[i - 1].BackgroundColor3 = current ? Theme.GOLD : i < roundNum ? Theme.GREEN : Theme.BORDER;
				progressDots[i - 1].Size = current ? UDim2.fromOffset(15, 15) : UDim2.fromOffset(10, 10);
			}
			const newBallot = data.Phase === "MAP_VOTING" && lastPhaseSeen !== data.Phase;

			if (data.Phase === "INTERMISSION") {
				phaseLabel.Text = "DON'T SPILL IT!";
				const winsAttr = player.GetAttribute(WINS_ATTRIBUTE);
				const wins = typeIs(winsAttr, "number") ? winsAttr : 0;
				aliveLabel.Text = string.format("Queued: %d   |   Win: %d", data.QueuedCount ?? 0, wins);
			} else if (data.Phase === "MAP_VOTING") {
				phaseLabel.Text = "MAP VOTING";
				const winsAttr = player.GetAttribute(WINS_ATTRIBUTE);
				const wins = typeIs(winsAttr, "number") ? winsAttr : 0;
				aliveLabel.Text = string.format("Queued: %d   |   Win: %d", data.QueuedCount ?? 0, wins);
			} else if (data.Phase === "COUNTDOWN") {
				phaseLabel.Text = string.upper(data.MapTitle ?? "THE GIANT KITCHEN");
				aliveLabel.Text = string.format(
					"%d left   •   %d safe",
					data.TotalCount ?? 1,
					data.QualifiedCount ?? 0,
				);
			} else if (data.Phase === "ROUND_ACTIVE") {
				phaseLabel.Text = string.upper(data.MapTitle ?? "THE GIANT KITCHEN");
				aliveLabel.Text = string.format(
					"%d left   •   %d safe",
					data.AliveCount ?? 0,
					data.QualifiedCount ?? 0,
				);
			} else if (data.Phase === "RESULTS") {
				phaseLabel.Text = "ROUND COMPLETE!";
				aliveLabel.Text = string.format("Qualified: %d", data.QualifiedCount ?? 0);
				returnBtnLbl.Text = "RETURN TO LOBBY";
			}

			// The start screen used to require an auto-hide here once the player
			// entered a tournament. It is permanently hidden now, so only the
			// phase-bound results surfaces need clearing when the phase changes.
			if (data.Phase !== lastPhaseSeen) {
				lastPhaseSeen = data.Phase;
				if (data.Phase !== "RESULTS") {
					resultsFrame.Visible = false;
					winnerScreen.Visible = false;
				}
			}

			refreshParticipation(false, newBallot);
			const inGameplay = topCluster.Visible;

			if (inGameplay && data.Phase === "COUNTDOWN" && (data.Timer ?? 0) > 0) {
				countdownLabel.Visible = true;
				const txt = tostring(data.Timer);
				countdownLabel.Text = txt;
				countdownLabel.TextColor3 = Theme.GOLD;
				if (txt !== lastCountdownText) {
					lastCountdownText = txt;
					countdownScale.Scale = portrait ? 1.02 : 1.28;
					tweenService
						.Create(countdownScale, new TweenInfo(0.32, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
							Scale: 1.0,
						})
						.Play();
				}
			} else if (
				inGameplay &&
				data.Phase === "ROUND_ACTIVE" &&
				(data.Timer ?? 0) >= (data.RoundTime ?? DontSpillItConfig.ROUND_TIME) - 1
			) {
				countdownLabel.Visible = true;
				const txt = "DON'T SPILL IT!";
				countdownLabel.Text = txt;
				countdownLabel.TextColor3 = Theme.GREEN;
				if (txt !== lastCountdownText) {
					lastCountdownText = txt;
					countdownScale.Scale = portrait ? 1.02 : 1.16;
					tweenService
						.Create(countdownScale, new TweenInfo(0.38, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
							Scale: 1.0,
						})
						.Play();
				}
				task.delay(1.3, () => {
					if (countdownLabel.Text === "DON'T SPILL IT!") countdownLabel.Visible = false;
				});
			} else {
				lastCountdownText = "";
				countdownLabel.Visible = false;
			}
		};

		let milestoneFade: Tween | undefined;
		let milestoneRevision = 0;
		const showMilestoneBanner = (text: string, color?: Color3): void => {
			milestoneFade?.Cancel();
			milestoneRevision += 1;
			const revision = milestoneRevision;
			milestoneBanner.Text = text;
			milestoneBanner.TextColor3 = color ?? Theme.GOLD;
			milestoneBanner.TextTransparency = 0;
			milestoneBanner.Visible = true;
			milestoneScale.Scale = 0.65;
			tweenService
				.Create(milestoneScale, new TweenInfo(0.3, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
					Scale: 1.0,
				})
				.Play();
			task.delay(1.6, () => {
				if (revision === milestoneRevision && milestoneBanner.Parent !== undefined) {
					const tw = tweenService.Create(milestoneBanner, new TweenInfo(0.35), { TextTransparency: 1 });
					milestoneFade = tw;
					tw.Play();
					tw.Completed.Wait();
					if (revision === milestoneRevision && milestoneBanner.Parent !== undefined) {
						milestoneBanner.Visible = false;
						milestoneBanner.TextTransparency = 0;
					}
				}
			});
		};

		let lastRatio = 1;
		let spillRevision = 0;
		const updateSoup = (pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean): void => {
			const value = eliminated ? 0 : math.clamp(pct ?? 0, 0, 100);
			const ratio = value / 100;
			if (ratio !== lastRatio) {
				lastRatio = ratio;
				tweenService
					.Create(barFill, new TweenInfo(0.14, Enum.EasingStyle.Quad), { Size: UDim2.fromScale(ratio, 1) })
					.Play();
			}
			const color = qualified ? Theme.GREEN : soupColor(value);
			soupPctLabel.TextColor3 = color;
			soupPctLabel.Text = qualified ? "SAFE" : eliminated ? "OUT" : string.format("%d%%", math.round(value));
			barGrad.Color = new ColorSequence(color.Lerp(Theme.TROUGH, 0.16), color);
			if (spillDelta !== undefined && spillDelta >= 1.5) {
				meterInner.BackgroundColor3 = Theme.RED;
				tweenService.Create(meterInner, new TweenInfo(0.28), { BackgroundColor3: Theme.TROUGH }).Play();
				// Crisp floating -X% spill feedback popup!
				spillDeltaLbl.Text = string.format("-%d%%", math.max(1, math.floor(spillDelta + 0.5)));
				spillDeltaLbl.Position = new UDim2(1, -116, 0, -14);
				spillDeltaLbl.TextTransparency = 0;
				spillDeltaLbl.Visible = true;
				spillRevision += 1;
				const revision = spillRevision;
				task.delay(0.66, () => {
					if (revision === spillRevision && spillDeltaLbl.Parent !== undefined) spillDeltaLbl.Visible = false;
				});
				tweenService
					.Create(spillDeltaLbl, new TweenInfo(0.65, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
						Position: new UDim2(1, -116, 0, -48),
						TextTransparency: 1,
					})
					.Play();
			}
		};

		const showResults = (payload: ResultsPayload): void => {
			// Keep AFK lobby players undisturbed when a round they did not participate in finishes!
			if (
				player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) !== true &&
				player.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true
			) {
				return;
			}
			if (payload.IsTournamentEnd) {
				resultsFrame.Visible = false;
				winnerScreen.Visible = true;
				const champName = payload.Champion ?? player.DisplayName;
				const champId =
					payload.ChampionUserId !== undefined && payload.ChampionUserId > 0
						? payload.ChampionUserId
						: player.UserId;
				const winsAttr = player.GetAttribute(WINS_ATTRIBUTE);
				const champWins = payload.ChampionWins ?? (typeIs(winsAttr, "number") ? winsAttr : 1);
				winnerNameLbl.Text = champName;
				winnerWinsLbl.Text = "Wins: " + tostring(champWins);
				loadAvatarAsync(winnerAvatarImg, champId, Enum.ThumbnailType.AvatarBust);
				return;
			}

			winnerScreen.Visible = false;
			resultsFrame.Visible = true;
			returnBtnLbl.Text = "RETURN TO LOBBY";
			// Keep the return action close to a short results list. Longer
			// rosters keep the scrolling window instead of covering the HUD.
			resultsRows = math.clamp(payload.Rows?.size() ?? 0, 1, 5);
			applyTouchLayout?.();
			listScroll.CanvasPosition = Vector2.zero;
			for (const c of listScroll.GetChildren()) {
				if (c.IsA("Frame")) c.Destroy();
			}

			resultsTitle.Text = string.format("ROUND %d / %d RESULTS", payload.Round ?? 1, payload.TotalRounds ?? 3);
			const topRow = payload.Rows !== undefined ? payload.Rows[0] : undefined;
			resultsSub.Text =
				topRow !== undefined && topRow.TotalPoints > 0
					? "LEADER: " + topRow.Name
					: "Keep your soup steady for the next round!";

			const rows = payload.Rows ?? [];
			for (let i = 0; i < rows.size(); i++) {
				const row = rows[i];
				const rank = i + 1;
				const f = new Instance("Frame");
				f.Size = new UDim2(1, -8, 0, 44);
				f.BackgroundColor3 = rank === 1 ? Theme.CARD : Theme.PANEL;
				f.ZIndex = 28;
				f.Parent = listScroll;
				Theme.AddCorner(f, 12);
				Theme.AddStroke(f, 1, rank === 1 ? Theme.GOLD : Theme.BORDER);

				const racer = Theme.MakeText(
					f,
					string.format("#%d  %s", rank, row.Name),
					new UDim2(0.4, -14, 1, 0),
					new UDim2(0, 14, 0, 0),
					Enum.Font.FredokaOne,
					18,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Left,
					2,
					Theme.DARK_OUTLINE,
					29,
				);
				racer.TextTruncate = Enum.TextTruncate.AtEnd;
				Theme.MakeText(
					f,
					string.format("%s (%d%%)", row.Status, row.Soup),
					new UDim2(0.28, 0, 1, 0),
					new UDim2(0.41, 0, 0, 0),
					Enum.Font.GothamBold,
					16,
					row.Qualified ? Theme.GREEN : Theme.ERROR,
					Enum.TextXAlignment.Center,
					0,
					undefined,
					29,
				);
				Theme.MakeText(
					f,
					string.format("+%d  |  %d PTS", row.RoundPoints, row.TotalPoints),
					new UDim2(0.28, 0, 1, 0),
					new UDim2(0.7, 0, 0, 0),
					Enum.Font.FredokaOne,
					16,
					Theme.GOLD,
					Enum.TextXAlignment.Right,
					2,
					Theme.DARK_OUTLINE,
					29,
				);
			}
		};

		const notices = new Array<Frame>();
		const pushToast = (text: string, kind?: string): void => {
			while (notices.size() >= (portrait ? 1 : 3)) notices.shift()?.Destroy();
			let bgCol = Theme.BLUE;
			if (kind === "Eliminated") bgCol = Theme.RED;
			else if (kind === "Qualified") bgCol = Theme.GREEN;
			else if (kind === "Checkpoint") bgCol = Theme.GOLD;
			else if (kind === "Warning") bgCol = Theme.ORANGE;
			const toast = new Instance("Frame");
			notices.push(toast);
			toast.Size = new UDim2(0, 256, 0, 40);
			toast.BackgroundColor3 = bgCol.Lerp(Theme.TROUGH, 0.55);
			toast.ZIndex = 21;
			toast.Parent = toastFeed;
			Theme.AddCorner(toast, 12);
			const edge = Theme.AddStroke(toast, 2, bgCol);
			const lbl = Theme.MakeText(
				toast,
				text,
				new UDim2(1, -14, 1, 0),
				new UDim2(0, 7, 0, 0),
				Enum.Font.FredokaOne,
				14,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				0,
				Theme.DARK_OUTLINE,
				22,
			);
			lbl.TextWrapped = true;
			lbl.TextTruncate = Enum.TextTruncate.AtEnd;
			task.delay(3.5, () => {
				if (toast.Parent !== undefined) {
					const fade = new TweenInfo(0.25);
					tweenService.Create(toast, fade, { BackgroundTransparency: 1 }).Play();
					tweenService.Create(edge, fade, { Transparency: 1 }).Play();
					tweenService.Create(lbl, fade, { TextTransparency: 1 }).Play();
					task.wait(0.26);
					const index = notices.indexOf(toast);
					if (index >= 0) notices.remove(index);
					if (toast.Parent !== undefined) toast.Destroy();
				}
			});
		};

		// roblox-ts distinguishes method-typed interface members from function
		// values. Method shorthands keep each API member a genuine method while
		// forwarding the exact arguments to the closure built above.
		const api: UIControllerApi = {
			SetHandState(soupHand: string | undefined): void {
				setHandState(soupHand);
			},
			SetInputHints(mode?: Enum.PreferredInput): void {
				setInputHints(mode);
			},
			SetRagdollState(ragState: string | undefined): void {
				setRagdollState(ragState);
			},
			StartCooldown(kind: string, duration: number): void {
				startCooldown(kind, duration);
			},
			SetSteadyVisual(active: boolean): void {
				setSteadyVisual(active);
			},
			SetProfile(profile: UIProfileData | undefined): void {
				setProfile(profile);
			},
			UpdateLeaderboard(entries?: ReadonlyArray<LeaderboardEntry>): void {
				updateLeaderboard(entries);
			},
			RefreshParticipation(pulse?: boolean): void {
				refreshParticipation(pulse);
			},
			OpenSubModal(name: string): void {
				openSubModal(name);
			},
			UpdateState(data: GameStateData): void {
				updateState(data);
			},
			ShowMilestoneBanner(text: string, color?: Color3): void {
				showMilestoneBanner(text, color);
			},
			UpdateVotes(counts: VoteCounts): void {
				ballot.updateVotes(counts);
			},
			UpdateSoup(pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean): void {
				updateSoup(pct, spillDelta, eliminated, qualified);
			},
			ShowResults(payload: ResultsPayload): void {
				showResults(payload);
			},
			PushToast(text: string, kind?: string): void {
				pushToast(text, kind);
			},
		};

		// Seed the lobby opt-in bar immediately so hiding the old start screen
		// leaves visible HUD feedback on the very first frame, before the first
		// replicated GameStateChanged packet arrives.
		refreshParticipation();
		return api;
	},
};
