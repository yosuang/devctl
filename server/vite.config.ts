import { cloudflareTest } from "@cloudflare/vitest-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: ["dist/**", "public/**", "worker-configuration.d.ts", "pnpm-lock.yaml"],
  },
  lint: {
    ignorePatterns: ["dist/**", "public/**", "worker-configuration.d.ts"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  plugins: lazyPlugins(() => [solid()]),
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  publicDir: "public",
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    sourcemap: false,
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
  test: {
    projects: [
      {
        extends: false,
        test: {
          name: "unit",
          include: ["test/unit/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "web",
          environment: "jsdom",
          include: ["test/web/**/*.test.tsx"],
          setupFiles: ["./test/web/setup.ts"],
          css: false,
        },
      },
      {
        extends: false,
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.jsonc" },
          }),
        ],
        server: {
          fs: {
            allow: [".."],
          },
        },
        test: {
          name: "worker",
          include: ["test/worker/**/*.test.ts"],
        },
      },
    ],
  },
});
