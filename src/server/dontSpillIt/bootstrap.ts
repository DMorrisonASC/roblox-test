// This import must stay first: requiring remoteBootstrap executes
// ensureDontSpillItRemotes() before the manager modules below are required,
// because those modules call WaitForChild on their remotes at top level and a
// fresh place has neither the Remotes folder nor its RemoteEvents yet. The
// server entry point must also import bootstrap before any other module that
// transitively requires a manager (for example AdminService importing
// TournamentManager); otherwise roblox-ts emits that manager's require first
// and its top-level WaitForChild blocks before this file can run the ensure.
import { DONT_SPILL_IT_REMOTE_ENSURE_RESULT } from "server/dontSpillIt/remoteBootstrap";
import { MapPreviewService } from "server/mapPreviewService";
import { ActivityTracker } from "server/dontSpillIt/activityTracker";
import { CombatManager } from "server/dontSpillIt/combatManager";
import { LobbyAttractionManager } from "server/dontSpillIt/lobbyAttractionManager";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
import { PowerManager } from "server/dontSpillIt/powerManager";
import { TournamentManager } from "server/dontSpillIt/tournamentManager";

// The Studio entry script used to be the only thing that assembled the
// server-side DontSpillIt managers. Keeping that assembly in an explicit
// function rather than at module import time means merely importing a manager
// (for example from a test or another service) cannot start its loops or bind
// its remotes twice. The order mirrors the original GameBootstrap because the
// tournament loop assumes the profile lifecycle and portal handler are already
// installed before it begins evaluating lobby state.
let started = false;

export function startDontSpillItServer(): void {
	if (started) return;
	started = true;

	// The ensure itself already ran at module evaluation (before manager
	// imports); asserting the summary keeps that dependency live and makes a
	// broken ensure fail loudly instead of letting a manager WaitForChild hang.
	assert(DONT_SPILL_IT_REMOTE_ENSURE_RESULT.ensured > 0, "DontSpillIt remotes were not ensured before startup");

	PlayerDataManager.init();

	// Start AFK tracking before the tournament loop evaluates enrollment so
	// every existing and joining player has a lastActive timestamp and
	// replicated AFK attribute from the first pass. The tracker is session-only
	// and intentionally does not touch the profile or economy stores.
	ActivityTracker.Start();

	// Combat achievements are awarded from the combat manager's hit callback
	// rather than by making CombatManager import the profile owner. That keeps
	// the profile store as the only writer of achievements and avoids a cycle
	// between the two managers.
	CombatManager.OnCombatHit = (attacker) => {
		PlayerDataManager.awardAchievement(attacker, "SoupBrawler");
	};

	// The portal pad is owned by LobbyAttractionManager, but queue membership is
	// owned by TournamentManager. Supplying the intent callback at the bootstrap
	// seam keeps both managers from reaching into each other's state.
	LobbyAttractionManager.setPortalOptInHandler((player, wantQueued) => {
		TournamentManager.SetPlayerOptIn(player, wantQueued);
	});
	LobbyAttractionManager.start();

	// Power grant state is session-scoped and is reset by TournamentManager's
	// round start/end transitions. Start its lifecycle hooks before the loop can
	// call BeginRound so joining players cannot slip past PlayerAdded tracking.
	PowerManager.Start();

	// StartLoop spawns the authoritative tournament state machine. It is last on
	// purpose: every manager it calls during its first pass must already have
	// its event connections and lifecycle hooks in place.
	TournamentManager.StartLoop();

	// Preview preparation is optional and reads only ServerStorage templates.
	// A malformed model must never prevent the tournament loop from starting.
	task.defer(() => MapPreviewService.start());
}
