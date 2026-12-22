import { logInfo } from "shared/logger";
import { AdminService } from "server/adminService";
import { RoundService } from "server/roundService";

logInfo("server up");
RoundService.start();
AdminService.start(RoundService);
