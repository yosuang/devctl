import { resolve } from "node:path";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

const rootDir = import.meta.dirname;

export default defineConfig({
  plugins: [solid()],
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  publicDir: "public",
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(rootDir, "index.html"),
        pair: resolve(rootDir, "p.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/v1": {
        target: "http://127.0.0.1:8787",
        ws: true,
      },
      "/install.sh": "http://127.0.0.1:8787",
      "/install.ps1": "http://127.0.0.1:8787",
    },
  },
});
