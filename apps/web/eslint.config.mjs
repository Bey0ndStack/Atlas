import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: [".next/**", "node_modules/**", "coverage/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/db/client"],
              importNames: ["prisma"],
              message:
                "Use tenant-scoped repositories in src/server/** instead of the raw client from UI code.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/**", "prisma/**", "tests/**"],
    rules: { "no-restricted-imports": "off" },
  },
];

export default config;
