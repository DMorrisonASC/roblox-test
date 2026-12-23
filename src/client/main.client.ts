import { startAdminPanel } from "client/adminPanel";
import { startLobbyAmbience } from "client/lobbyAmbience";
import { logInfo } from "shared/logger";

logInfo("client up");
startAdminPanel();
startLobbyAmbience();
