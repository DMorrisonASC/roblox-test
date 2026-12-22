import { ROUND_PHASE_ATTRIBUTE } from "shared/constants";
import { getReplicatedRoundPhaseSnapshot } from "shared/roundPhase";

// Placeholder. These values are a first-pass compact HUD treatment, not tuned
// design tokens. The size bounds keep the label legible on a narrow phone and
// stop it from becoming an oversized banner on a wide desktop; the aspect ratio
// lets width and height stay proportional instead of drifting independently.
const MIN_DISPLAY_SIZE = new Vector2(180, 30);
const MAX_DISPLAY_SIZE = new Vector2(300, 50);
const DISPLAY_ASPECT_RATIO = 6;
const DISPLAY_WIDTH_SCALE = 0.34;
const DISPLAY_HEIGHT_SCALE = 0.08;
const DISPLAY_PADDING_X = 12;
const DISPLAY_PADDING_Y = 4;
const LABEL_MIN_TEXT_SIZE = 12;
const LABEL_MAX_TEXT_SIZE = 20;
const DISPLAY_ORDER = 10;

export function startRoundPhaseDisplay(): void {
	const players = game.GetService("Players");
	const guiService = game.GetService("GuiService");
	const replicatedStorage = game.GetService("ReplicatedStorage");

	const screenGui = new Instance("ScreenGui");
	screenGui.Name = "RoundPhaseDisplay";
	screenGui.ResetOnSpawn = false;
	// A full-screen coordinate system is required here: the display must be
	// centred on the full screen, then clamped against TopbarInset's horizontal
	// safe range. Using the top-bar safe inset mode would make the inset itself
	// the positioning parent, which compresses the available width and pulls the
	// display away from true screen centre on wide and narrow screens alike.
	screenGui.IgnoreGuiInset = true;
	screenGui.ScreenInsets = Enum.ScreenInsets.None;
	screenGui.DisplayOrder = DISPLAY_ORDER;
	screenGui.Parent = players.LocalPlayer.WaitForChild("PlayerGui");

	const root = new Instance("Frame");
	root.Name = "RoundPhaseContainer";
	root.AnchorPoint = new Vector2(0.5, 0.5);
	root.Position = UDim2.fromScale(0.5, 0.5);
	root.Size = UDim2.fromScale(DISPLAY_WIDTH_SCALE, DISPLAY_HEIGHT_SCALE);
	root.BackgroundColor3 = Color3.fromRGB(20, 24, 32);
	root.BackgroundTransparency = 0.15;
	root.BorderSizePixel = 0;
	root.Parent = screenGui;

	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(1, 0);
	corner.Parent = root;

	const sizeConstraint = new Instance("UISizeConstraint");
	sizeConstraint.MinSize = MIN_DISPLAY_SIZE;
	sizeConstraint.MaxSize = MAX_DISPLAY_SIZE;
	sizeConstraint.Parent = root;

	const aspectRatio = new Instance("UIAspectRatioConstraint");
	aspectRatio.AspectRatio = DISPLAY_ASPECT_RATIO;
	aspectRatio.DominantAxis = Enum.DominantAxis.Width;
	aspectRatio.AspectType = Enum.AspectType.FitWithinMaxSize;
	aspectRatio.Parent = root;

	const padding = new Instance("UIPadding");
	padding.PaddingTop = new UDim(0, DISPLAY_PADDING_Y);
	padding.PaddingBottom = new UDim(0, DISPLAY_PADDING_Y);
	padding.PaddingLeft = new UDim(0, DISPLAY_PADDING_X);
	padding.PaddingRight = new UDim(0, DISPLAY_PADDING_X);
	padding.Parent = root;

	const label = new Instance("TextLabel");
	label.Name = "PhaseLabel";
	label.Size = UDim2.fromScale(1, 1);
	label.BackgroundTransparency = 1;
	label.BorderSizePixel = 0;
	label.Font = Enum.Font.GothamBold;
	label.Text = "";
	label.TextColor3 = Color3.fromRGB(255, 255, 255);
	label.TextStrokeColor3 = Color3.fromRGB(0, 0, 0);
	label.TextStrokeTransparency = 0.5;
	label.TextXAlignment = Enum.TextXAlignment.Center;
	label.TextYAlignment = Enum.TextYAlignment.Center;
	label.TextScaled = true;
	label.Parent = root;

	const textSizeConstraint = new Instance("UITextSizeConstraint");
	textSizeConstraint.MinTextSize = LABEL_MIN_TEXT_SIZE;
	textSizeConstraint.MaxTextSize = LABEL_MAX_TEXT_SIZE;
	textSizeConstraint.Parent = label;

	const placeDisplay = (): void => {
		const screenSize = screenGui.AbsoluteSize;
		if (screenSize.X <= 0 || screenSize.Y <= 0) {
			return;
		}

		const topbarInset = guiService.TopbarInset;
		const screenCenterX = screenSize.X / 2;
		// Clamp the screen-centred X into the inset's unoccupied horizontal range.
		// Anchoring directly to TopbarInset.Min.X would left-align the display to
		// the free area instead of keeping it centred; clamping is a no-op while
		// centre is inside the range and only moves the display when a top-bar
		// control or leaderboard intrudes on centre. Re-running this on inset and
		// screen-size changes prevents the display from staying put and being
		// overlapped when the chat button or leaderboard appears or the viewport
		// resizes.
		const clampedCenterX = math.clamp(screenCenterX, topbarInset.Min.X, topbarInset.Max.X);

		// The inset is the vertically usable strip inside Roblox's top bar. Its
		// vertical centre keeps equal clearance above and below the label; on a
		// tall phone it still follows the top bar rather than floating down the
		// screen, and on a wide desktop it stays aligned with the top-bar controls.
		const insetCenterY = topbarInset.Min.Y + topbarInset.Height / 2;

		root.Position = UDim2.fromScale(clampedCenterX / screenSize.X, insetCenterY / screenSize.Y);
	};

	const refreshPhaseLabel = (): void => {
		const snapshot = getReplicatedRoundPhaseSnapshot();
		// The attribute replica is written before clients join and updates on each
		// transition. An empty initial state is only possible during the brief
		// replication window; the subscription below fills it as soon as the
		// attribute arrives without inventing a client-side phase guess.
		label.Text = snapshot === undefined ? "" : snapshot.phase;
	};

	const topbarChanged = guiService.GetPropertyChangedSignal("TopbarInset").Connect(placeDisplay);
	const screenSizeChanged = screenGui.GetPropertyChangedSignal("AbsoluteSize").Connect(placeDisplay);
	const phaseChanged = replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_ATTRIBUTE).Connect(refreshPhaseLabel);

	refreshPhaseLabel();
	placeDisplay();

	screenGui.Destroying.Connect(() => {
		topbarChanged.Disconnect();
		screenSizeChanged.Disconnect();
		phaseChanged.Disconnect();
	});
}
