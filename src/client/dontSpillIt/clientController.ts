// Don't Spill It! Client Controller (client composition root)
//
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.ClientController`
// LocalScript. This module preserves the source startup order (audio, soup
// visuals, carry animation, Gang Beasts locomotion, camera, lobby water, then
// the HUD and Locker UI) and keeps the exact remote names, payloads, attribute
// reads, InputContext action bindings, UserInputService fallback keys, pickup
// prompt billboard, splash VFX, portal status text, and lobby ambience.
//
// The saved place owns `ReplicatedStorage.DontSpillIt.Remotes` and
// `ReplicatedStorage.DontSpillIt.Input.GameplayInput`. This client only waits
// for or reads the existing instances through shared/constants.ts; it never
// creates or renames a remote, InputContext, or InputAction, so the server
// authority and the client controller cannot drift apart on a typo.
//
// The Studio script bound both InputContext actions and the legacy
// UserInputService fallback for the same controls. That overlap is deliberate
// here as well: the fallback keeps controls working when the saved place lacks
// or disables the InputContext, while the InputContext remains the primary
// path. The overlap can dispatch the same action twice on a single press for
// actions without a client cooldown (pickup/drop/hand switch); this port keeps
// the source behaviour rather than redesigning the input contract.
//
// The source's unused `Debris` and `SoundService` service lookups are omitted
// because they had no observable effect.

import { AudioController } from "client/dontSpillIt/audioController";
import { CameraController } from "client/dontSpillIt/cameraController";
import { CharacterCarryAnimator } from "client/dontSpillIt/characterCarryAnimator";
import { GangBeastsController } from "client/dontSpillIt/gangBeastsController";
import { LobbyWaterController } from "client/dontSpillIt/lobbyWaterController";
import { LockerUI } from "client/dontSpillIt/lockerUi";
import type { LockerApi } from "client/dontSpillIt/lockerUi";
import { SoupVisualController } from "client/dontSpillIt/soupVisualController";
import { UIController } from "client/dontSpillIt/uiController";
import type {
	GameStateData,
	LeaderboardEntry,
	ResultsPayload,
	UIControllerApi,
	UIProfileData,
	VoteCounts,
} from "client/dontSpillIt/uiController";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import {
	ACTIVE_MAP_FOLDER_NAME,
	CARRIED_ITEM_DISPLAY_NAME_ATTRIBUTE,
	CARRIED_ITEM_NAME_ATTRIBUTE,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_INPUT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	FROZEN_ATTRIBUTE,
	GAME_STATE_CHANGED_REMOTE_NAME,
	GAMEPLAY_INPUT_BALANCE_ACTION_NAME,
	GAMEPLAY_INPUT_CONTEXT_NAME,
	GAMEPLAY_INPUT_DROP_ACTION_NAME,
	GAMEPLAY_INPUT_PICKUP_ACTION_NAME,
	GAMEPLAY_INPUT_PUNCH_ACTION_NAME,
	GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME,
	GAMEPLAY_INPUT_THROW_ACTION_NAME,
	HUMANOID_ROOT_PART_NAME,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	IS_PICKABLE_ATTRIBUTE,
	ITEM_ID_ATTRIBUTE,
	KITCHEN_LANDMARKS_MODEL_NAME,
	LOBBY_MODEL_NAME,
	LOBBY_REDESIGN_MODEL_NAME,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	PARTICIPATION_STATUS_ATTRIBUTE,
	PICKUP_ACTION_REMOTE_NAME,
	PICKUP_AVAILABLE_ATTRIBUTE,
	PICKUPS_FOLDER_NAME,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	PORTAL_CURTAIN_NAME,
	PORTAL_MARQUEE_BOARD_NAME,
	PORTAL_STATUS_GUI_NAME,
	PORTAL_SUB_LABEL_NAME,
	QUALIFIED_ATTRIBUTE,
	RAGDOLL_STATE_ATTRIBUTE,
	RESULTS_UPDATE_REMOTE_NAME,
	SET_SOUP_HAND_REMOTE_NAME,
	SOUP_ATTRIBUTE,
	SOUP_HAND_ATTRIBUTE,
	SOUP_UPDATE_REMOTE_NAME,
	SPINNING_GIANT_DONUT_NAME,
	TOURNAMENT_PORTAL_MODEL_NAME,
	TOURNAMENT_QUEUED_ATTRIBUTE,
	TRAMPOLINE_ADDONS_FOLDER_NAME,
	TRAMPOLINE_EMBLEM_CORE_NAME,
	TRAMPOLINE_EMBLEM_RING_NAME,
	TRAMPOLINE_INNER_CIRCLE_NAME,
	TRAMPOLINE_MODEL_NAME,
	TRAMPOLINE_REST_Y_ATTRIBUTE,
} from "shared/constants";
import { RAIL_FONT } from "shared/ui/scale";
import { applyElevation } from "shared/ui/shadow";
import { outlineText } from "shared/ui/text";
import { chunkyDarkTheme } from "shared/ui/theme";

const UI_THEME = chunkyDarkTheme();
const players = game.GetService("Players");
const runService = game.GetService("RunService");
const userInputService = game.GetService("UserInputService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");
const tweenService = game.GetService("TweenService");

type SplashVfxFn = (pos: Vector3, color: Color3, scale: number) => void;

// Luau's truthiness rules treat only nil and false as falsy; zero and empty
// strings are truthy. The pickup eligibility checks use `not GetAttribute(...)`
// directly, so translating that to a plain JS truthiness check would disagree
// for a numeric zero attribute. This helper mirrors the Lua rule exactly.
function isLuaTruthy(value: AttributeValue | undefined): boolean {
	return value !== undefined && value !== false;
}

// Attribute reads in the Studio source use `GetAttribute(name) or fallback`.
// The server owns these attributes as strings, and typeIs keeps the port strict
// while still falling back when a partial/older server omits the attribute.
function readStringAttribute(instance: Instance, attribute: string, fallback: string): string {
	const value = instance.GetAttribute(attribute);
	return typeIs(value, "string") ? value : fallback;
}

const dsiFolder = replicatedStorage.WaitForChild(DONT_SPILL_IT_FOLDER_NAME);
const remotesFolder = dsiFolder.WaitForChild(DONT_SPILL_IT_REMOTES_FOLDER_NAME);

function getRemoteEvent(name: string): RemoteEvent {
	const remote = remotesFolder.WaitForChild(name);
	assert(remote.IsA("RemoteEvent"), `Expected RemoteEvent at DontSpillIt.Remotes.${name}`);
	return remote;
}

const GameStateChanged = getRemoteEvent(GAME_STATE_CHANGED_REMOTE_NAME);
const MapVoteUpdate = getRemoteEvent(MAP_VOTE_UPDATE_REMOTE_NAME);
const SoupUpdate = getRemoteEvent(SOUP_UPDATE_REMOTE_NAME);
const CombatAction = getRemoteEvent(COMBAT_ACTION_REMOTE_NAME);
const Notification = getRemoteEvent(NOTIFICATION_REMOTE_NAME);
const ResultsUpdate = getRemoteEvent(RESULTS_UPDATE_REMOTE_NAME);
const PlayerProfileUpdate = getRemoteEvent(PLAYER_PROFILE_UPDATE_REMOTE_NAME);
const SetSoupHand = getRemoteEvent(SET_SOUP_HAND_REMOTE_NAME);
const PickupAction = getRemoteEvent(PICKUP_ACTION_REMOTE_NAME);

let started = false;

// Named entry point so main.client can start this ported client script without
// importing or starting the individual controllers itself. The guard mirrors
// the other ported controllers: the Studio LocalScript ran once, and calling
// the entry point twice must not duplicate input/remote/heartbeat connections.
export function startDontSpillItClient(): void {
	if (started) return;
	started = true;

	// Preserve the Studio startup order: audio first so any immediate sound
	// request has players/wires ready, then the per-frame visual/physics
	// controllers, camera, and finally the lobby water system. `LobbyWaterController`
	// was required after CameraController started in the source; module imports
	// are evaluated at load time, while Start still runs in this exact order.
	AudioController.init();
	SoupVisualController.Start();
	CharacterCarryAnimator.Start();
	GangBeastsController.Start();
	CameraController.start();
	LobbyWaterController.Start();

	const localPlayer = players.LocalPlayer;
	let localPunchReady = 0;
	let localThrowReady = 0;
	let steadyHeld = false;
	let ui: UIControllerApi | undefined = undefined;
	// Kept from the Studio source even though no current call site reads it:
	// the heartbeat still records the nearest pickup model beside its id.
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	let nearestPickupModel: Model | undefined = undefined;
	let nearestPickupId: string | undefined = undefined;
	let spawnSplashVFX: SplashVfxFn | undefined = undefined;

	const doSelectHand = (handSide: string): void => {
		if (handSide !== "Left" && handSide !== "Right") return;
		SetSoupHand.FireServer(handSide);
	};

	const doToggleHand = (): void => {
		const cur = readStringAttribute(localPlayer, SOUP_HAND_ATTRIBUTE, "Right");
		doSelectHand(cur === "Right" ? "Left" : "Right");
	};

	const doPickup = (): void => {
		if (nearestPickupId !== undefined) {
			PickupAction.FireServer("Pickup", nearestPickupId);
		}
	};

	const doDrop = (): void => {
		const carried = readStringAttribute(localPlayer, CARRIED_ITEM_NAME_ATTRIBUTE, "");
		if (carried !== "") {
			PickupAction.FireServer("Drop");
		}
	};

	const doPunch = (): void => {
		const now = os.clock();
		if (now < localPunchReady) return;
		localPunchReady = now + DontSpillItConfig.PUNCH_COOLDOWN;
		CombatAction.FireServer("Punch");
		if (ui !== undefined) ui.StartCooldown("Punch", DontSpillItConfig.PUNCH_COOLDOWN);
	};

	const doThrow = (): void => {
		const char = localPlayer.Character;
		const hrpInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
		const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
		const aim =
			hrp !== undefined ? hrp.CFrame.LookVector.add(new Vector3(0, 0.14, 0)).Unit : new Vector3(-1, 0.14, 0).Unit;

		// If carrying a physical object in the free hand, throw that object!
		const carried = readStringAttribute(localPlayer, CARRIED_ITEM_NAME_ATTRIBUTE, "");
		if (carried !== "") {
			PickupAction.FireServer("Throw", aim);
			if (ui !== undefined) ui.StartCooldown("Throw", 0.5);
			return;
		}

		const now = os.clock();
		if (now < localThrowReady) return;
		localThrowReady = now + DontSpillItConfig.THROW_COOLDOWN;
		CombatAction.FireServer("Throw", aim);
		if (ui !== undefined) ui.StartCooldown("Throw", DontSpillItConfig.THROW_COOLDOWN);
	};

	const setSteady = (active: boolean): void => {
		if (steadyHeld === active) return;
		steadyHeld = active;
		CombatAction.FireServer("Steady", active);
		if (ui !== undefined) ui.SetSteadyVisual(active);
	};

	let locker: LockerApi | undefined = undefined;

	// Build returns the HUD API; `ui` stays in the closure for the input
	// callbacks above, while post-build handlers use the non-optional `uiApi`
	// directly so every source `if ui then` guard stays unnecessary only where
	// the HUD is guaranteed to exist.
	const uiApi = UIController.Build({
		OnPunch: doPunch,
		OnThrow: doThrow,
		OnSteady: setSteady,
		OnSelectHand: doSelectHand,
		OnPickup: doPickup,
		OnDrop: doDrop,
		OnOpenCosmetics: () => {
			if (locker !== undefined) locker.Open();
		},
		OnToggleMute: (muted) => {
			AudioController.setMuted(muted);
		},
		OnPlayPressed: () => {
			AudioController.play("VoteClick", 1.15);
			if (locker !== undefined) locker.Close();
		},
		OnUIClick: () => {
			AudioController.play("VoteClick");
		},
	});
	ui = uiApi;
	locker = LockerUI.Build();

	localPlayer.GetAttributeChangedSignal(RAGDOLL_STATE_ATTRIBUTE).Connect(() => {
		uiApi.SetRagdollState(readStringAttribute(localPlayer, RAGDOLL_STATE_ATTRIBUTE, "Disabled"));
	});

	// Keep Top-Center Tournament Opt-In / AFK bar & 3D Portal Marquee in live sync!
	const onParticipationChanged = (): void => {
		uiApi.RefreshParticipation(true);
		if (localPlayer.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true) {
			AudioController.play("QueueConfirm");
		}
	};
	localPlayer.GetAttributeChangedSignal(TOURNAMENT_QUEUED_ATTRIBUTE).Connect(onParticipationChanged);
	localPlayer.GetAttributeChangedSignal(IN_TOURNAMENT_ATTRIBUTE).Connect(() => {
		uiApi.RefreshParticipation(false);
	});
	localPlayer.GetAttributeChangedSignal(IN_KITCHEN_ATTRIBUTE).Connect(() => {
		uiApi.RefreshParticipation(false);
	});
	localPlayer.GetAttributeChangedSignal(PARTICIPATION_STATUS_ATTRIBUTE).Connect(() => {
		uiApi.RefreshParticipation(false);
	});

	let lastCarriedForFeedback = "";
	const syncHandUI = (): void => {
		const hand = readStringAttribute(localPlayer, SOUP_HAND_ATTRIBUTE, "Right");
		const carried = readStringAttribute(localPlayer, CARRIED_ITEM_NAME_ATTRIBUTE, "");
		uiApi.SetHandState(hand, carried);

		// Crisp audio & visual pop feedback on Pickup / Drop!
		if (carried !== lastCarriedForFeedback) {
			const char = localPlayer.Character;
			const hrpInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
			const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
			if (carried !== "" && lastCarriedForFeedback === "") {
				AudioController.play("Pickup");
				if (hrp !== undefined && spawnSplashVFX !== undefined) {
					spawnSplashVFX(hrp.Position.add(hrp.CFrame.LookVector.mul(1.8)), Color3.fromRGB(98, 242, 108), 3.4);
				}
			} else if (carried === "" && lastCarriedForFeedback !== "") {
				AudioController.play("Drop");
			}
			lastCarriedForFeedback = carried;
		}
	};
	syncHandUI();
	localPlayer.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(() => {
		AudioController.play("VoteClick", 1.15);
		syncHandUI();
	});
	localPlayer.GetAttributeChangedSignal(CARRIED_ITEM_NAME_ATTRIBUTE).Connect(syncHandUI);

	uiApi.SetInputHints(userInputService.PreferredInput);
	userInputService.GetPropertyChangedSignal("PreferredInput").Connect(() => {
		uiApi.SetInputHints(userInputService.PreferredInput);
	});

	const inputFolder = dsiFolder.FindFirstChild(DONT_SPILL_IT_INPUT_FOLDER_NAME);
	const gameplayCtx = inputFolder?.FindFirstChild(GAMEPLAY_INPUT_CONTEXT_NAME);
	if (gameplayCtx !== undefined) {
		const punchAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_PUNCH_ACTION_NAME);
		const throwAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_THROW_ACTION_NAME);
		const balanceAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_BALANCE_ACTION_NAME);
		const switchAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME);
		const pickupAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_PICKUP_ACTION_NAME);
		const dropAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_DROP_ACTION_NAME);
		if (punchAct !== undefined && punchAct.IsA("InputAction")) punchAct.Pressed.Connect(doPunch);
		if (throwAct !== undefined && throwAct.IsA("InputAction")) throwAct.Pressed.Connect(doThrow);
		if (switchAct !== undefined && switchAct.IsA("InputAction")) switchAct.Pressed.Connect(doToggleHand);
		if (pickupAct !== undefined && pickupAct.IsA("InputAction")) pickupAct.Pressed.Connect(doPickup);
		if (dropAct !== undefined && dropAct.IsA("InputAction")) dropAct.Pressed.Connect(doDrop);
		if (balanceAct !== undefined && balanceAct.IsA("InputAction")) {
			balanceAct.StateChanged.Connect((state) => {
				setSteady(state === true);
			});
		}
	}

	userInputService.InputBegan.Connect((input, gp) => {
		if (gp) return;
		if (input.KeyCode === Enum.KeyCode.F || input.KeyCode === Enum.KeyCode.ButtonX) {
			doPunch();
		} else if (input.KeyCode === Enum.KeyCode.E || input.KeyCode === Enum.KeyCode.ButtonY) {
			doThrow();
		} else if (input.KeyCode === Enum.KeyCode.H) {
			doToggleHand();
		} else if (input.KeyCode === Enum.KeyCode.Q) {
			doPickup();
		} else if (input.KeyCode === Enum.KeyCode.G) {
			doDrop();
		} else if (input.KeyCode === Enum.KeyCode.LeftShift || input.KeyCode === Enum.KeyCode.ButtonL2) {
			setSteady(true);
		}
	});
	userInputService.InputEnded.Connect((input) => {
		if (input.KeyCode === Enum.KeyCode.LeftShift || input.KeyCode === Enum.KeyCode.ButtonL2) {
			setSteady(false);
		}
	});

	// World-space floating Pickup Prompt for the nearest eligible kitchen object (clean & zero clutter!)
	const promptBillboard = new Instance("BillboardGui");
	promptBillboard.Name = "PickupPromptBillboard";
	promptBillboard.Size = new UDim2(0, 178, 0, 44);
	promptBillboard.StudsOffset = new Vector3(0, 1.85, 0);
	promptBillboard.AlwaysOnTop = true;
	promptBillboard.Enabled = false;

	const promptFrame = new Instance("Frame");
	promptFrame.Name = "PromptSurface";
	promptFrame.Size = new UDim2(1, 0, 1, 0);
	promptFrame.BackgroundColor3 = UI_THEME.paint.panel.color;
	promptFrame.BorderSizePixel = 0;
	promptFrame.Parent = promptBillboard;
	const pfCorner = new Instance("UICorner");
	pfCorner.CornerRadius = new UDim(0, 10);
	pfCorner.Parent = promptFrame;
	const pfStroke = new Instance("UIStroke");
	pfStroke.Thickness = 4;
	pfStroke.Color = UI_THEME.colors.outline;
	pfStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border;
	pfStroke.Parent = promptFrame;
	const pfSheen = new Instance("UIGradient");
	pfSheen.Color = new ColorSequence(Color3.fromRGB(255, 255, 255), Color3.fromRGB(214, 218, 232));
	pfSheen.Rotation = 90;
	pfSheen.Parent = promptFrame;
	applyElevation(promptFrame, "control");

	const promptLabel = new Instance("TextLabel");
	promptLabel.Name = "PromptText";
	promptLabel.Size = new UDim2(1, -12, 1, 0);
	promptLabel.Position = new UDim2(0, 6, 0, 0);
	promptLabel.BackgroundTransparency = 1;
	promptLabel.Text = "[Q] PICK UP";
	promptLabel.Font = RAIL_FONT;
	promptLabel.TextSize = 14;
	promptLabel.TextColor3 = UI_THEME.colors.textPrimary;
	promptLabel.TextXAlignment = Enum.TextXAlignment.Center;
	promptLabel.TextYAlignment = Enum.TextYAlignment.Center;
	promptLabel.Parent = promptFrame;
	outlineText(promptLabel);

	promptBillboard.Parent = localPlayer.WaitForChild("PlayerGui");

	let scanAccum = 0;
	let lbAccum = 0;
	runService.Heartbeat.Connect((dt) => {
		lbAccum += dt;
		if (lbAccum >= 0.25) {
			lbAccum = 0;
			const list: Array<LeaderboardEntry> = [];
			for (const plr of players.GetPlayers()) {
				const soupAttr = plr.GetAttribute(SOUP_ATTRIBUTE);
				const soup = typeIs(soupAttr, "number") ? soupAttr : 100;
				list.push({
					UserId: plr.UserId,
					Name: plr.DisplayName,
					Soup: math.floor(soup + 0.5),
					Qualified: plr.GetAttribute(QUALIFIED_ATTRIBUTE) === true,
					Eliminated: plr.GetAttribute(ELIMINATED_ATTRIBUTE) === true,
					IsLocal: plr === localPlayer,
				});
			}
			// roblox-ts maps Array.sort to Lua's table.sort comparator, which
			// takes a "comes before" boolean rather than the web comparator's
			// negative/positive number, so the Studio comparator carries over
			// verbatim instead of being rewritten into subtraction math.
			list.sort((a, b) => {
				if (a.Qualified !== b.Qualified) return a.Qualified;
				if (a.Eliminated !== b.Eliminated) return !a.Eliminated;
				if (a.Soup !== b.Soup) return a.Soup > b.Soup;
				return a.Name < b.Name;
			});
			uiApi.UpdateLeaderboard(list);
		}

		scanAccum += dt;
		if (scanAccum < 0.08) return;
		scanAccum = 0;

		const char = localPlayer.Character;
		const hrpInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
		const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
		const hum = char?.FindFirstChildOfClass("Humanoid");
		const carried = readStringAttribute(localPlayer, CARRIED_ITEM_NAME_ATTRIBUTE, "");
		const canPick =
			char !== undefined &&
			hrp !== undefined &&
			hum !== undefined &&
			hum.Health > 0 &&
			localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true &&
			!isLuaTruthy(localPlayer.GetAttribute(FROZEN_ATTRIBUTE)) &&
			!isLuaTruthy(localPlayer.GetAttribute(ELIMINATED_ATTRIBUTE)) &&
			!isLuaTruthy(localPlayer.GetAttribute(QUALIFIED_ATTRIBUTE)) &&
			carried === "";

		let bestModel: Model | undefined = undefined;
		let bestId: string | undefined = undefined;
		let bestName: string | undefined = undefined;
		let bestDist = 11.5;
		if (canPick && char !== undefined && hrp !== undefined) {
			const activeMap = workspace.FindFirstChild(ACTIVE_MAP_FOLDER_NAME);
			const activeMapChildren = activeMap !== undefined ? activeMap.GetChildren() : [];
			// Luau's `[1]` on GetChildren() is roblox-ts's 0-based `[0]`.
			const mapModel: Instance | undefined = activeMapChildren[0];
			const pickupsFolder = mapModel?.FindFirstChild(PICKUPS_FOLDER_NAME);
			if (pickupsFolder !== undefined) {
				const params = new RaycastParams();
				params.FilterType = Enum.RaycastFilterType.Exclude;
				params.RespectCanCollide = true;
				params.FilterDescendantsInstances = [char, pickupsFolder];

				for (const item of pickupsFolder.GetChildren()) {
					if (
						item.IsA("Model") &&
						isLuaTruthy(item.GetAttribute(IS_PICKABLE_ATTRIBUTE)) &&
						item.GetAttribute(PICKUP_AVAILABLE_ATTRIBUTE) === true
					) {
						const root = item.PrimaryPart;
						if (root !== undefined) {
							const dist = root.Position.sub(hrp.Position).Magnitude;
							if (dist < bestDist) {
								const origin = hrp.Position.add(new Vector3(0, 1.2, 0));
								const delta = root.Position.add(new Vector3(0, 0.35, 0)).sub(origin);
								const res = workspace.Raycast(origin, delta, params);
								// Mirrors the source's `res and res.Instance and
								// res.Instance.CanCollide` guard; the installed
								// typings make Instance non-optional, but keeping
								// the explicit undefined check guards terrain or
								// future shape changes at runtime.
								const hitInstance: BasePart | undefined = res !== undefined ? res.Instance : undefined;
								if (hitInstance === undefined || !hitInstance.CanCollide) {
									bestDist = dist;
									bestModel = item;
									const itemIdAttr = item.GetAttribute(ITEM_ID_ATTRIBUTE);
									bestId = typeIs(itemIdAttr, "string") ? itemIdAttr : undefined;
									const displayNameAttr = item.GetAttribute(CARRIED_ITEM_DISPLAY_NAME_ATTRIBUTE);
									bestName = typeIs(displayNameAttr, "string") ? displayNameAttr : "Object";
								}
							}
						}
					}
				}
			}
		}

		nearestPickupModel = bestModel;
		nearestPickupId = bestId;
		const bestPrimary = bestModel !== undefined ? bestModel.PrimaryPart : undefined;
		if (bestModel !== undefined && bestPrimary !== undefined) {
			promptBillboard.Adornee = bestPrimary;
			promptBillboard.Enabled = true;
			promptLabel.Text = "[Q] " + (bestName ?? "PICK UP");
			uiApi.SetNearbyPickup(bestName);
		} else {
			promptBillboard.Enabled = false;
			promptBillboard.Adornee = undefined;
			uiApi.SetNearbyPickup(undefined);
		}
	});

	let activeSplashCount = 0;
	const splashVfx: SplashVfxFn = (pos, color, scale) => {
		if (activeSplashCount >= 6) return; // Prevent excessive overlapping VFX during group brawls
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
	// Assigned only after the heartbeat hookup in the Studio script. Keeping the
	// late assignment preserves the initial `syncHandUI()` behaviour where a
	// pre-existing carried item cannot spawn a splash before this function
	// exists; later handlers use the non-optional local alias.
	spawnSplashVFX = splashVfx;

	let lastCountdownNum: number | undefined = -1;
	GameStateChanged.OnClientEvent.Connect((state: GameStateData) => {
		uiApi.UpdateState(state);
		if (locker !== undefined) {
			// LockerUI's ported SetPhase takes a string; the Studio script could
			// pass nil, which behaves like a non-lobby phase. Empty string keeps
			// that same close behaviour under strict typing.
			locker.SetPhase(state.Phase ?? "");
		}
		if (
			state.Phase === "COUNTDOWN" &&
			localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true &&
			state.Timer !== lastCountdownNum
		) {
			lastCountdownNum = state.Timer;
			AudioController.play("CountdownTick");
		} else if (
			state.Phase === "ROUND_ACTIVE" &&
			localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true &&
			lastCountdownNum !== -1
		) {
			lastCountdownNum = -1;
			AudioController.play("RoundStart");
		}
		if (state.Phase !== "ROUND_ACTIVE" && steadyHeld) {
			setSteady(false);
		}
		// Update 3D Lobby Tournament Portal Marquee text live!
		const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
		const redesign = lobby?.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME);
		const portal = redesign?.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME);
		const board = portal?.FindFirstChild(PORTAL_MARQUEE_BOARD_NAME);
		const sgui = board?.FindFirstChild(PORTAL_STATUS_GUI_NAME);
		const subLbl = sgui?.FindFirstChild(PORTAL_SUB_LABEL_NAME);
		if (subLbl !== undefined && subLbl.IsA("TextLabel")) {
			const q = state.QueuedCount ?? 0;
			if (state.Phase === "ROUND_ACTIVE" || state.Phase === "COUNTDOWN") {
				subLbl.Text = string.format(
					"ROUND %d/%d LIVE  •  QUEUED FOR NEXT: %d",
					state.Round ?? 1,
					state.TotalRounds ?? 3,
					q,
				);
			} else if ((state.Timer ?? 0) > 0) {
				subLbl.Text = string.format("QUEUED: %d  •  STARTS IN %ds!", q, state.Timer ?? 0);
			} else {
				subLbl.Text = string.format("QUEUED: %d  •  STEP ON PAD OR CLICK TOP BAR!", q);
			}
		}
	});

	MapVoteUpdate.OnClientEvent.Connect((counts: VoteCounts) => {
		uiApi.UpdateVotes(counts);
	});
	PlayerProfileUpdate.OnClientEvent.Connect((prof: UIProfileData) => {
		if (locker !== undefined) locker.SetProfile(prof);
		uiApi.SetProfile(prof);
	});

	SoupUpdate.OnClientEvent.Connect((pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean) => {
		uiApi.UpdateSoup(pct, spillDelta, eliminated, qualified);
		if (qualified) {
			AudioController.play("Qualify");
			uiApi.ShowMilestoneBanner("QUALIFIED!", Color3.fromRGB(88, 244, 102));
		} else if (eliminated) {
			AudioController.play("Eliminated");
			uiApi.ShowMilestoneBanner("SPILLED OUT!", Color3.fromRGB(255, 86, 58));
		} else if (spillDelta !== undefined && spillDelta >= 2) {
			AudioController.play("SoupSpill");
		}
	});

	Notification.OnClientEvent.Connect((msg: string, kind?: string) => {
		uiApi.PushToast(msg, kind);
		if (kind === "Checkpoint") {
			AudioController.play("Checkpoint");
			const [startIndex] = string.find(msg, "Checkpoint");
			if (startIndex !== undefined) {
				uiApi.ShowMilestoneBanner("CHECKPOINT REACHED!", Color3.fromRGB(255, 224, 56));
			}
		}
	});

	ResultsUpdate.OnClientEvent.Connect((payload: ResultsPayload) => {
		uiApi.ShowResults(payload);
		if (payload.IsTournamentEnd) {
			AudioController.play("TournamentWin");
		}
	});

	CombatAction.OnClientEvent.Connect((vfxType: unknown, arg1?: unknown, arg2?: unknown, arg3?: unknown) => {
		if (vfxType === "PunchHit" && typeIs(arg1, "Vector3")) {
			splashVfx(arg1, Color3.fromRGB(255, 220, 48), 6.5);
			AudioController.play("PunchHit");
		} else if (vfxType === "BumpImpact" && typeIs(arg1, "Vector3")) {
			const sev = typeIs(arg2, "number") ? arg2 : 0.6;
			splashVfx(arg1, Color3.fromRGB(255, 244, 186), math.clamp(3.6 + sev * 3.0, 3.6, 7.2));
			AudioController.play("Bump");
		} else if (vfxType === "ThrowLaunch" && typeIs(arg2, "Vector3")) {
			AudioController.play("ThrowWhoosh");
		} else if (vfxType === "TomatoSplash" && typeIs(arg1, "Vector3")) {
			splashVfx(arg1, Color3.fromRGB(242, 68, 28), 8.5);
			AudioController.play("TomatoSplash");
		} else if (vfxType === "ItemSplash" && typeIs(arg1, "Vector3")) {
			const col = typeIs(arg2, "Color3") ? arg2 : Color3.fromRGB(248, 198, 48);
			const rad = typeIs(arg3, "number") ? arg3 : 8.5;
			splashVfx(arg1, col, rad);
			AudioController.play("TomatoSplash");
		} else if (vfxType === "PunchSwing" && typeIs(arg2, "Vector3")) {
			splashVfx(arg2, Color3.fromRGB(255, 255, 255), 3.0);
			AudioController.play("ThrowWhoosh", 1.25);
		} else if (vfxType === "TrampolineLaunch" && typeIs(arg1, "number")) {
			// Client-owned instant upward trampoline bounce (100% independent of Gang Beasts physics!)
			const launchVelocity = arg1;
			const char = localPlayer.Character;
			const hum = char?.FindFirstChildOfClass("Humanoid");
			const hrpInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
			const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
			if (hum !== undefined && hrp !== undefined && hum.Health > 0) {
				// Brief 0.06s compression dip beat before launching skyward!
				task.delay(0.06, () => {
					if (hum.Parent !== undefined && hrp.Parent !== undefined && hum.Health > 0) {
						const cur = hrp.AssemblyLinearVelocity;
						hrp.AssemblyLinearVelocity = new Vector3(cur.X, launchVelocity, cur.Z);
						hum.ChangeState(Enum.HumanoidStateType.Freefall);
					}
				});
			}
		} else if (vfxType === "TrampolineVFX" && typeIs(arg1, "Vector3")) {
			const streak = typeIs(arg2, "number") ? arg2 : 1;
			AudioController.play("TrampolineBounce", 0.94 + streak * 0.14);
			const col = streak >= 3 ? Color3.fromRGB(255, 212, 48) : Color3.fromRGB(72, 224, 255);
			splashVfx(arg1, col, 6.2 + streak * 1.4);

			// Springy visual mat compression & Elastic bounce-back on Trampoline!
			const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
			const tramp = lobby?.FindFirstChild(TRAMPOLINE_MODEL_NAME);
			if (tramp !== undefined) {
				const partsToBounce: Array<BasePart> = [];
				const ic = tramp.FindFirstChild(TRAMPOLINE_INNER_CIRCLE_NAME);
				if (ic !== undefined && ic.IsA("BasePart")) partsToBounce.push(ic);
				const addons = tramp.FindFirstChild(TRAMPOLINE_ADDONS_FOLDER_NAME);
				if (addons !== undefined) {
					for (const nm of [TRAMPOLINE_EMBLEM_RING_NAME, TRAMPOLINE_EMBLEM_CORE_NAME]) {
						const p = addons.FindFirstChild(nm);
						if (p !== undefined && p.IsA("BasePart")) partsToBounce.push(p);
					}
				}
				for (const p of partsToBounce) {
					const restYAttr = p.GetAttribute(TRAMPOLINE_REST_Y_ATTRIBUTE);
					const restY = typeIs(restYAttr, "number") ? restYAttr : p.Position.Y;
					p.SetAttribute(TRAMPOLINE_REST_Y_ATTRIBUTE, restY);
					const dip = 0.72 + streak * 0.14;
					const downCF = new CFrame(p.Position.X, restY - dip, p.Position.Z).mul(
						p.CFrame.sub(p.CFrame.Position),
					);
					const upCF = new CFrame(p.Position.X, restY, p.Position.Z).mul(p.CFrame.sub(p.CFrame.Position));
					const tDown = tweenService.Create(
						p,
						new TweenInfo(0.075, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
						{ CFrame: downCF },
					);
					tDown.Play();
					task.delay(0.075, () => {
						if (p.Parent !== undefined) {
							tweenService
								.Create(p, new TweenInfo(0.44, Enum.EasingStyle.Elastic, Enum.EasingDirection.Out), {
									CFrame: upCF,
								})
								.Play();
						}
					});
				}
			}
		}
	});

	// Lightweight Lobby Animated Details (gentle spinning Giant Donut & glowing Portal pulse; zero cost during obby!)
	runService.RenderStepped.Connect((dt) => {
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) === true) return;
		const lobby = workspace.FindFirstChild(LOBBY_MODEL_NAME);
		const redesign = lobby?.FindFirstChild(LOBBY_REDESIGN_MODEL_NAME);
		if (redesign === undefined) return;
		const t = os.clock();
		const lm = redesign.FindFirstChild(KITCHEN_LANDMARKS_MODEL_NAME);
		const donut = lm?.FindFirstChild(SPINNING_GIANT_DONUT_NAME);
		if (donut !== undefined && donut.IsA("Model") && donut.PrimaryPart !== undefined) {
			donut.PivotTo(donut.GetPivot().mul(CFrame.Angles(0, dt * 0.45, 0)));
		}
		const portal = redesign.FindFirstChild(TOURNAMENT_PORTAL_MODEL_NAME);
		const curtain = portal?.FindFirstChild(PORTAL_CURTAIN_NAME);
		if (curtain !== undefined && curtain.IsA("BasePart")) {
			curtain.Transparency = 0.32 + math.sin(t * 2.8) * 0.12;
		}
	});
}
