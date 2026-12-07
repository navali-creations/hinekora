import { resolve } from "node:path";

import { defineConfig } from "vite";

import preloadConfig from "../../vite.preload.config.mts";

export default defineConfig({
  ...preloadConfig,
  build: {
    ...preloadConfig.build,
    emptyOutDir: true,
    outDir: resolve(import.meta.dirname, "../../.vite/e2e-native-overlays"),
    rollupOptions: {
      ...preloadConfig.build?.rollupOptions,
      external: ["electron"],
      input: resolve(import.meta.dirname, "../../renderer/preload.ts"),
    },
  },
});
