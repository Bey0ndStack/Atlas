import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const alias = {
  "@": fileURLToPath(new URL("./src", import.meta.url)),
  // The real package throws outside React Server Components; tests exercise server code directly.
  // Deep imports of single @atlas/domain modules (see next.config.ts).
  "@atlas/domain-dist": fileURLToPath(new URL("../../packages/domain/dist", import.meta.url)),
  "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
};

// Next.js keeps JSX untransformed (tsconfig "jsx": "preserve"); unit tests render components with React's
// automatic runtime.
const oxc = { jsx: { runtime: "automatic" as const } };

export default defineConfig({
  resolve: { alias },
  oxc,
  test: {
    projects: [
      {
        resolve: { alias },
        oxc,
        test: { name: "unit", include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          setupFiles: ["tests/integration/setup.ts"],
          fileParallelism: false,
          testTimeout: 20000,
        },
      },
    ],
  },
});
