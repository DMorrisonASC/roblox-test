import { startAdminPanel } from "client/adminPanel";
import { startLobbyAmbience } from "client/lobbyAmbience";
import { startRoundPhaseDisplay } from "client/roundPhaseDisplay";
import { logInfo } from "shared/logger";

logInfo("client up");
startRoundPhaseDisplay();
startAdminPanel();
startLobbyAmbience();
