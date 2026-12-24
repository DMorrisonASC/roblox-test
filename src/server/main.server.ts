import { logInfo } from "shared/logger";
import { AdminService } from "server/adminService";
import { startDontSpillItServer } from "server/dontSpillIt/bootstrap";
import { PowerTests } from "server/dontSpillIt/powerManager";
import { EconomyService } from "server/economyService";

// The ported DontSpillIt managers are now the only gameplay stack. The former
// RoundService, MapService, ObstacleService, LobbyAttractionService,
// TrampolineService, and mapLifecycleBridge are retired instead of being
// started alongside this stack: they wrote overlapping phase/map/lobby state
// and the bridge only existed to keep the placeholder round service paused
// while the Studio GameBootstrap was enabled. AdminService and EconomyService
// are independent domains and remain started here.
logInfo("server up");
AdminService.start(PowerTests);
EconomyService.start();
startDontSpillItServer();
