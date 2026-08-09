// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/out/**",
      "**/coverage/**",
      "**/node_modules/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "apps/web/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Boundary discipline (SPEC §12.1): no `as any` sneaking through.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports" }],
    },
  },
  {
    // SPEC §4 isolation: src/core is pure and isomorphic — it consumes a
    // materialized ContextSet and returns a Result. It never imports node
    // builtins, never reads a file, never opens a socket. File I/O lives in
    // src/node; process/env/cwd live in src/cli. This is what lets the same
    // engine run in the CLI, the GitHub Action, and a browser Web Worker.
    // (Tests are exempt; tsconfig.core.json with types:[] is the second lock.)
    files: ["packages/chaff/src/core/**/*.ts"],
    ignores: ["packages/chaff/src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*"],
              message:
                "SPEC §4 boundary: src/core must not import node builtins (isomorphic core — CLI, Action, and browser Worker share it byte-for-byte). Put I/O in src/node and pass materialized data in.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.mjs", "scripts/**"],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        URL: "readonly",
        fetch: "readonly",
      },
    },
  },
  {
    // record-demo.mjs's page.evaluate() callbacks execute inside a browser
    // page (Playwright serializes the function and runs it there), not in
    // this Node process — `document`/`window` are real globals in that
    // context, not typos.
    files: ["scripts/record-demo.mjs"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
      },
    },
  }
);
