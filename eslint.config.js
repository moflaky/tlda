import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/.wrangler/**",
      ".github/modernize/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],
    },
  },
  {
    // The gate: the raw model client may only be imported by src/gate (and its own unit tests).
    // Everything else gets `call` from guardedModelCall(). Type-only imports are allowed.
    files: ["apps/api/**/*.ts"],
    ignores: [
      "apps/api/src/gate/**",
      "apps/api/src/model/**",
      "apps/api/test/model/**",
      "apps/api/test/gate/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/model/client", "**/model/client.*"],
              allowTypeImports: true,
              message:
                "Do not import the raw model client. Every model call goes through guardedModelCall() in src/gate.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression[source.value=/model\\/client/]",
          message: "Do not import the raw model client. Use guardedModelCall() in src/gate.",
        },
        {
          selector: "Literal[value=/api\\.anthropic\\.com/]",
          message: "No direct model-provider calls. Use guardedModelCall() in src/gate.",
        },
      ],
    },
  },
  {
    // The prompt eval is a dev tool outside the request path (P1-12): it measures real model
    // output and cost, so it must use the raw client. Only the import restriction is lifted,
    // and only for this one file; the provider-URL literal rule still applies.
    files: ["apps/api/scripts/eval.ts"],
    rules: { "no-restricted-imports": "off" },
  },
);
