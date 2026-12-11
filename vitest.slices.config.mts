import { defineConfig } from "vitest/config";

import rendererConfig from "./vitest.renderer.config.mts";

export default defineConfig({
  ...rendererConfig,
  test: {
    ...rendererConfig.test,
    coverage: {
      ...rendererConfig.test?.coverage,
      include: ["renderer/**/*.slice.ts", "renderer/**/*.slice/*.ts"],
      reportsDirectory: "./coverage-slices",
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
  },
});
