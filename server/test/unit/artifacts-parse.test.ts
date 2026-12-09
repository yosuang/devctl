import { describe, expect, it } from "vite-plus/test";
import { isSafeDownloadPath, isSafeHttpsUrl, parseArtifactPath } from "../../src/shared/artifacts";
import { formatBytes, formatCountdown, formatDate, formatPlatform } from "../../src/web/lib/format";
import { parseAppRoute } from "../../src/web/lib/router";

describe("artifact path and URL validation", () => {
  it("parses valid artifact paths and rejects traversal or encoded segments", () => {
    expect(parseArtifactPath("/artifacts")).toEqual({ ok: true, kind: "root" });
    expect(parseArtifactPath("/artifacts/")).toEqual({ ok: true, kind: "root" });
    expect(parseArtifactPath("/artifacts/pi")).toEqual({ ok: true, kind: "artifact", name: "pi" });
    expect(parseArtifactPath("/artifacts/mihomo/v1.19.0/mihomo-darwin-arm64-v1.19.0.gz")).toEqual({
      ok: true,
      kind: "file",
      name: "mihomo",
      version: "v1.19.0",
      filename: "mihomo-darwin-arm64-v1.19.0.gz",
    });

    expect(parseArtifactPath("/artifacts/pi/v1.0.0")).toEqual({
      ok: false,
      status: 404,
      error: "not_found",
    });
    expect(parseArtifactPath("/artifacts/pi/v1/a/b")).toEqual({
      ok: false,
      status: 404,
      error: "not_found",
    });
    expect(parseArtifactPath("/artifacts/pi/../secret")).toEqual({
      ok: false,
      status: 400,
      error: "bad_request",
    });
    expect(parseArtifactPath("/artifacts/pi/%2e%2e/secret")).toEqual({
      ok: false,
      status: 400,
      error: "bad_request",
    });
    expect(parseArtifactPath("/artifacts/pi/v1/file%2fname")).toEqual({
      ok: false,
      status: 400,
      error: "bad_request",
    });
    expect(parseArtifactPath("/artifacts/pi\\evil")).toEqual({
      ok: false,
      status: 400,
      error: "bad_request",
    });
    expect(parseArtifactPath("/artifacts//pi")).toEqual({
      ok: false,
      status: 400,
      error: "bad_request",
    });
  });

  it("permits only credential-free HTTPS upstream URLs and safe download paths", () => {
    expect(isSafeHttpsUrl("https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34")).toBe(true);
    for (const bad of [
      "",
      "http://github.com/MetaCubeX/mihomo",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "https:github.com/foo",
      "https://user:pass@github.com/foo",
      "https://github.com/foo\nbar",
      "/artifacts/mihomo",
      null,
      123,
    ]) {
      expect(isSafeHttpsUrl(bad)).toBe(false);
    }

    expect(isSafeDownloadPath("/artifacts/mihomo/v1.19.0/mihomo-darwin-arm64.gz")).toBe(true);
    expect(isSafeDownloadPath("/artifacts/mihomo/../secret/file")).toBe(false);
    expect(isSafeDownloadPath("https://evil.example/a")).toBe(false);
  });

  it("parses SPA routes and formats metadata cleanly", () => {
    expect(parseAppRoute("/")).toEqual({ kind: "home" });
    expect(parseAppRoute("/index.html")).toEqual({ kind: "home" });
    expect(parseAppRoute("/artifacts")).toEqual({ kind: "artifacts" });
    expect(parseAppRoute("/artifacts/")).toEqual({ kind: "artifacts" });
    expect(parseAppRoute("/artifacts/devctl")).toEqual({ kind: "artifact", name: "devctl" });
    expect(parseAppRoute("/artifacts/devctl/extra")).toEqual({ kind: "not_found" });
    expect(parseAppRoute("/unknown")).toEqual({ kind: "not_found" });

    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.00 KB");
    expect(formatBytes(20 * 1024 * 1024)).toBe("20.0 MB");
    expect(formatDate("2026-11-30T03:31:19.093Z")).toBe("2026-11-30");
    expect(formatDate(undefined)).toBe("—");
    expect(formatCountdown(65_000)).toBe("01:05");
    expect(
      formatPlatform({
        name: "a",
        size: 1,
        download_url: "/artifacts/a/v1/a",
        os: "darwin",
        arch: "arm64",
      }),
    ).toBe("darwin/arm64");
  });
});
