import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import { protocol } from "../../src/shared/protocol";
import { ORIGIN } from "./support";

const BUNDLE_FORBIDDEN = protocol.browser_forbidden_identifiers.filter(
  (word) => word !== "innerHTML",
);

it("serves built Vite SolidJS v2 bundles, CSP nonce meta tag, CSS, and SVG icons", async () => {
  const iconRes = await SELF.fetch(`${ORIGIN}/icon.svg`);
  expect(iconRes.status).toBe(200);
  expect(await iconRes.text()).toContain("<svg");

  const faviconRes = await SELF.fetch(`${ORIGIN}/favicon.svg`);
  expect(faviconRes.status).toBe(200);

  for (const path of ["/", "/p"] as const) {
    const htmlRes = await SELF.fetch(`${ORIGIN}${path}`, {
      headers: { accept: "text/html" },
    });
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain('<meta property="csp-nonce"');

    const assetPaths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]!);
    expect(assetPaths.length).toBeGreaterThanOrEqual(2);

    for (const assetPath of assetPaths) {
      const assetRes = await SELF.fetch(`${ORIGIN}${assetPath}`);
      expect(assetRes.status, assetPath).toBe(200);
      const body = await assetRes.text();
      if (assetPath.endsWith(".js")) {
        for (const word of BUNDLE_FORBIDDEN) {
          expect(body.includes(word), `${assetPath} contains ${word}`).toBe(false);
        }
        const innerHtmlUses = body.match(/\.innerHTML\s*=/g) ?? [];
        for (const _ of innerHtmlUses) {
          expect(body).toContain("createElement(`template`)");
        }
      }
      if (assetPath.endsWith(".css") && path === "/p") {
        expect(body).toMatch(/\[hidden\]\s*\{[^}]*display:\s*none/s);
      }
    }
  }
});
