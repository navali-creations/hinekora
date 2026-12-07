import { resolve } from "node:path";

import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "~/main": resolve(import.meta.dirname, "./main"),
      "~/renderer": resolve(import.meta.dirname, "./renderer"),
      "~/types": resolve(import.meta.dirname, "./types"),
      "~": resolve(import.meta.dirname, "."),
    },
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        format: "cjs",
        entryFileNames: "preload.js",
      },
    },
  },
});
