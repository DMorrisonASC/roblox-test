import { logInfo } from "shared/logger";
// Keep this import before AdminService and PowerTests. roblox-ts emits static
// imports in source order, and both modules now reach the DontSpillIt manager
// graph at require time (AdminService imports TournamentManager for the admin
// phase controls; PowerTests comes from powerManager). Those managers call
// WaitForChild on ReplicatedStorage.DontSpillIt.Remotes at module evaluation,
// so requiring either one before bootstrap would make them wait forever before
// remoteBootstrap could run ensureDontSpillItRemotes(). That regression produced
// empty runtime remotes, an endless server hang at SoupUpdate, and a matching
// client hang at PhysicsImpulse even though Rojo was connected and serving.
import { startDontSpillItServer } from "server/dontSpillIt/bootstrap";
import { AdminService } from "server/adminService";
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
