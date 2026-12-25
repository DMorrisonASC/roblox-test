// Don't Spill It! Client Controller (client composition root)
//
// Ported from the Studio-only `StarterPlayerScripts.DontSpillIt.ClientController`
// LocalScript. This module preserves the source startup order (audio, soup
// visuals, carry animation, Gang Beasts locomotion, camera, lobby water, then
// the Fusion HUD and overlays) and keeps the exact remote names, payloads, attribute
// reads, InputContext action bindings, UserInputService fallback keys, splash
// VFX, portal status text, and lobby ambience. The pickup prompt billboard and
// the pickup/throw/drop free-hand controls were removed with those systems;
// the Slap action reuses the existing SlapAction InputAction (F / ButtonX) and
// the `CombatAction` remote string channel.
//
// The server bootstrap owns and ensures `ReplicatedStorage.DontSpillIt.Remotes`;
// `ReplicatedStorage.DontSpillIt.Input.GameplayInput` remains place-owned. This
// client only waits for or reads the replicated instances through
// shared/constants.ts; it never creates or renames a remote, InputContext, or
// InputAction, so the server authority and the client controller cannot drift
// apart on a typo.
//
// The Studio script bound both InputContext actions and the legacy
// UserInputService fallback for the same controls. That overlap is deliberate
// here as well: the fallback keeps controls working when the saved place lacks
// or disables the InputContext, while the InputContext remains the primary
// path. The overlap can dispatch the same action twice on a single press for
// actions without a client cooldown (hand switch); this port keeps the source
// behaviour rather than redesigning the input contract.
//
// The source's unused `Debris` and `SoundService` service lookups are omitted
// because they had no observable effect.

import { AudioController } from "client/dontSpillIt/audioController";
import { CharacterSoundController } from "client/dontSpillIt/characterSoundController";
import { PhaseMusicController } from "client/dontSpillIt/phaseMusicController";
import { CameraController } from "client/dontSpillIt/cameraController";
import { CharacterCarryAnimator } from "client/dontSpillIt/characterCarryAnimator";
import { GangBeastsController } from "client/dontSpillIt/gangBeastsController";
import { JumpWindVfxController } from "client/dontSpillIt/jumpWindVfxController";
import * as LobbyTextureFallback from "client/dontSpillIt/lobbyTextureFallback";
import { LobbyWaterController } from "client/dontSpillIt/lobbyWaterController";
import { ReversalVfxController } from "client/dontSpillIt/reversalVfxController";
import { ShieldVfxController } from "client/dontSpillIt/shieldVfxController";
import { SlapHitVfxController } from "client/dontSpillIt/slapHitVfxController";
import { BombVfxController } from "client/dontSpillIt/bombVfxController";
import { SmiteVfxController } from "client/dontSpillIt/smiteVfxController";
import { SoupVisualController } from "client/dontSpillIt/soupVisualController";
import { SuperSpeedVfxController } from "client/dontSpillIt/superSpeedVfxController";
import { startGameUi, type UiStore } from "client/ui";
import type { GameStateData, ResultsPayload, VoteCounts } from "client/dontSpillIt/uiController";
import type { LeaderboardRowEntry, PlayerProfileSnapshot } from "client/ui/types";
import { DontSpillItConfig } from "shared/dontSpillIt/config";
import {
	CAST_VOTE_REMOTE_NAME,
	EQUIP_COSMETIC_REMOTE_NAME,
	RETURN_TO_LOBBY_REMOTE_NAME,
	SET_TOURNAMENT_OPT_IN_REMOTE_NAME,
	USE_POWER_REMOTE_NAME,
	COMBAT_ACTION_REMOTE_NAME,
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_INPUT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	ELIMINATED_ATTRIBUTE,
	GAME_STATE_CHANGED_REMOTE_NAME,
	GAMEPLAY_INPUT_BALANCE_ACTION_NAME,
	GAMEPLAY_INPUT_CONTEXT_NAME,
	GAMEPLAY_INPUT_SLAP_ACTION_NAME,
	GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME,
	HUMANOID_ROOT_PART_NAME,
	IN_KITCHEN_ATTRIBUTE,
	IN_TOURNAMENT_ATTRIBUTE,
	PARTICIPATION_STATUS_ATTRIBUTE,
	KITCHEN_LANDMARKS_MODEL_NAME,
	LOBBY_MODEL_NAME,
	LOBBY_REDESIGN_MODEL_NAME,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	PORTAL_CURTAIN_NAME,
	PORTAL_MARQUEE_BOARD_NAME,
	PORTAL_STATUS_GUI_NAME,
	PORTAL_SUB_LABEL_NAME,
	QUALIFIED_ATTRIBUTE,
	RESULTS_UPDATE_REMOTE_NAME,
	SET_SOUP_HAND_REMOTE_NAME,
	SLAP_HIT_ACTION_NAME,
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

const players = game.GetService("Players");
const runService = game.GetService("RunService");
const userInputService = game.GetService("UserInputService");
const replicatedStorage = game.GetService("ReplicatedStorage");
const workspace = game.GetService("Workspace");
const tweenService = game.GetService("TweenService");

type SplashVfxFn = (pos: Vector3, color: Color3, scale: number) => void;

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
const CastVote = getRemoteEvent(CAST_VOTE_REMOTE_NAME);
const EquipCosmetic = getRemoteEvent(EQUIP_COSMETIC_REMOTE_NAME);
const ReturnToLobby = getRemoteEvent(RETURN_TO_LOBBY_REMOTE_NAME);
const SetTournamentOptIn = getRemoteEvent(SET_TOURNAMENT_OPT_IN_REMOTE_NAME);
const UsePower = getRemoteEvent(USE_POWER_REMOTE_NAME);
const SetSoupHand = getRemoteEvent(SET_SOUP_HAND_REMOTE_NAME);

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
	// Phase music starts after the event-audio root exists so its runtime Sound
	// clones live alongside the rest of the client audio under SoundService.
	PhaseMusicController.Start();
	// Character sounds own the per-character footstep clones and the all-client
	// successful-slap cue; start them after the shared audio setup and before the
	// per-frame visual controllers begin.
	CharacterSoundController.Start();
	SoupVisualController.Start();
	CharacterCarryAnimator.Start();
	GangBeastsController.Start();
	CameraController.start();
	LobbyWaterController.Start();
	// The authored lobby package references texture assets owned by another
	// account and not shared with this experience. Start the client-only
	// EditableImage recovery after the lobby water system so it only touches
	// MeshParts whose content fetch actually failed; the saved place and the
	// server-authoritative gameplay state are untouched.
	LobbyTextureFallback.Start();
	// Pure presentation subscribers: read the replicated Shield and Super Speed
	// facts plus the Slap, Smite, Bomb, per-jump Super Jump, and Reversal swap
	// facts, then play the Studio-authored templates; they write no gameplay
	// state and send nothing.
	ShieldVfxController.Start();
	SlapHitVfxController.Start();
	BombVfxController.Start();
	SmiteVfxController.Start();
	JumpWindVfxController.Start();
	SuperSpeedVfxController.Start();
	ReversalVfxController.Start();

	const localPlayer = players.LocalPlayer;
	let localSlapReady = 0;
	let steadyHeld = false;
	let hudSteadyHeld = false;
	let steadySent = false;
	let steadyCoolingDown = false;
	let ui: UiStore | undefined = undefined;
	let spawnSplashVFX: SplashVfxFn | undefined = undefined;

	const doSelectHand = (handSide: string): void => {
		if (handSide !== "Left" && handSide !== "Right") return;
		SetSoupHand.FireServer(handSide);
	};

	const doToggleHand = (): void => {
		const cur = readStringAttribute(localPlayer, SOUP_HAND_ATTRIBUTE, "Right");
		doSelectHand(cur === "Right" ? "Left" : "Right");
	};

	// Pure-server Slap intent. The client only throttles rapid presses and
	// emits a placeholder feedback cue: a local whoosh + small white flash at
	// the attacker's forward point, then the server's SlapHit event confirms
	// actual contacts for everyone. No target is searched and no stun is
	// predicted here; the later hybrid predictor will replace only the local
	// cue/rollback seam, never the server's contact query.
	const doSlap = (): void => {
		const now = os.clock();
		if (now < localSlapReady) return;
		localSlapReady = now + DontSpillItConfig.SLAP_COOLDOWN;
		CombatAction.FireServer("Slap");
		AudioController.play("SlapSwing", 1.25);
		const char = localPlayer.Character;
		const hrpInstance = char?.FindFirstChild(HUMANOID_ROOT_PART_NAME);
		const hrp = hrpInstance !== undefined && hrpInstance.IsA("BasePart") ? hrpInstance : undefined;
		if (hrp !== undefined && spawnSplashVFX !== undefined) {
			spawnSplashVFX(
				hrp.Position.add(hrp.CFrame.LookVector.mul(DontSpillItConfig.SLAP_FORWARD_OFFSET * 0.6)),
				Color3.fromRGB(255, 255, 255),
				3.0,
			);
		}
		ui?.slapCooldownEndsAt.set(localSlapReady);
	};

	// CombatManager throttles Steady transitions, including releases. Sending a
	// release immediately after a quick tap can leave the server slowing the
	// character until the next press. Send the leading edge immediately and
	// coalesce any further changes into the latest intent after its throttle.
	// The HUD still lights up only from the server's SteadyMode attribute.
	const flushSteady = (): void => {
		const desired = steadyHeld || hudSteadyHeld;
		if (steadyCoolingDown || desired === steadySent) return;
		steadySent = desired;
		steadyCoolingDown = true;
		CombatAction.FireServer("Steady", desired);
		task.delay(0.1, () => {
			steadyCoolingDown = false;
			flushSteady();
		});
	};
	const setSteady = (active: boolean): void => {
		steadyHeld = active;
		flushSteady();
	};
	const releaseSteady = (): void => {
		hudSteadyHeld = false;
		setSteady(false);
	};
	userInputService.WindowFocusReleased.Connect(releaseSteady);

	// Both E and the on-screen button express the same intent. Only the server
	// can consume a held power, pick a target or advance the grant timer. In
	// particular a rejected use must leave the icon and cooldown untouched.
	const doUsePower = (): void => {
		UsePower.FireServer();
	};
	const hud = startGameUi({
		triggerSlap: doSlap,
		setSteady: (active) => {
			hudSteadyHeld = active;
			flushSteady();
		},
		selectSoupHand: doSelectHand,
		triggerUsePower: doUsePower,
		setOptIn: (enabled) => SetTournamentOptIn.FireServer(enabled),
		vote: (id) => CastVote.FireServer(id),
		returnToLobby: () => ReturnToLobby.FireServer(),
		equipCosmetic: (category, id) => EquipCosmetic.FireServer(category, id),
	});
	ui = hud;

	localPlayer.GetAttributeChangedSignal(TOURNAMENT_QUEUED_ATTRIBUTE).Connect(() => {
		if (localPlayer.GetAttribute(TOURNAMENT_QUEUED_ATTRIBUTE) === true) AudioController.play("QueueConfirm");
	});
	localPlayer.GetAttributeChangedSignal(SOUP_HAND_ATTRIBUTE).Connect(() => AudioController.play("VoteClick", 1.15));

	const inputFolder = dsiFolder.FindFirstChild(DONT_SPILL_IT_INPUT_FOLDER_NAME);
	const gameplayCtx = inputFolder?.FindFirstChild(GAMEPLAY_INPUT_CONTEXT_NAME);
	if (gameplayCtx !== undefined) {
		const slapAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_SLAP_ACTION_NAME);
		const balanceAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_BALANCE_ACTION_NAME);
		const switchAct = gameplayCtx.FindFirstChild(GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME);
		if (slapAct !== undefined && slapAct.IsA("InputAction")) slapAct.Pressed.Connect(doSlap);
		if (switchAct !== undefined && switchAct.IsA("InputAction")) switchAct.Pressed.Connect(doToggleHand);
		if (balanceAct !== undefined && balanceAct.IsA("InputAction")) {
			balanceAct.StateChanged.Connect((state) => {
				setSteady(state === true);
			});
		}
	}

	userInputService.InputBegan.Connect((input, gp) => {
		if (gp) return;
		if (input.KeyCode === Enum.KeyCode.F || input.KeyCode === Enum.KeyCode.ButtonX) {
			doSlap();
		} else if (input.KeyCode === Enum.KeyCode.E) {
			doUsePower();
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

	let lastLeaders: ReadonlyArray<LeaderboardRowEntry> = [];
	let lbAccum = 0;
	runService.Heartbeat.Connect((dt) => {
		lbAccum += dt;
		if (lbAccum < 0.25) return;
		lbAccum = 0;
		if (localPlayer.GetAttribute(IN_KITCHEN_ATTRIBUTE) !== true) return;
		hud.serverNow.set(workspace.GetServerTimeNow());
		const list: Array<LeaderboardRowEntry> = [];
		for (const plr of players.GetPlayers()) {
			if (plr.GetAttribute(IN_TOURNAMENT_ATTRIBUTE) !== true) continue;
			const soupAttr = plr.GetAttribute(SOUP_ATTRIBUTE);
			const soup = typeIs(soupAttr, "number") ? soupAttr : DontSpillItConfig.MAX_SOUP;
			list.push({
				userId: plr.UserId,
				name: plr.DisplayName,
				soup: math.floor(soup + 0.5),
				qualified: plr.GetAttribute(QUALIFIED_ATTRIBUTE) === true,
				// Sending someone back to the lobby clears their bowl and restores
				// full soup. Their roster membership survives for the next round.
				eliminated:
					plr.GetAttribute(ELIMINATED_ATTRIBUTE) === true ||
					plr.GetAttribute(PARTICIPATION_STATUS_ATTRIBUTE) === "ELIMINATED",
			});
		}
		// roblox-ts maps Array.sort to Lua's table.sort comparator, which
		// takes a "comes before" boolean rather than the web comparator's
		// negative/positive number, so the Studio comparator carries over
		// verbatim instead of being rewritten into subtraction math.
		list.sort((a, b) => {
			if (a.qualified !== b.qualified) return a.qualified;
			if (a.eliminated !== b.eliminated) return !a.eliminated;
			if (a.soup !== b.soup) return a.soup > b.soup;
			return a.name < b.name;
		});
		// Only the three visible rows belong in the Fusion graph. Replacing
		// the array on every clock tick would rebuild the same frames while
		// nothing changed, and a full roster would cover the soup controls.
		const leaders = list.filter((_, index) => index < 3);
		if (
			leaders.size() === lastLeaders.size() &&
			leaders.every((row, i) => {
				const old = lastLeaders[i];
				return (
					old.userId === row.userId &&
					old.name === row.name &&
					old.soup === row.soup &&
					old.qualified === row.qualified &&
					old.eliminated === row.eliminated
				);
			})
		)
			return;
		lastLeaders = leaders;
		hud.leaderboard.set(leaders);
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
	// doSlap and the server-confirmed SlapHit handler read this closure once
	// the bounded splash pool exists; assigning it here keeps their optional
	// guard in place during startup while later handlers use the alias.
	spawnSplashVFX = splashVfx;

	let lastCountdownNum: number | undefined = -1;
	GameStateChanged.OnClientEvent.Connect((state: GameStateData) => {
		hud.updateState(state);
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
		if (state.Phase !== "ROUND_ACTIVE" && (steadyHeld || hudSteadyHeld)) {
			releaseSteady();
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
				subLbl.Text = string.format("QUEUED: %d  •  USE THE AFK TOGGLE BELOW", q);
			}
		}
	});

	MapVoteUpdate.OnClientEvent.Connect((counts: VoteCounts) => {
		hud.mapVotes.set(counts);
	});
	PlayerProfileUpdate.OnClientEvent.Connect((prof: PlayerProfileSnapshot) => {
		hud.playerProfile.set(prof);
	});

	SoupUpdate.OnClientEvent.Connect(
		(_pct?: number, spillDelta?: number, eliminated?: boolean, qualified?: boolean) => {
			// SoupManager also publishes rounded soup and outcome attributes. The
			// HUD subscribes there so delayed audio events cannot rewind the meter.
			if (qualified) {
				AudioController.play("Qualify");
				hud.pushToast("Success", "Qualified!", "You made it to the finish.");
			} else if (eliminated) {
				AudioController.play("Eliminated");
				hud.pushToast("Warning", "Spilled out!", "Your bowl is empty.");
			} else if (spillDelta !== undefined && spillDelta >= 2) {
				AudioController.play("SoupSpill");
			}
		},
	);

	Notification.OnClientEvent.Connect((msg: string, kind?: string) => {
		const success = kind === "Qualified" || kind === "Checkpoint";
		hud.pushToast(
			success ? "Success" : kind === "Eliminated" || kind === "Warning" ? "Warning" : "Info",
			kind ?? "Info",
			msg,
		);
		if (kind === "Checkpoint") AudioController.play("Checkpoint");
	});

	ResultsUpdate.OnClientEvent.Connect((payload: ResultsPayload) => {
		hud.showResults(payload);
		if (payload.IsTournamentEnd) {
			AudioController.play("TournamentWin");
		}
	});

	CombatAction.OnClientEvent.Connect((vfxType: unknown, arg1?: unknown, arg2?: unknown) => {
		if (vfxType === SLAP_HIT_ACTION_NAME && typeIs(arg1, "Vector3")) {
			// Server-confirmed stun contact cue for everyone; this is
			// feedback after the authoritative hit, never a local hit decision.
			splashVfx(arg1, Color3.fromRGB(255, 236, 170), 5.5);
			AudioController.play("SlapHit");
		} else if (vfxType === "SlapSwing" && typeIs(arg2, "Vector3")) {
			// The attacker already played the immediate local cue in doSlap,
			// so the server-broadcast swing is only for other clients.
			if (arg1 !== localPlayer) {
				splashVfx(arg2, Color3.fromRGB(255, 255, 255), 3.0);
				AudioController.play("SlapSwing", 1.25);
			}
		} else if (vfxType === "BumpImpact" && typeIs(arg1, "Vector3")) {
			const sev = typeIs(arg2, "number") ? arg2 : 0.6;
			splashVfx(arg1, Color3.fromRGB(255, 244, 186), math.clamp(3.6 + sev * 3.0, 3.6, 7.2));
			AudioController.play("Bump");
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
