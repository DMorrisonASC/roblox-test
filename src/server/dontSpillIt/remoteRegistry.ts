// Code-owned DontSpillIt RemoteEvent registry. RemoteEvents are not 3D content
// and have no place-authoring state, so the saved place no longer owns them.
// The server bootstrap calls ensureDontSpillItRemotes() before any manager
// module is required: a fresh place used to hang forever on WaitForChild for a
// missing remote, and this idempotent ensure step makes every name in
// DONT_SPILL_IT_REMOTE_NAMES exist before the first WaitForChild runs.
//
// Existing children are left untouched so a second boot or a partially
// populated place stays stable. The DontSpillIt and Remotes folders are created
// if absent too; InputContext/InputActions are deliberately not handled here
// because they remain place-owned binding/asset data.

import {
	DONT_SPILL_IT_FOLDER_NAME,
	DONT_SPILL_IT_REMOTES_FOLDER_NAME,
	DONT_SPILL_IT_REMOTE_NAMES,
} from "shared/constants";
import { ensureRemotesWithAdapter } from "shared/dontSpillIt/remoteEnsure";
import type { RemoteEnsureSummary } from "shared/dontSpillIt/remoteEnsure";
import { logInfo } from "shared/logger";

const replicatedStorage = game.GetService("ReplicatedStorage");

function findOrCreateFolder(parent: Instance, name: string): Folder {
	const existing = parent.FindFirstChild(name);
	if (existing !== undefined) {
		assert(existing.IsA("Folder"), `Expected ${name} to be a Folder`);
		return existing;
	}
	const folder = new Instance("Folder");
	folder.Name = name;
	folder.Parent = parent;
	return folder;
}

export function ensureDontSpillItRemotes(): RemoteEnsureSummary {
	const dsiFolder = findOrCreateFolder(replicatedStorage, DONT_SPILL_IT_FOLDER_NAME);
	const remotesFolder = findOrCreateFolder(dsiFolder, DONT_SPILL_IT_REMOTES_FOLDER_NAME);

	const summary = ensureRemotesWithAdapter(DONT_SPILL_IT_REMOTE_NAMES, {
		hasRemote: (name) => remotesFolder.FindFirstChild(name) !== undefined,
		createRemote: (name) => {
			const remote = new Instance("RemoteEvent");
			remote.Name = name;
			remote.Parent = remotesFolder;
		},
	});

	logInfo(
		`[DontSpillIt] remotes ensured total=${summary.ensured} created=${summary.created} existing=${summary.existing}`,
	);
	return summary;
}
