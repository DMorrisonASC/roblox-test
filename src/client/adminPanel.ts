import {
	ADMIN_CHECK_ACCESS_REMOTE_NAME,
	ADMIN_POWER_ACTIONS,
	ADMIN_REMOTES_FOLDER_NAME,
	ADMIN_SET_FLY_DIRECTION_REMOTE_NAME,
	ADMIN_SET_FLY_REMOTE_NAME,
	ADMIN_SET_FLY_SPEED_REMOTE_NAME,
	ADMIN_SET_ROUND_PAUSED_REMOTE_NAME,
	ADMIN_SET_ROUND_PHASE_REMOTE_NAME,
	ADMIN_SET_WALK_SPEED_REMOTE_NAME,
	AdminPowerAction,
	DEFAULT_FLY_SPEED,
	DEFAULT_WALK_SPEED,
} from "shared/admin";
import { getUiStore } from "client/ui";
import { ADMIN_POWER_ACTION_REMOTE_NAME, ROUND_PHASE_ATTRIBUTE, ROUND_PHASE_PAUSED_ATTRIBUTE } from "shared/constants";
import { POWER_IDS, POWER_METADATA } from "shared/dontSpillIt/powers";
import { getReplicatedRoundPhaseSnapshot, isRoundPhase, RoundPhase } from "shared/roundPhase";

// Placeholder. These panel dimensions, margins, and control heights are
// first-pass values for the developer control panel, not tuned final styling.
const PANEL_WIDTH_SCALE = 0.26;
const PANEL_MIN_WIDTH = 220;
const PANEL_MAX_WIDTH = 320;
const PANEL_MAX_HEIGHT = 600;
const PANEL_EDGE_MARGIN = 12;
const PANEL_PADDING = 10;
const CONTROL_HEIGHT = 32;
const CONTROL_GAP = 6;
const CONTROL_PADDING = 4;
const TEXT_MIN_SIZE = 10;
const TEXT_MAX_SIZE = 16;
const REMOTE_WAIT_TIMEOUT_SECONDS = 10;
const PANEL_DISPLAY_ORDER = 20;
const FLY_DIRECTION_CHANGE_EPSILON = 0.001;

const PANEL_BACKGROUND = Color3.fromRGB(20, 24, 32);
const CONTROL_BACKGROUND = Color3.fromRGB(42, 49, 64);
const TEXT_COLOR = Color3.fromRGB(255, 255, 255);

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

function addTextSizeConstraint(parent: TextButton | TextBox): void {
	const constraint = new Instance("UITextSizeConstraint");
	constraint.MinTextSize = TEXT_MIN_SIZE;
	constraint.MaxTextSize = TEXT_MAX_SIZE;
	constraint.Parent = parent;
}

function createButton(text: string, onClick: () => void): TextButton {
	const button = new Instance("TextButton");
	button.BackgroundColor3 = CONTROL_BACKGROUND;
	button.BackgroundTransparency = 0;
	button.BorderSizePixel = 0;
	button.Text = text;
	button.TextColor3 = TEXT_COLOR;
	button.Font = Enum.Font.GothamBold;
	button.TextXAlignment = Enum.TextXAlignment.Center;
	button.TextYAlignment = Enum.TextYAlignment.Center;
	button.TextScaled = true;
	button.AutoButtonColor = true;
	addTextSizeConstraint(button);
	button.Activated.Connect(onClick);
	return button;
}

function createTextBox(defaultValue: number): TextBox {
	const textBox = new Instance("TextBox");
	textBox.BackgroundColor3 = CONTROL_BACKGROUND;
	textBox.BackgroundTransparency = 0;
	textBox.BorderSizePixel = 0;
	textBox.Text = tostring(defaultValue);
	textBox.TextColor3 = TEXT_COLOR;
	textBox.Font = Enum.Font.GothamMedium;
	textBox.TextXAlignment = Enum.TextXAlignment.Center;
	textBox.TextYAlignment = Enum.TextYAlignment.Center;
	textBox.TextScaled = true;
	textBox.ClearTextOnFocus = false;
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
	applyText: string,
	defaultValue: number,
	onApply: (value: number) => void,
): Frame {
	const row = createHorizontalRow(layoutOrder);
	const textBox = createTextBox(defaultValue);
	textBox.Name = "SpeedInput";
	textBox.LayoutOrder = 1;
	textBox.Size = UDim2.fromScale(0.64, 1);
	textBox.Parent = row;

	const applyButton = createButton(applyText, () => {
		const parsed = tonumber(textBox.Text);
		if (parsed !== undefined) {
			onApply(parsed);
		}
	});
	applyButton.Name = "ApplySpeed";
	applyButton.LayoutOrder = 2;
	applyButton.Size = UDim2.fromScale(0.32, 1);
	applyButton.Parent = row;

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
	const setRoundPausedRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_ROUND_PAUSED_REMOTE_NAME);
	const setRoundPhaseRemote = waitForRemoteEvent(remotesFolder, ADMIN_SET_ROUND_PHASE_REMOTE_NAME);
	const powerActionRemote = waitForRemoteEvent(remotesFolder, ADMIN_POWER_ACTION_REMOTE_NAME);

	if (
		checkAccess === undefined ||
		setFlyRemote === undefined ||
		setFlySpeedRemote === undefined ||
		setFlyDirectionRemote === undefined ||
		setWalkSpeedRemote === undefined ||
		setRoundPausedRemote === undefined ||
		setRoundPhaseRemote === undefined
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

	const root = new Instance("Frame");
	root.Name = "AdminPanel";
	root.AnchorPoint = new Vector2(1, 0.5);
	root.Position = UDim2.fromScale(0.98, 0.5);
	root.Size = UDim2.fromScale(PANEL_WIDTH_SCALE, 0);
	root.AutomaticSize = Enum.AutomaticSize.Y;
	root.BackgroundColor3 = PANEL_BACKGROUND;
	root.BackgroundTransparency = 0.1;
	root.BorderSizePixel = 0;
	root.Parent = screenGui;

	const corner = new Instance("UICorner");
	corner.CornerRadius = new UDim(0, 8);
	corner.Parent = root;

	const sizeConstraint = new Instance("UISizeConstraint");
	sizeConstraint.MinSize = new Vector2(PANEL_MIN_WIDTH, 0);
	sizeConstraint.MaxSize = new Vector2(PANEL_MAX_WIDTH, PANEL_MAX_HEIGHT);
	sizeConstraint.Parent = root;

	const rootPadding = new Instance("UIPadding");
	rootPadding.PaddingTop = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingBottom = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingLeft = new UDim(0, PANEL_PADDING);
	rootPadding.PaddingRight = new UDim(0, PANEL_PADDING);
	rootPadding.Parent = root;

	const rootLayout = new Instance("UIListLayout");
	rootLayout.FillDirection = Enum.FillDirection.Vertical;
	rootLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	rootLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	rootLayout.VerticalAlignment = Enum.VerticalAlignment.Top;
	rootLayout.Padding = new UDim(0, CONTROL_GAP);
	rootLayout.Parent = root;

	let expanded = false;
	let flyEnabled = false;

	const controls = new Instance("Frame");
	controls.Name = "Controls";
	controls.LayoutOrder = 2;
	controls.Size = UDim2.fromScale(1, 0);
	controls.AutomaticSize = Enum.AutomaticSize.Y;
	controls.BackgroundTransparency = 1;
	controls.BorderSizePixel = 0;
	controls.Visible = false;
	controls.Parent = root;

	const controlsLayout = new Instance("UIListLayout");
	controlsLayout.FillDirection = Enum.FillDirection.Vertical;
	controlsLayout.SortOrder = Enum.SortOrder.LayoutOrder;
	controlsLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center;
	controlsLayout.VerticalAlignment = Enum.VerticalAlignment.Top;
	controlsLayout.Padding = new UDim(0, CONTROL_GAP);
	controlsLayout.Parent = controls;

	const toggleButton = createButton("Admin", () => {
		expanded = !expanded;
		controls.Visible = expanded;
		toggleButton.Text = expanded ? "Close" : "Admin";
		placePanel();
	});
	toggleButton.Name = "ToggleButton";
	toggleButton.LayoutOrder = 1;
	toggleButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	toggleButton.Parent = root;

	const flyButton = createButton("Fly: Off", () => {
		flyEnabled = !flyEnabled;
		flyButton.Text = flyEnabled ? "Fly: On" : "Fly: Off";
		if (flyEnabled) {
			setFlyRemote.FireServer(true);
			startFlyInput();
		} else {
			stopFlyInput();
			setFlyRemote.FireServer(false);
		}
	});
	flyButton.Name = "FlyToggle";
	flyButton.LayoutOrder = 1;
	flyButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	flyButton.Parent = controls;

	const flySpeedRow = createSpeedRow(2, "Set fly", DEFAULT_FLY_SPEED, (value) => {
		setFlySpeedRemote.FireServer(value);
	});
	flySpeedRow.Parent = controls;

	const walkSpeedRow = createSpeedRow(3, "Set walk", DEFAULT_WALK_SPEED, (value) => {
		setWalkSpeedRemote.FireServer(value);
	});
	walkSpeedRow.Parent = controls;

	const pauseButton = createButton("Pause round", () => {
		const snapshot = getReplicatedRoundPhaseSnapshot();
		setRoundPausedRemote.FireServer(snapshot?.paused !== true);
	});
	pauseButton.Name = "PauseRound";
	pauseButton.LayoutOrder = 4;
	pauseButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	pauseButton.Parent = controls;

	const phaseRow = createHorizontalRow(5);
	phaseRow.Name = "PhaseSelector";
	const phaseButtons: Array<[RoundPhase, string]> = [
		["Lobby", "Lobby"],
		["Voting", "Voting"],
		["Playing", "Playing"],
		["PostGame", "PostGame"],
	];
	phaseButtons.forEach(([phase, label], index) => {
		const phaseButton = createButton(label, () => {
			if (isRoundPhase(phase)) {
				setRoundPhaseRemote.FireServer(phase);
			}
		});
		phaseButton.Name = `Phase${phase}`;
		phaseButton.LayoutOrder = index + 1;
		phaseButton.Size = UDim2.fromScale(0.24, 1);
		phaseButton.Parent = phaseRow;
	});
	phaseRow.Parent = controls;

	// Admin-only UI QA controls for toggling Figma preview fixtures and
	// stepping through all 9 screens in Studio without affecting live players.
	const uiPreviewButton = createButton("UI Preview: Off", () => {
		const store = getUiStore();
		if (store === undefined) {
			return;
		}
		const enabled = store.togglePreviewMode();
		uiPreviewButton.Text = enabled ? "UI Preview: On" : "UI Preview: Off";
	});
	uiPreviewButton.Name = "UiPreviewToggle";
	uiPreviewButton.LayoutOrder = 6;
	uiPreviewButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	uiPreviewButton.Parent = controls;

	const qaCycleButton = createButton("QA Screen: Next", () => {
		const store = getUiStore();
		if (store === undefined) {
			return;
		}
		const screenLabel = store.cycleQaScreen();
		qaCycleButton.Text = `QA: ${screenLabel}`;
	});
	qaCycleButton.Name = "UiQaCycle";
	qaCycleButton.LayoutOrder = 7;
	qaCycleButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
	qaCycleButton.Parent = controls;

	if (powerActionRemote !== undefined) {
		let selectedPowerIdx = 0;
		const selectorText = (): string => `Skill: ${POWER_METADATA[POWER_IDS[selectedPowerIdx]].displayName} >`;
		const selectorButton = createButton(selectorText(), () => {
			selectedPowerIdx = (selectedPowerIdx + 1) % POWER_IDS.size();
			selectorButton.Text = selectorText();
		});
		selectorButton.Name = "PowerSelector";
		selectorButton.LayoutOrder = 8;
		selectorButton.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
		selectorButton.Parent = controls;

		const powerActionLabels: Record<AdminPowerAction, string> = {
			usePower: "Use selected",
			grantPower: "Grant selected",
			resetPowerCooldown: "Reset cooldown",
			clearPowerBuffs: "Clear buffs",
			applyPowerBuff: "Apply buff (passive)",
			testKnockback: "Test knockback",
			grantTestCoins: "Grant +500 Coins",
			testSpill: "Test Spill (-18%)",
		};
		ADMIN_POWER_ACTIONS.forEach((action, index) => {
			const btn = createButton(powerActionLabels[action], () => {
				powerActionRemote.FireServer(action, POWER_IDS[selectedPowerIdx]);
			});
			btn.Name = `AdminPower_${action}`;
			btn.LayoutOrder = 9 + index;
			btn.Size = new UDim2(1, 0, 0, CONTROL_HEIGHT);
			btn.Parent = controls;
		});
	}

	const refreshRoundState = (): void => {
		const snapshot = getReplicatedRoundPhaseSnapshot();
		const pausedNow = snapshot?.paused === true;
		pauseButton.Text = pausedNow ? "Resume round" : "Pause round";
	};

	const placePanel = (): void => {
		const screenSize = screenGui.AbsoluteSize;
		if (screenSize.X <= 0 || screenSize.Y <= 0) {
			return;
		}

		const availableWidth = math.max(0, screenSize.X - 2 * PANEL_EDGE_MARGIN);
		const availableHeight = math.max(0, screenSize.Y - 2 * PANEL_EDGE_MARGIN);
		const minWidth = math.min(PANEL_MIN_WIDTH, availableWidth);
		const maxWidth = math.max(minWidth, math.min(PANEL_MAX_WIDTH, availableWidth));
		const maxHeight = math.min(PANEL_MAX_HEIGHT, availableHeight);
		sizeConstraint.MinSize = new Vector2(minWidth, 0);
		sizeConstraint.MaxSize = new Vector2(maxWidth, maxHeight);

		// The root is right-anchored (AnchorPoint.X = 1), so clamping happens on
		// the right edge, not on the left/top-left origin. The panel is centred
		// vertically on the full screen and its right edge sits one margin inside
		// the screen edge; the resolved width/height are used so a narrow screen
		// cannot push the panel's left edge past the left margin and a short
		// viewport cannot push its top or bottom edge past the margins. TopbarInset
		// is deliberately not used here: it describes the top-bar strip, not the
		// middle-right region. Re-running placement on screen-size and
		// AbsoluteSize changes prevents stale offset after a viewport resize or
		// an expand/collapse height change.
		const panelSize = root.AbsoluteSize;
		const resolvedWidth = math.min(panelSize.X, maxWidth);
		const resolvedHeight = math.min(panelSize.Y, maxHeight);
		const desiredRightEdge = screenSize.X - PANEL_EDGE_MARGIN;
		const minRightEdge = PANEL_EDGE_MARGIN + resolvedWidth;
		const maxRightEdge = screenSize.X - PANEL_EDGE_MARGIN;
		const clampedRightEdge =
			minRightEdge <= maxRightEdge ? math.clamp(desiredRightEdge, minRightEdge, maxRightEdge) : maxRightEdge;

		const desiredCenterY = screenSize.Y / 2;
		const halfHeight = resolvedHeight / 2;
		const minCenterY = PANEL_EDGE_MARGIN + halfHeight;
		const maxCenterY = math.max(minCenterY, screenSize.Y - PANEL_EDGE_MARGIN - halfHeight);
		const clampedCenterY = math.clamp(desiredCenterY, minCenterY, maxCenterY);

		root.Position = UDim2.fromScale(clampedRightEdge / screenSize.X, clampedCenterY / screenSize.Y);
	};

	const phaseChanged = replicatedStorage.GetAttributeChangedSignal(ROUND_PHASE_ATTRIBUTE).Connect(refreshRoundState);
	const pausedChanged = replicatedStorage
		.GetAttributeChangedSignal(ROUND_PHASE_PAUSED_ATTRIBUTE)
		.Connect(refreshRoundState);
	const panelSizeChanged = root.GetPropertyChangedSignal("AbsoluteSize").Connect(placePanel);
	const screenSizeChanged = screenGui.GetPropertyChangedSignal("AbsoluteSize").Connect(placePanel);
	const characterAdded = localPlayer.CharacterAdded.Connect(() => {
		// The server stops flying on respawn. Reset the local button and stop the
		// client input loop so it does not keep sending a stale direction to the
		// new character after the server has already cleaned up the constraint.
		flyEnabled = false;
		flyButton.Text = "Fly: Off";
		stopFlyInput();
	});

	refreshRoundState();
	placePanel();

	screenGui.Destroying.Connect(() => {
		if (flyEnabled) {
			setFlyRemote.FireServer(false);
		}
		stopFlyInput();
		phaseChanged.Disconnect();
		pausedChanged.Disconnect();
		panelSizeChanged.Disconnect();
		screenSizeChanged.Disconnect();
		characterAdded.Disconnect();
	});
}
