import { render } from "@solidjs/web";
import { createAgent } from "@ui-sdk/solid/agent";
import { flush } from "solid-js";
import { expect, it } from "vite-plus/test";
import type { ArtifactDetailResponse, ArtifactIndexResponse } from "../../src/shared/artifacts";
import { ArtifactsPage } from "../../src/web/pages/ArtifactsPage";

const agent = createAgent();

async function settleAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 10));
  flush();
}

it("renders artifact index, filters via ui-sdk Input, and satisfies agent readiness", async () => {
  const indexData: ArtifactIndexResponse = {
    source: "manifest",
    items: [
      { name: "mihomo", href: "/artifacts/mihomo", latest: "v1.19.34", type: "app" },
      { name: "mihomo-cfg", href: "/artifacts/mihomo-cfg", latest: "v2026.11.30", type: "data" },
    ],
  };

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => (
      <ArtifactsPage
        onNavigate={() => {}}
        loadIndex={async () => ({ ok: true, status: 200, data: indexData })}
      />
    ),
    host,
  );
  await settleAsync();

  try {
    expect(host.textContent).toContain("mihomo");
    expect(host.textContent).toContain("mihomo-cfg");
    expect(host.textContent).toContain("2 artifacts");

    const components = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more");
    for (const entry of components) {
      expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
    }
    expect(components.map((entry) => entry.label)).toContain("Filter artifacts");

    const filterResult = await agent.act({
      steps: [{ ref: "Filter artifacts", action: "setValue", args: ["cfg"] }],
    });
    expect(filterResult.ok, filterResult.error?.message).toBe(true);
    flush();

    expect(host.textContent).toContain("1 of 2 artifacts");
    expect(host.textContent).toContain("mihomo-cfg");
    expect(host.querySelectorAll("tbody tr")).toHaveLength(1);
  } finally {
    dispose();
  }
});

it("renders artifact detail, filters versions via ui-sdk SegmentedControl, and rejects unsafe links", async () => {
  const digest = "a".repeat(64);
  const detailData: ArtifactDetailResponse = {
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
            name: "mihomo-darwin-arm64.gz",
            size: 1048576,
            download_url: "/artifacts/mihomo/v1.19.34/mihomo-darwin-arm64.gz",
            sha256: digest,
            os: "darwin",
            arch: "arm64",
            uploaded: "2026-11-30T03:31:19.093Z",
          },
        ],
      },
      {
        version: "v1.18.0",
        upstream_url: "javascript:alert(1)",
        files: [
          {
            name: "mihomo-linux-amd64.gz",
            size: 1024,
            download_url: "/artifacts/mihomo/v1.18.0/mihomo-linux-amd64.gz",
            os: "linux",
            arch: "amd64",
          },
        ],
      },
    ],
  };

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => (
      <ArtifactsPage
        artifactName="mihomo"
        onNavigate={() => {}}
        loadDetail={async () => ({ ok: true, status: 200, data: detailData })}
      />
    ),
    host,
  );
  await settleAsync();

  try {
    expect(host.querySelectorAll("section[data-release]")).toHaveLength(2);
    const verifyLinks = [...host.querySelectorAll("a")].filter(
      (a) => a.textContent === "Verify on GitHub",
    );
    expect(verifyLinks).toHaveLength(1);
    expect(verifyLinks[0]?.getAttribute("href")).toBe(
      "https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.34",
    );
    expect(verifyLinks[0]?.getAttribute("rel")).toBe("noopener noreferrer");

    const components = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more");
    for (const entry of components) {
      expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
    }
    const detailLabels = components.map((entry) => entry.label);
    expect(detailLabels).toContain("Filter version");
    expect(detailLabels).toContain("Copy curl for mihomo-darwin-arm64.gz");
    expect(detailLabels).toContain("Copy curl for mihomo-linux-amd64.gz");
    expect(detailLabels).toContain("Copy SHA-256 for mihomo-darwin-arm64.gz");

    const selectResult = await agent.act({
      steps: [{ ref: "Filter version", action: "setValue", args: ["v1.19.34"] }],
    });
    expect(selectResult.ok, selectResult.error?.message).toBe(true);
    flush();

    expect(host.querySelectorAll("section[data-release]")).toHaveLength(1);
    expect(host.textContent).toContain("mihomo-darwin-arm64.gz");
  } finally {
    dispose();
  }
});
