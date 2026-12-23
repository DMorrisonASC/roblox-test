// Ambient declaration for the roblox-ts compiler type-guard macro used by the
// pure ledger module. Jest supplies its Node implementation in tests/setup.cjs.
declare function typeIs(value: unknown, type: string): boolean;
