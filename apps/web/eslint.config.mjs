import { baseConfig } from "@tibyan/ui/eslint/base-config";
import { defineConfig, globalIgnores } from "eslint/config";
import react from "eslint-plugin-react";

// The website's features. A file that several of them use lives in src/shared.
const FEATURES = ["admin", "child", "content", "landing", "parent", "review", "sign-in", "teacher"];

const noImports = (group, message) => ["error", { patterns: [{ group, message }] }];

export default defineConfig([
  globalIgnores(["dist/**"]),
  baseConfig(import.meta.dirname),
  {
    // All UI text comes from the dictionaries (VAL-009).
    files: ["src/**/*.tsx"],
    plugins: { react },
    settings: { react: { version: "detect" } },
    rules: {
      "react/jsx-no-literals": ["error", { noStrings: true, ignoreProps: true }],
    },
  },
  {
    // Development-only pages use sample text directly. Production builds do not contain them.
    files: ["src/app/dev/**"],
    rules: { "react/jsx-no-literals": "off" },
  },
  // A feature's own rules and API calls never depend on another feature; only its screens may.
  ...FEATURES.map((name) => ({
    files: [`src/features/${name}/{api,hooks,utils}/**`],
    rules: {
      "no-restricted-imports": noImports(
        ["@/app/**", "@/features/*/**", `!@/features/${name}/**`],
        "This belongs to one feature. Move what two features need to src/shared.",
      ),
    },
  })),
  {
    files: ["src/shared/**"],
    rules: {
      "no-restricted-imports": noImports(
        ["@/app/**", "@/features/**"],
        "Shared code must not depend on a feature.",
      ),
    },
  },
]);
