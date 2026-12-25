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
// Lobby water animation, waterfall VFX, and swimmable pool contract.
// Keeping every CollectionService tag and attribute name here guarantees the
// Studio-placed water volumes/ripples and the client water/swim controller
// agree on exact names instead of failing silently on string drift.
// ---------------------------------------------------------------------------
export const LOBBY_WATER_ZONE_TAG = "LobbyWaterZone";
export const LOBBY_WATER_RIPPLE_TAG = "LobbyWaterRipple";
export const LOBBY_WATER_FOAM_TAG = "LobbyWaterFoam";
export const LOBBY_WATER_SHIMMER_TAG = "LobbyWaterShimmer";
export const LOBBY_WATER_EFFECTS_FOLDER_NAME = "LobbyWaterEffects";
export const LOBBY_WATER_STARTED_ATTRIBUTE = "LobbyWaterControllerStarted";

export const WATER_SURFACE_Y_ATTRIBUTE = "WaterSurfaceY";
export const WATER_FLOOR_Y_ATTRIBUTE = "WaterFloorY";
export const WATER_FLOW_DIR_ATTRIBUTE = "WaterFlowDir";
export const WATER_PERIOD_ATTRIBUTE = "AnimPeriod";
export const WATER_PHASE_OFFSET_ATTRIBUTE = "AnimPhase";
export const WATER_MAX_SCALE_ATTRIBUTE = "MaxScale";
export const WATER_SWIMMING_ATTRIBUTE = "InLobbyWater";

// ---------------------------------------------------------------------------
// Player queue, round winners replica, and client UI preference attributes.
// Keeping these names in the shared registry ensures server queue/winner
// writers and client UI readers agree on exact attribute and remote names
// without silent string-typo drift.
// ---------------------------------------------------------------------------
export const TOURNAMENT_QUEUED_ATTRIBUTE = "TournamentQueued";
export const ROUND_WINNERS_JSON_ATTRIBUTE = "RoundWinnersJson";

export const UI_REMOTES_FOLDER_NAME = "UiRemotes";
export const SET_TOURNAMENT_QUEUED_REMOTE_NAME = "SetTournamentQueued";
// Dedicated RemoteFunction owned by TournamentQueueService under UiRemotes
// so the client's PLAY action can await a server-authoritative teleport/queue
// confirmation (and surface real loading or failure feedback) without reusing
// the fire-and-forget queue toggle RemoteEvent.
export const REQUEST_PLAY_ENTRY_REMOTE_NAME = "RequestPlayEntry";
export const SHOP_PURCHASE_REMOTE_NAME = "ShopPurchase";
export const FUSE_ITEMS_REMOTE_NAME = "FuseItems";
export const CLAIM_DAILY_REWARD_REMOTE_NAME = "ClaimDailyReward";
export const GET_SHOP_INVENTORY_REMOTE_NAME = "GetShopInventory";
export const SHOP_INVENTORY_UPDATED_REMOTE_NAME = "ShopInventoryUpdated";

export const SETTING_MUSIC_VOLUME_ATTRIBUTE = "SettingMusicVolume";
export const SETTING_SFX_VOLUME_ATTRIBUTE = "SettingSfxVolume";
export const SETTING_CAMERA_SHAKE_ATTRIBUTE = "SettingCameraShake";
export const SETTING_UI_ANIMATIONS_ATTRIBUTE = "SettingUiAnimations";
export const SETTING_GRAPHICS_QUALITY_ATTRIBUTE = "SettingGraphicsQuality";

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
export const MAP_PREVIEWS_FOLDER_NAME = "MapPreviews";
export const MAP_VOTE_STATE_JSON_ATTRIBUTE = "MapVoteStateJson";
export const SELECTED_MAP_ID_ATTRIBUTE = "SelectedMapId";
export const SELECTED_MAP_TITLE_ATTRIBUTE = "SelectedMapTitle";
export const PLAYER_VOTED_MAP_ATTRIBUTE = "VotedMapId";
export const PREVIEW_RADIUS_ATTRIBUTE = "PreviewRadius";
export const PREVIEW_EXTENT_X_ATTRIBUTE = "PreviewExtentX";
export const PREVIEW_EXTENT_Y_ATTRIBUTE = "PreviewExtentY";
export const PREVIEW_EXTENT_Z_ATTRIBUTE = "PreviewExtentZ";
export const SOUP_UPDATE_REMOTE_NAME = "SoupUpdate";
export const COMBAT_ACTION_REMOTE_NAME = "CombatAction";
export const SMITE_HIT_ACTION_NAME = "SmiteHit";
export const SLAP_HIT_ACTION_NAME = "SlapHit";
export const BOMB_BLAST_ACTION_NAME = "BombBlast";
export const EMIT_COUNT_ATTRIBUTE = "EmitCount";
export const JUMP_WIND_ACTION_NAME = "JumpWind";
export const REVERSAL_PORTAL_ACTION_NAME = "ReversalPortal";
export const NOTIFICATION_REMOTE_NAME = "Notification";
export const RESULTS_UPDATE_REMOTE_NAME = "ResultsUpdate";
export const RETURN_TO_LOBBY_REMOTE_NAME = "ReturnToLobby";
export const PLAYER_PROFILE_UPDATE_REMOTE_NAME = "PlayerProfileUpdate";
export const EQUIP_COSMETIC_REMOTE_NAME = "EquipCosmetic";
// Client intent to equip or unequip a gameplay skill from the Inventory modal.
// Validated server-side by PowerManager against the shared POWER_IDS pool.
export const EQUIP_SKILL_REMOTE_NAME = "EquipSkill";
export const SET_SOUP_HAND_REMOTE_NAME = "SetSoupHand";
export const PHYSICS_IMPULSE_REMOTE_NAME = "PhysicsImpulse";
export const SET_TOURNAMENT_OPT_IN_REMOTE_NAME = "SetTournamentOptIn";
export const USE_POWER_REMOTE_NAME = "UsePower";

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
	EQUIP_SKILL_REMOTE_NAME,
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
export const AFK_ATTRIBUTE = "Afk";
export const MOVING_ATTRIBUTE = "Moving";
export const PARTICIPATION_STATUS_ATTRIBUTE = "ParticipationStatus";
export const SOUP_ATTRIBUTE = "Soup";
export const LAST_SPILL_AMOUNT_ATTRIBUTE = "LastSpillAmount";
export const LAST_SPILL_SEQ_ATTRIBUTE = "LastSpillSeq";
export const QUALIFIED_ATTRIBUTE = "Qualified";
export const ELIMINATED_ATTRIBUTE = "Eliminated";
export const SOUP_HAND_ATTRIBUTE = "SoupHand";
export const HELD_HAND_ATTRIBUTE = "HeldHand";
// Replicated equipped skill id on each Player, or empty string when using random
// grants. PowerManager is the sole server writer via EquipSkill.
export const EQUIPPED_SKILL_ATTRIBUTE = "EquippedSkill";
export const HELD_POWER_ATTRIBUTE = "HeldPower";
export const POWER_READY_AT_ATTRIBUTE = "PowerReadyAt";
export const SHIELD_ACTIVE_ATTRIBUTE = "ShieldActive";
export const SUPER_SPEED_ACTIVE_ATTRIBUTE = "SuperSpeedActive";
export const STEADY_MODE_ATTRIBUTE = "SteadyMode";
export const FROZEN_ATTRIBUTE = "Frozen";
export const GAMEPLAY_PHYSICS_ACTIVE_ATTRIBUTE = "GameplayPhysicsActive";
export const RAGDOLL_STATE_ATTRIBUTE = "RagdollState";
export const BALANCE_ATTRIBUTE = "Balance";
export const STUMBLE_DIR_X_ATTRIBUTE = "StumbleDirX";
export const STUMBLE_DIR_Z_ATTRIBUTE = "StumbleDirZ";
export const ACTIVE_RAGDOLL_RIG_ATTRIBUTE = "ActiveRagdollRig";
export const BASE_ANGLE_ATTRIBUTE = "BaseAngle";
export const RAD_FRAC_ATTRIBUTE = "RadFrac";
export const OBSTACLE_AMP_ATTRIBUTE = "Amp";
export const OBSTACLE_SPIN_ATTRIBUTE = "Spin";
export const OBSTACLE_SPIN_DIR_ATTRIBUTE = "SpinDir";
export const OBSTACLE_HIT_PUSH_ATTRIBUTE = "HitPush";
export const OBSTACLE_HIT_LIFT_ATTRIBUTE = "HitLift";
export const OBSTACLE_HIT_SPILL_ATTRIBUTE = "HitSpill";
export const OBSTACLE_HIT_REASON_ATTRIBUTE = "HitReason";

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

export const SOUP_STYLE_ID_ATTRIBUTE = "SoupStyleId";

export const ADMIN_POWER_ACTION_REMOTE_NAME = "AdminPowerAction";
