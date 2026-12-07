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
    mainFields: ["module", "jsnext:main", "jsnext"],
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      external: ["noobs"],
      output: {
        format: "cjs",
        entryFileNames: "main.js",
      },
    },
  },
});
