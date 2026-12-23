import { COINS_ATTRIBUTE } from "shared/constants";
import {
	awardCoins,
	COIN_RECORD_VERSION,
	CoinAwardReason,
	CoinSpendReason,
	isCoinAwardReason,
	isCoinSpendReason,
	selectCoinDataStoreName,
	spendCoins,
	StoredCoinRecord,
	validateCoinAmount,
	validateStoredCoinRecord,
} from "shared/economyLedger";
import { logInfo } from "shared/logger";

// Stable key prefix. One key per UserId keeps right-to-be-forgotten handling
// simple and avoids display-name changes or collisions; keys must stay under
// Roblox's 50-character limit. The store name is selected by the pure ledger's
// selectCoinDataStoreName(runService.IsStudio()): production keeps the
// historical "PlayerCoins" store, while Studio uses "PlayerCoins_Studio" so
// playtesting cannot read or overwrite live player balances. Existing Studio
// data saved under "PlayerCoins" will no longer appear in Studio after this
// split — that is intentional; production records are untouched.
const COIN_KEY_PREFIX = "User_";

// Placeholder. A brand-new record starts here, not in a huge grant. Keeping
// the starting balance named and deliberate prevents accidental free currency
// (a pay-to-win leak) while the economy design is still being built.
const NEW_PLAYER_STARTING_BALANCE = 0;

// Placeholder. The safe internal balance used when a load fails after retries:
// the session is deliberately left unloaded and read-only, with mutations
// rejected and saves skipped. Defaulting to a huge value would mint coins;
// defaulting to zero and then saving it would overwrite the player's real
// balance and wipe their wallet.
const FAILED_LOAD_SAFE_BALANCE = 0;

// Placeholder. Retry policy for transient DataStore failures. Four attempts
// with exponential backoff plus jitter stays well inside a leave/shutdown save
// window and avoids hammering a throttled store with synchronized retries.
const DATASTORE_MAX_ATTEMPTS = 4;
const DATASTORE_RETRY_BASE_DELAY_SECONDS = 1;
const DATASTORE_RETRY_MAX_DELAY_SECONDS = 8;
const DATASTORE_RETRY_JITTER_SECONDS = 0.5;

interface CoinSession {
	player: Player;
	balance: number;
	loaded: boolean;
}

const dataStoreService = game.GetService("DataStoreService");
const players = game.GetService("Players");
const runService = game.GetService("RunService");

const sessions = new Map<Player, CoinSession>();
const loadingPlayers = new Set<Player>();
let coinStore: DataStore | undefined;
let pendingSaves = 0;
let started = false;

function getCoinStore(): DataStore | undefined {
	if (coinStore !== undefined) {
		return coinStore;
	}
	const storeName = selectCoinDataStoreName(runService.IsStudio());
	const [storeOk, store] = pcall(() => dataStoreService.GetDataStore(storeName));
	if (!storeOk) {
		warn(`EconomyService: DataStore '${storeName}' unavailable: ${tostring(store)}`);
		return undefined;
	}
	coinStore = store;
	return coinStore;
}

function coinKeyFor(player: Player): string {
	return `${COIN_KEY_PREFIX}${player.UserId}`;
}

function retryDelaySeconds(attempt: number): number {
	const exponential = DATASTORE_RETRY_BASE_DELAY_SECONDS * 2 ** (attempt - 1);
	const capped = math.min(DATASTORE_RETRY_MAX_DELAY_SECONDS, exponential);
	return capped + math.random() * DATASTORE_RETRY_JITTER_SECONDS;
}

function publishBalance(session: CoinSession): void {
	// Player attributes are replicated and included in initial replication, so
	// this single write updates every connected client and gives a late joiner
	// the current balance without a separate request or a second channel.
	session.player.SetAttribute(COINS_ATTRIBUTE, session.balance);
}

function loadBalance(player: Player): { ok: true; balance: number } | { ok: false } {
	const store = getCoinStore();
	if (store === undefined) {
		return { ok: false };
	}
	const key = coinKeyFor(player);
	for (let attempt = 1; attempt <= DATASTORE_MAX_ATTEMPTS; attempt++) {
		const [getOk, storedValue] = pcall(() => store.GetAsync<unknown>(key));
		if (getOk) {
			if (storedValue === undefined) {
				return { ok: true, balance: NEW_PLAYER_STARTING_BALANCE };
			}
			const recordValidation = validateStoredCoinRecord(storedValue);
			if (!recordValidation.ok) {
				// A malformed record is data corruption, not a transient outage;
				// retrying cannot make it valid. Fail the load closed so the bad
				// value is not replaced with a default and saved back over it.
				warn(
					`EconomyService: invalid coin record for userId=${player.UserId} reason=${recordValidation.reason}; load rejected`,
				);
				return { ok: false };
			}
			return { ok: true, balance: recordValidation.record.coins };
		}

		warn(
			`EconomyService: coin load failed userId=${player.UserId} attempt=${attempt}/${DATASTORE_MAX_ATTEMPTS}: ${tostring(storedValue)}`,
		);
		if (attempt < DATASTORE_MAX_ATTEMPTS) {
			task.wait(retryDelaySeconds(attempt));
		}
	}
	warn(
		`EconomyService: coin load exhausted retries userId=${player.UserId}; using safe unloaded balance=${FAILED_LOAD_SAFE_BALANCE}`,
	);
	return { ok: false };
}

function saveBalanceOnce(player: Player, balance: number): boolean {
	const store = getCoinStore();
	if (store === undefined) {
		return false;
	}
	const key = coinKeyFor(player);
	const record: StoredCoinRecord = {
		version: COIN_RECORD_VERSION,
		coins: balance,
	};
	const [saveOk, errorOrResult] = pcall(() =>
		store.UpdateAsync<unknown, StoredCoinRecord>(key, () => {
			// UpdateAsync's transform can run again on a write conflict, so it
			// must stay pure: write the captured snapshot and attach the UserId
			// for right-to-be-forgotten linkage. Using UpdateAsync rather than
			// reading then SetAsync keeps the read/modify/write in one atomic
			// DataStore operation and avoids last-reader-wins stale writes.
			// The installed DataStore typing requires the nominal LuaTuple type;
			// an array literal fails TS2345, so use the compiler's tuple macro.
			// eslint-disable-next-line roblox-ts/no-user-defined-lua-tuple
			return $tuple(record, [player.UserId]);
		}),
	);
	if (!saveOk) {
		warn(`EconomyService: coin save failed userId=${player.UserId} balance=${balance}: ${tostring(errorOrResult)}`);
	}
	return saveOk;
}

function saveBalanceWithRetries(session: CoinSession): boolean {
	if (!session.loaded) {
		// Never persist a failed-load session: writing its safe default balance
		// over the real record would permanently wipe the player's coins.
		return false;
	}
	for (let attempt = 1; attempt <= DATASTORE_MAX_ATTEMPTS; attempt++) {
		if (saveBalanceOnce(session.player, session.balance)) {
			return true;
		}
		if (attempt < DATASTORE_MAX_ATTEMPTS) {
			task.wait(retryDelaySeconds(attempt));
		}
	}
	warn(
		`EconomyService: coin save exhausted retries userId=${session.player.UserId} balance=${session.balance}; outcome unknown`,
	);
	return false;
}

function queueSave(session: CoinSession): void {
	if (!session.loaded) {
		return;
	}
	pendingSaves += 1;
	task.spawn(() => {
		const [spawnOk] = pcall(() => saveBalanceWithRetries(session));
		if (!spawnOk) {
			warn(`EconomyService: coin save task errored userId=${session.player.UserId}`);
		}
		pendingSaves -= 1;
	});
}

function startPlayerSession(player: Player): void {
	if (sessions.has(player) || loadingPlayers.has(player)) {
		return;
	}
	loadingPlayers.add(player);
	task.spawn(() => {
		const result = loadBalance(player);
		loadingPlayers.delete(player);
		// The player may have left while the DataStore read was yielding. Do not
		// keep a session for them or try to publish onto a departed Player.
		if (player.Parent !== players) {
			return;
		}
		const session: CoinSession = {
			player,
			balance: result.ok ? result.balance : FAILED_LOAD_SAFE_BALANCE,
			loaded: result.ok,
		};
		sessions.set(player, session);
		if (result.ok) {
			publishBalance(session);
			logInfo(`EconomyService: loaded coins userId=${player.UserId} balance=${session.balance}`);
		} else {
			warn(
				`EconomyService: coins unavailable for userId=${player.UserId}; session is read-only with safe balance=${session.balance}`,
			);
		}
	});
}

function onPlayerRemoving(player: Player): void {
	const session = sessions.get(player);
	if (session === undefined) {
		return;
	}
	sessions.delete(player);
	queueSave(session);
}

function getLoadedSession(player: Player): CoinSession | undefined {
	const session = sessions.get(player);
	if (session === undefined || !session.loaded) {
		return undefined;
	}
	return session;
}

function award(player: Player, amount: number, reason: CoinAwardReason): boolean {
	if (!isCoinAwardReason(reason)) {
		warn(`EconomyService: rejected award userId=${player.UserId} reason=${tostring(reason)}`);
		return false;
	}
	const amountValidation = validateCoinAmount(amount);
	if (!amountValidation.ok) {
		warn(
			`EconomyService: rejected award userId=${player.UserId} amount=${tostring(amount)} reason=${tostring(reason)} rejection=${amountValidation.reason}`,
		);
		return false;
	}
	const session = getLoadedSession(player);
	if (session === undefined) {
		warn(`EconomyService: rejected award for unloaded session userId=${player.UserId}`);
		return false;
	}

	// There is deliberately no setBalance API and no negative award path: a
	// caller that can mint or zero a balance is a pay-to-win hole, and every
	// delta must carry an award/spend reason so the ledger stays attributable.
	// The arithmetic itself is delegated to the pure ledger so Node tests can
	// catch invalid/non-finite awards without Studio.
	const result = awardCoins(session.balance, amountValidation.amount);
	if (!result.ok) {
		warn(`EconomyService: rejected award userId=${player.UserId} rejection=${result.reason}`);
		return false;
	}
	session.balance = result.balance;
	publishBalance(session);
	return true;
}

function spend(player: Player, amount: number, reason: CoinSpendReason): boolean {
	if (!isCoinSpendReason(reason)) {
		warn(`EconomyService: rejected spend userId=${player.UserId} reason=${tostring(reason)}`);
		return false;
	}
	const amountValidation = validateCoinAmount(amount);
	if (!amountValidation.ok) {
		warn(
			`EconomyService: rejected spend userId=${player.UserId} amount=${tostring(amount)} reason=${tostring(reason)} rejection=${amountValidation.reason}`,
		);
		return false;
	}
	const session = getLoadedSession(player);
	if (session === undefined) {
		warn(`EconomyService: rejected spend for unloaded session userId=${player.UserId}`);
		return false;
	}

	// Atomic check-and-decrement: the balance check and the decrement happen in
	// one synchronous server step with no yield between them. If a future change
	// yields between the check and the decrement (or reads DataStore first),
	// two purchase requests could both see enough coins and overspend; keep
	// this operation synchronous and let persistence flush on leave/close. The
	// pure spendCoins function rejects an insufficient balance without mutating
	// anything, so the adapter only assigns the returned balance after success.
	const result = spendCoins(session.balance, amountValidation.amount);
	if (!result.ok) {
		if (result.reason !== "insufficient-balance") {
			warn(`EconomyService: rejected spend userId=${player.UserId} rejection=${result.reason}`);
		}
		return false;
	}
	session.balance = result.balance;
	publishBalance(session);
	return true;
}

function getBalance(player: Player): number | undefined {
	const session = getLoadedSession(player);
	return session === undefined ? undefined : session.balance;
}

function start(): void {
	if (started) {
		return;
	}
	started = true;

	players.PlayerAdded.Connect(startPlayerSession);
	players.PlayerRemoving.Connect(onPlayerRemoving);
	for (const player of players.GetPlayers()) {
		startPlayerSession(player);
	}

	game.BindToClose(() => {
		// Give Studio's shutdown ordering a moment to deliver PlayerRemoving
		// saves before flushing whoever is still in the session map.
		if (runService.IsStudio()) {
			task.wait(1);
		}
		const snapshot = new Array<CoinSession>();
		sessions.forEach((session) => {
			snapshot.push(session);
		});
		sessions.clear();
		for (const session of snapshot) {
			queueSave(session);
		}
		// BindToClose can yield for a bounded shutdown window. Wait for every
		// spawned save task, including parallel saves started by PlayerRemoving,
		// so a server close does not drop the final coin balance.
		while (pendingSaves > 0) {
			task.wait();
		}
	});

	logInfo(`EconomyService: started store=${selectCoinDataStoreName(runService.IsStudio())}`);
}

export const EconomyService = {
	start,
	award,
	spend,
	getBalance,
};
