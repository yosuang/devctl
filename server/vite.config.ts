import { cloudflare } from "@cloudflare/vite-plugin";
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
  plugins: lazyPlugins(() => [
    cloudflare({
      viteEnvironment: { name: "ssr" },
    }),
    solid({
      ssr: true,
      start: {
        app: "src/web/App.tsx",
        document: "src/web/Document.tsx",
        renderMode: "async",
        productionErrorBoundary: false,
      },
    }),
  ]),
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  publicDir: "public",
  build: {
    sourcemap: false,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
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
        extends: false,
        plugins: [solid()],
        optimizeDeps: {
          exclude: ["@ui-sdk/core"],
        },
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
            wrangler: { configPath: "./dist/server/wrangler.json" },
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
