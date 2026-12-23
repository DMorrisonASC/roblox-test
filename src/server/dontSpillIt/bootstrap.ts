import { CombatManager } from "server/dontSpillIt/combatManager";
import { LobbyAttractionManager } from "server/dontSpillIt/lobbyAttractionManager";
import { PlayerDataManager } from "server/dontSpillIt/playerDataManager";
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

	PlayerDataManager.init();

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

	// StartLoop spawns the authoritative tournament state machine. It is last on
	// purpose: every manager it calls during its first pass must already have
	// its event connections and lifecycle hooks in place.
	TournamentManager.StartLoop();
}
