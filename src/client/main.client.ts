import { startAdminPanel } from "client/adminPanel";
import { startRoundPhaseDisplay } from "client/roundPhaseDisplay";
import { logInfo } from "shared/logger";

logInfo("client up");
startRoundPhaseDisplay();
startAdminPanel();
