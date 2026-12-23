import { logInfo } from "shared/logger";
import { AdminService } from "server/adminService";
import { EconomyService } from "server/economyService";
import { LobbyAttractionService } from "server/lobbyAttractionService";
import { startMapLifecycleBridge } from "server/mapLifecycleBridge";
import { RoundService } from "server/roundService";
import { TrampolineService } from "server/trampolineService";

logInfo("server up");
RoundService.start();
AdminService.start(RoundService);
TrampolineService.start();
EconomyService.start();
LobbyAttractionService.start();
startMapLifecycleBridge(RoundService);
