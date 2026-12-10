import { resolve } from "node:path";

import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const renderer = resolve(import.meta.dirname, "renderer");
const rendererDependencies = [
  "react-icons/cg",
  "react-icons/fa",
  "react-icons/fi",
  "react-icons/go",
  "react-icons/gi",
  "react-icons/hi",
  "react-icons/hi2",
  "react-icons/io",
  "react-icons/io5",
  "react-icons/md",
  "react-icons/pi",
  "react-icons/ri",
  "react-icons/tb",
  "react-icons/ti",
];

function developmentCspPlugin(command: "build" | "serve"): Plugin {
  return {
    name: "hinekora-development-csp",
    transformIndexHtml(html) {
      if (command !== "serve") {
        return html;
      }

      return html.replace(
        "connect-src 'self';",
        "connect-src 'self' ws://localhost:* http://localhost:*;",
      );
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  root: renderer,
  envDir: import.meta.dirname,
  cacheDir: resolve(
    import.meta.dirname,
    "node_modules/.vite",
    `hinekora-renderer-${mode}`,
  ),
  optimizeDeps: {
    include: rendererDependencies,
  },
  plugins: [
    developmentCspPlugin(command),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./routes",
      generatedRouteTree: "./routeTree.gen.ts",
    }),
    tailwindcss(),
    react(),
  ],
  resolve: {
    alias: {
      "~/main": resolve(import.meta.dirname, "./main"),
      "~/renderer": resolve(import.meta.dirname, "./renderer"),
      "~/types": resolve(import.meta.dirname, "./types"),
      "~": resolve(import.meta.dirname, "."),
    },
  },
  build: {
    emptyOutDir: true,
    outDir: resolve(import.meta.dirname, ".vite/renderer/main_window"),
    rollupOptions: {
      input: {
        index: resolve(renderer, "index.html"),
      },
    },
  },
}));
