// Pure planning helper for code-owned DontSpillIt RemoteEvents. Keeping the
// lookup/create seam free of Roblox globals lets Node Jest verify the
// idempotent ensure logic without opening Studio, while the server adapter in
// remoteRegistry.ts supplies the real FindFirstChild/Instance.new operations.
//
// This helper never duplicates the remote names: callers pass the single
// DONT_SPILL_IT_REMOTE_NAMES list from shared/constants.ts, so a newly added
// WaitForChild cannot silently escape the ensure step and hang a fresh place.

export interface RemoteEnsureAdapter {
	readonly hasRemote: (name: string) => boolean;
	readonly createRemote: (name: string) => void;
}

export interface RemoteEnsureSummary {
	readonly ensured: number;
	readonly created: number;
	readonly existing: number;
	readonly createdNames: Array<string>;
}

export function ensureRemotesWithAdapter(
	names: ReadonlyArray<string>,
	adapter: RemoteEnsureAdapter,
): RemoteEnsureSummary {
	let ensured = 0;
	let created = 0;
	let existing = 0;
	const createdNames = new Array<string>();

	for (const name of names) {
		ensured += 1;
		if (adapter.hasRemote(name)) {
			existing += 1;
		} else {
			adapter.createRemote(name);
			created += 1;
			createdNames.push(name);
		}
	}

	return { ensured, created, existing, createdNames };
}
