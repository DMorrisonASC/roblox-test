// Central registry for CollectionService tags and Instance attributes. Keeping
// replicated attribute names here prevents the server writer and client reader
// from drifting apart on a string typo, which would otherwise fail silently as
// a missing attribute instead of a compile error.
export const ROUND_PHASE_ATTRIBUTE = "RoundPhase";
export const ROUND_PHASE_ENDS_AT_ATTRIBUTE = "RoundPhaseEndsAt";
export const ROUND_PHASE_PAUSED_ATTRIBUTE = "RoundPhasePaused";
export const ROUND_PHASE_REMAINING_ATTRIBUTE = "RoundPhaseRemaining";

// Replicated coin balance attribute on each Player. Player attributes are
// visible to every client and are present on initial replication, so a client
// joining after the wallet loaded sees the current balance instead of waiting
// for a later change. Only EconomyService writes this attribute.
export const COINS_ATTRIBUTE = "Coins";

// Placeholder. CollectionService tag for any BasePart, including MeshParts
// nested arbitrarily deep under Workspace, that should behave as a trampoline.
// Keeping the tag here prevents the Studio tagging convention and the server
// listener from drifting on a string typo, which would silently disable every
// trampoline in the place.
export const TRAMPOLINE_TAG = "Trampoline";

// ---------------------------------------------------------------------------
// Studio-owned map, course, obstacle, and lobby asset contract.
// All 3D models live in Studio (manually imported into Workspace and
// ServerStorage) rather than Rojo; keeping every expected name, folder,
// prefix, and attribute in this single shared registry ensures server
// services, client ambience, and manual Studio imports agree on the exact
// contract instead of failing silently on a renamed asset.
// ---------------------------------------------------------------------------

// ServerStorage / Workspace map lifecycle folders and default template model.
export const MAPS_STORAGE_FOLDER_NAME = "Maps";
// Read-only display copies live outside Workspace so the course manager never
// discovers them as live obstacles. The count lets clients wait for all parts
// to replicate before taking the single static copy for a ballot.
export const MAP_PREVIEWS_FOLDER_NAME = "MapPreviews";
export const PREVIEW_PART_COUNT_ATTRIBUTE = "PreviewPartCount";
export const ACTIVE_MAP_FOLDER_NAME = "ActiveMap";
export const DEFAULT_MAP_MODEL_NAME = "GiantKitchen";
export const MAP_FALL_OUT_Y_ATTRIBUTE = "FallOutY";

// Course structure folders and key parts inside each map template model
// (e.g. ServerStorage.Maps.GiantKitchen).
export const MAP_START_FINISH_FOLDER_NAME = "StartFinish";
export const MAP_START_SPAWNS_FOLDER_NAME = "StartSpawns";
export const MAP_FINISH_ZONE_NAME = "FinishZone";
export const MAP_COURSE_PATH_FOLDER_NAME = "CoursePath";
export const MAP_OBSTACLES_FOLDER_NAME = "Obstacles";

// Name prefixes scanned by ObstacleService when binding animated hazards and
// checkpoints inside an active map clone.
export const CHECKPOINT_NAME_PREFIX = "PATH_Checkpoint";
export const OBS_SWINGING_PREFIX = "OBS_Swinging";
export const OBS_ROTATING_SPATULA_PREFIX = "OBS_RotatingSpatula";
export const OBS_ROLLING_CAN_PREFIX = "OBS_RollingCan";
export const OBS_MOVING_BOARD_PREFIX = "OBS_MovingCuttingBoard";
export const OBS_SLIDING_KNIFE_PREFIX = "OBS_SlidingKnife";
export const OBS_HAMMER_PRESS_PREFIX = "OBS_HammerPress";
export const OBS_STOVE_BURNER_PREFIX = "OBS_StoveBurner";
export const OBS_SAUCE_PUDDLE_PREFIX = "OBS_SaucePuddle";
export const OBS_BANANA_PEEL_PREFIX = "OBS_BananaPeel";

// SpaceStation's Studio-authored obstacle assemblies are Models made from
// native Parts rather than the single trigger parts used by the older maps.
// These prefixes identify the three moving model families the obstacle
// controller animates and binds as hazards; keeping them here prevents the
// map model names and the server scanner from drifting apart.
export const OBS_SWEEP_ROTOR_PREFIX = "SweepRotor";
export const OBS_IMPELLER_PREFIX = "Impeller";
export const OBS_PISTON_PREFIX = "Piston";
export const OBS_IMPELLER_CAP_NAME = "Drum_002";

// Child part names and attributes read on obstacle models/parts inside
// ServerStorage.Maps.GiantKitchen.Obstacles.
export const OBS_SWINGING_HUB_NAME = "PivotHub";
export const OBS_SWINGING_HEAD_NAME = "HazardHead";
export const OBS_BURNER_FLAME_NAME = "FlameRing";
export const OBS_BURNER_GLOW_NAME = "BurnerGlow";
export const SWING_AXIS_ATTRIBUTE = "SwingAxis";
export const SWING_MAX_DEG_ATTRIBUTE = "MaxDeg";
export const SWING_PHASE_ATTRIBUTE = "Phase";
export const PIVOT_POS_ATTRIBUTE = "PivotPos";
export const HINGE_SIGN_ATTRIBUTE = "HingeSign";
export const START_HOT_ATTRIBUTE = "StartHot";

// Lobby hierarchy names inside Workspace.Lobby (preserved Studio-owned models).
export const LOBBY_MODEL_NAME = "Lobby";
export const LOBBY_SPAWNS_FOLDER_NAME = "lobbySpawns";
export const LOBBY_REDESIGN_MODEL_NAME = "KitchenLobbyRedesign";
export const TOURNAMENT_PORTAL_MODEL_NAME = "TournamentPortal";
export const PORTAL_OPT_IN_PAD_NAME = "PortalOptInPad";
export const PORTAL_CURTAIN_NAME = "PortalCurtain";
export const PORTAL_MARQUEE_BOARD_NAME = "PortalMarqueeBoard";
export const PORTAL_STATUS_GUI_NAME = "PortalStatusGui";
export const PORTAL_SUB_LABEL_NAME = "SubLabel";
export const KITCHEN_LANDMARKS_MODEL_NAME = "KitchenLandmarks";
export const SPINNING_GIANT_DONUT_NAME = "SpinningGiantDonut";

// Lobby trampoline visual/pad hierarchy inside Workspace.Lobby.Trampoline.
export const TRAMPOLINE_MODEL_NAME = "Trampoline";
export const TRAMPOLINE_ADDONS_FOLDER_NAME = "TrampolineAddons";
export const TRAMPOLINE_INNER_CIRCLE_NAME = "InnerCircle";
export const TRAMPOLINE_BOUNCE_PAD_NAME = "BouncePad";
export const TRAMPOLINE_EMBLEM_RING_NAME = "MatEmblemRing";
export const TRAMPOLINE_EMBLEM_CORE_NAME = "MatEmblemCore";
export const TRAMPOLINE_REST_Y_ATTRIBUTE = "RestY";

// Replicated player attribute distinguishing players currently spawned inside
// the active course from players exploring the lobby.
export const IN_KITCHEN_ATTRIBUTE = "InKitchen";

// Placeholder. Dedicated folder and RemoteEvent created by
// LobbyAttractionService under ReplicatedStorage for trampoline mat-compression
// visuals so the map branch does not collide with Studio's DontSpillIt.Remotes
// folder before a shared networking layer is adopted.
export const MAP_REMOTES_FOLDER_NAME = "MapRemotes";
export const TRAMPOLINE_VFX_REMOTE_NAME = "TrampolineVfx";

// ---------------------------------------------------------------------------
// DontSpillIt shared contract. RemoteEvents are code-owned: the server
// bootstrap ensures every DONT_SPILL_IT_REMOTE_NAMES entry under
// ReplicatedStorage.DontSpillIt.Remotes before any manager WaitForChild reads
// one, so a fresh place self-heals instead of hanging at startup. The saved
// place must not contain these RemoteEvents. InputContext/InputActions remain
// place-owned because they carry binding/asset data and are never created by
// code; replicated attributes are runtime instance properties.
// ---------------------------------------------------------------------------

export const DONT_SPILL_IT_FOLDER_NAME = "DontSpillIt";
export const DONT_SPILL_IT_REMOTES_FOLDER_NAME = "Remotes";
export const DONT_SPILL_IT_INPUT_FOLDER_NAME = "Input";
export const GAMEPLAY_INPUT_CONTEXT_NAME = "GameplayInput";
export const GAMEPLAY_INPUT_SLAP_ACTION_NAME = "SlapAction";
export const GAMEPLAY_INPUT_BALANCE_ACTION_NAME = "BalanceAction";
export const GAMEPLAY_INPUT_SWITCH_HAND_ACTION_NAME = "SwitchHandAction";

export const GAME_STATE_CHANGED_REMOTE_NAME = "GameStateChanged";
export const MAP_VOTE_UPDATE_REMOTE_NAME = "MapVoteUpdate";
export const CAST_VOTE_REMOTE_NAME = "CastVote";
export const SOUP_UPDATE_REMOTE_NAME = "SoupUpdate";
export const COMBAT_ACTION_REMOTE_NAME = "CombatAction";
// Action tag on COMBAT_ACTION_REMOTE_NAME broadcast when Smite lands. Payload is
// (casterUserId, candidateUserIds): the caster first, then the full candidate
// list of eligible other players, including shielded candidates. Shielded
// candidates see the strike visually but are filtered from the ragdoll effect
// by IsImmune on the server. Presentation only; no gameplay authority.
export const SMITE_HIT_ACTION_NAME = "SmiteHit";
// Action tag on COMBAT_ACTION_REMOTE_NAME broadcast when a Slap connects.
// Payload is (hitPosition, victimUserId, attackerUserId): the original hit
// position stays first so the existing local splash/audio cue still reads arg1
// as a Vector3, while victimUserId lets the body-following slapHit VFX resolve
// the live character and attackerUserId records attribution. One broadcast per
// slapped victim to all clients; presentation only, no gameplay authority.
export const SLAP_HIT_ACTION_NAME = "SlapHit";
// Bomb contact carries victim first and caster second. Each client reads the
// authored particle count locally so the fact stays independent of the artwork.
export const BOMB_BLAST_ACTION_NAME = "BombBlast";
export const EMIT_COUNT_ATTRIBUTE = "EmitCount";
// Action tag on COMBAT_ACTION_REMOTE_NAME broadcast when a player transitions
// into Roblox's Jumping humanoid state while the server's Super Jump passive
// is active. Payload is (playerUserId) only: clients resolve the live character
// and anchor the Studio "jumpWind" template themselves. This is presentation,
// one broadcast per jump, with no gameplay authority; the server still owns
// the buff bonus and its expiry.
export const JUMP_WIND_ACTION_NAME = "JumpWind";
// Action tag on COMBAT_ACTION_REMOTE_NAME broadcast when Reversal completes a
// successful swap. Payload is (reverserUserId, targetUserId, reverserPreCframe,
// targetPreCframe): both UserIds for attribution and both pre-swap root CFrames
// captured before the teleport. CFrames travel natively through RemoteEvents,
// so no table or position reconstruction is needed. Every client draws both
// portals at the captured world positions; this is presentation only and a
// failed Reversal never broadcasts it.
export const REVERSAL_PORTAL_ACTION_NAME = "ReversalPortal";
export const NOTIFICATION_REMOTE_NAME = "Notification";
export const RESULTS_UPDATE_REMOTE_NAME = "ResultsUpdate";
export const RETURN_TO_LOBBY_REMOTE_NAME = "ReturnToLobby";
export const PLAYER_PROFILE_UPDATE_REMOTE_NAME = "PlayerProfileUpdate";
export const EQUIP_COSMETIC_REMOTE_NAME = "EquipCosmetic";
export const SET_SOUP_HAND_REMOTE_NAME = "SetSoupHand";
export const PHYSICS_IMPULSE_REMOTE_NAME = "PhysicsImpulse";
export const SET_TOURNAMENT_OPT_IN_REMOTE_NAME = "SetTournamentOptIn";
// Future Use button intent: a client fires this with no payload and the server
// validates the held power, rate limit, round eligibility, and effect seam.
export const USE_POWER_REMOTE_NAME = "UsePower";

// Single source of truth for the server bootstrap's remote ensure step. Every
// entry is the exact constant its call sites read, so keeping one list prevents
// adding a WaitForChild for a new remote without also creating it on a fresh
// place (which would hang the server at module load).
export const DONT_SPILL_IT_REMOTE_NAMES = [
	GAME_STATE_CHANGED_REMOTE_NAME,
	MAP_VOTE_UPDATE_REMOTE_NAME,
	CAST_VOTE_REMOTE_NAME,
	SOUP_UPDATE_REMOTE_NAME,
	COMBAT_ACTION_REMOTE_NAME,
	NOTIFICATION_REMOTE_NAME,
	RESULTS_UPDATE_REMOTE_NAME,
	RETURN_TO_LOBBY_REMOTE_NAME,
	PLAYER_PROFILE_UPDATE_REMOTE_NAME,
	EQUIP_COSMETIC_REMOTE_NAME,
	SET_SOUP_HAND_REMOTE_NAME,
	PHYSICS_IMPULSE_REMOTE_NAME,
	SET_TOURNAMENT_OPT_IN_REMOTE_NAME,
	USE_POWER_REMOTE_NAME,
] as const;

export const TOURNAMENT_PHASES = ["INTERMISSION", "MAP_VOTING", "COUNTDOWN", "ROUND_ACTIVE", "RESULTS"] as const;
export type TournamentPhase = (typeof TOURNAMENT_PHASES)[number];
export const TOURNAMENT_PAUSED_ATTRIBUTE = "TournamentPaused";
export const TOURNAMENT_PHASE_ATTRIBUTE = "TournamentPhase";
export const ACTIVE_MAP_THEME_ATTRIBUTE = "ActiveMapTheme";
export const EQUIPPED_BOWL_SKIN_ATTRIBUTE = "EquippedBowlSkin";
export const EQUIPPED_SOUP_STYLE_ATTRIBUTE = "EquippedSoupStyle";
export const EQUIPPED_TRAIL_ATTRIBUTE = "EquippedTrail";
export const EQUIPPED_EMOTE_ATTRIBUTE = "EquippedEmote";
export const WINS_ATTRIBUTE = "Wins";
// Placeholder. Persisted per-player Smite thunder volume multiplier (0-1).
// The setting key is stored inside the profile's AudioSettings map, the
// Player attribute is the single replicated read channel, and the server owns
// every write. Keep all four values in this registry so a second sound setting
// can reuse the same schema/normalization path instead of adding a new channel.
export const SMITE_THUNDER_SETTING_KEY = "smiteThunder";
export const SMITE_THUNDER_DEFAULT_VOLUME = 0.5;
export const SMITE_THUNDER_VOLUME_MIN = 0;
export const SMITE_THUNDER_VOLUME_MAX = 1;
export const SMITE_THUNDER_VOLUME_ATTRIBUTE = "SmiteThunderVolume";
export const IN_TOURNAMENT_ATTRIBUTE = "InTournament";
// Replicated server-computed AFK state on each Player. True while either the
// manual SET AFK override or the inactivity timeout applies; ActivityTracker is
// the only writer. It is the single read channel for other server systems and a
// future HUD, and a late joiner reads the current value directly on join rather
// than replaying a missed change event.
export const AFK_ATTRIBUTE = "Afk";
// Replicated server-computed movement flag on each Player, published by
// ActivityTracker's existing throttled movement poll. True while the player's
// Humanoid.MoveDirection magnitude is above the moving threshold, so pressing
// into a wall still counts as moving even when position displacement stops.
// Clients combine this with SUPER_SPEED_ACTIVE_ATTRIBUTE to show the Super
// Speed trail; it carries no gameplay authority and is session-only.
export const MOVING_ATTRIBUTE = "Moving";
export const TOURNAMENT_QUEUED_ATTRIBUTE = "TournamentQueued";
export const PARTICIPATION_STATUS_ATTRIBUTE = "ParticipationStatus";
export const SOUP_ATTRIBUTE = "Soup";
export const LAST_SPILL_AMOUNT_ATTRIBUTE = "LastSpillAmount";
export const LAST_SPILL_SEQ_ATTRIBUTE = "LastSpillSeq";
export const QUALIFIED_ATTRIBUTE = "Qualified";
export const ELIMINATED_ATTRIBUTE = "Eliminated";
export const SOUP_HAND_ATTRIBUTE = "SoupHand";
export const HELD_HAND_ATTRIBUTE = "HeldHand";
// Replicated held power id on each Player, or the empty string when the player
// holds nothing. The future Use button reads this id and maps it through the
// existing shared/shopConfig.ts catalogue; the server is the only writer.
export const HELD_POWER_ATTRIBUTE = "HeldPower";
// Replicated Workspace:GetServerTimeNow() timestamp when the next power grant
// is ready, or 0 when no round cooldown is active. A client computes remaining
// time against the same synchronized clock; no client timer writes state.
export const POWER_READY_AT_ATTRIBUTE = "PowerReadyAt";
// Replicated presentation fact for the Shield passive: true for exactly as long
// as the server's Shield buff exists. The server's Shield activate/deactivate
// path is the only writer and keeps this attribute in lockstep with IsImmune.
// Clients subscribe to this one attribute to play the Shield VFX; it carries no
// gameplay authority, and reading it never changes immunity.
export const SHIELD_ACTIVE_ATTRIBUTE = "ShieldActive";
// Replicated presentation fact for the Super Speed passive: true for exactly as
// long as the server's Super Speed buff exists. The power activate/deactivate
// path is the only writer; every buff cleanup route (expiry, death, character
// removal, leave, round end, admin clear) ends in deactivate, so the attribute
// cannot outlive the movement bonus. Clients combine it per player with
// MOVING_ATTRIBUTE to draw the trail only while the buffed player is moving.
export const SUPER_SPEED_ACTIVE_ATTRIBUTE = "SuperSpeedActive";
export const STEADY_MODE_ATTRIBUTE = "SteadyMode";
export const FROZEN_ATTRIBUTE = "Frozen";
export const GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE = "GameplayPhysicsActive";
export const RAGDOLL_STATE_ATTRIBUTE = "RagdollState";
export const BALANCE_ATTRIBUTE = "Balance";
export const STUMBLE_DIR_X_ATTRIBUTE = "StumbleDirX";
export const STUMBLE_DIR_Z_ATTRIBUTE = "StumbleDirZ";
export const ACTIVE_RAGDOLL_RIG_ATTRIBUTE = "ActiveRagdollRig";
export const IN_LOBBY_WATER_ATTRIBUTE = "InLobbyWater";
export const SWIM_DIVE_REQUEST_ATTRIBUTE = "SwimDiveRequest";
export const BASE_ANGLE_ATTRIBUTE = "BaseAngle";
export const RAD_FRAC_ATTRIBUTE = "RadFrac";
export const OBSTACLE_AMP_ATTRIBUTE = "Amp";
export const OBSTACLE_SPIN_ATTRIBUTE = "Spin";
export const OBSTACLE_SPIN_DIR_ATTRIBUTE = "SpinDir";
export const OBSTACLE_HIT_PUSH_ATTRIBUTE = "HitPush";
export const OBSTACLE_HIT_LIFT_ATTRIBUTE = "HitLift";
export const OBSTACLE_HIT_SPILL_ATTRIBUTE = "HitSpill";
export const OBSTACLE_HIT_REASON_ATTRIBUTE = "HitReason";

// The Studio DontSpillIt port also reads/writes several place-owned names that
// the earlier map/obstacle registry did not yet carry. They belong in this
// shared registry for the same reason as every other tag and attribute: the
// server and client must not drift on a string typo, which would silently
// disable a hazard, detach a bowl, or stop a water zone animating instead of
// producing a compile error.
export const OBS_LASER_GATE_PREFIX = "OBS_LaserGate";
export const FALL_ZONES_FOLDER_NAME = "FallZones";

// Character rig and Bowl hierarchy names shared by the soup authority, liquid
// visual controller, and carry animator. These are engine/Studio hierarchy
// contracts rather than tunables: renaming one would make the server and client
// disagree about which attachment/part carries the authoritative bowl state.
export const HUMANOID_ROOT_PART_NAME = "HumanoidRootPart";
export const SOUP_BOWL_NAME = "SoupBowl";
export const SOUP_LIQUID_VISUAL_NAME = "SoupLiquidVisual";
export const BOWL_REF_NAME = "BowlRef";
export const SOUP_LIQUID_RENDER_STEP_NAME = "DontSpillIt_SoupLiquid";
export const HOLD_PART_NAMES = ["RightHand", "LeftHand", "Right Arm", "Left Arm"] as const;
export const BOWL_PART_NAMES = ["SoupBowl", "SoupLiquidVisual", "SoupBowlModel"] as const;
export const UPPER_TORSO_NAME = "UpperTorso";
export const HEAD_NAME = "Head";
export const TORSO_NAME = "Torso";

// Constraint names the Gang Beasts locomotion controller creates under the
// local HumanoidRootPart. They are also the cleanup contract used to remove
// leftover constraints from a previous character or script reload, so they
// must be shared by setup and teardown rather than repeated as literals.
export const ROOT_ATTACHMENT_NAME = "GangBeastsRootAtt";
export const MOMENTUM_VELOCITY_NAME = "GangBeastsMomentumVel";
export const TURN_ALIGNMENT_NAME = "GangBeastsTurnAlign";
export const RECOVERY_ALIGNMENT_NAME = "GangBeastsRecoverAlign";

// Lobby water zones and their VFX are authored in the saved place with these
// CollectionService tags, tunable attributes, and child names. Registering
// them here lets the client water controller read the same contract that the
// Studio place authors without scattering unregistered literals through the
// animation and swim code.
export const LOBBY_WATER_ZONE_TAG = "LobbyWaterZone";
export const LOBBY_WATER_RIPPLE_TAG = "LobbyWaterRipple";
export const LOBBY_WATER_FOAM_TAG = "LobbyWaterFoam";
export const LOBBY_WATER_SHIMMER_TAG = "LobbyWaterShimmer";
export const STARTED_ATTR = "LobbyWaterControllerStarted";
export const WATER_SURFACE_Y_ATTRIBUTE = "WaterSurfaceY";
export const WATER_FLOOR_Y_ATTRIBUTE = "WaterFloorY";
export const WATER_FLOW_DIR_ATTRIBUTE = "WaterFlowDir";
export const ANIM_PERIOD_ATTRIBUTE = "AnimPeriod";
export const ANIM_PHASE_ATTRIBUTE = "AnimPhase";
export const MAX_SCALE_ATTRIBUTE = "MaxScale";

// Client-local GUI presentation state.
export const HUD_MODAL_ATTRIBUTE = "DsiHudModal";
export const LOCKER_OPEN_ATTRIBUTE = "DsiLockerOpen";
export const SHEET_OPEN_ATTRIBUTE = "DsiSheetOpen";
export const AVATAR_REQUEST_ATTRIBUTE = "DsiAvatarRequest";
export const FLOATING_ISLAND_NAME = "FloatingIsland";
export const WATER_POND_NAME = "Water_Pond";
export const WATER_POND_WATER_NAME = "Water_Pond_Water";
export const RING_STROKE_NAME = "RingStroke";
export const SPLASH_PART_NAME = "LobbyWaterSplashVFX";
export const UNDERWATER_TINT_NAME = "LobbyUnderwaterTint";
export const SWIM_ATTACHMENT_NAME = "LobbySwimAttachment";
export const SWIM_VELOCITY_NAME = "LobbySwimVelocity";
export const SWIM_ORIENTATION_NAME = "LobbySwimOrientation";
export const SWIM_BUBBLES_NAME = "LobbySwimBubbles";
export const ADMIN_POWER_ACTION_REMOTE_NAME = "AdminPowerAction";
