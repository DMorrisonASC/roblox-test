import { logInfo } from "shared/logger";
import { AdminService } from "server/adminService";
import { LobbyAttractionService } from "server/lobbyAttractionService";
import { startMapLifecycleBridge } from "server/mapLifecycleBridge";
import { RoundService } from "server/roundService";
import { TrampolineService } from "server/trampolineService";

logInfo("server up");
RoundService.start();
AdminService.start(RoundService);
TrampolineService.start();
LobbyAttractionService.start();
startMapLifecycleBridge(RoundService);
