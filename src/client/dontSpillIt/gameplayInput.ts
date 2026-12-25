// Client gameplay input and combat/soup audio+splash bridge for Don't Spill It!
// Binds both the place-owned GameplayInput InputContext actions and the
// UserInputService keyboard/gamepad fallbacks so hand switching (H / SwitchHand),
// Steady balance hold (LeftShift / G / ButtonL2 / BalanceAction), Slap (F /
// ButtonX / SlapAction), and Skill activation (E / ButtonY / UsePower) work
// consistently during rounds. Also drives immediate local slap swing feedback
// and replicated CombatAction/SoupUpdate splash & sound cues.

import { AudioController } from "client/dontSpillIt/audioController";
import { CharacterCarryAnimator } from "client/dontSpillIt/characterCarryAnimator";
import {
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_INPUT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	GAMEPLAY_INPUT_BALANCE_ACTION_NAME,
	GAMEPLAY_INPUT_CONTEXT_NAME,
	GAMEPLAY_INPUT_SLAP_ACTION_NAME,
	GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME,
	HUMANOID_ROOT_PART_NAME,
	IN_KITCHEN_ATTRIBUTE,
	SET_SOUP_HAND_REMOTE_NAME,
	SLAP_HIT_ACTION_NAME,
	SOUP_HAND_ATTRIBUTE,
	SOUP_UPDATE_REMOTE_NAME,
	USE_POWER_REMOTE_NAME,
} from "shared/constants";
import { DontSpillItConfig } from "shared/dontSpillIt/config";

const players = game.GetService("Players");
const replicatedStorage = game.GetService("ReplicatedStorage");
const tweenService = game.GetService("TweenService");
const userInputService = game.GetService("UserInputService");
const workspace = game.GetService("Workspace");

let started = false;
let slapHandler: (() => void) | undefined;
let usePowerHandler: (() => void) | undefined;
let uiSteadyHandler: ((active: boolean) => void) | undefined;
let slapCooldownListener: ((cooldownSeconds: number) => void) | undefined;

export function onSlapTriggered(listener: (cooldownSeconds: number) => void): () => void {
	slapCooldownListener = listener;
	return () => {
		if (slapCooldownListener === listener) {
			slapCooldownListener = undefined;
		}
	};
}

export function triggerSlap(): void {
	slapHandler?.();
}

export function triggerUsePower(): void {
	usePowerHandler?.();
}

export function setSteadyUiInput(active: boolean): void {
	uiSteadyHandler?.(active);
}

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
	const usePowerRemoteInst = remotesFolder.WaitForChild(USE_POWER_REMOTE_NAME);
	const soupUpdateRemoteInst = remotesFolder.WaitForChild(SOUP_UPDATE_REMOTE_NAME);
	assert(combatRemoteInst.IsA("RemoteEvent"), "Expected CombatAction RemoteEvent");
	assert(handRemoteInst.IsA("RemoteEvent"), "Expected SetSoupHand RemoteEvent");
	assert(usePowerRemoteInst.IsA("RemoteEvent"), "Expected UsePower RemoteEvent");
	assert(soupUpdateRemoteInst.IsA("RemoteEvent"), "Expected SoupUpdate RemoteEvent");
	const CombatAction = combatRemoteInst as RemoteEvent;
	const SetSoupHand = handRemoteInst as RemoteEvent;
	const UsePower = usePowerRemoteInst as RemoteEvent;
	const SoupUpdate = soupUpdateRemoteInst as RemoteEvent;

	let activeSplashCount = 0;
	const splashVfx = (pos: Vector3, color: Color3, scale: number): void => {
		if (activeSplashCount >= 6) return;
		activeSplashCount += 1;
		const ring = new Instance("Part");
		ring.Name = "SplashVFX";
		ring.Shape = Enum.PartType.Ball;
		ring.Size = new Vector3(1.4, 1.4, 1.4);
		ring.Color = color;
		ring.Material = Enum.Material.Neon;
		ring.Anchored = true;
		ring.CanCollide = false;
		ring.CanTouch = false;
		ring.CanQuery = false;
		ring.Transparency = 0.25;
		ring.Position = pos;
		ring.Parent = workspace;

		const pe = new Instance("ParticleEmitter");
		pe.Enabled = false;
		pe.Color = new ColorSequence(color);
		pe.Size = new NumberSequence(0.36, 0.05);
		pe.Lifetime = new NumberRange(0.22, 0.48);
		pe.Speed = new NumberRange(9, 18);
		pe.SpreadAngle = new Vector2(180, 180);
		pe.Acceleration = new Vector3(0, -35, 0);
		pe.Parent = ring;
		pe.Emit(10);

		tweenService
			.Create(ring, new TweenInfo(0.26, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Size: new Vector3(scale, scale, scale),
				Transparency: 1,
			})
			.Play();
		task.delay(0.65, () => {
			activeSplashCount = math.max(0, activeSplashCount - 1);
			if (ring.Parent !== undefined) ring.Destroy();
		});
	};

	let localSlapReady = 0;
	let lastPowerUse = 0;
	let lastHandToggle = 0;
	let steadyHeld = false;
	let shiftSteady = false;
	let gSteady = false;
	let gamepadSteady = false;
	let contextSteady = false;
	let uiSteady = false;

	const syncSteady = (): void => {
		const active = shiftSteady || gSteady || gamepadSteady || contextSteady || uiSteady;
		if (steadyHeld === active) {
			return;
		}
		steadyHeld = active;
		CombatAction.FireServer("Steady", active);
	};

	const clearAllSteady = (): void => {
		shiftSteady = false;
		gSteady = false;
		gamepadSteady = false;
		contextSteady = false;
		uiSteady = false;
		syncSteady();
	};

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

	const doSlap = (): void => {
		const now = os.clock();
		if (now < localSlapReady) {
			return;
		}
		localSlapReady = now + DontSpillItConfig.SLAP_COOLDOWN;
		CombatAction.FireServer("Slap");
		AudioController.play("SlapSwing", 1.25);
		CharacterCarryAnimator.TriggerSlapSwing(localPlayer);
		const char = localPlayer.Character;
		const hrpInst = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
		const hrp = hrpInst !== undefined && hrpInst.IsA("BasePart") ? hrpInst : undefined;
		if (hrp !== undefined) {
			splashVfx(
				hrp.Position.add(hrp.CFrame.LookVector.mul(DontSpillItConfig.SLAP_FORWARD_OFFSET * 0.6)),
				Color3.fromRGB(255, 255, 255),
				3.0,
			);
		}
		slapCooldownListener?.(DontSpillItConfig.SLAP_COOLDOWN);
	};

	const doUsePower = (): void => {
		const now = os.clock();
		if (now - lastPowerUse < DontSpillItConfig.POWER_USE_RATE_LIMIT) {
			return;
		}
		lastPowerUse = now;
		UsePower.FireServer();
	};

	slapHandler = doSlap;
	usePowerHandler = doUsePower;
	uiSteadyHandler = (active: boolean) => {
		uiSteady = active;
		syncSteady();
	};

	localPlayer.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(() => {
		AudioController.play("VoteClick", 1.15);
	});

	// Release Steady automatically when leaving the kitchen or respawning so
	// walk speed and steady state never remain stuck across rounds or deaths.
	localPlayer.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(() => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true && steadyHeld) {
			clearAllSteady();
		}
	});
	localPlayer.CharacterAdded.Connect((char) => {
		if (steadyHeld) {
			clearAllSteady();
		}
		const hum = char.WaitForChild("Humanoid", 5);
		if (hum !== undefined && hum.IsA("Humanoid")) {
			hum.Died.Connect(() => {
				if (steadyHeld) {
					clearAllSteady();
				}
			});
		}
	});

	CombatAction.OnClientEvent.Connect((vfxType: unknown, arg1?: unknown, arg2?: unknown) => {
		if (vfxType === SLAP_HIT_ACTION_NAME && typeIs(arg1, "Vector3")) {
			// Server-confirmed stun contact cue for everyone; SlapHitVfxController
			// handles the body-following Studio particle burst and CharacterSoundController
			// handles goofySlapSound.
			splashVfx(arg1, Color3.fromRGB(255, 236, 170), 5.5);
			AudioController.play("SlapHit");
		} else if (vfxType === "SlapSwing" && typeIs(arg2, "Vector3")) {
			if (arg1 !== localPlayer) {
				if (typeIs(arg1, "Instance") && arg1.IsA("Player")) {
					CharacterCarryAnimator.TriggerSlapSwing(arg1);
				}
				splashVfx(arg2, Color3.fromRGB(255, 255, 255), 3.0);
				AudioController.play("SlapSwing", 1.25);
			}
		} else if (vfxType === "BumpImpact" && typeIs(arg1, "Vector3")) {
			const sev = typeIs(arg2, "number") ? arg2 : 0.6;
			splashVfx(arg1, Color3.fromRGB(255, 244, 186), math.clamp(3.6 + sev * 3.0, 3.6, 7.2));
			AudioController.play("Bump");
		}
	});

	SoupUpdate.OnClientEvent.Connect((_pct?: unknown, spillAmt?: unknown, eliminated?: unknown, qualified?: unknown) => {
		if (qualified === true) {
			AudioController.play("Qualify");
		} else if (eliminated === true) {
			AudioController.play("Eliminated");
		} else if (typeIs(spillAmt, "number") && spillAmt > 0) {
			AudioController.play("SoupSpill");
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
				contextSteady = state === true;
				syncSteady();
			});
		}
	}

	userInputService.InputBegan.Connect((input, gameProcessed) => {
		if (gameProcessed) {
			return;
		}
		if (input.KeyCode === Enum.KeyCode.F || input.KeyCode === Enum.KeyCode.ButtonX) {
			doSlap();
		} else if (input.KeyCode === Enum.KeyCode.E || input.KeyCode === Enum.KeyCode.ButtonY) {
			doUsePower();
		} else if (input.KeyCode === Enum.KeyCode.H) {
			doToggleHand();
		} else if (input.KeyCode === Enum.KeyCode.LeftShift) {
			shiftSteady = true;
			syncSteady();
		} else if (input.KeyCode === Enum.KeyCode.G) {
			gSteady = true;
			syncSteady();
		} else if (input.KeyCode === Enum.KeyCode.ButtonL2) {
			gamepadSteady = true;
			syncSteady();
		}
	});

	userInputService.InputEnded.Connect((input) => {
		if (input.KeyCode === Enum.KeyCode.LeftShift) {
			shiftSteady = false;
			syncSteady();
		} else if (input.KeyCode === Enum.KeyCode.G) {
			gSteady = false;
			syncSteady();
		} else if (input.KeyCode === Enum.KeyCode.ButtonL2) {
			gamepadSteady = false;
			syncSteady();
		}
	});
}
