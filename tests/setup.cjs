// Node-side shim for the roblox-ts `typeIs(value, type)` compiler macro used
// by src/shared/economyLedger.ts. In Studio, roblox-ts compiles typeIs to a
// Lua type check; under Jest there is no Roblox runtime, so map JavaScript
// values to the Lua type names the pure module asks about.
function nodeTypeOf(value) {
	if (value === null || value === undefined) {
		return "nil";
	}
	if (Array.isArray(value)) {
		return "table";
	}
	if (typeof value === "object") {
		return "table";
	}
	return typeof value;
}

globalThis.typeIs = (value, type) => nodeTypeOf(value) === type;
