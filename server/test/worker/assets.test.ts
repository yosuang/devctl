import { SELF } from "cloudflare:test";
import { expect, it } from "vite-plus/test";
import { protocol } from "../../src/shared/protocol";
import { ORIGIN } from "./support";

const BUNDLE_FORBIDDEN = protocol.browser_forbidden_identifiers.filter(
  (word) => word !== "innerHTML",
);

function extractAssetRefs(text: string): string[] {
  const refs = new Set<string>();
  for (const match of text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    if (match[1]) refs.add(match[1]);
  }
  for (const match of text.matchAll(/["']((?:\.\/|\/)?assets\/[^"']+\.(?:js|css))["']/g)) {
    const raw = match[1];
    if (!raw) continue;
    const normalized = raw.startsWith("/") ? raw : `/${raw.replace(/^\.\//, "")}`;
    refs.add(normalized);
  }
  for (const match of text.matchAll(/["']\.\/([A-Za-z0-9_.-]+\.(?:js|css))["']/g)) {
    if (match[1]) refs.add(`/assets/${match[1]}`);
  }
  return [...refs];
}

it("serves built Vite+ SolidJS v2 bundles, CSP nonce meta tag, CSS, and SVG icons", async () => {
  const iconRes = await SELF.fetch(`${ORIGIN}/icon.svg`);
  expect(iconRes.status).toBe(200);
  expect(await iconRes.text()).toContain("<svg");

  const faviconRes = await SELF.fetch(`${ORIGIN}/favicon.svg`);
  expect(faviconRes.status).toBe(200);

  const visited = new Set<string>();
  const queue: string[] = [];

  for (const path of ["/", "/p"] as const) {
    const htmlRes = await SELF.fetch(`${ORIGIN}${path}`, {
      headers: { accept: "text/html" },
    });
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toContain('<meta property="csp-nonce"');

    for (const ref of extractAssetRefs(html)) {
      if (!visited.has(ref)) {
        visited.add(ref);
        queue.push(ref);
      }
    }
  }

  expect(queue.length).toBeGreaterThanOrEqual(1);

  let checkedJs = 0;
  let foundHiddenRule = false;

  while (queue.length > 0) {
    const assetPath = queue.shift()!;
    const assetRes = await SELF.fetch(`${ORIGIN}${assetPath}`);
    expect(assetRes.status, assetPath).toBe(200);
    const body = await assetRes.text();

    if (assetPath.endsWith(".js")) {
      checkedJs += 1;
      for (const word of BUNDLE_FORBIDDEN) {
        expect(body.includes(word), `${assetPath} contains ${word}`).toBe(false);
      }
      const innerHtmlUses = body.match(/\.innerHTML\s*=/g) ?? [];
      for (const _ of innerHtmlUses) {
        expect(body).toContain("createElement(`template`)");
      }
      for (const ref of extractAssetRefs(body)) {
        if (!visited.has(ref)) {
          visited.add(ref);
          queue.push(ref);
        }
      }
    }

    if (assetPath.endsWith(".css") && /\[hidden\]\s*\{[^}]*display:\s*none/s.test(body)) {
      foundHiddenRule = true;
    }
  }

  expect(checkedJs).toBeGreaterThanOrEqual(3);
  expect(foundHiddenRule).toBe(true);
});
