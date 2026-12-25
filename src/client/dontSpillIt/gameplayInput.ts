// Client gameplay input bridge for Don't Spill It!
// Binds both the place-owned GameplayInput InputContext actions and the
// UserInputService keyboard/gamepad fallbacks so hand switching (H / SwitchHand),
// Steady balance hold (LeftShift / ButtonL2 / BalanceAction), and Slap (F /
// ButtonX / SlapAction) work consistently during rounds. Kept separate from the
// Fusion UI store so gameplay controls work even if UI is hidden or reset.

import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_INPUT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	GAMEPLAY_INPUT_BALANCE_ACTION_NAME,
	GAMEPLAY_INPUT_CONTEXT_NAME,
	GAMEPLAY_INPUT_SLAP_ACTION_NAME,
	GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME,
	IN_KITCHEN_ATTRIBUTE,
	SET_SOUP_HAND_REMOTE_NAME,
	SOUP_HAND_ATTRIBUTE,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const userInputService = game.GetService("UserInputService");

let started = false;

export function startGameplayInput(): void {
	if (started) {
		return;
	}
	started = true;

	const localPlayer = players.LocalPlayer;
	const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
	const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

	const combatRemoteInst = remotesFolder.WaitForChild(COMBAT_ACTION_REMOTE_NAME);
	const handRemoteInst = remotesFolder.WaitForChild(SET_SOUP_HAND_REMOTE_NAME);
	assert(combatRemoteInst.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
	assert(handRemoteInst.IsA("RemoteEvent"), "Expected SetSoupHand RemoteEvent");
	const CombatAction = combatRemoteInst as RemoteEvent;
	const SetSoupHand = handRemoteInst as RemoteEvent;

	let localSlapReady = 0;
	let lastHandToggle = 0;
	let steadyHeld = false;

	const doToggleHand = (): void => {
		const now = os.clock();
		if (now - lastHandToggle < 0.16) {
			return;
		}
		lastHandToggle = now;
		const curAttr = localPlayer.GetAttribute(SOUP_HAND_ATTRIBUTE);
		const cur = typeIs(curAttr, "string") ? curAttr : "Right";
		const nextHand = cur === "Right" ? "Left" : "Right";
		SetSoupHand.FireServer(nextHand);
	};

	const setSteady = (active: boolean): void => {
		if (steadyHeld === active) {
			return;
		}
		steadyHeld = active;
		CombatAction.FireServer("Steady", active);
	};

	const doSlap = (): void => {
		const now = os.clock();
		if (now < localSlapReady) {
			return;
		}
		localSlapReady = now + DontSpillItConfig.SLAP_COOLDOWN;
		CombatAction.FireServer("Slap");
	};

	// Release Steady automatically when leaving the kitchen or respawning so
	// walk speed and steady state never remain stuck across rounds or deaths.
	localPlayer.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(() => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true && steadyHeld) {
			setSteady(false);
		}
	});
	localPlayer.CharacterAdded.Connect((char) => {
		if (steadyHeld) {
			setSteady(false);
		}
		const hum = char.WaitForChild("Humanoid", 5);
		if (hum !== undefined && hum.IsA("Humanoid")) {
			hum.Died.Connect(() => {
				if (steadyHeld) {
					setSteady(false);
				}
			});
		}
	});

	const inputFolder = dsiFolder.FindFirstChild(DONT_SPILL_IT_INPUT_FOLDER_NAME);
	const gameplayCtx = inputFolder?.FindFirstChild(GAMEPLAY_INPUT_CONTEXT_NAME);
	if (gameplayCtx !== undefined) {
		const slapAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_SLAP_ACTION_NAME);
		const balanceAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_BALANCE_ACTION_NAME);
		const switchAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME);
		if (slapAct !== undefined && slapAct.IsA("InputAction")) {
			slapAct.Pressed.Connect(doSlap);
		}
		if (switchAct !== undefined && switchAct.IsA("InputAction")) {
			switchAct.Pressed.Connect(doToggleHand);
		}
		if (balanceAct !== undefined && balanceAct.IsA("InputAction")) {
			balanceAct.StateChanged.Connect((state) => {
				setSteady(state === true);
			});
		}
	}

	userInputService.InputBegan.Connect((input, gameProcessed) => {
		if (gameProcessed) {
			return;
		}
		if (input.KeyCode === Enum.KeyCode.F || input.KeyCode === Enum.KeyCode.ButtonX) {
			doSlap();
		} else if (input.KeyCode === Enum.KeyCode.H) {
			doToggleHand();
		} else if (input.KeyCode === Enum.KeyCode.LeftShift || input.KeyCode === Enum.KeyCode.ButtonL2) {
			setSteady(true);
		}
	});

	userInputService.InputEnded.Connect((input) => {
		if (input.KeyCode === Enum.KeyCode.LeftShift || input.KeyCode === Enum.KeyCode.ButtonL2) {
			setSteady(false);
		}
	});
}
