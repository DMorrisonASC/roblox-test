// Bootstrap dependency that runs the remote ensure at module evaluation.
//
// roblox-ts emits static imports as top-level require calls *before* a module's
// own body executes. The manager modules call WaitForChild on DontSpillIt
// remotes at their top level, so calling ensureDontSpillItRemotes() inside
// startDontSpillItServer() would run too late on a fresh place and hang while
// bootstrap itself was still importing those managers. bootstrap.ts imports
// this module first, before any manager import; its exported summary is then
// asserted inside startDontSpillItServer to keep the dependency live.
//
// This is intentionally a tiny side-effect bridge rather than a second list of
// names or a second ensure implementation; remoteRegistry.ts remains the one
// implementation and shared/constants.ts remains the one name list.

import { ensureDontSpillItRemotes } from "server/dontSpillIt/remoteRegistry";

export const DONT_SPILL_IT_REMOTE_ENSURE_RESULT = ensureDontSpillItRemotes();
