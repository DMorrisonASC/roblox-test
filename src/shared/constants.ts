// Central registry for CollectionService tags and Instance attributes. Keeping
// replicated attribute names here prevents the server writer and client reader
// from drifting apart on a string typo, which would otherwise fail silently as
// a missing attribute instead of a compile error.
export const ROUND_PHASE_ATTRIBUTE = "RoundPhase";
export const ROUND_PHASE_ENDS_AT_ATTRIBUTE = "RoundPhaseEndsAt";
export const ROUND_PHASE_PAUSED_ATTRIBUTE = "RoundPhasePaused";
export const ROUND_PHASE_REMAINING_ATTRIBUTE = "RoundPhaseRemaining";

// Placeholder. CollectionService tag for any BasePart, including MeshParts
// nested arbitrarily deep under Workspace, that should behave as a trampoline.
// Keeping the tag here prevents the Studio tagging convention and the server
// listener from drifting on a string typo, which would silently disable every
// trampoline in the place.
export const TRAMPOLINE_TAG = "Trampoline";
