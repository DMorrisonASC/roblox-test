import { startAdminPanel } from "client/adminPanel";
import { CameraController } from "client/dontSpillIt/cameraController";
import { CharacterCarryAnimator } from "client/dontSpillIt/characterCarryAnimator";
import { GangBeastsController } from "client/dontSpillIt/gangBeastsController";
import { startGameplayInput } from "client/dontSpillIt/gameplayInput";
import { SoupVisualController } from "client/dontSpillIt/soupVisualController";
import { startLobbyAmbience } from "client/lobbyAmbience";
import { startLobbyWater } from "client/lobbyWater";
import { startGameUi } from "client/ui";
import { logInfo } from "shared/logger";

logInfo("client up");
// Start the real-time soup liquid slosh, palm-carry animation, Gang Beasts
// locomotion, and map lighting controllers alongside the Fusion UI so gameplay
// visuals and physics run immediately when the player enters the course.
SoupVisualController.Start();
CharacterCarryAnimator.Start();
GangBeastsController.Start();
CameraController.start();
startGameplayInput();
startGameUi();
startAdminPanel();
startLobbyAmbience();
startLobbyWater();
