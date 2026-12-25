import { startAdminPanel } from "client/adminPanel";
import { AudioController } from "client/dontSpillIt/audioController";
import { BombVfxController } from "client/dontSpillIt/bombVfxController";
import { CameraController } from "client/dontSpillIt/cameraController";
import { CharacterCarryAnimator } from "client/dontSpillIt/characterCarryAnimator";
import { CharacterSoundController } from "client/dontSpillIt/characterSoundController";
import { GangBeastsController } from "client/dontSpillIt/gangBeastsController";
import { startGameplayInput } from "client/dontSpillIt/gameplayInput";
import { JumpWindVfxController } from "client/dontSpillIt/jumpWindVfxController";
import { PhaseMusicController } from "client/dontSpillIt/phaseMusicController";
import { ReversalVfxController } from "client/dontSpillIt/reversalVfxController";
import { ShieldVfxController } from "client/dontSpillIt/shieldVfxController";
import { SlapHitVfxController } from "client/dontSpillIt/slapHitVfxController";
import { SmiteVfxController } from "client/dontSpillIt/smiteVfxController";
import { SoupVisualController } from "client/dontSpillIt/soupVisualController";
import { SuperSpeedVfxController } from "client/dontSpillIt/superSpeedVfxController";
import { startLobbyAmbience } from "client/lobbyAmbience";
import { startLobbyWater } from "client/lobbyWater";
import { startGameUi } from "client/ui";
import { logInfo } from "shared/logger";

logInfo("client up");
// Start audio, phase music, character footsteps/slap sounds, liquid slosh,
// palm-carry animation, Gang Beasts locomotion, camera, and all 7 Studio-authored
// VFX presenters alongside the Fusion UI so gameplay visuals, audio, and physics
// run immediately when the player enters the course.
AudioController.init();
PhaseMusicController.Start();
CharacterSoundController.Start();
SoupVisualController.Start();
CharacterCarryAnimator.Start();
GangBeastsController.Start();
CameraController.start();
ShieldVfxController.Start();
SlapHitVfxController.Start();
BombVfxController.Start();
SmiteVfxController.Start();
JumpWindVfxController.Start();
SuperSpeedVfxController.Start();
ReversalVfxController.Start();
startGameUi();
startGameplayInput();
startAdminPanel();
startLobbyAmbience();
startLobbyWater();
