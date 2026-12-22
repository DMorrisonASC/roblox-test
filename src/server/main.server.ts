import { logInfo } from "shared/logger";
import { AdminService } from "server/adminService";
import { RoundService } from "server/roundService";
import { TrampolineService } from "server/trampolineService";

logInfo("server up");
RoundService.start();
AdminService.start(RoundService);
TrampolineService.start();
