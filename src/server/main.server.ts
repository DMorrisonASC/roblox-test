import { logInfo } from "shared/logger";
import { RoundService } from "server/roundService";

logInfo("server up");
RoundService.start();
