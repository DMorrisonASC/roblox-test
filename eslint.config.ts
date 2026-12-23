import roblox from "eslint-plugin-roblox-ts";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import prettier from "eslint-plugin-prettier/recommended";

export default [
	{
		files: ["**/*.ts", "**/*.tsx"],
		plugins: { "@typescript-eslint": tsPlugin },
		rules: tsPlugin.configs.recommended.rules,
	},
	roblox.configs.recommended,
	prettier,
	// Node-side Jest tests use a separate test tsconfig and Jest globals, not
	// the roblox-ts project service, so they are explicitly excluded from this
	// Roblox/roblox-ts lint configuration instead of mixing Node test types into
	// the game's typed lint project. They are still type-checked by ts-jest.
	{ ignores: ["out/**", "include/**", "tests/**"] },
];
