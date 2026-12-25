// Keep this import first: requiring remoteBootstrap executes
// ensureDontSpillItRemotes() before any DontSpillIt manager modules are
// required (via mapLifecycleBridge -> SoupManager / PhysicsCharacterManager /
// CombatManager), because those managers call WaitForChild on their remotes at
// top level. Importing anything that reaches a manager before remoteBootstrap
// would hang on a fresh place before remotes exist.
import { DONT_SPILL_IT_REMOTE_ENSURE_RESULT } from "server/dontSpillIt/remoteBootstrap";
import { logInfo } from "shared/logger";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { PowerManager, PowerTests } from "server/dontSpillIt/powerManager";
import { AdminService } from "server/adminService";
import { EconomyService } from "server/economyService";
import { LobbyAttractionService } from "server/lobbyAttractionService";
import { startMapLifecycleBridge } from "server/mapLifecycleBridge";
import { MapPreviewService } from "server/mapPreviewService";
import { RoundService } from "server/roundService";
import { ShopService } from "server/shopService";
import { SoupManager } from "server/dontSpillIt/soupManager";
import { TournamentQueueService } from "server/tournamentQueueService";
import { TrampolineService } from "server/trampolineService";

logInfo("server up");
assert(DONT_SPILL_IT_REMOTE_ENSURE_RESULT.ensured > 0, "DontSpillIt remotes were not ensured before startup");
PlayerDataManager.init();
PlayerDataManager.setOnCosmeticEquipped((player, category) => {
	if (category === "Bowl" || category === "Soup") {
		SoupManager.RefreshBowlCosmetics(player);
	}
});
EconomyService.start();
ShopService.start();
ActivityTracker.Start();
PowerManager.Start();
RoundService.start();
AdminService.start(RoundService, PowerTests);
TrampolineService.start();
LobbyAttractionService.start();
MapPreviewService.start();
const mapLifecycleBridge = startMapLifecycleBridge(RoundService);
TournamentQueueService.start(mapLifecycleBridge);
