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
	{ ignores: ["out/**", "include/**"] },
];
