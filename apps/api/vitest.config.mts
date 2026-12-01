import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// SWC emits decorator metadata, which NestJS dependency injection needs (esbuild does not).
const plugins = [swc.vite({ module: { type: "es6" } })];

export default defineConfig({
  test: {
    projects: [
      { plugins, test: { name: "unit", include: ["src/**/*.test.ts"], environment: "node" } },
      {
        plugins,
        test: {
          name: "integration",
          include: ["test/**/*.test.ts"],
          environment: "node",
          setupFiles: ["test/setup.ts"],
          fileParallelism: false,
          testTimeout: 20000,
        },
      },
    ],
  },
});
