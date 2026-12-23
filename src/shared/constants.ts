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
