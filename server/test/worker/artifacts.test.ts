import { SELF, env } from "cloudflare:test";
import { beforeEach, expect, it } from "vite-plus/test";
import { handleArtifacts } from "../../src/worker/routes/artifacts";
import { buildWebCsp, DEFAULT_PERMISSIONS_POLICY } from "../../src/worker/security";
import { ORIGIN } from "./support";

beforeEach(async () => {
  let cursor: string | undefined;
  do {
    const listed = await env.ARTIFACTS.list({ cursor, limit: 1000 });
    if (listed.objects.length > 0) {
      await env.ARTIFACTS.delete(listed.objects.map((o) => o.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
});

it("lists empty bucket cleanly on GET and HEAD /artifacts", async () => {
  const res = await SELF.fetch(`${ORIGIN}/artifacts`);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("public, max-age=60");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("x-frame-options")).toBe("DENY");
  expect(await res.json()).toEqual({ source: "list", items: [] });

  const headRes = await SELF.fetch(`${ORIGIN}/artifacts`, { method: "HEAD" });
  expect(headRes.status).toBe(200);
  expect(await headRes.text()).toBe("");
});

it("lists artifacts and versioned files from R2 while ignoring non-3-segment keys", async () => {
  const digest = "a".repeat(64);
  await env.ARTIFACTS.put("pi/v0.42.0/pi-darwin-arm64.tar.gz", "pi-mac", {
    httpMetadata: { contentType: "application/gzip" },
  });
  await env.ARTIFACTS.put("mihomo/v1.18.0/mihomo-linux-amd64.gz", "old-bin");
  await env.ARTIFACTS.put("mihomo/v1.19.0/mihomo-linux-amd64.gz", "linux-bin");
  await env.ARTIFACTS.put("mihomo/v1.19.0/mihomo-darwin-arm64.gz", "mac-bin", {
    customMetadata: { sha256: digest.toUpperCase() },
  });
  await env.ARTIFACTS.put("mihomo/manifest.json", '{"latest":"v1.19.0"}');

  const rootRes = await SELF.fetch(`${ORIGIN}/artifacts`);
  expect(rootRes.status).toBe(200);
  expect(await rootRes.json()).toEqual({
    source: "list",
    items: [
      { name: "mihomo", href: "/artifacts/mihomo" },
      { name: "pi", href: "/artifacts/pi" },
    ],
  });

  const detailRes = await SELF.fetch(`${ORIGIN}/artifacts/mihomo`);
  expect(detailRes.status).toBe(200);
  expect(detailRes.headers.get("cache-control")).toBe("public, max-age=60");
  expect(detailRes.headers.get("x-content-type-options")).toBe("nosniff");
  expect(detailRes.headers.get("x-frame-options")).toBe("DENY");
  const detail = (await detailRes.json()) as {
    name: string;
    source: string;
    latest: null;
    versions: Array<{
      version: string;
      files: Array<{
        name: string;
        size: number;
        etag: string;
        uploaded: string;
        download_url: string;
        sha256?: string;
      }>;
    }>;
  };
  expect(detail.name).toBe("mihomo");
  expect(detail.source).toBe("list");
  expect(detail.latest).toBeNull();
  expect(detail.versions.map((v) => v.version)).toEqual(["v1.19.0", "v1.18.0"]);
  expect(detail.versions[0]?.files.map((f) => f.name)).toEqual([
    "mihomo-darwin-arm64.gz",
    "mihomo-linux-amd64.gz",
  ]);
  expect(detail.versions[0]?.files[0]).toMatchObject({
    name: "mihomo-darwin-arm64.gz",
    size: 7,
    download_url: "/artifacts/mihomo/v1.19.0/mihomo-darwin-arm64.gz",
    sha256: digest,
  });

  const headDetail = await SELF.fetch(`${ORIGIN}/artifacts/mihomo`, { method: "HEAD" });
  expect(headDetail.status).toBe(200);
  expect(await headDetail.text()).toBe("");

  const missingRes = await SELF.fetch(`${ORIGIN}/artifacts/unknown`);
  expect(missingRes.status).toBe(404);
  expect(missingRes.headers.get("cache-control")).toBe("no-store");
  expect(await missingRes.json()).toEqual({ error: "not_found" });
});

it("streams R2 files with HEAD, Range (206/416), and ETag (304) support", async () => {
  await env.ARTIFACTS.put("pi/v0.42.0/pi-darwin-arm64.tar.gz", "0123456789", {
    httpMetadata: { contentType: "application/gzip" },
  });

  const fileUrl = `${ORIGIN}/artifacts/pi/v0.42.0/pi-darwin-arm64.tar.gz`;
  const fullRes = await SELF.fetch(fileUrl);
  expect(fullRes.status).toBe(200);
  expect(fullRes.headers.get("content-type")).toBe("application/gzip");
  expect(fullRes.headers.get("content-length")).toBe("10");
  expect(fullRes.headers.get("content-disposition")).toBe(
    'attachment; filename="pi-darwin-arm64.tar.gz"',
  );
  expect(fullRes.headers.get("accept-ranges")).toBe("bytes");
  expect(fullRes.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(fullRes.headers.get("x-content-type-options")).toBe("nosniff");
  expect(fullRes.headers.get("x-frame-options")).toBe("DENY");
  const etag = fullRes.headers.get("etag") ?? "";
  expect(etag.length).toBeGreaterThan(0);
  expect(await fullRes.text()).toBe("0123456789");

  const headRes = await SELF.fetch(fileUrl, { method: "HEAD" });
  expect(headRes.status).toBe(200);
  expect(headRes.headers.get("content-length")).toBe("10");
  expect(headRes.headers.get("etag")).toBe(etag);
  expect(await headRes.text()).toBe("");

  const condGet = await SELF.fetch(fileUrl, { headers: { "if-none-match": etag } });
  expect(condGet.status).toBe(304);
  expect(await condGet.text()).toBe("");

  const condHead = await SELF.fetch(fileUrl, {
    method: "HEAD",
    headers: { "if-none-match": etag },
  });
  expect(condHead.status).toBe(304);

  const rangeSlice = await SELF.fetch(fileUrl, { headers: { range: "bytes=0-3" } });
  expect(rangeSlice.status).toBe(206);
  expect(rangeSlice.headers.get("content-range")).toBe("bytes 0-3/10");
  expect(rangeSlice.headers.get("content-length")).toBe("4");
  expect(await rangeSlice.text()).toBe("0123");

  const rangeOpenEnd = await SELF.fetch(fileUrl, { headers: { range: "bytes=6-" } });
  expect(rangeOpenEnd.status).toBe(206);
  expect(rangeOpenEnd.headers.get("content-range")).toBe("bytes 6-9/10");
  expect(await rangeOpenEnd.text()).toBe("6789");

  const rangeSuffix = await SELF.fetch(fileUrl, { headers: { range: "bytes=-3" } });
  expect(rangeSuffix.status).toBe(206);
  expect(rangeSuffix.headers.get("content-range")).toBe("bytes 7-9/10");
  expect(await rangeSuffix.text()).toBe("789");

  const badRange = await SELF.fetch(fileUrl, { headers: { range: "bytes=50-60" } });
  expect(badRange.status).toBe(416);
  expect(badRange.headers.get("content-range")).toBe("bytes */10");
  expect(await badRange.json()).toEqual({ error: "range_not_satisfiable" });

  const invalidSyntaxRange = await SELF.fetch(fileUrl, { headers: { range: "bytes=abc" } });
  expect(invalidSyntaxRange.status).toBe(416);
  expect(await invalidSyntaxRange.json()).toEqual({ error: "range_not_satisfiable" });

  const missingFile = await SELF.fetch(`${ORIGIN}/artifacts/pi/v0.42.0/missing.tar.gz`);
  expect(missingFile.status).toBe(404);
  expect(await missingFile.json()).toEqual({ error: "not_found" });
});

it("enforces strictly read-only methods and rejects encoded traversal", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    const rootMethod = await SELF.fetch(`${ORIGIN}/artifacts`, { method });
    expect(rootMethod.status).toBe(405);
    expect(rootMethod.headers.get("cache-control")).toBe("no-store");
    expect(await rootMethod.json()).toEqual({ error: "method_not_allowed" });

    const fileMethod = await SELF.fetch(`${ORIGIN}/artifacts/pi/v1/a`, { method, body: "evil" });
    expect(fileMethod.status).toBe(405);
    expect(await fileMethod.json()).toEqual({ error: "method_not_allowed" });
  }

  const encodedSlash = await SELF.fetch(`${ORIGIN}/artifacts/pi/v1/file%2fname`);
  expect(encodedSlash.status).toBe(400);
  expect(await encodedSlash.json()).toEqual({ error: "bad_request" });
});

it("serves Solid 2 Start SSR HTML on Accept: text/html and JSON on ?format=json", async () => {
  await env.ARTIFACTS.put("pi/v0.42.0/pi-darwin-arm64.tar.gz", "pi-archive");

  const assertNonceCsp = (res: Response): string => {
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = /script-src 'self' 'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toBe(buildWebCsp({ scriptNonce: nonce }));
    return nonce!;
  };

  const homeRes = await SELF.fetch(`${ORIGIN}/`, {
    headers: { accept: "text/html,application/xhtml+xml" },
  });
  expect(homeRes.status).toBe(200);
  expect(homeRes.headers.get("content-type")).toContain("text/html");
  assertNonceCsp(homeRes);
  expect(homeRes.headers.get("x-frame-options")).toBe("DENY");
  expect(homeRes.headers.get("x-content-type-options")).toBe("nosniff");
  expect(homeRes.headers.get("permissions-policy")).toBe(DEFAULT_PERMISSIONS_POLICY);
  const homeHtml = await homeRes.text();
  expect(homeHtml).toContain("DevCTL");
  expect(homeHtml).toContain("Developer control, in a single CLI.");
  expect(homeHtml).not.toContain("DevCTL Coordinator");

  const listHtmlRes = await SELF.fetch(`${ORIGIN}/artifacts`, {
    headers: { accept: "text/html,application/xhtml+xml" },
  });
  expect(listHtmlRes.status).toBe(200);
  expect(listHtmlRes.headers.get("content-type")).toContain("text/html");
  expect(listHtmlRes.headers.get("vary")).toBe("Accept");
  assertNonceCsp(listHtmlRes);
  expect(listHtmlRes.headers.get("x-frame-options")).toBe("DENY");
  const listHtml = await listHtmlRes.text();
  expect(listHtml).toContain("<h1>Artifacts</h1>");
  expect(listHtml).toContain("/artifacts/pi");

  const detailHtmlRes = await SELF.fetch(`${ORIGIN}/artifacts/mihomo`, {
    headers: { accept: "text/html" },
  });
  expect(detailHtmlRes.status).toBe(200);
  expect(detailHtmlRes.headers.get("vary")).toBe("Accept");
  assertNonceCsp(detailHtmlRes);
  expect(await detailHtmlRes.text()).toContain("Artifact not found");

  const forceJsonRes = await SELF.fetch(`${ORIGIN}/artifacts?format=json`, {
    headers: { accept: "text/html" },
  });
  expect(forceJsonRes.status).toBe(200);
  expect(forceJsonRes.headers.get("vary")).toBe("Accept");
  expect(await forceJsonRes.json()).toEqual({
    source: "list",
    items: [{ name: "pi", href: "/artifacts/pi" }],
  });

  const downloadFromBrowserRes = await SELF.fetch(
    `${ORIGIN}/artifacts/pi/v0.42.0/pi-darwin-arm64.tar.gz`,
    { headers: { accept: "text/html,application/xhtml+xml" } },
  );
  expect(downloadFromBrowserRes.status).toBe(200);
  expect(downloadFromBrowserRes.headers.get("content-disposition")).toBe(
    'attachment; filename="pi-darwin-arm64.tar.gz"',
  );
  expect(await downloadFromBrowserRes.text()).toBe("pi-archive");
});

it("serves root and per-artifact responses from valid manifest.json on GET and HEAD", async () => {
  const mihomoHash = "A".repeat(64);
  const sumsHash = "b".repeat(64);

  await env.ARTIFACTS.put("other/v1.0.0/other.bin", "other");
  await env.ARTIFACTS.put("mihomo/v1.18.0/legacy.gz", "legacy");
  await env.ARTIFACTS.put(
    "manifest.json",
    JSON.stringify({
      schema: 1,
      items: [
        { name: "pi", latest: "v1.7.0", type: "app" },
        { name: "mihomo", latest: "v1.19.34", type: "app" },
      ],
    }),
  );
  await env.ARTIFACTS.put(
    "mihomo/manifest.json",
    JSON.stringify({
      schema: 1,
      name: "mihomo",
      type: "app",
      latest: "v1.19.34",
      versions: [
        {
          version: "v1.19.34",
          upstream_url: "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
          files: [
            {
              name: "mihomo-darwin-arm64-v1.19.34.gz",
              size: 20649699,
              sha256: mihomoHash,
              os: "darwin",
              arch: "arm64",
              uploaded: "2026-11-30T03:31:19.093Z",
              etag: '"020dd4776f80c34ecc9190149fd64ba6"',
            },
            {
              name: "SHA256SUMS",
              size: 512,
              sha256: sumsHash,
            },
          ],
        },
      ],
    }),
  );

  const rootRes = await SELF.fetch(`${ORIGIN}/artifacts`);
  expect(rootRes.status).toBe(200);
  expect(rootRes.headers.get("vary")).toBe("Accept");
  expect(await rootRes.json()).toEqual({
    source: "manifest",
    items: [
      { name: "mihomo", href: "/artifacts/mihomo", latest: "v1.19.34", type: "app" },
      { name: "pi", href: "/artifacts/pi", latest: "v1.7.0", type: "app" },
    ],
  });

  const detailRes = await SELF.fetch(`${ORIGIN}/artifacts/mihomo`);
  expect(detailRes.status).toBe(200);
  expect(await detailRes.json()).toEqual({
    name: "mihomo",
    source: "manifest",
    type: "app",
    latest: "v1.19.34",
    versions: [
      {
        version: "v1.19.34",
        upstream_url: "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
        files: [
          {
            name: "mihomo-darwin-arm64-v1.19.34.gz",
            size: 20649699,
            sha256: mihomoHash.toLowerCase(),
            download_url: "/artifacts/mihomo/v1.19.34/mihomo-darwin-arm64-v1.19.34.gz",
            os: "darwin",
            arch: "arm64",
            uploaded: "2026-11-30T03:31:19.093Z",
            etag: '"020dd4776f80c34ecc9190149fd64ba6"',
          },
          {
            name: "SHA256SUMS",
            size: 512,
            sha256: sumsHash,
            download_url: "/artifacts/mihomo/v1.19.34/SHA256SUMS",
          },
        ],
      },
    ],
  });
});

it("falls back to R2.list() on invalid manifest and avoids R2.list() for unlisted artifacts", async () => {
  const validHash = "c".repeat(64);
  await env.ARTIFACTS.put(
    "manifest.json",
    JSON.stringify({
      schema: 1,
      items: [{ name: "mihomo", latest: "v1.19.34", type: "app" }],
    }),
  );
  await env.ARTIFACTS.put("other/v1.0.0/other.bin", "other");
  await env.ARTIFACTS.put("mihomo/v1.19.34/mihomo-darwin-arm64.gz", "bin");
  await env.ARTIFACTS.put(
    "mihomo/manifest.json",
    JSON.stringify({
      schema: 1,
      name: "mihomo",
      latest: "v1.19.34",
      versions: [
        {
          version: "v1.19.34",
          upstream_url: "javascript:alert(1)",
          files: [{ name: "mihomo-darwin-arm64.gz", size: 3, sha256: validHash }],
        },
      ],
    }),
  );

  let listCalls = 0;
  const spyBucket = {
    get: (...args: Parameters<R2Bucket["get"]>) => env.ARTIFACTS.get(...args),
    head: (...args: Parameters<R2Bucket["head"]>) => env.ARTIFACTS.head(...args),
    list: (...args: Parameters<R2Bucket["list"]>) => {
      listCalls += 1;
      return env.ARTIFACTS.list(...args);
    },
  } as unknown as R2Bucket;

  const unlisted = await handleArtifacts(
    new Request(`${ORIGIN}/artifacts/other`),
    new URL(`${ORIGIN}/artifacts/other`),
    spyBucket,
  );
  expect(unlisted.status).toBe(404);
  expect(listCalls).toBe(0);

  const fallback = await handleArtifacts(
    new Request(`${ORIGIN}/artifacts/mihomo`),
    new URL(`${ORIGIN}/artifacts/mihomo`),
    spyBucket,
  );
  expect(fallback.status).toBe(200);
  expect(listCalls).toBe(1);
  const body = (await fallback.json()) as { source: string; latest: null };
  expect(body.source).toBe("list");
  expect(body.latest).toBeNull();
});

it("falls back to R2.list() for all corrupted or oversized root and artifact manifests", async () => {
  await env.ARTIFACTS.put("mihomo/v1.19.34/mihomo-darwin-arm64-v1.19.34.gz", "bin-data");

  const invalidRoots = [
    "{not-valid-json",
    "[]",
    JSON.stringify({ schema: 2, items: [] }),
    JSON.stringify({ items: [{ name: "../evil" }] }),
    JSON.stringify({ items: [{ name: "mihomo", href: "javascript:alert(1)" }] }),
    JSON.stringify({ items: [{ name: "mihomo" }, { name: "mihomo" }] }),
    JSON.stringify({ items: [{ name: "mihomo", latest: "../bad" }] }),
    "x".repeat(1024 * 1024 + 16),
  ];

  for (const payload of invalidRoots) {
    await env.ARTIFACTS.put("manifest.json", payload);
    const res = await SELF.fetch(`${ORIGIN}/artifacts`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: "list",
      items: [{ name: "mihomo", href: "/artifacts/mihomo" }],
    });
  }

  const validHash = "c".repeat(64);
  const invalidDetails = [
    "{broken",
    JSON.stringify({ schema: 2, versions: [] }),
    JSON.stringify({ name: "pi", versions: [] }),
    JSON.stringify({ versions: [] }),
    JSON.stringify({
      latest: "v9.9.9",
      versions: [
        {
          version: "v1.19.34",
          upstream_url: "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
          files: [{ name: "mihomo-darwin-arm64-v1.19.34.gz", size: 8, sha256: validHash }],
        },
      ],
    }),
    JSON.stringify({
      versions: [
        {
          version: "v1.19.34",
          upstream_url: "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
          files: [{ name: "mihomo-darwin-arm64-v1.19.34.gz", size: 8, sha256: "short" }],
        },
      ],
    }),
    JSON.stringify({
      versions: [
        {
          version: "v1.19.34",
          upstream_url: "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
          files: [
            {
              name: "mihomo-darwin-arm64-v1.19.34.gz",
              size: 8,
              sha256: validHash,
              download_url: "https://evil.example/payload",
            },
          ],
        },
      ],
    }),
    "y".repeat(1024 * 1024 + 16),
  ];

  for (const payload of invalidDetails) {
    await env.ARTIFACTS.put("mihomo/manifest.json", payload);
    const res = await SELF.fetch(`${ORIGIN}/artifacts/mihomo`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      source: string;
      latest: null;
      versions: Array<{ version: string }>;
    };
    expect(body.source).toBe("list");
    expect(body.latest).toBeNull();
    expect(body.versions.map((v) => v.version)).toEqual(["v1.19.34"]);
  }
});

it("fails closed with 404 on invalid upstream_url when no files exist and validates app/data types", async () => {
  const hash = "e".repeat(64);
  for (const badUrl of [
    "javascript:alert(1)",
    "http://github.com/MetaCubeX/mihomo",
    "https:evil.com",
  ]) {
    await env.ARTIFACTS.put(
      "pi/manifest.json",
      JSON.stringify({
        latest: "v1.7.0",
        versions: [
          {
            version: "v1.7.0",
            upstream_url: badUrl,
            files: [{ name: "pi-darwin-arm64.tar.gz", size: 12, sha256: hash }],
          },
        ],
      }),
    );
    const missingRes = await SELF.fetch(`${ORIGIN}/artifacts/pi`);
    expect(missingRes.status).toBe(404);
    expect(await missingRes.json()).toEqual({ error: "not_found" });
  }

  await env.ARTIFACTS.put(
    "manifest.json",
    JSON.stringify({
      schema: 1,
      items: [
        { name: "mihomo", latest: "v1.19.34", type: "app" },
        { name: "mihomo-cfg", latest: "v2026.11.30", type: "data" },
      ],
    }),
  );
  await env.ARTIFACTS.put(
    "mihomo-cfg/manifest.json",
    JSON.stringify({
      schema: 1,
      name: "mihomo-cfg",
      type: "data",
      latest: "v2026.11.30",
      versions: [
        {
          version: "v2026.11.30",
          upstream_url: "https://github.com/MetaCubeX/meta-rules-dat",
          files: [{ name: "cn-domain.mrs", size: 512, sha256: hash }],
        },
      ],
    }),
  );

  const detailRes = await SELF.fetch(`${ORIGIN}/artifacts/mihomo-cfg`);
  expect(detailRes.status).toBe(200);
  expect((await detailRes.json()) as { type: string }).toMatchObject({ type: "data" });

  await env.ARTIFACTS.put("mihomo-cfg/v2026.11.30/cn-domain.mrs", "mrs");
  await env.ARTIFACTS.put(
    "mihomo-cfg/manifest.json",
    JSON.stringify({
      schema: 1,
      name: "mihomo-cfg",
      type: "unknown",
      latest: "v2026.11.30",
      versions: [
        {
          version: "v2026.11.30",
          upstream_url: "https://github.com/MetaCubeX/meta-rules-dat",
          files: [{ name: "cn-domain.mrs", size: 3, sha256: hash }],
        },
      ],
    }),
  );
  const badTypeRes = await SELF.fetch(`${ORIGIN}/artifacts/mihomo-cfg`);
  expect(badTypeRes.status).toBe(200);
  expect(((await badTypeRes.json()) as { source: string }).source).toBe("list");
});
