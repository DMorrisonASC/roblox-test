import {
	ADMIN_POWER_ACTIONS,
	AdminPowerAction,
	ADMIN_CHECK_ACCESS_REMOTE_NAME,
	ADMIN_REMOTES_FOLDER_NAME,
	ADMIN_SET_FLY_DIRECTION_REMOTE_NAME,
	ADMIN_SET_FLY_REMOTE_NAME,
	ADMIN_SET_FLY_SPEED_REMOTE_NAME,
	ADMIN_SET_WALK_SPEED_REMOTE_NAME,
	DEFAULT_FLY_SPEED,
	DEFAULT_WALK_SPEED,
} from "shared/admin";
import {
	ADMIN_POWER_ACTION_REMOTE_NAME,
	TOURNAMENT_PHASES,
	TOURNAMENT_PHASE_ATTRIBUTE,
	TOURNAMENT_PAUSED_ATTRIBUTE,
	TournamentPhase,
} from "shared/constants";
import { POWER_IDS, POWER_METADATA } from "shared/dontSpillIt/powers";
import { applyChunkyChrome, ChunkyChrome, shadowOf } from "shared/ui/chunky-chrome";
import { buildChunkyPanel } from "shared/ui/chunky-panel";
import { attachPressFeedback } from "shared/ui/press";
import { FONT, PANEL_TYPE, RAIL_FONT, SPACING } from "shared/ui/scale";
import { createLabel } from "shared/ui/text";
import { chunkyDarkTheme } from "shared/ui/theme";

// Placeholder. Compact developer overlay tokens. The old panel took a wide
// horizontal band across the screen and painted its own dark-grey visual
// language; these values keep the collapsed state a small chip at the right
// edge and run every control through the shared Chunky UI kit so the admin
// drawer reads as part of the same arcade shell as the store, HUD and locker.
const THEME = chunkyDarkTheme();
const PANEL_COLLAPSED_WIDTH = 94;
const PANEL_EXPANDED_WIDTH = 246;
const PANEL_MAX_HEIGHT = 260;
const PANEL_EDGE_MARGIN = 16;
const PANEL_PADDING = 5;
const CONTROL_HEIGHT = 34;
const CONTROL_GAP = 6;
const CONTROL_PADDING = 4;
const LABEL_WIDTH = 42;
const APPLY_BUTTON_WIDTH = 50;
const PANEL_CORNER_RADIUS = 14;
const TEXT_MIN_SIZE = 10;
const TEXT_MAX_SIZE = 16;
const REMOTE_WAIT_TIMEOUT_SECONDS = 10;
const PANEL_DISPLAY_ORDER = 20;
const PANEL_Z_INDEX = 20;
const CONTROL_Z_INDEX = PANEL_Z_INDEX + 2;
const LABEL_Z_INDEX = CONTROL_Z_INDEX + 3;
const FLY_DIRECTION_CHANGE_EPSILON = 0.001;
// Dragging a panel is a window gesture, not the deprecated GuiObject.Draggable
// property or an item drag-and-drop interaction. A small movement threshold
// keeps a normal click on the ADMIN toggle from being interpreted as a drag,
// and the short post-drag window suppresses the Activated event that can still
// follow mouse-up after a drag has moved the panel away from under the pointer.
const PANEL_DRAG_THRESHOLD_PX = 4;
const PANEL_DRAG_CLICK_SUPPRESSION_SECONDS = 0.12;

function waitForRemoteEvent(parent: Instance, name: string): RemoteEvent | undefined {
	const instance = parent.WaitForChild(name, REMOTE_WAIT_TIMEOUT_SECONDS);
	if (instance === undefined || !instance.IsA("RemoteEvent")) {
		return undefined;
	}
	return instance;
}

function waitForRemoteFunction(parent: Instance, name: string): RemoteFunction | undefined {
	const instance = parent.WaitForChild(name, REMOTE_WAIT_TIMEOUT_SECONDS);
	if (instance === undefined || !instance.IsA("RemoteFunction")) {
		return undefined;
	}
	return instance;
}

function addTextSizeConstraint(parent: TextBox | TextLabel): void {
	const constraint = new Instance("UITextSizeConstraint");
	constraint.MinTextSize = TEXT_MIN_SIZE;
	constraint.MaxTextSize = TEXT_MAX_SIZE;
	constraint.Parent = parent;
}

interface AdminButton {
	readonly button: TextButton;
	readonly chrome: ChunkyChrome;
	readonly setFace: (face: Color3) => void;
	readonly setText: (text: string) => void;
}

// Admin controls use the same chunky chrome as store tabs and inventory
// buttons: flat saturated pressable faces, thick black outline, same-hue hard
// shadow and Gotham label. The helper keeps state recolouring consistent when
// Fly toggles or the drawer expands instead of letting each call site invent
// its own button styling.
function createButton(name: string, text: string, faceColor: Color3, onClick: () => void): AdminButton {
	const button = new Instance("TextButton");
	button.Name = name;
	button.AutoButtonColor = false;
	button.Text = "";
	button.ZIndex = CONTROL_Z_INDEX;

	const chrome = applyChunkyChrome(button, {
		color: faceColor,
		shadowColor: shadowOf(faceColor),
		zIndex: CONTROL_Z_INDEX,
		label: {
			text,
			textSize: PANEL_TYPE.body2.size,
			color: THEME.colors.textPrimary,
			font: RAIL_FONT,
			zIndex: LABEL_Z_INDEX,
			outline: true,
		},
	});
	attachPressFeedback(button);
	button.Activated.Connect(onClick);

	return {
		button,
		chrome,
		setFace: (face: Color3) => {
			chrome.face.BackgroundColor3 = face;
			chrome.shadow.Color = shadowOf(face);
		},
		setText: (nextText: string) => {
			if (chrome.label !== undefined) {
				chrome.label.Text = nextText;
			}
		},
	};
}

function createTextBox(defaultValue: number): TextBox {
	const textBox = new Instance("TextBox");
	// Global Z ordering draws a default TextBox behind the panel surface
	// even when flex gives it width. Keep input ink level with its caption.
	textBox.ZIndex = LABEL_Z_INDEX;
	textBox.BackgroundColor3 = THEME.paint.trough.color;
	textBox.BackgroundTransparency = 0;
	textBox.BorderSizePixel = 0;
	textBox.Text = tostring(defaultValue);
	textBox.TextColor3 = THEME.colors.textPrimary;
	textBox.Font = FONT;
	textBox.TextXAlignment = Enum.TextXAlignment.Center;
	textBox.TextYAlignment = Enum.TextYAlignment.Center;
	textBox.TextScaled = true;
	textBox.ClearTextOnFocus = false;
	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, SPACING.sm);
	corner.Parent = textBox;
	const stroke = new Instance("UIStroke");
	stroke.Color = THEME.colors.border;
	stroke.Thickness = 2;
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	stroke.Parent = textBox;
	const inputPadding = new Instance("UIPadding");
	inputPadding.PaddingLeft = new UDim(0, SPACING.xs);
	inputPadding.PaddingRight = new UDim(0, SPACING.xs);
	inputPadding.Parent = textBox;
	addTextSizeConstraint(textBox);
	return textBox;
}

function createHorizontalRow(layoutOrder: number): Frame {
	const row = new Instance("Frame");
	row.Name = "ControlRow";
	row.LayoutOrder = layoutOrder;
	row.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	row.BackgroundTransparency = 1;
	row.BorderSizePixel = 0;

	const layout = new Instance("UIListLayout");
	layout.FillDirection = Enum.FillDirection.Horizontal;
	layout.SortOrder = Enum.SortOrder.LayoutOrder;
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	layout.VerticalAlignment = Enum.VerticalAlignment.Center;
	layout.Padding = new UDim(0, CONTROL_PADDING);
	layout.Parent = row;

	return row;
}

function createSpeedRow(
	layoutOrder: number,
	labelText: string,
	defaultValue: number,
	onApply: (value: number) => void,
): Frame {
	const row = createHorizontalRow(layoutOrder);

	const caption = createLabel({
		name: "SpeedLabel",
		text: labelText,
		size: new UDim2(0, LABEL_WIDTH, 1, 0),
		textSize: PANEL_TYPE.caption.size,
		color: THEME.colors.textSecondary,
		xAlignment: Enum.TextXAlignment.Center,
		layoutOrder: 1,
		zIndex: LABEL_Z_INDEX,
		font: RAIL_FONT,
		parent: row,
	});
	caption.TextTruncate = Enum.TextTruncate.AtEnd;

	const textBox = createTextBox(defaultValue);
	textBox.Name = "SpeedInput";
	textBox.LayoutOrder = 2;
	textBox.Size = UDim2.fromScale(0, 1);
	textBox.Parent = row;
	const inputFlex = new Instance("UIFlexItem");
	inputFlex.FlexMode = Enum.UIFlexMode.Fill;
	inputFlex.Parent = textBox;

	const applyButton = createButton("ApplySpeed", "SET", THEME.colors.accent, () => {
		const parsed = tonumber(textBox.Text);
		if (parsed !== undefined) {
			onApply(parsed);
		}
	});
	applyButton.button.LayoutOrder = 3;
	applyButton.button.Size = new UDim2(0, APPLY_BUTTON_WIDTH, 1, 0);
	applyButton.button.Parent = row;

	return row;
}

export function startAdminPanel(): void {
	const players = game.GetService("Players");
	const replicatedStorage = game.GetService("ReplicatedStorage");
	const localPlayer = players.LocalPlayer;

	const remotesFolder = replicatedStorage.WaitForChild(ADMIN_REMOTES_FOLDER_NAME, REMOTE_WAIT_TIMEOUT_SECONDS);
	if (remotesFolder === undefined || !remotesFolder.IsA("Folder")) {
		// If AdminService never started (server failure or missing remotes), the
		// normal client experience must continue; the panel simply stays absent
		// instead of yielding forever on a missing remote.
		warn("AdminPanel: Remotes folder not available; admin panel disabled");
		return;
	}

	const checkAccess = waitForRemoteFunction(remotesFolder, ADMIN_CHECK_ACCESS_REMOTE_NAME);
	const setFlyRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_FLY_REMOTE_NAME);
	const setFlySpeedRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_FLY_SPEED_REMOTE_NAME);
	const setFlyDirectionRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_FLY_DIRECTION_REMOTE_NAME);
	const setWalkSpeedRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_WALK_SPEED_REMOTE_NAME);
	const powerRemote = waitForRemoteEvent(remotesFolder, ADMIN_POWER_ACTION_REMOTE_NAME);

	if (
		checkAccess === undefined ||
		setFlyRemote === undefined ||
		setFlySpeedRemote === undefined ||
		setFlyDirectionRemote === undefined ||
		setWalkSpeedRemote === undefined ||
		powerRemote === undefined
	) {
		warn("AdminPanel: admin remotes are incomplete; admin panel disabled");
		return;
	}

	const accessResult: unknown = checkAccess.InvokeServer();
	if (accessResult !== true) {
		// The server's answer is only a display gate. A non-admin cannot be
		// trusted to hide its own UI, so every server action re-checks the gate;
		// this return only avoids giving honest clients a button they cannot use.
		return;
	}

	const runService = game.GetService("RunService");
	const userInputService = game.GetService("UserInputService");
	const workspace = game.GetService("Workspace");

	let flyInputConnection: RBXScriptConnection | undefined;
	let lastFlyDirection = new Vector3(0, 0, 0);

	const sendFlyDirection = (direction: Vector3): void => {
		if (
			math.abs(direction.X - lastFlyDirection.X) <= FLY_DIRECTION_CHANGE_EPSILON &&
			math.abs(direction.Y - lastFlyDirection.Y) <= FLY_DIRECTION_CHANGE_EPSILON &&
			math.abs(direction.Z - lastFlyDirection.Z) <= FLY_DIRECTION_CHANGE_EPSILON
		) {
			return;
		}
		lastFlyDirection = direction;
		setFlyDirectionRemote.FireServer(direction);
	};

	const computeFlyDirection = (): Vector3 => {
		// Typing a speed value in a TextBox should not make the admin fly away.
		if (userInputService.GetFocusedTextBox() !== undefined) {
			return new Vector3(0, 0, 0);
		}

		const camera = workspace.CurrentCamera;
		if (camera === undefined) {
			return new Vector3(0, 0, 0);
		}

		let forward = 0;
		if (userInputService.IsKeyDown(Enum.KeyCode.W)) {
			forward += 1;
		}
		if (userInputService.IsKeyDown(Enum.KeyCode.S)) {
			forward -= 1;
		}
		let right = 0;
		if (userInputService.IsKeyDown(Enum.KeyCode.D)) {
			right += 1;
		}
		if (userInputService.IsKeyDown(Enum.KeyCode.A)) {
			right -= 1;
		}
		let up = 0;
		if (userInputService.IsKeyDown(Enum.KeyCode.Space)) {
			up += 1;
		}
		if (
			userInputService.IsKeyDown(Enum.KeyCode.LeftControl) ||
			userInputService.IsKeyDown(Enum.KeyCode.RightControl)
		) {
			up -= 1;
		}

		if (forward === 0 && right === 0 && up === 0) {
			return new Vector3(0, 0, 0);
		}

		// Camera-relative flight: W/S follows the camera's look vector, A/D uses
		// its right vector, and Space/Ctrl move along world up. Unlike relying on
		// Humanoid.MoveDirection, this produces a real 3D direction on the server
		// and lets the admin climb or descend instead of hovering in place. The
		// result is normalised so diagonals cannot move faster than the configured
		// fly speed.
		const cameraCFrame = camera.CFrame;
		const look = cameraCFrame.LookVector;
		const cameraRight = cameraCFrame.RightVector;
		const rawDirection = new Vector3(
			look.X * forward + cameraRight.X * right,
			look.Y * forward + cameraRight.Y * right + up,
			look.Z * forward + cameraRight.Z * right,
		);
		return rawDirection.Magnitude > 0.001 ? rawDirection.Unit : new Vector3(0, 0, 0);
	};

	const updateFlyInput = (): void => {
		sendFlyDirection(computeFlyDirection());
	};

	const startFlyInput = (): void => {
		if (flyInputConnection !== undefined) {
			return;
		}
		flyInputConnection = runService.RenderStepped.Connect(updateFlyInput);
		updateFlyInput();
	};

	const stopFlyInput = (): void => {
		if (flyInputConnection !== undefined) {
			flyInputConnection.Disconnect();
			flyInputConnection = undefined;
		}
		sendFlyDirection(new Vector3(0, 0, 0));
	};

	const screenGui = new Instance("ScreenGui");
	screenGui.Name = "AdminPanelGui";
	screenGui.ResetOnSpawn = false;
	screenGui.DisplayOrder = PANEL_DISPLAY_ORDER;
	// Full-screen coordinates let the panel anchor to the true screen right edge
	// and vertical centre rather than to an inset rectangle. The TopbarInset is
	// a top-bar concern; a middle-right panel sits below it in normal viewports
	// and is clamped against the screen margins instead.
	screenGui.IgnoreGuiInset = true;
	screenGui.ScreenInsets = Enum.ScreenInsets.None;
	screenGui.Parent = localPlayer.WaitForChild("PlayerGui");

	const panel = buildChunkyPanel({
		name: "AdminPanel",
		parent: screenGui,
		size: UDim2.fromOffset(PANEL_COLLAPSED_WIDTH, 0),
		autoHeight: true,
		cornerRadius: PANEL_CORNER_RADIUS,
		zIndex: PANEL_Z_INDEX,
	});
	const root = panel.frame;
	const surface = panel.surface;
	// Top-left anchoring makes a dragged position a simple offset. The old
	// right-centre anchor was convenient for default placement only, but it
	// would make a dragged root jump when the viewport or expanded height
	// changes; placement now computes a clamped top-left for both the initial
	// right-edge rest position and any user-chosen drag position.
	root.AnchorPoint = new Vector2(0, 0);
	root.Position = UDim2.fromOffset(0, 0);

	const sizeConstraint = new Instance("UISizeConstraint");
	sizeConstraint.MinSize = new Vector2(PANEL_COLLAPSED_WIDTH, 0);
	sizeConstraint.MaxSize = new Vector2(PANEL_EXPANDED_WIDTH, PANEL_MAX_HEIGHT);
	sizeConstraint.Parent = root;

	const rootPadding = new Instance("UIPadding");
	rootPadding.PaddingTop = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingBottom = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingLeft = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingRight = new UDim(0, PANEL_PADDING);
	rootPadding.Parent = surface;

	const rootLayout = new Instance("UIListLayout");
	rootLayout.FillDirection = Enum.FillDirection.Vertical;
	rootLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	rootLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	rootLayout.VerticalAlignment = Enum.VerticalAlignment.Top;
	rootLayout.Padding = new UDim(0, CONTROL_GAP);
	rootLayout.Parent = surface;

	let expanded = false;
	let flyEnabled = false;
	// `undefined` means the panel is still at its default right-edge rest
	// position; once the player drags it, the custom top-left is retained
	// across expand/collapse and viewport resizes (clamped to the screen).
	let customTopLeft: Vector2 | undefined;
	let dragKind: "mouse" | "touch" | undefined;
	let dragMoved = false;
	let dragPointerStart = Vector2.zero;
	let dragPanelStart = Vector2.zero;
	let lastDragEndedAt = -math.huge;

	const controls = new Instance("ScrollingFrame");
	controls.Name = "Controls";
	controls.LayoutOrder = 2;
	controls.Size = UDim2.fromScale(1, 0);
	controls.CanvasSize = UDim2.fromScale(0, 0);
	controls.AutomaticCanvasSize = Enum.AutomaticSize.Y;
	controls.ScrollingDirection = Enum.ScrollingDirection.Y;
	controls.ScrollBarThickness = CONTROL_PADDING;
	controls.VerticalScrollBarInset = Enum.ScrollBarInset.Always;
	controls.BackgroundTransparency = 1;
	controls.BorderSizePixel = 0;
	controls.Visible = false;
	controls.Parent = surface;

	const controlsLayout = new Instance("UIListLayout");
	controlsLayout.FillDirection = Enum.FillDirection.Vertical;
	controlsLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	controlsLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	controlsLayout.VerticalAlignment = Enum.VerticalAlignment.Top;
	controlsLayout.Padding = new UDim(0, CONTROL_GAP);
	controlsLayout.Parent = controls;

	const toggleButton = createButton("ToggleButton", "ADMIN", THEME.colors.accent, () => {
		if (os.clock() - lastDragEndedAt < PANEL_DRAG_CLICK_SUPPRESSION_SECONDS) {
			return;
		}
		expanded = !expanded;
		controls.Visible = expanded;
		toggleButton.setText(expanded ? "CLOSE" : "ADMIN");
		toggleButton.setFace(expanded ? THEME.colors.red : THEME.colors.accent);
		root.Size = new UDim2(0, expanded ? PANEL_EXPANDED_WIDTH : PANEL_COLLAPSED_WIDTH, 0, 0);
		placePanel();
	});
	toggleButton.button.LayoutOrder = 1;
	toggleButton.button.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	toggleButton.button.Parent = surface;

	const flyButton = createButton("FlyToggle", "FLY: OFF", THEME.paint.card.color, () => {
		flyEnabled = !flyEnabled;
		flyButton.setText(flyEnabled ? "FLY: ON" : "FLY: OFF");
		flyButton.setFace(flyEnabled ? THEME.colors.success : THEME.paint.card.color);
		if (flyEnabled) {
			setFlyRemote.FireServer(true);
			startFlyInput();
		} else {
			stopFlyInput();
			setFlyRemote.FireServer(false);
		}
	});
	flyButton.button.LayoutOrder = 1;
	flyButton.button.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	flyButton.button.Parent = controls;

	const flySpeedRow = createSpeedRow(2, "FLY", DEFAULT_FLY_SPEED, (value) => {
		setFlySpeedRemote.FireServer(value);
	});
	flySpeedRow.Parent = controls;

	const walkSpeedRow = createSpeedRow(3, "WALK", DEFAULT_WALK_SPEED, (value) => {
		setWalkSpeedRemote.FireServer(value);
	});
	walkSpeedRow.Parent = controls;

	let selected = 0;
	const selectorText = () => `Powers: ${POWER_METADATA[POWER_IDS[selected]].displayName}  >`;
	const selector = createButton("PowerSelector", selectorText(), THEME.colors.accent, () => {
		selected = (selected + 1) % POWER_IDS.size();
		selector.setText(selectorText());
	});
	selector.button.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	selector.button.LayoutOrder = 4;
	selector.button.Parent = controls;
	// The former Grant and Use pair mirrored the two server stages (stage into
	// the held slot, then consume that slot), but it made the power selector
	// only affect Grant and forced an extra click before every test. `usePower`
	// now grants and activates the selected power in one authenticated request;
	// the button label follows the selector rather than the replicated held
	// attribute, so what the admin sees selected is exactly what Use fires.
	const labels: Record<AdminPowerAction, string> = {
		usePower: "Use selected",
		resetPowerCooldown: "Reset cooldown",
		clearPowerBuffs: "Clear buffs",
		applyPowerBuff: "Apply buff (passive)",
		testKnockback: "Test knockback",
	};
	ADMIN_POWER_ACTIONS.forEach((action, index) => {
		const control = createButton(action, labels[action], THEME.paint.card.color, () =>
			powerRemote.FireServer(action, POWER_IDS[selected]),
		);
		control.button.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
		control.button.LayoutOrder = selector.button.LayoutOrder + index + 1;
		control.button.Parent = controls;
	});

	const phaseLabels: Record<TournamentPhase, string> = {
		INTERMISSION: "Intermission",
		MAP_VOTING: "Map voting",
		COUNTDOWN: "Countdown",
		ROUND_ACTIVE: "Playing",
		RESULTS: "Results",
	};
	const phaseOrder = selector.button.LayoutOrder + ADMIN_POWER_ACTIONS.size() + 1;
	const phaseStatus = createLabel({
		name: "PhaseStatus",
		text: "Phase",
		size: new UDim2(1, 0, 0, CONTROL_HEIGHT),
		textSize: PANEL_TYPE.caption.size,
		color: THEME.colors.textSecondary,
		xAlignment: Enum.TextXAlignment.Center,
		layoutOrder: phaseOrder,
		zIndex: LABEL_Z_INDEX,
		font: RAIL_FONT,
		parent: controls,
	});
	let phaseIndex = 0;
	const phaseText = () => `${phaseLabels[TOURNAMENT_PHASES[phaseIndex]]}  >`;
	const phaseSelector = createButton("PhaseSelector", phaseText(), THEME.colors.accent, () => {
		phaseIndex = (phaseIndex + 1) % TOURNAMENT_PHASES.size();
		phaseSelector.setText(phaseText());
	});
	phaseSelector.button.LayoutOrder = phaseOrder + 1;
	phaseSelector.button.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	phaseSelector.button.Parent = controls;
	const actions = createHorizontalRow(phaseOrder + 2);
	actions.Parent = controls;
	const applyPhase = createButton("SetPhase", "Set", THEME.paint.card.color, () =>
		powerRemote.FireServer("setPhase", TOURNAMENT_PHASES[phaseIndex]),
	);
	const paused = () => replicatedStorage.GetAttribute(TOURNAMENT_PAUSED_ATTRIBUTE) === true;
	const pause = createButton("PausePhase", "Pause", THEME.paint.card.color, () =>
		powerRemote.FireServer(paused() ? "resumePhase" : "pausePhase"),
	);
	for (const control of [applyPhase, pause]) {
		control.button.Size = new UDim2(0.5, -CONTROL_PADDING / 2, 1, 0);
		control.button.Parent = actions;
	}
	// The selector is an unsent choice. Only replicated state can confirm a
	// transition, including a pause or jump made by another admin.
	const refreshPhase = () => {
		const value = replicatedStorage.GetAttribute(TOURNAMENT_PHASE_ATTRIBUTE);
		const phase = TOURNAMENT_PHASES.find((candidate) => candidate === value);
		phaseStatus.Text = `Phase: ${phase ? phaseLabels[phase] : "Waiting"}${paused() ? " (paused)" : ""}`;
		pause.setText(paused() ? "Resume" : "Pause");
	};
	for (const attribute of [TOURNAMENT_PHASE_ATTRIBUTE, TOURNAMENT_PAUSED_ATTRIBUTE]) {
		const connection = replicatedStorage.GetAttributeChangedSignal(attribute).Connect(refreshPhase);
		phaseStatus.Destroying.Connect(() => connection.Disconnect());
	}
	refreshPhase();

	const placePanel = (): void => {
		const screenSize = screenGui.AbsoluteSize;
		if (screenSize.X <= 0 || screenSize.Y <= 0) {
			return;
		}

		const availableWidth = math.max(0, screenSize.X - 2 * PANEL_EDGE_MARGIN);
		const availableHeight = math.max(0, screenSize.Y - 2 * PANEL_EDGE_MARGIN);
		const minWidth = math.min(PANEL_COLLAPSED_WIDTH, availableWidth);
		const maxWidth = math.max(minWidth, math.min(PANEL_EXPANDED_WIDTH, availableWidth));
		const maxHeight = math.min(PANEL_MAX_HEIGHT, availableHeight);
		controls.Size = new UDim2(1, 0, 0, math.max(0, maxHeight - CONTROL_HEIGHT - CONTROL_GAP - PANEL_PADDING * 2));
		sizeConstraint.MinSize = new Vector2(minWidth, 0);
		sizeConstraint.MaxSize = new Vector2(maxWidth, maxHeight);

		// Placement computes the root's top-left, which is the same coordinate
		// the drag gesture writes. Until the player drags, the panel rests one
		// margin inside the right edge and above the event tiles. Afterwards
		// its chosen top-left is kept and only clamped into the viewport. The
		// resolved width/height are used so the collapsed chip, expanded
		// drawer, narrow screen, and short viewport all stay within margins.
		// TopbarInset is deliberately not used here: it describes the top-bar
		// strip, not the draggable overlay region. Re-running placement on
		// screen-size and AbsoluteSize changes keeps a dragged panel on-screen
		// after a viewport resize or an expand/collapse height change.
		const panelSize = root.AbsoluteSize;
		const resolvedWidth = math.min(panelSize.X, maxWidth);
		const resolvedHeight = math.min(panelSize.Y, maxHeight);
		const maxLeft = math.max(PANEL_EDGE_MARGIN, screenSize.X - PANEL_EDGE_MARGIN - resolvedWidth);
		const maxTop = math.max(PANEL_EDGE_MARGIN, screenSize.Y - PANEL_EDGE_MARGIN - resolvedHeight);

		let left: number;
		let top: number;
		if (customTopLeft !== undefined) {
			left = math.clamp(customTopLeft.X, PANEL_EDGE_MARGIN, maxLeft);
			top = math.clamp(customTopLeft.Y, PANEL_EDGE_MARGIN, maxTop);
			// Store the clamped result so repeated resize/absolute-size events
			// do not keep pulling a partially off-screen panel toward an
			// out-of-date drag position.
			customTopLeft = new Vector2(left, top);
		} else {
			const desiredLeft = screenSize.X - PANEL_EDGE_MARGIN - resolvedWidth;
			left = math.clamp(desiredLeft, PANEL_EDGE_MARGIN, maxLeft);
			// The collapsed chip sits below the coin pill and above Daily Rewards.
			// The full drawer recentres until the player supplies a drag position.
			top = math.clamp(screenSize.Y * (expanded ? 0.5 : 0.25) - resolvedHeight / 2, PANEL_EDGE_MARGIN, maxTop);
		}

		root.Position = UDim2.fromOffset(math.floor(left), math.floor(top));
	};

	const panelSizeChanged = root.GetPropertyChangedSignal("AbsoluteSize").Connect(placePanel);
	const screenSizeChanged = screenGui.GetPropertyChangedSignal("AbsoluteSize").Connect(placePanel);

	// Window dragging is deliberately driven from the ADMIN/CLOSE header
	// rather than by putting a UIDragDetector on the whole root. A detector on
	// the root would also claim drag gestures that start on the speed TextBoxes
	// and controls inside the expanded drawer, while a detector parented to
	// the header would move only the header instead of its ancestor panel.
	// Raw pointer tracking on the header plus global UserInputService move/end
	// events lets the whole root follow a header drag, works for mouse and
	// touch, and leaves the inner controls untouched. The pointer delta is
	// added to the panel's top-left in pixels; placePanel clamps that result
	// against the live viewport on every move, so the panel cannot be lost
	// off-screen and keeps its user-chosen position on resize or toggle.
	const pointerOf = (input: InputObject): Vector2 => new Vector2(input.Position.X, input.Position.Y);

	const beginPanelDrag = (input: InputObject): void => {
		if (input.UserInputType === Enum.UserInputType.MouseButton1) {
			dragKind = "mouse";
		} else if (input.UserInputType === Enum.UserInputType.Touch) {
			dragKind = "touch";
		} else {
			return;
		}
		dragMoved = false;
		dragPointerStart = pointerOf(input);
		dragPanelStart = new Vector2(root.AbsolutePosition.X, root.AbsolutePosition.Y);
	};

	const updatePanelDrag = (input: InputObject): void => {
		if (dragKind === undefined) {
			return;
		}
		if (dragKind === "mouse") {
			if (input.UserInputType !== Enum.UserInputType.MouseMovement) {
				return;
			}
		} else if (input.UserInputType !== Enum.UserInputType.Touch) {
			return;
		}

		const pointer = pointerOf(input);
		const delta = new Vector2(pointer.X - dragPointerStart.X, pointer.Y - dragPointerStart.Y);
		if (!dragMoved && delta.Magnitude < PANEL_DRAG_THRESHOLD_PX) {
			return;
		}
		dragMoved = true;
		// Hold suppression open for the whole gesture. If Activated arrives
		// before the global InputEnded on some platform, the timestamp is
		// still infinite and the toggle is ignored; InputEnded then replaces
		// it with the real end time for the short post-release guard.
		lastDragEndedAt = math.huge;
		customTopLeft = new Vector2(dragPanelStart.X + delta.X, dragPanelStart.Y + delta.Y);
		placePanel();
	};

	const endPanelDrag = (input: InputObject): void => {
		if (dragKind === undefined) {
			return;
		}
		if (dragKind === "mouse" && input.UserInputType !== Enum.UserInputType.MouseButton1) {
			return;
		}
		if (dragKind === "touch" && input.UserInputType !== Enum.UserInputType.Touch) {
			return;
		}
		if (dragMoved) {
			lastDragEndedAt = os.clock();
		}
		dragKind = undefined;
		dragMoved = false;
	};

	const toggleInputBegan = toggleButton.button.InputBegan.Connect(beginPanelDrag);
	const dragInputChanged = userInputService.InputChanged.Connect(updatePanelDrag);
	const dragInputEnded = userInputService.InputEnded.Connect(endPanelDrag);

	const characterAdded = localPlayer.CharacterAdded.Connect(() => {
		// The server stops flying on respawn. Reset the local button and stop the
		// client input loop so it does not keep sending a stale direction to the
		// new character after the server has already cleaned up the constraint.
		flyEnabled = false;
		flyButton.setText("FLY: OFF");
		flyButton.setFace(THEME.paint.card.color);
		stopFlyInput();
	});

	placePanel();

	screenGui.Destroying.Connect(() => {
		if (flyEnabled) {
			setFlyRemote.FireServer(false);
		}
		stopFlyInput();
		panelSizeChanged.Disconnect();
		screenSizeChanged.Disconnect();
		toggleInputBegan.Disconnect();
		dragInputChanged.Disconnect();
		dragInputEnded.Disconnect();
		characterAdded.Disconnect();
	});
}
