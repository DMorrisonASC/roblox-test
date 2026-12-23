// Don't Spill It! 1:1 UIController (Gameplay HUD, Main Menu, Map Voting, Shop/Tasks/Settings, Results & Winner)
//
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.UIController`
// ModuleScript. The HUD is a fixed design-space composition built directly under one
// `DontSpillItHUD` ScreenGui with a single root UIScale, so the exact pixel
// sizes, positions, colours and child names from the Studio version are kept
// unchanged. Theme primitives (corners, strokes, gradients, glossy text and 3D
// bowl viewports) still come from `UIThemeBuilder`; the shared config and
// cosmetics catalog modules replace the Studio `Config` and `CosmeticsCatalog`
// ModuleScripts, while the three outgoing remotes are looked up on the
// Studio-owned `DontSpillIt.Remotes` folder and are never created here.

import { Theme } from "client/dontSpillIt/uiThemeBuilder";
import {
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
import type { MapOption } from "shared/dontSpillIt/config";
import { CosmeticsCatalog } from "shared/dontSpillIt/cosmeticsCatalog";
import { shadowOf } from "shared/ui/chunky-chrome";
import { attachPressFeedback } from "shared/ui/press";
import { applyElevation } from "shared/ui/shadow";

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const tweenService = game.GetService("TweenService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");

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
	readonly OnPunch?: () => void;
	readonly OnThrow?: () => void;
	readonly OnSteady?: (active: boolean) => void;
	readonly OnSelectHand?: (hand: string) => void;
	readonly OnPickup?: () => void;
	readonly OnDrop?: () => void;
	readonly OnOpenCosmetics?: () => void;
	readonly OnToggleMute?: (muted: boolean) => void;
	readonly OnPlayPressed?: () => void;
	readonly OnUIClick?: () => void;
}

export interface UIControllerApi {
	SetHandState(soupHand: string | undefined, carriedName?: string): void;
	SetNearbyPickup(itemName: string | undefined): void;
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
	if (userId === undefined || !(userId > 0)) {
		imgLabel.Image = "";
		return;
	}
	const key = `${tostring(userId)}_${tostring(thumbType)}`;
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
			if (imgLabel.Parent !== undefined) {
				imgLabel.Image = url;
			}
		}
	});
}

function buildMapThumbnail(parent: GuiObject, opt: MapOption): void {
	const thumb = new Instance("Frame");
	thumb.Size = new UDim2(1, -16, 0, 96);
	thumb.Position = new UDim2(0, 8, 0, 42);
	// Chunky vote cards use the shared charcoal surface ladder. The map's own
	// identity colour is kept as a thin accent strip along the bottom edge;
	// full pastel thumbnail backgrounds belonged to the old glossy cartoon
	// cards and made the voting panel look like a different UI.
	thumb.BackgroundColor3 = Theme.CARD;
	thumb.ClipsDescendants = true;
	thumb.ZIndex = parent.ZIndex + 1;
	thumb.Parent = parent;
	Theme.AddCorner(thumb, 10);
	Theme.AddStroke(thumb, 2.5, Theme.DARK_OUTLINE);
	Theme.AddGradient(thumb, Theme.CARD, Theme.TROUGH, 90);

	if (opt.Available) {
		const floorStrip = new Instance("Frame");
		floorStrip.Name = "MapAccentStrip";
		floorStrip.AnchorPoint = new Vector2(0, 1);
		floorStrip.Position = new UDim2(0, 0, 1, 0);
		floorStrip.Size = new UDim2(1, 0, 0, 8);
		floorStrip.BackgroundColor3 = opt.Accent ?? Theme.GOLD;
		floorStrip.BorderSizePixel = 0;
		floorStrip.ZIndex = thumb.ZIndex + 1;
		floorStrip.Parent = thumb;

		Theme.BuildBowlViewport(
			thumb,
			"ClassicCeramic",
			"TomatoClassic",
			new UDim2(0, 96, 0, 96),
			new UDim2(0.5, -48, 0.5, -46),
			thumb.ZIndex + 2,
		);

		// Availability is information, not an action: a plain outlined text
		// stamp reads as a status without borrowing the filled rounded chip
		// silhouette players associate with pressable buttons.
		Theme.MakeText(
			thumb,
			"READY",
			new UDim2(0, 58, 0, 20),
			new UDim2(1, -64, 0, 6),
			Enum.Font.FredokaOne,
			12,
			Theme.GREEN,
			Enum.TextXAlignment.Center,
			1.5,
			Theme.DARK_OUTLINE,
			thumb.ZIndex + 3,
		);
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
}

export const UIController = {
	Build(callbacks: UIControllerCallbacks): UIControllerApi {
		const player = players.LocalPlayer;
		const playerGui = player.WaitForChild("PlayerGui");
		const existing = playerGui.FindFirstChild("DontSpillItHUD");
		if (existing !== undefined) existing.Destroy();

		const gui = new Instance("ScreenGui");
		gui.Name = "DontSpillItHUD";
		gui.ResetOnSpawn = false;
		gui.IgnoreGuiInset = true;
		gui.ScreenInsets = Enum.ScreenInsets.DeviceSafeInsets;
		gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
		gui.Parent = playerGui;

		// Responsive scaling across desktop, tablet, and mobile (clean fit even on compact phones!)
		const uiScale = new Instance("UIScale");
		uiScale.Parent = gui;
		let applyTouchLayout: (() => void) | undefined;
		const updateScale = (): void => {
			const camera = workspace.CurrentCamera;
			const vp = camera !== undefined ? camera.ViewportSize : new Vector2(1280, 720);
			const ratio = math.min(vp.X / 1280, vp.Y / 720);
			uiScale.Scale = math.clamp(ratio, 0.48, 1.15);
			if (applyTouchLayout !== undefined) {
				applyTouchLayout();
			}
		};
		updateScale();
		const initialCamera = workspace.CurrentCamera;
		if (initialCamera !== undefined) {
			initialCamera.GetPropertyChangedSignal("ViewportSize").Connect(updateScale);
		}

		// =========================================================================
		// 1. TOP-LEFT: DON'T SPILL IT! LOGO
		// =========================================================================
		// The old HUD carried a MAIN MENU button beneath this logo that reopened
		// the full-screen start screen after PLAY. That entry point is retired
		// together with the initial menu gate: the player must land directly in
		// the live game instead of being asked to dismiss a cover screen first.
		Theme.BuildGameLogo(gui, 0.96, false, new UDim2(0, 12, 0, 6), new Vector2(0, 0), 8);

		// =========================================================================
		// 2. TOP-CENTER: 3-CAPSULE CLUSTER (MAP TITLE | ROUND + DOTS | TIMER)
		// =========================================================================
		const topCluster = new Instance("Frame");
		topCluster.Name = "TopHeaderCluster";
		topCluster.AnchorPoint = new Vector2(0.5, 0);
		topCluster.Position = new UDim2(0.52, 0, 0, 10);
		topCluster.Size = new UDim2(0, 734, 0, 102);
		topCluster.BackgroundTransparency = 1;
		topCluster.ZIndex = 8;
		topCluster.Parent = gui;

		// 2A. Map Title + Yellow Objective Subtitle Capsule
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

		Theme.BuildChefHatIcon(titleOuter, 54, new UDim2(0, -20, 0, -14), 15);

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

		// 2B. Dark Round-Status Capsule + 4 Progress Dots
		const roundCapsule = new Instance("Frame");
		roundCapsule.Name = "RoundStatusPanel";
		roundCapsule.Position = new UDim2(0, 348, 0, 4);
		roundCapsule.Size = new UDim2(0, 202, 0, 62);
		roundCapsule.BackgroundColor3 = Theme.PANEL;
		roundCapsule.ZIndex = 9;
		roundCapsule.Parent = topCluster;
		Theme.AddCorner(roundCapsule, 14);
		Theme.AddStroke(roundCapsule, 3.5, Theme.BORDER);
		Theme.AddGradient(roundCapsule, Theme.PANEL, Theme.TROUGH, 90);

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
			"Alive: 1   |   Win: 0",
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

		// Connected 4 Round Progress Dots directly beneath Round Panel
		const progTrack = new Instance("Frame");
		progTrack.Name = "RoundProgressDots";
		progTrack.Position = new UDim2(0, 376, 0, 74);
		progTrack.Size = new UDim2(0, 146, 0, 22);
		progTrack.BackgroundTransparency = 1;
		progTrack.ZIndex = 10;
		progTrack.Parent = topCluster;

		const progLine = new Instance("Frame");
		progLine.AnchorPoint = new Vector2(0.5, 0.5);
		progLine.Position = new UDim2(0.5, 0, 0.5, 0);
		progLine.Size = new UDim2(0.84, 0, 0, 6);
		progLine.BackgroundColor3 = Theme.BORDER;
		progLine.ZIndex = 10;
		progLine.Parent = progTrack;
		Theme.AddCorner(progLine, 4);
		Theme.AddStroke(progLine, 2.5, Theme.DARK_OUTLINE);

		// Luau's `for i = 1, 4` loop is kept 1-based here while the backing
		// array is 0-based, so every `i === 1` first-dot highlight and
		// `progressDots[i - 1]` write maps to the same dot as the Studio UI.
		const progressDots: Array<Frame> = [];
		for (let i = 1; i <= 4; i++) {
			const dot = new Instance("Frame");
			dot.Name = `Dot_${i}`;
			dot.AnchorPoint = new Vector2(0.5, 0.5);
			dot.Position = new UDim2((i - 1) / 3, 0, 0.5, 0);
			dot.Size = new UDim2(0, 22, 0, 22);
			dot.BackgroundColor3 = i === 1 ? Theme.GOLD : Theme.TEXT_DISABLED;
			dot.ZIndex = 12;
			dot.Parent = progTrack;
			Theme.AddCorner(dot, 999);
			Theme.AddStroke(dot, 3, Theme.DARK_OUTLINE);
			progressDots.push(dot);
		}

		// 2C. Large Red-and-Yellow Stopwatch Timer Capsule
		const timerOuter = new Instance("Frame");
		timerOuter.Name = "TimerOuter";
		timerOuter.Position = new UDim2(0, 560, 0, 4);
		timerOuter.Size = new UDim2(0, 170, 0, 66);
		timerOuter.BackgroundColor3 = Theme.PANEL;
		timerOuter.ZIndex = 9;
		timerOuter.Parent = topCluster;
		Theme.AddCorner(timerOuter, 14);
		Theme.AddStroke(timerOuter, 4, Theme.DARK_OUTLINE);
		Theme.AddGradient(timerOuter, Theme.PANEL, Theme.TROUGH, 90);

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
		Theme.AddStroke(timerInner, 2.5, Theme.BORDER);
		Theme.AddGradient(timerInner, Theme.CARD, Theme.PANEL, 90);

		Theme.BuildClockIcon(timerInner, 44, new UDim2(0, 6, 0.5, -23), 12);
		const timerText = Theme.MakeText(
			timerInner,
			"0:00",
			new UDim2(1, -56, 1, 0),
			new UDim2(0, 52, 0, 0),
			Enum.Font.FredokaOne,
			34,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3.5,
			Theme.DARK_OUTLINE,
			12,
		);

		// =========================================================================
		// 2D. TOP-CENTER COMPACT TOURNAMENT OPT-IN / AFK BAR (Lobby & Non-Obby!)
		// =========================================================================
		const optInBar = new Instance("Frame");
		optInBar.Name = "TournamentOptInBar";
		optInBar.AnchorPoint = new Vector2(0.5, 0);
		optInBar.Position = new UDim2(0.5, 0, 0, 10);
		optInBar.Size = new UDim2(0, 524, 0, 58);
		optInBar.BackgroundColor3 = Theme.PANEL;
		optInBar.Visible = false;
		optInBar.ZIndex = 16;
		optInBar.Parent = gui;
		Theme.AddCorner(optInBar, 20);
		Theme.AddStroke(optInBar, 3.5, Theme.DARK_OUTLINE);
		const optInScale = new Instance("UIScale");
		optInScale.Parent = optInBar;

		const optInInner = new Instance("Frame");
		optInInner.AnchorPoint = new Vector2(0.5, 0.5);
		optInInner.Position = new UDim2(0.5, 0, 0.5, 0);
		optInInner.Size = new UDim2(1, -8, 1, -8);
		optInInner.BackgroundColor3 = Theme.TROUGH;
		optInInner.ZIndex = 17;
		optInInner.Parent = optInBar;
		Theme.AddCorner(optInInner, 12);
		Theme.AddStroke(optInInner, 2.5, Theme.DARK_OUTLINE);
		Theme.AddGradient(optInInner, Theme.PANEL, Theme.TROUGH, 90);

		// Left Status Pill (AFK / QUEUED / IN TOURNAMENT)
		const optInStatusPill = new Instance("Frame");
		optInStatusPill.Name = "StatusPill";
		optInStatusPill.Position = new UDim2(0, 7, 0.5, -18);
		optInStatusPill.Size = new UDim2(0, 128, 0, 36);
		optInStatusPill.BackgroundColor3 = Theme.CARD;
		optInStatusPill.ZIndex = 18;
		optInStatusPill.Parent = optInInner;
		Theme.AddCorner(optInStatusPill, 10);
		const optInStatusStroke = Theme.AddStroke(optInStatusPill, 2.5, Theme.BORDER);
		const optInStatusGrad = Theme.AddGradient(optInStatusPill, Theme.CARD, Theme.PANEL, 90);
		const optInStatusLbl = Theme.MakeText(
			optInStatusPill,
			"AFK • LOBBY",
			new UDim2(1, -8, 1, 0),
			new UDim2(0, 4, 0, 0),
			Enum.Font.FredokaOne,
			15,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			19,
		);

		// Center Live Countdown / Queue Info
		const optInPhaseLbl = Theme.MakeText(
			optInInner,
			"Waiting for players...",
			new UDim2(0, 204, 0, 22),
			new UDim2(0, 142, 0, 5),
			Enum.Font.FredokaOne,
			15,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			19,
		);
		optInPhaseLbl.TextTruncate = Enum.TextTruncate.AtEnd;
		const optInQueueLbl = Theme.MakeText(
			optInInner,
			"Queued: 0  •  Explore Lobby!",
			new UDim2(0, 204, 0, 18),
			new UDim2(0, 142, 0, 26),
			Enum.Font.GothamBold,
			12,
			Theme.TEXT_SECONDARY,
			Enum.TextXAlignment.Center,
			1,
			Theme.TROUGH,
			19,
		);

		// Right Action Toggle Button (JOIN TOURNAMENT <-> SET AFK)
		const optInBtn = new Instance("TextButton");
		optInBtn.Name = "TournamentOptInBtn";
		optInBtn.Position = new UDim2(1, -162, 0.5, -19);
		optInBtn.Size = new UDim2(0, 154, 0, 38);
		optInBtn.BackgroundColor3 = Theme.GREEN_TOP;
		optInBtn.Text = "";
		optInBtn.ZIndex = 18;
		optInBtn.Parent = optInInner;
		Theme.AddCorner(optInBtn, 13);
		Theme.AddStroke(optInBtn, 2.5, Theme.DARK_OUTLINE);
		const optInBtnGrad = Theme.AddGradient(optInBtn, Theme.GREEN_TOP, Theme.GREEN_BOT, 90);
		Theme.AddGloss(optInBtn, 0.36, 0.72, 10);
		const optInBtnLbl = Theme.MakeText(
			optInBtn,
			"JOIN TOURNAMENT",
			new UDim2(1, -8, 1, 0),
			new UDim2(0, 4, 0, 0),
			Enum.Font.FredokaOne,
			15,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			20,
		);

		optInBtn.Activated.Connect(() => {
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
			lastUserId: number;
		}
		const lbRows: Array<LeaderboardRow> = [];
		for (let i = 1; i <= 3; i++) {
			const row = new Instance("Frame");
			row.Name = `LeaderboardRow_${i}`;
			row.Position = new UDim2(0, 0, 0, (i - 1) * 40);
			row.Size = new UDim2(1, 0, 0, 34);
			row.BackgroundColor3 = Theme.CARD;
			row.Visible = false;
			row.ZIndex = 10;
			row.Parent = leaderboardFrame;
			Theme.AddCorner(row, 11);
			const rowStroke = Theme.AddStroke(row, 2.5, Theme.TEXT_SECONDARY);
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

			lbRows.push({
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
		// 4. RIGHT SIDE: Q PICK UP, G DROP, E THROW (+ Sleek F Punch / Shift Steady)
		// =========================================================================
		const actionDock = new Instance("Frame");
		actionDock.Name = "ActionDock";
		actionDock.AnchorPoint = new Vector2(1, 0.5);
		actionDock.Position = new UDim2(1, -16, 0.38, 0);
		actionDock.Size = new UDim2(0, 176, 0, 206);
		actionDock.BackgroundTransparency = 1;
		actionDock.Visible = false;
		actionDock.ZIndex = 10;
		actionDock.Parent = gui;

		interface ControlHandle {
			button: TextButton;
			stroke: UIStroke;
			grad?: UIGradient;
			keyLbl: TextLabel;
			label: TextLabel;
			cd: Frame;
		}

		const makeRightControlBtn = (
			name: string,
			keyStr: string,
			labelText: string,
			iconKind: string,
			yPos: number,
		): ControlHandle => {
			const btn = new Instance("TextButton");
			btn.Name = name;
			btn.Position = new UDim2(0, 0, 0, yPos);
			btn.Size = new UDim2(1, 0, 0, 46);
			btn.BackgroundColor3 = Theme.CARD;
			btn.Text = "";
			btn.ClipsDescendants = true;
			btn.ZIndex = 10;
			btn.Parent = actionDock;
			Theme.AddCorner(btn, 14);
			const stroke = Theme.AddStroke(btn, 3, Theme.TEXT_SECONDARY);
			const grad = Theme.AddGradient(btn, Theme.DARK_WARM_TOP, Theme.DARK_WARM_BOT, 90);
			// The glossy top strip is the HUD's button signal; every clickable
			// action carries it, while static readouts stay matte.
			Theme.AddGloss(btn, 0.34, 0.76, 12);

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

			// Chunky White Keyboard Keycap
			const keycap = new Instance("Frame");
			keycap.Position = new UDim2(0, 7, 0.5, -17);
			keycap.Size = new UDim2(0, 34, 0, 34);
			keycap.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
			keycap.ZIndex = 12;
			keycap.Parent = btn;
			Theme.AddCorner(keycap, 9);
			Theme.AddStroke(keycap, 2.5, Theme.DARK_OUTLINE);
			Theme.AddGradient(keycap, Color3.fromRGB(255, 255, 255), Theme.BORDER, 90);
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

			Theme.BuildIcon(btn, iconKind, 24, new UDim2(0, 48, 0.5, -12), 12);
			const textLbl = Theme.MakeText(
				btn,
				labelText,
				new UDim2(1, -80, 1, 0),
				new UDim2(0, 76, 0, 0),
				Enum.Font.FredokaOne,
				19,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Left,
				2,
				Theme.DARK_OUTLINE,
				12,
			);

			return { button: btn, stroke, grad, keyLbl, label: textLbl, cd };
		};

		const btnPickup = makeRightControlBtn("PickupBtn", "Q", "Pick Up", "Pickup", 0);
		const btnDrop = makeRightControlBtn("DropBtn", "G", "Drop", "Drop", 54);
		const btnThrow = makeRightControlBtn("ThrowBtn", "E", "Throw", "Throw", 108);

		// Compact secondary row for existing Punch [F] and Steady [SHIFT] so zero gameplay mechanics are lost
		const makeMiniCtrl = (name: string, keyStr: string, labelText: string, xPos: number): ControlHandle => {
			const b = new Instance("TextButton");
			b.Name = name;
			b.Position = new UDim2(0, xPos, 0, 162);
			b.Size = new UDim2(0, 84, 0, 36);
			b.BackgroundColor3 = Theme.CARD;
			b.Text = "";
			b.ClipsDescendants = true;
			b.ZIndex = 10;
			b.Parent = actionDock;
			Theme.AddCorner(b, 11);
			const st = Theme.AddStroke(b, 2.5, Theme.BORDER);
			Theme.AddGradient(b, Theme.DARK_WARM_TOP, Theme.DARK_WARM_BOT, 90);
			Theme.AddGloss(b, 0.34, 0.76, 11);

			const cd = new Instance("Frame");
			cd.AnchorPoint = new Vector2(0, 1);
			cd.Position = new UDim2(0, 0, 1, 0);
			cd.Size = new UDim2(1, 0, 0, 0);
			cd.BackgroundColor3 = Theme.TROUGH;
			cd.BackgroundTransparency = 0.45;
			cd.ZIndex = 14;
			cd.Parent = b;

			const keyLbl = Theme.MakeText(
				b,
				keyStr,
				new UDim2(0, 26, 0, 22),
				new UDim2(0, 5, 0.5, -11),
				Enum.Font.FredokaOne,
				12,
				Theme.TROUGH,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				12,
			);
			keyLbl.BackgroundTransparency = 0;
			keyLbl.BackgroundColor3 = Theme.TEXT_SECONDARY;
			Theme.AddCorner(keyLbl, 6);
			const lbl = Theme.MakeText(
				b,
				labelText,
				new UDim2(1, -34, 1, 0),
				new UDim2(0, 33, 0, 0),
				Enum.Font.FredokaOne,
				13,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Left,
				1.5,
				Theme.DARK_OUTLINE,
				12,
			);
			return { button: b, stroke: st, keyLbl, label: lbl, cd };
		};

		const btnPunch = makeMiniCtrl("PunchBtn", "F", "Punch", 0);
		const btnSteady = makeMiniCtrl("SteadyBtn", "SHF", "Steady", 92);

		btnPickup.button.Activated.Connect(() => {
			if (callbacks.OnPickup !== undefined) callbacks.OnPickup();
		});
		btnDrop.button.Activated.Connect(() => {
			if (callbacks.OnDrop !== undefined) callbacks.OnDrop();
		});
		btnThrow.button.Activated.Connect(() => {
			if (callbacks.OnThrow !== undefined) callbacks.OnThrow();
		});
		btnPunch.button.Activated.Connect(() => {
			if (callbacks.OnPunch !== undefined) callbacks.OnPunch();
		});
		btnSteady.button.MouseButton1Down.Connect(() => {
			if (callbacks.OnSteady !== undefined) callbacks.OnSteady(true);
		});
		btnSteady.button.MouseButton1Up.Connect(() => {
			if (callbacks.OnSteady !== undefined) callbacks.OnSteady(false);
		});
		btnSteady.button.MouseLeave.Connect(() => {
			if (callbacks.OnSteady !== undefined) callbacks.OnSteady(false);
		});
		btnSteady.button.InputEnded.Connect((inp) => {
			if (
				inp.UserInputType === Enum.UserInputType.Touch ||
				inp.UserInputType === Enum.UserInputType.MouseButton1
			) {
				if (callbacks.OnSteady !== undefined) callbacks.OnSteady(false);
			}
		});

		// =========================================================================
		// 5. BOTTOM-CENTER: ICONIC SOUP METER (3D Bowl Medallion + Fill Bar + Giant %)
		// =========================================================================
		const soupPanel = new Instance("Frame");
		soupPanel.Name = "SoupPanel";
		soupPanel.AnchorPoint = new Vector2(0.5, 1);
		soupPanel.Position = new UDim2(0.43, 0, 1, -16);
		soupPanel.Size = new UDim2(0, 560, 0, 74);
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
		Theme.AddStroke(meterInner, 2.5, Theme.DARK_OUTLINE);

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

		// Giant White Percentage on right shoulder of Soup Meter
		const soupPctLabel = Theme.MakeText(
			meterInner,
			"100%",
			new UDim2(0, 110, 1, 0),
			new UDim2(1, -112, 0, -1),
			Enum.Font.FredokaOne,
			34,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3.5,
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
		const handsOuter = new Instance("Frame");
		handsOuter.Name = "HandsPanel";
		handsOuter.AnchorPoint = new Vector2(1, 1);
		handsOuter.Position = new UDim2(1, -16, 1, -14);
		handsOuter.Size = new UDim2(0, 278, 0, 118);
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
		Theme.AddStroke(handsInner, 2.5, Theme.DARK_OUTLINE);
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

		// Free Hand Status Bar underneath
		const freeBar = new Instance("Frame");
		freeBar.Name = "FreeHandBar";
		freeBar.Position = new UDim2(0, 10, 1, -30);
		freeBar.Size = new UDim2(1, -20, 0, 24);
		freeBar.BackgroundColor3 = Theme.TROUGH;
		freeBar.ZIndex = 12;
		freeBar.Parent = handsInner;
		Theme.AddCorner(freeBar, 9);
		Theme.AddStroke(freeBar, 2, Theme.BORDER);

		const freeRichLbl = Theme.MakeText(
			freeBar,
			'Free Hand: <font color="#52F05E">LEFT</font>',
			new UDim2(1, -10, 1, 0),
			new UDim2(0, 5, 0, 0),
			Enum.Font.FredokaOne,
			15,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			1.5,
			Theme.TROUGH,
			13,
		);
		freeRichLbl.RichText = true;

		// =========================================================================
		// 7. CENTER COUNTDOWN BANNER (With Crisp Spring-Pop Scale Animation!)
		// =========================================================================
		const countdownLabel = Theme.MakeText(
			gui,
			"",
			new UDim2(0, 520, 0, 106),
			new UDim2(0.5, -260, 0.21, 0),
			Enum.Font.FredokaOne,
			76,
			Theme.GOLD,
			Enum.TextXAlignment.Center,
			5,
			Theme.DARK_OUTLINE,
			25,
		);
		countdownLabel.Visible = false;
		const countdownScale = new Instance("UIScale");
		countdownScale.Parent = countdownLabel;
		let lastCountdownText = "";

		// =========================================================================
		// 8. MAP VOTING PANEL (Chunky hybrid: pressable cards, matte readouts)
		// =========================================================================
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
			"VOTE FOR THE NEXT MAP!",
			new UDim2(0.75, 0, 0, 42),
			new UDim2(0, 24, 0, 10),
			Enum.Font.FredokaOne,
			28,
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
			Theme.RED,
			Enum.TextXAlignment.Center,
			2,
			Theme.DARK_OUTLINE,
			25,
		);
		voteTimerPill.BackgroundTransparency = 0;
		voteTimerPill.BackgroundColor3 = Theme.TROUGH;
		Theme.AddCorner(voteTimerPill, 12);
		Theme.AddStroke(voteTimerPill, 2.5, Theme.BORDER);

		interface VoteCardInfo {
			card: TextButton;
			count: TextLabel;
			stroke: UIStroke;
			available: boolean;
		}
		const voteCards = new Map<string, VoteCardInfo>();
		let selectedVoteId: string | undefined;
		for (let i = 1; i <= DontSpillItConfig.MAP_OPTIONS.size(); i++) {
			const opt = DontSpillItConfig.MAP_OPTIONS[i - 1];
			const card = new Instance("TextButton");
			card.Name = `VoteCard_${opt.Id}`;
			card.Size = new UDim2(0, 226, 0, 240);
			card.Position = new UDim2(0, 24 + (i - 1) * 245, 0, 64);
			card.BackgroundColor3 = opt.Available ? Theme.CARD : Theme.SURFACE;
			card.Text = "";
			// The shared press feedback owns the click response; leaving the
			// engine AutoButtonColor on would add a second, conflicting tint
			// language over the UIScale press.
			card.AutoButtonColor = false;
			card.ZIndex = 25;
			card.Parent = voteFrame;
			Theme.AddCorner(card, 12);
			Theme.AddGradient(
				card,
				opt.Available ? Theme.CARD : Theme.SURFACE,
				opt.Available ? Theme.PANEL : Theme.TROUGH,
				90,
			);
			const stroke = Theme.AddStroke(card, 3, opt.Available ? Theme.GOLD : Theme.TEXT_DISABLED);

			// Interaction affordance lives on the whole card, the element that
			// actually receives Activated. Available cards get the full chunky
			// raised treatment: a same-hue hard shadow, a glossy top strip and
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
			// transparent text row with a thin map-colour underline rather
			// than a filled red pill that competed with the card itself.
			const header = new Instance("Frame");
			header.Name = "TitleRow";
			header.Size = new UDim2(1, 0, 0, 34);
			header.BackgroundTransparency = 1;
			header.BorderSizePixel = 0;
			header.ZIndex = 26;
			header.Parent = card;
			Theme.MakeText(
				header,
				opt.Title,
				new UDim2(1, -10, 1, 0),
				new UDim2(0, 5, 0, 0),
				Enum.Font.FredokaOne,
				15,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				2,
				Theme.DARK_OUTLINE,
				27,
			);
			const mapAccent = new Instance("Frame");
			mapAccent.Name = "MapIdentityAccent";
			mapAccent.AnchorPoint = new Vector2(0.5, 1);
			mapAccent.Position = new UDim2(0.5, 0, 1, -4);
			mapAccent.Size = new UDim2(0, 36, 0, 3);
			mapAccent.BackgroundColor3 = opt.Available ? (opt.Accent ?? Theme.GOLD) : Theme.BORDER;
			mapAccent.BorderSizePixel = 0;
			mapAccent.ZIndex = 27;
			mapAccent.Parent = header;
			Theme.AddCorner(mapAccent, 999);

			buildMapThumbnail(card, opt);

			const sub = Theme.MakeText(
				card,
				opt.Subtitle,
				new UDim2(1, -16, 0, 38),
				new UDim2(0, 8, 0, 144),
				Enum.Font.GothamBold,
				13,
				Theme.TEXT_SECONDARY,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				26,
			);
			sub.TextWrapped = true;

			// Vote totals are a live readout, not a pill button. Plain text
			// on the card face lets the card's glossy plate and coloured
			// outline remain the only pressable cue in the voting panel.
			const countPill = Theme.MakeText(
				card,
				opt.Available ? "0 VOTES" : "LOCKED",
				new UDim2(0.76, 0, 0, 32),
				new UDim2(0.12, 0, 1, -40),
				Enum.Font.FredokaOne,
				15,
				opt.Available ? Color3.fromRGB(255, 255, 255) : Theme.TEXT_DISABLED,
				Enum.TextXAlignment.Center,
				0,
				undefined,
				26,
			);

			if (opt.Available) {
				card.Activated.Connect(() => {
					selectedVoteId = opt.Id;
					CastVote.FireServer(opt.Id);
					for (const [id, info] of voteCards) {
						if (info.available) {
							info.stroke.Color = id === selectedVoteId ? Theme.GREEN : Theme.GOLD;
							info.stroke.Thickness = id === selectedVoteId ? 5 : 3;
						}
					}
				});
			}
			voteCards.set(opt.Id, { card, count: countPill, stroke, available: opt.Available });
		}

		// =========================================================================
		// 9. LEGACY MAIN MENU SCREEN (kept hidden; start-screen gate retired)
		// =========================================================================
		// The full-screen cover screen blocked the game until PLAY was clicked,
		// which is not a useful first frame for a multiplayer lobby: it hides the
		// world, the opt-in bar, and the live HUD behind a decorative overlay.
		// It starts hidden and has no reopen button or public visibility API, so
		// every client lands directly on gameplay. The construction remains for
		// now because its sub-modal builders are shared with the task/settings
		// views; a later UI cleanup can relocate those panels and delete this
		// buried legacy subtree without changing today's join experience.
		const mainMenu = new Instance("Frame");
		mainMenu.Name = "MainMenuScreen";
		mainMenu.Size = new UDim2(1, 0, 1, 0);
		mainMenu.BackgroundColor3 = Theme.PANEL;
		mainMenu.ClipsDescendants = true;
		mainMenu.Visible = false;
		mainMenu.ZIndex = 30;
		mainMenu.Parent = gui;
		Theme.AddGradient(mainMenu, Theme.PANEL, Theme.TROUGH, 90);

		// Colorful Kitchen-Themed Cartoon Backdrop Elements
		const sunGlow = new Instance("Frame");
		sunGlow.AnchorPoint = new Vector2(0.5, 0.5);
		sunGlow.Position = new UDim2(0.5, 0, 0.42, 0);
		sunGlow.Size = new UDim2(0, 760, 0, 760);
		sunGlow.BackgroundColor3 = Theme.CARD;
		sunGlow.BackgroundTransparency = 0.78;
		sunGlow.BorderSizePixel = 0;
		sunGlow.ZIndex = 31;
		sunGlow.Parent = mainMenu;
		Theme.AddCorner(sunGlow, 999);

		// Warm golden kitchen floor/counter band
		const counterBand = new Instance("Frame");
		counterBand.Position = new UDim2(0, 0, 0.64, 0);
		counterBand.Size = new UDim2(1, 0, 0.36, 0);
		counterBand.BackgroundColor3 = Theme.CARD;
		counterBand.BorderSizePixel = 0;
		counterBand.ZIndex = 31;
		counterBand.Parent = mainMenu;
		Theme.AddGradient(counterBand, Theme.CARD, Theme.TROUGH, 90);

		// Oversized Stylized Red Tomato on Left Edge (matches reference!)
		const bgTomato = new Instance("Frame");
		bgTomato.Position = new UDim2(0, -68, 0.52, 0);
		bgTomato.Size = new UDim2(0, 260, 0, 240);
		bgTomato.BackgroundColor3 = Theme.RED;
		bgTomato.ZIndex = 32;
		bgTomato.Parent = mainMenu;
		Theme.AddCorner(bgTomato, 999);
		Theme.AddStroke(bgTomato, 5, Theme.DARK_OUTLINE);
		Theme.AddGradient(bgTomato, Theme.RED, Theme.RED, 90);
		const bgLeaf = new Instance("Frame");
		bgLeaf.Position = new UDim2(0.36, 0, -0.06, 0);
		bgLeaf.Size = new UDim2(0, 88, 0, 34);
		bgLeaf.Rotation = -12;
		bgLeaf.BackgroundColor3 = Theme.GREEN;
		bgLeaf.ZIndex = 33;
		bgLeaf.Parent = bgTomato;
		Theme.AddCorner(bgLeaf, 999);
		Theme.AddStroke(bgLeaf, 3.5, Theme.DARK_OUTLINE);

		// Soft warm soup bubbles, kitchen silhouettes & splash teardrops (exact bottom-left reference flair!)
		const orbSpecs = [
			{ x: 0.8, y: 0.56, w: 220, h: 190, c: Theme.GOLD },
			{ x: 0.88, y: 0.72, w: 180, h: 160, c: Theme.GOLD },
			{ x: 0.08, y: 0.8, w: 140, h: 120, c: Theme.GOLD },
		];
		for (const b of orbSpecs) {
			const orb = new Instance("Frame");
			orb.Position = new UDim2(b.x, 0, b.y, 0);
			orb.Size = new UDim2(0, b.w, 0, b.h);
			orb.BackgroundColor3 = b.c;
			orb.BackgroundTransparency = 0.25;
			orb.BorderSizePixel = 0;
			orb.ZIndex = 32;
			orb.Parent = mainMenu;
			Theme.AddCorner(orb, 999);
		}

		// Stylized kitchen whisk silhouette on right backdrop (matches bottom-left reference!)
		const whiskWrap = new Instance("Frame");
		whiskWrap.BackgroundTransparency = 1;
		whiskWrap.Position = new UDim2(0.76, 0, 0.14, 0);
		whiskWrap.Size = new UDim2(0, 120, 0, 260);
		whiskWrap.Rotation = 18;
		whiskWrap.ZIndex = 32;
		whiskWrap.Parent = mainMenu;
		const whiskHandle = new Instance("Frame");
		whiskHandle.AnchorPoint = new Vector2(0.5, 1);
		whiskHandle.Position = new UDim2(0.5, 0, 1, 0);
		whiskHandle.Size = new UDim2(0, 22, 0, 110);
		whiskHandle.BackgroundColor3 = Theme.TEXT_DISABLED;
		whiskHandle.BackgroundTransparency = 0.35;
		whiskHandle.ZIndex = 32;
		whiskHandle.Parent = whiskWrap;
		Theme.AddCorner(whiskHandle, 12);
		for (const wRot of [-16, 0, 16]) {
			const loop = new Instance("Frame");
			loop.AnchorPoint = new Vector2(0.5, 0);
			loop.Position = new UDim2(0.5, 0, 0.06, 0);
			loop.Size = new UDim2(0, 56, 0, 146);
			loop.Rotation = wRot;
			loop.BackgroundTransparency = 1;
			loop.ZIndex = 32;
			loop.Parent = whiskWrap;
			Theme.AddCorner(loop, 999);
			Theme.AddStroke(loop, 5, Theme.BORDER);
		}

		// Two glossy golden-orange soup splash teardrops flanking the hero logo & PLAY button!
		interface MenuAnimDrop {
			inst: Frame;
			baseX: number;
			baseY: number;
			baseR: number;
		}
		const menuAnimDrops: Array<MenuAnimDrop> = [];
		const dropSpecs = [
			{ x: 0.25, y: 0.4, w: 54, h: 24, r: -26 },
			{ x: 0.7, y: 0.39, w: 62, h: 26, r: 24 },
		];
		for (const sp of dropSpecs) {
			const drop = new Instance("Frame");
			drop.Position = new UDim2(sp.x, 0, sp.y, 0);
			drop.Size = new UDim2(0, sp.w, 0, sp.h);
			drop.Rotation = sp.r;
			drop.ZIndex = 35;
			drop.Parent = mainMenu;
			Theme.AddCorner(drop, 999);
			Theme.AddStroke(drop, 3.5, Theme.DARK_OUTLINE);
			Theme.AddGradient(drop, Theme.GOLD, Theme.ORANGE, 90);
			menuAnimDrops.push({ inst: drop, baseX: sp.x, baseY: sp.y, baseR: sp.r });
		}

		// Subtle living background motion when Main Menu is visible (zero cost during gameplay!)
		let menuAnimT = 0;
		runService.RenderStepped.Connect((dt) => {
			if (!mainMenu.Visible) return;
			menuAnimT += dt;
			bgTomato.Rotation = math.sin(menuAnimT * 1.1) * 3.0;
			whiskWrap.Rotation = 18 + math.sin(menuAnimT * 0.9 + 1.2) * 4.5;
			sunGlow.Size = new UDim2(0, 760 + math.sin(menuAnimT * 0.8) * 26, 0, 760 + math.sin(menuAnimT * 0.8) * 26);
			for (let dropIndex = 0; dropIndex < menuAnimDrops.size(); dropIndex++) {
				const d = menuAnimDrops[dropIndex];
				// `idx` stays 1-based to match the Luau ipairs phase offsets.
				const idx = dropIndex + 1;
				d.inst.Position = new UDim2(d.baseX, 0, d.baseY, math.sin(menuAnimT * 1.8 + idx * 1.6) * 5);
				d.inst.Rotation = d.baseR + math.cos(menuAnimT * 1.4 + idx) * 3.5;
			}
		});

		// Hero Center-Top DON'T SPILL IT! Logo with Chef Hat
		Theme.BuildGameLogo(mainMenu, 2.25, true, new UDim2(0.5, 0, 0.23, 0), new Vector2(0.5, 0.5), 35);

		// Large Green PLAY Button (exact match!)
		const playBtn = new Instance("TextButton");
		playBtn.Name = "PlayButton";
		playBtn.AnchorPoint = new Vector2(0.5, 0.5);
		playBtn.Position = new UDim2(0.5, 0, 0.56, 0);
		playBtn.Size = new UDim2(0, 368, 0, 88);
		playBtn.BackgroundColor3 = Theme.GREEN;
		playBtn.Text = "";
		playBtn.ZIndex = 36;
		playBtn.Parent = mainMenu;
		Theme.AddCorner(playBtn, 26);
		Theme.AddStroke(playBtn, 5, Theme.DARK_OUTLINE);
		Theme.AddGradient(playBtn, Theme.GREEN_TOP, Theme.GREEN_BOT, 90);
		Theme.AddGloss(playBtn, 0.36, 0.65, 20);
		Theme.MakeText(
			playBtn,
			"PLAY  ▶",
			new UDim2(1, 0, 1, 0),
			new UDim2(0, 4, 0, -2),
			Enum.Font.FredokaOne,
			44,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			4,
			Theme.DARK_OUTLINE,
			38,
		);

		// 4 Bottom Square Rounded Navigation Buttons: Shop, Cosmetics, Tasks, Settings
		const navRow = new Instance("Frame");
		navRow.Name = "MainMenuNavRow";
		navRow.AnchorPoint = new Vector2(0.5, 0.5);
		navRow.Position = new UDim2(0.5, 0, 0.79, 0);
		navRow.Size = new UDim2(0, 524, 0, 122);
		navRow.BackgroundTransparency = 1;
		navRow.ZIndex = 36;
		navRow.Parent = mainMenu;

		const navLayout = new Instance("UIListLayout");
		navLayout.FillDirection = Enum.FillDirection.Horizontal;
		navLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
		navLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		navLayout.Padding = new UDim(0, 18);
		navLayout.Parent = navRow;

		let tasksBadgeLbl: TextLabel | undefined;
		const navDefs = [
			{ id: "Shop", label: "Shop" },
			{ id: "Cosmetics", label: "Cosmetics" },
			{ id: "Tasks", label: "Tasks" },
			{ id: "Settings", label: "Settings" },
		];
		let subModalRef: ((kind: string) => void) | undefined;

		for (let navIndex = 0; navIndex < navDefs.size(); navIndex++) {
			const nd = navDefs[navIndex];
			const nb = new Instance("TextButton");
			nb.Name = `Nav_${nd.id}`;
			nb.LayoutOrder = navIndex + 1;
			nb.Size = new UDim2(0, 116, 0, 116);
			nb.BackgroundColor3 = Theme.CARD;
			nb.Text = "";
			nb.ZIndex = 36;
			nb.Parent = navRow;
			Theme.AddCorner(nb, 24);
			Theme.AddStroke(nb, 4.5, Theme.BORDER);
			Theme.AddGradient(nb, Theme.CARD, Theme.TROUGH, 90);
			Theme.AddGloss(nb, 0.3, 0.8, 18);

			Theme.BuildIcon(nb, nd.id, 60, new UDim2(0.5, -30, 0, 12), 37);
			Theme.MakeText(
				nb,
				nd.label,
				new UDim2(1, -8, 0, 28),
				new UDim2(0, 4, 1, -34),
				Enum.Font.FredokaOne,
				19,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				2.5,
				Theme.DARK_OUTLINE,
				38,
			);

			if (nd.id === "Tasks") {
				const redDot = new Instance("Frame");
				redDot.Name = "TasksBadge";
				redDot.Position = new UDim2(1, -28, 0, 6);
				redDot.Size = new UDim2(0, 26, 0, 26);
				redDot.BackgroundColor3 = Theme.RED;
				redDot.ZIndex = 39;
				redDot.Parent = nb;
				Theme.AddCorner(redDot, 999);
				Theme.AddStroke(redDot, 2.5, Color3.fromRGB(255, 255, 255));
				tasksBadgeLbl = Theme.MakeText(
					redDot,
					"5",
					new UDim2(1, 0, 1, 0),
					new UDim2(0, 0, 0, 0),
					Enum.Font.FredokaOne,
					15,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Center,
					1.5,
					Theme.DARK_OUTLINE,
					40,
				);
			}

			nb.Activated.Connect(() => {
				if (callbacks.OnUIClick !== undefined) callbacks.OnUIClick();
				if (nd.id === "Cosmetics") {
					if (callbacks.OnOpenCosmetics !== undefined) callbacks.OnOpenCosmetics();
				} else if (subModalRef !== undefined) {
					subModalRef(nd.id);
				}
			});
		}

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
		subBackdrop.Parent = gui;

		const subOuter = new Instance("Frame");
		subOuter.AnchorPoint = new Vector2(0.5, 0.5);
		subOuter.Position = new UDim2(0.5, 0, 0.52, 0);
		subOuter.Size = new UDim2(0, 620, 0, 410);
		subOuter.BackgroundColor3 = Theme.GOLD;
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
		subHeader.BackgroundColor3 = Theme.RED;
		subHeader.ZIndex = 50;
		subHeader.Parent = subOuter;
		Theme.AddCorner(subHeader, 20);
		Theme.AddStroke(subHeader, 4, Theme.DARK_OUTLINE);
		Theme.AddGradient(subHeader, Theme.RED_TOP, Theme.RED_BOT, 90);
		const subTitleLbl = Theme.MakeText(
			subHeader,
			"TASKS",
			new UDim2(1, -16, 1, 0),
			new UDim2(0, 8, 0, 0),
			Enum.Font.FredokaOne,
			26,
			Color3.fromRGB(255, 255, 255),
			Enum.TextXAlignment.Center,
			3,
			Theme.DARK_OUTLINE,
			51,
		);

		const subClose = new Instance("TextButton");
		subClose.Position = new UDim2(1, -44, 0, -20);
		subClose.Size = new UDim2(0, 50, 0, 50);
		subClose.BackgroundColor3 = Theme.RED;
		subClose.Text = "";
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
		subScroll.ZIndex = 48;
		subScroll.Parent = subInner;
		const subListLayout = new Instance("UIListLayout");
		subListLayout.Padding = new UDim(0, 10);
		subListLayout.Parent = subScroll;

		let currentProfile: UIProfileData | undefined;
		let soundMuted = false;

		const openSubModal = (kind: string): void => {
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
					row.Size = new UDim2(1, -8, 0, 66);
					row.BackgroundColor3 = done ? Theme.CARD : Theme.CARD;
					row.ZIndex = 49;
					row.Parent = subScroll;
					Theme.AddCorner(row, 14);
					Theme.AddStroke(row, 2.5, done ? Theme.GREEN : Theme.BORDER);

					Theme.MakeText(
						row,
						ach.Name,
						new UDim2(0.7, 0, 0, 26),
						new UDim2(0, 14, 0, 6),
						Enum.Font.FredokaOne,
						20,
						Theme.GOLD,
						Enum.TextXAlignment.Left,
						2,
						Theme.DARK_OUTLINE,
						50,
					);
					const d = Theme.MakeText(
						row,
						`${ach.Description} • ${ach.RewardText}`,
						new UDim2(0.72, 0, 0, 28),
						new UDim2(0, 14, 0, 32),
						Enum.Font.GothamBold,
						12,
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
						new UDim2(0, 96, 0, 32),
						new UDim2(1, -108, 0.5, -16),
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
				// Setting 1: Default Soup Carrying Hand (Left / Right)
				const handRow = new Instance("Frame");
				handRow.Size = new UDim2(1, -8, 0, 72);
				handRow.BackgroundColor3 = Theme.CARD;
				handRow.ZIndex = 49;
				handRow.Parent = subScroll;
				Theme.AddCorner(handRow, 14);
				Theme.AddStroke(handRow, 2.5, Theme.BORDER);
				Theme.MakeText(
					handRow,
					"Hold Soup Hand",
					new UDim2(0.45, 0, 1, 0),
					new UDim2(0, 16, 0, 0),
					Enum.Font.FredokaOne,
					22,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Left,
					2,
					Theme.DARK_OUTLINE,
					50,
				);

				const soupHandAttr = player.GetAttribute(SOUP_HAND_ATTRIBUTE);
				const curH = typeIs(soupHandAttr, "string") ? soupHandAttr : "Right";
				const sideOptions: ReadonlyArray<string> = ["Left", "Right"];
				for (let sideIndex = 0; sideIndex < sideOptions.size(); sideIndex++) {
					const side = sideOptions[sideIndex];
					const idx = sideIndex + 1;
					const b = new Instance("TextButton");
					b.Position = new UDim2(1, idx === 1 ? -234 : -116, 0.5, -20);
					b.Size = new UDim2(0, 106, 0, 40);
					b.BackgroundColor3 = curH === side ? Theme.GOLD : Theme.TROUGH;
					b.Text = string.upper(side);
					b.Font = Enum.Font.FredokaOne;
					b.TextSize = 18;
					b.TextColor3 = curH === side ? Theme.DARK_OUTLINE : Color3.fromRGB(255, 255, 255);
					b.ZIndex = 50;
					b.Parent = handRow;
					Theme.AddCorner(b, 12);
					Theme.AddStroke(b, 2.5, Theme.DARK_OUTLINE);
					b.Activated.Connect(() => {
						if (callbacks.OnSelectHand !== undefined) callbacks.OnSelectHand(side);
						openSubModal("Settings");
					});
				}

				// Setting 2: Game Sound Effects Toggle
				const sfxRow = new Instance("Frame");
				sfxRow.Size = new UDim2(1, -8, 0, 72);
				sfxRow.BackgroundColor3 = Theme.CARD;
				sfxRow.ZIndex = 49;
				sfxRow.Parent = subScroll;
				Theme.AddCorner(sfxRow, 14);
				Theme.AddStroke(sfxRow, 2.5, Theme.BORDER);
				Theme.MakeText(
					sfxRow,
					"Sound Effects",
					new UDim2(0.5, 0, 1, 0),
					new UDim2(0, 16, 0, 0),
					Enum.Font.FredokaOne,
					22,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Left,
					2,
					Theme.DARK_OUTLINE,
					50,
				);

				const muteBtn = new Instance("TextButton");
				muteBtn.Position = new UDim2(1, -156, 0.5, -20);
				muteBtn.Size = new UDim2(0, 140, 0, 40);
				muteBtn.BackgroundColor3 = soundMuted ? Theme.RED : Theme.GREEN;
				muteBtn.Text = soundMuted ? "MUTED" : "ENABLED";
				muteBtn.Font = Enum.Font.FredokaOne;
				muteBtn.TextSize = 18;
				muteBtn.TextColor3 = Color3.fromRGB(255, 255, 255);
				muteBtn.ZIndex = 50;
				muteBtn.Parent = sfxRow;
				Theme.AddCorner(muteBtn, 12);
				Theme.AddStroke(muteBtn, 2.5, Theme.DARK_OUTLINE);
				muteBtn.Activated.Connect(() => {
					soundMuted = !soundMuted;
					if (callbacks.OnToggleMute !== undefined) callbacks.OnToggleMute(soundMuted);
					openSubModal("Settings");
				});

				// Controls Summary Row
				const ctrlRow = new Instance("Frame");
				ctrlRow.Size = new UDim2(1, -8, 0, 84);
				ctrlRow.BackgroundColor3 = Theme.TROUGH;
				ctrlRow.ZIndex = 49;
				ctrlRow.Parent = subScroll;
				Theme.AddCorner(ctrlRow, 14);
				Theme.AddStroke(ctrlRow, 2, Theme.BORDER);
				const ctrlTxt = Theme.MakeText(
					ctrlRow,
					"Controls:  [Q] Pick Up   •   [G] Drop   •   [E] Throw   •   [H] Switch Soup Hand\n[F] Punch   •   [SHIFT] Hold Steady Balance",
					new UDim2(1, -20, 1, -12),
					new UDim2(0, 10, 0, 6),
					Enum.Font.GothamBold,
					14,
					Theme.TEXT_SECONDARY,
					Enum.TextXAlignment.Center,
					0,
					undefined,
					50,
				);
				ctrlTxt.TextWrapped = true;
			}
		};
		subModalRef = openSubModal;

		playBtn.Activated.Connect(() => {
			mainMenu.Visible = false;
			subBackdrop.Visible = false;
			if (callbacks.OnPlayPressed !== undefined) callbacks.OnPlayPressed();
		});
		// =========================================================================
		// 10. BETWEEN-ROUND RESULTS MODAL
		// =========================================================================
		const resultsFrame = new Instance("Frame");
		resultsFrame.Name = "ResultsFrame";
		resultsFrame.AnchorPoint = new Vector2(0.5, 0.5);
		resultsFrame.Position = new UDim2(0.5, 0, 0.54, 0);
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
			returnBtnLbl.Text = "RETURNING...";
		});

		// =========================================================================
		// 11. 1:1 TOURNAMENT WINNER CELEBRATION SCREEN (Bottom-Right Reference!)
		// =========================================================================
		const winnerScreen = new Instance("Frame");
		winnerScreen.Name = "TournamentWinnerScreen";
		winnerScreen.AnchorPoint = new Vector2(0.5, 0.5);
		winnerScreen.Position = new UDim2(0.5, 0, 0.52, 0);
		winnerScreen.Size = new UDim2(0, 680, 0, 476);
		winnerScreen.BackgroundColor3 = Theme.PANEL;
		winnerScreen.ClipsDescendants = true;
		winnerScreen.Visible = false;
		winnerScreen.ZIndex = 34;
		winnerScreen.Parent = gui;
		Theme.AddCorner(winnerScreen, 28);
		Theme.AddStroke(winnerScreen, 5, Theme.DARK_OUTLINE);
		Theme.AddGradient(winnerScreen, Theme.CARD, Theme.TROUGH, 90);

		// Radiant Golden Sunburst Glow & Rays behind Champion!
		const burstOuter = new Instance("Frame");
		burstOuter.AnchorPoint = new Vector2(0.5, 0.5);
		burstOuter.Position = new UDim2(0.5, 0, 0.52, 0);
		burstOuter.Size = new UDim2(0, 440, 0, 440);
		burstOuter.BackgroundColor3 = Theme.GOLD;
		burstOuter.BackgroundTransparency = 0.28;
		burstOuter.BorderSizePixel = 0;
		burstOuter.ZIndex = 35;
		burstOuter.Parent = winnerScreen;
		Theme.AddCorner(burstOuter, 999);

		const burstInner = new Instance("Frame");
		burstInner.AnchorPoint = new Vector2(0.5, 0.5);
		burstInner.Position = new UDim2(0.5, 0, 0.52, 0);
		burstInner.Size = new UDim2(0, 290, 0, 290);
		burstInner.BackgroundColor3 = Theme.GOLD;
		burstInner.BackgroundTransparency = 0.16;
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
			ray.BackgroundTransparency = 0.62;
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

		// 3 Bottom Action Buttons: Play Again (Green), Lobby (Purple), Next Tournament (Gold)
		const winBtnRow = new Instance("Frame");
		winBtnRow.AnchorPoint = new Vector2(0.5, 1);
		winBtnRow.Position = new UDim2(0.5, 0, 1, -18);
		winBtnRow.Size = new UDim2(1, -36, 0, 56);
		winBtnRow.BackgroundTransparency = 1;
		winBtnRow.ZIndex = 41;
		winBtnRow.Parent = winnerScreen;

		const makeWinnerBtn = (
			name: string,
			text: string,
			xUDim: UDim2,
			wPx: number,
			topC: Color3,
			botC: Color3,
			txtCol: Color3,
			strokeCol: Color3 | undefined,
		): TextButton => {
			const b = new Instance("TextButton");
			b.Name = name;
			b.Position = xUDim;
			b.Size = new UDim2(0, wPx, 1, 0);
			b.BackgroundColor3 = topC;
			b.Text = "";
			b.ZIndex = 41;
			b.Parent = winBtnRow;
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
			"Play Again",
			new UDim2(0, 8, 0, 0),
			198,
			Theme.GREEN_TOP,
			Theme.GREEN_BOT,
			Color3.fromRGB(255, 255, 255),
			Theme.DARK_OUTLINE,
		);
		const btnWinLobby = makeWinnerBtn(
			"WinnerLobbyBtn",
			"Lobby",
			new UDim2(0, 220, 0, 0),
			160,
			Theme.PURPLE_TOP,
			Theme.PURPLE_BOT,
			Color3.fromRGB(255, 255, 255),
			Theme.TROUGH,
		);
		const btnNextTourn = makeWinnerBtn(
			"NextTournamentBtn",
			"Next Tournament",
			new UDim2(0, 394, 0, 0),
			242,
			Theme.YELLOW_TOP,
			Theme.YELLOW_BOT,
			Theme.DARK_OUTLINE,
			undefined,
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
		btnNextTourn.Activated.Connect(() => {
			winnerScreen.Visible = false;
			resultsFrame.Visible = false;
			SetTournamentOptIn.FireServer(true);
			if (callbacks.OnUIClick !== undefined) callbacks.OnUIClick();
		});

		// =========================================================================
		// 12. NOTIFICATION TOAST FEED (Top-Right below Timer clearance)
		// =========================================================================
		const toastFeed = new Instance("Frame");
		toastFeed.Name = "ToastFeed";
		toastFeed.AnchorPoint = new Vector2(1, 0);
		toastFeed.Position = new UDim2(1, -14, 0, 88);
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
		let currentCarriedName = "";
		let currentNearbyName: string | undefined;
		let currentSoupHand: "Left" | "Right" = "Right";
		let lastPhaseSeen: string | undefined = "";

		const refreshControlHighlights = (): void => {
			if (currentNearbyName !== undefined && currentNearbyName !== "") {
				btnPickup.stroke.Color = Theme.GREEN;
				btnPickup.label.Text = "Pick Up";
			} else {
				btnPickup.stroke.Color = Theme.BORDER;
				btnPickup.label.Text = "Pick Up";
			}
			if (currentCarriedName !== "") {
				btnDrop.stroke.Color = Theme.GOLD;
				btnThrow.stroke.Color = Theme.GOLD;
			} else {
				btnDrop.stroke.Color = Theme.BORDER;
				btnThrow.stroke.Color = Theme.TEXT_SECONDARY;
			}
		};

		const setHandState = (soupHand: string | undefined, carriedName?: string): void => {
			currentSoupHand = soupHand === "Left" ? "Left" : "Right";
			currentCarriedName = carriedName ?? "";
			const isLeft = currentSoupHand === "Left";

			const styleHand = (h: HandButtonHandle, selected: boolean): void => {
				h.grad.Color = selected
					? new ColorSequence(Theme.YELLOW_TOP, Theme.YELLOW_BOT)
					: new ColorSequence(Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT);
				h.stroke.Color = selected ? Theme.GOLD : Theme.BORDER;
				h.label.TextColor3 = selected ? Theme.DARK_OUTLINE : Color3.fromRGB(255, 255, 255);
				h.label.Position = selected ? new UDim2(0, -10, 0, 0) : new UDim2(0, 5, 0, 0);
				if (h.labelStroke !== undefined) {
					h.labelStroke.Thickness = selected ? 0 : 2.5;
				}
				h.check.Visible = selected;
			};

			styleHand(leftHandBtn, isLeft);
			styleHand(rightHandBtn, !isLeft);

			const freeSideStr = isLeft ? "RIGHT" : "LEFT";
			if (currentCarriedName !== "") {
				freeRichLbl.Text = string.format(
					'Free Hand: <font color="#52F05E">%s (%s)</font>',
					freeSideStr,
					currentCarriedName,
				);
			} else {
				freeRichLbl.Text = string.format('Free Hand: <font color="#52F05E">%s</font>', freeSideStr);
			}
			refreshControlHighlights();
		};

		const setNearbyPickup = (itemName: string | undefined): void => {
			currentNearbyName = itemName;
			refreshControlHighlights();
		};

		let currentInputMode: Enum.PreferredInput = Enum.PreferredInput.KeyboardAndMouse;
		applyTouchLayout = (): void => {
			if (currentInputMode === Enum.PreferredInput.Touch) {
				btnPickup.keyLbl.Text = "TAP";
				btnDrop.keyLbl.Text = "TAP";
				btnThrow.keyLbl.Text = "TAP";
				btnPunch.keyLbl.Text = "TAP";
				btnSteady.keyLbl.Text = "HLD";
				btnPickup.keyLbl.TextSize = 13;
				btnDrop.keyLbl.TextSize = 13;
				btnThrow.keyLbl.TextSize = 13;
				btnPunch.keyLbl.TextSize = 10;
				btnSteady.keyLbl.TextSize = 10;
				actionDock.Position = new UDim2(1, -14, 0.34, 0);
				soupPanel.Position = new UDim2(0.4, 0, 1, -14);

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
			} else if (currentInputMode === Enum.PreferredInput.Gamepad) {
				btnPickup.keyLbl.Text = "B";
				btnDrop.keyLbl.Text = "LB";
				btnThrow.keyLbl.Text = "Y";
				btnPunch.keyLbl.Text = "X";
				btnSteady.keyLbl.Text = "LT";
				btnPickup.keyLbl.TextSize = 22;
				btnDrop.keyLbl.TextSize = 18;
				btnThrow.keyLbl.TextSize = 22;
				btnPunch.keyLbl.TextSize = 12;
				btnSteady.keyLbl.TextSize = 12;
				actionDock.Position = new UDim2(1, -16, 0.38, 0);
				soupPanel.Position = new UDim2(0.43, 0, 1, -16);
				handsOuter.Position = new UDim2(1, -16, 1, -14);
			} else {
				btnPickup.keyLbl.Text = "Q";
				btnDrop.keyLbl.Text = "G";
				btnThrow.keyLbl.Text = "E";
				btnPunch.keyLbl.Text = "F";
				btnSteady.keyLbl.Text = "SHF";
				btnPickup.keyLbl.TextSize = 22;
				btnDrop.keyLbl.TextSize = 22;
				btnThrow.keyLbl.TextSize = 22;
				btnPunch.keyLbl.TextSize = 12;
				btnSteady.keyLbl.TextSize = 12;
				actionDock.Position = new UDim2(1, -16, 0.38, 0);
				soupPanel.Position = new UDim2(0.43, 0, 1, -16);
				handsOuter.Position = new UDim2(1, -16, 1, -14);
			}
		};

		playerGui.ChildAdded.Connect((child) => {
			if (child.Name === "TouchGui") {
				task.delay(0.2, () => {
					if (applyTouchLayout !== undefined) applyTouchLayout();
				});
			}
		});
		gui.GetPropertyChangedSignal("AbsoluteSize").Connect(() => {
			const layout = applyTouchLayout;
			if (layout !== undefined) {
				layout();
				if (currentInputMode === Enum.PreferredInput.Touch) {
					task.delay(0.15, layout);
				}
			}
		});

		const setInputHints = (mode?: Enum.PreferredInput): void => {
			currentInputMode = mode ?? Enum.PreferredInput.KeyboardAndMouse;
			if (applyTouchLayout !== undefined) applyTouchLayout();
			if (currentInputMode === Enum.PreferredInput.Touch) {
				task.delay(0.25, () => {
					if (applyTouchLayout !== undefined) applyTouchLayout();
				});
			}
		};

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
			}
		};

		const startCooldown = (kind: string, duration: number): void => {
			const target = kind === "Punch" ? btnPunch : btnThrow;
			target.cd.Size = new UDim2(1, 0, 1, 0);
			tweenService
				.Create(target.cd, new TweenInfo(duration, Enum.EasingStyle.Linear), { Size: new UDim2(1, 0, 0, 0) })
				.Play();
		};

		const setSteadyVisual = (active: boolean): void => {
			steadyBadge.Visible = active && !balanceStateBadge.Visible;
			btnSteady.stroke.Color = active ? Theme.CYAN : Theme.BORDER;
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
					const badgeParent = tasksBadgeLbl.Parent;
					if (badgeParent !== undefined && badgeParent.IsA("GuiObject")) {
						badgeParent.Visible = left > 0;
					}
				}
			}
		};

		const updateLeaderboard = (entries?: ReadonlyArray<LeaderboardEntry>): void => {
			// Displays up to 3 REAL players live (never generates fake rows!)
			for (let i = 1; i <= 3; i++) {
				const slot = lbRows[i - 1];
				const e = entries !== undefined ? entries[i - 1] : undefined;
				if (e !== undefined) {
					slot.row.Visible = true;
					slot.nameLbl.Text = e.Name;
					slot.pctLbl.Text = e.Eliminated ? "OUT" : string.format("%d%%", e.Soup);
					if (e.IsLocal) {
						// Leaderboard rows are read-only standings, so the local
						// player is marked with a matte charcoal face and a red
						// identity outline rather than a bright red fill. The
						// filled gradient had the same visual weight as the old
						// glossy buttons and made the row look clickable.
						slot.grad.Color = new ColorSequence(Theme.CARD, Theme.PANEL);
						slot.stroke.Color = Theme.RED;
					} else {
						slot.grad.Color = new ColorSequence(Theme.DARK_SLATE_TOP, Theme.DARK_SLATE_BOT);
						slot.stroke.Color = i === 1 ? Theme.GOLD : Theme.TEXT_SECONDARY;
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

		const refreshParticipationBar = (pulse?: boolean): void => {
			const isQueued = player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
			const inTourn = player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) === true;
			const inKit = player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
			const partStatAttr = player.GetAttribute(PARTICIPATION_STATUS_ATTRIBUTE);
			const partStat = typeIs(partStatAttr, "string") ? partStatAttr : isQueued ? "QUEUED" : "NOT_QUEUED";
			const phase = lastStateData.Phase ?? "INTERMISSION";
			const timer = lastStateData.Timer ?? 0;
			const qCount = lastStateData.QueuedCount ?? 0;
			const minPlr = lastStateData.MinPlayers ?? 1;

			// Visibility: show cleanly at Top-Center whenever in Lobby/Non-Obby (ZERO overlap with active gameplay HUD!). The retired start screen no longer gates this bar; only entering the active course swaps it for the round header cluster.
			const inMyActiveObby = inKit && (phase === "COUNTDOWN" || phase === "ROUND_ACTIVE");
			const showBar = !inMyActiveObby;
			optInBar.Visible = showBar;
			topCluster.Visible = inMyActiveObby;

			// Status Pill styling. This pill is a readout, not a control: it
			// stays a matte dark surface in every state and signals state
			// through text and border colour. Filling it with the old bright
			// yellow/green gradients made the status look like a second
			// button beside the real JOIN / SET AFK action, so players could
			// not tell which one accepted a click.
			if (
				inTourn &&
				(phase !== "INTERMISSION" ||
					partStat === "IN_TOURNAMENT" ||
					partStat === "ELIMINATED" ||
					partStat === "QUALIFIED")
			) {
				if (isQueued) {
					optInStatusLbl.Text =
						partStat === "ELIMINATED"
							? "ELIMINATED"
							: partStat === "QUALIFIED"
								? "QUALIFIED ✓"
								: "IN TOURNAMENT";
					optInStatusGrad.Color = new ColorSequence(Theme.CARD, Theme.PANEL);
					optInStatusStroke.Color = Theme.GOLD;
					optInStatusLbl.TextColor3 = Theme.GOLD;
				} else {
					optInStatusLbl.Text = "NEXT: AFK";
					optInStatusGrad.Color = new ColorSequence(Theme.PANEL, Theme.TROUGH);
					optInStatusStroke.Color = Theme.BORDER;
					optInStatusLbl.TextColor3 = Theme.TEXT_SECONDARY;
				}
			} else if (isQueued) {
				optInStatusLbl.Text = "QUEUED ✓";
				optInStatusGrad.Color = new ColorSequence(Theme.CARD, Theme.PANEL);
				optInStatusStroke.Color = Theme.GREEN;
				optInStatusLbl.TextColor3 = Theme.GREEN;
			} else {
				optInStatusLbl.Text = "AFK • LOBBY";
				optInStatusGrad.Color = new ColorSequence(Theme.CARD, Theme.PANEL);
				optInStatusStroke.Color = Theme.BORDER;
				optInStatusLbl.TextColor3 = Color3.fromRGB(255, 255, 255);
			}

			// Center countdown / status info
			if (phase === "ROUND_ACTIVE" || phase === "COUNTDOWN") {
				optInPhaseLbl.Text = string.format(
					"Round %d / %d Live (%d:%02d)",
					lastStateData.Round ?? 1,
					lastStateData.TotalRounds ?? 3,
					math.floor(timer / 60),
					timer % 60,
				);
				optInQueueLbl.Text = isQueued
					? string.format("Queued: %d  •  Next Tournament!", qCount)
					: string.format("Queued: %d  •  Enjoy the Lobby!", qCount);
			} else if (phase === "MAP_VOTING") {
				optInPhaseLbl.Text = string.format("Map Voting (%ds)", timer);
				optInQueueLbl.Text = string.format(
					"Queued: %d  •  %s",
					qCount,
					isQueued ? "You're in!" : "AFK in Lobby",
				);
			} else if (phase === "RESULTS") {
				optInPhaseLbl.Text = string.format("Round %d Results (%ds)", lastStateData.Round ?? 1, timer);
				optInQueueLbl.Text = string.format("Queued: %d  •  Next: %s", qCount, isQueued ? "PLAYING" : "AFK");
			} else {
				if (timer > 0) {
					optInPhaseLbl.Text = string.format("Next Tournament: %d:%02d", math.floor(timer / 60), timer % 60);
					optInQueueLbl.Text = string.format(
						"Queued: %d  •  %s",
						qCount,
						isQueued ? "Get ready!" : "Click JOIN to enter!",
					);
				} else {
					optInPhaseLbl.Text = "Tournament Ready!";
					optInQueueLbl.Text = string.format(
						"Queued: %d / %d  •  %s",
						qCount,
						minPlr,
						isQueued ? "Waiting..." : "Click JOIN to play!",
					);
				}
			}

			// Action button state
			if (isQueued) {
				optInBtnLbl.Text = "SET AFK";
				optInBtnGrad.Color = new ColorSequence(Theme.ORANGE, Theme.ORANGE);
			} else {
				optInBtnLbl.Text = "JOIN TOURNAMENT";
				optInBtnGrad.Color = new ColorSequence(Theme.GREEN_TOP, Theme.GREEN_BOT);
			}

			if (pulse || (lastQueuedVisual !== undefined && lastQueuedVisual !== isQueued)) {
				optInScale.Scale = 1.07;
				tweenService
					.Create(optInScale, new TweenInfo(0.24, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
						Scale: 1.0,
					})
					.Play();
			}
			lastQueuedVisual = isQueued;
		};

		const refreshParticipation = (pulse?: boolean): void => {
			refreshParticipationBar(pulse);
		};

		const updateState = (data: GameStateData): void => {
			lastStateData = data;
			const timerValue = data.Timer ?? 0;
			const mins = math.floor(timerValue / 60);
			const secs = timerValue % 60;
			timerText.Text = string.format("%d:%02d", mins, secs);

			const roundNum = data.Round ?? 1;
			const totalRounds = data.TotalRounds ?? 3;
			roundBadge.Text = string.format("ROUND %d / %d", roundNum, totalRounds);
			statusLabel.Text = data.StatusText ?? "Carry your soup to the FINISH!";

			// Update 4 connected round progress dots
			for (let i = 1; i <= 4; i++) {
				const completedOrCurrent = i <= roundNum;
				progressDots[i - 1].BackgroundColor3 = completedOrCurrent ? Theme.GOLD : Theme.TEXT_DISABLED;
			}

			const inKitchen = player.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true;
			const inTourn = player.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) === true;
			const isQueued = player.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true;
			const inGameplay = inKitchen && (data.Phase === "COUNTDOWN" || data.Phase === "ROUND_ACTIVE");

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
				voteTimerPill.Text = `${tostring(data.Timer ?? 0)}s`;
				if (!voteFrame.Visible) {
					selectedVoteId = undefined;
					for (const [, info] of voteCards) {
						if (info.available) {
							info.stroke.Color = Theme.GOLD;
							info.stroke.Thickness = 3;
						}
					}
				}
			} else if (data.Phase === "COUNTDOWN") {
				phaseLabel.Text = string.upper(data.MapTitle ?? "THE GIANT KITCHEN");
				aliveLabel.Text = string.format(
					"Alive: %d   |   Win: %d",
					data.TotalCount ?? 1,
					data.QualifiedCount ?? 0,
				);
			} else if (data.Phase === "ROUND_ACTIVE") {
				phaseLabel.Text = string.upper(data.MapTitle ?? "THE GIANT KITCHEN");
				aliveLabel.Text = string.format(
					"Alive: %d   |   Win: %d",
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

			voteFrame.Visible = data.Phase === "MAP_VOTING" && (inTourn || isQueued);
			leaderboardFrame.Visible = inGameplay;
			soupPanel.Visible = inGameplay;
			actionDock.Visible = inKitchen && data.Phase === "ROUND_ACTIVE";
			handsOuter.Visible = inGameplay;

			if (inGameplay && data.Phase === "COUNTDOWN" && (data.Timer ?? 0) > 0) {
				countdownLabel.Visible = true;
				const txt = tostring(data.Timer);
				countdownLabel.Text = txt;
				countdownLabel.TextColor3 = Theme.GOLD;
				if (txt !== lastCountdownText) {
					lastCountdownText = txt;
					countdownScale.Scale = 1.48;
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
					countdownScale.Scale = 1.42;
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

			refreshParticipationBar(false);
		};

		const showMilestoneBanner = (text: string, color?: Color3): void => {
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
				if (milestoneBanner.Text === text) {
					const tw = tweenService.Create(milestoneBanner, new TweenInfo(0.35), { TextTransparency: 1 });
					tw.Play();
					tw.Completed.Wait();
					if (milestoneBanner.Text === text) {
						milestoneBanner.Visible = false;
						milestoneBanner.TextTransparency = 0;
					}
				}
			});
		};

		const updateVotes = (counts: VoteCounts): void => {
			for (const [id, info] of voteCards) {
				if (info.available) {
					const n = counts[id] ?? 0;
					info.count.Text = n === 1 ? "1 VOTE" : `${n} VOTES`;
				}
			}
		};

		const updateSoup = (pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean): void => {
			const pctValue = pct ?? 0;
			const ratio = math.clamp(pctValue / 100, 0, 1);
			tweenService
				.Create(barFill, new TweenInfo(0.14, Enum.EasingStyle.Quad), { Size: new UDim2(ratio, 0, 1, 0) })
				.Play();
			if (qualified) {
				soupPctLabel.Text = "WIN!";
				barGrad.Color = new ColorSequence(Theme.GREEN, Theme.GREEN);
			} else if (eliminated || pctValue <= 0) {
				soupPctLabel.Text = "0%";
				barGrad.Color = new ColorSequence(Theme.RED, Theme.ORANGE);
			} else {
				soupPctLabel.Text = string.format("%d%%", math.floor(pctValue + 0.5));
				if (pctValue > 55) {
					barGrad.Color = new ColorSequence(Theme.GREEN, Theme.GOLD);
				} else if (pctValue > 25) {
					barGrad.Color = new ColorSequence(Theme.GOLD, Theme.GOLD);
				} else {
					barGrad.Color = new ColorSequence(Theme.RED, Theme.ORANGE);
				}
			}
			if (spillDelta !== undefined && spillDelta >= 1.5) {
				meterInner.BackgroundColor3 = Theme.RED;
				tweenService.Create(meterInner, new TweenInfo(0.28), { BackgroundColor3: Theme.TROUGH }).Play();
				// Crisp floating -X% spill feedback popup!
				spillDeltaLbl.Text = string.format("-%d%%", math.max(1, math.floor(spillDelta + 0.5)));
				spillDeltaLbl.Position = new UDim2(1, -116, 0, -14);
				spillDeltaLbl.TextTransparency = 0;
				spillDeltaLbl.Visible = true;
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
				f.BackgroundColor3 = row.Qualified ? Theme.CARD : Theme.CARD;
				f.ZIndex = 28;
				f.Parent = listScroll;
				Theme.AddCorner(f, 12);
				Theme.AddStroke(f, 2.5, row.Qualified ? Theme.GREEN : Theme.RED);

				Theme.MakeText(
					f,
					string.format("#%d  %s", rank, row.Name),
					new UDim2(0.4, 0, 1, 0),
					new UDim2(0, 14, 0, 0),
					Enum.Font.FredokaOne,
					18,
					Color3.fromRGB(255, 255, 255),
					Enum.TextXAlignment.Left,
					2,
					Theme.DARK_OUTLINE,
					29,
				);
				Theme.MakeText(
					f,
					string.format("%s (%d%%)", row.Status, row.Soup),
					new UDim2(0.28, 0, 1, 0),
					new UDim2(0.41, 0, 0, 0),
					Enum.Font.GothamBold,
					13,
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

		const pushToast = (text: string, kind?: string): void => {
			let bgCol = Theme.BLUE;
			if (kind === "Eliminated") bgCol = Theme.RED;
			else if (kind === "Qualified") bgCol = Theme.GREEN;
			else if (kind === "Checkpoint") bgCol = Theme.GOLD;
			else if (kind === "Warning") bgCol = Theme.ORANGE;
			const toast = new Instance("Frame");
			toast.Size = new UDim2(0, 256, 0, 38);
			toast.BackgroundColor3 = bgCol;
			toast.ZIndex = 21;
			toast.Parent = toastFeed;
			Theme.AddCorner(toast, 12);
			Theme.AddStroke(toast, 3, Theme.DARK_OUTLINE);
			const lbl = Theme.MakeText(
				toast,
				text,
				new UDim2(1, -14, 1, 0),
				new UDim2(0, 7, 0, 0),
				Enum.Font.FredokaOne,
				14,
				Color3.fromRGB(255, 255, 255),
				Enum.TextXAlignment.Center,
				1.5,
				Theme.DARK_OUTLINE,
				22,
			);
			lbl.TextWrapped = true;
			task.delay(3.5, () => {
				if (toast.Parent !== undefined) {
					tweenService.Create(toast, new TweenInfo(0.3), { BackgroundTransparency: 1 }).Play();
					task.wait(0.32);
					if (toast.Parent !== undefined) toast.Destroy();
				}
			});
		};

		// roblox-ts distinguishes method-typed interface members from function
		// values. Method shorthands keep each API member a genuine method while
		// forwarding the exact arguments to the closure built above.
		const api: UIControllerApi = {
			SetHandState(soupHand: string | undefined, carriedName?: string): void {
				setHandState(soupHand, carriedName);
			},
			SetNearbyPickup(itemName: string | undefined): void {
				setNearbyPickup(itemName);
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
				updateVotes(counts);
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
		refreshParticipationBar(false);
		return api;
	},
};
