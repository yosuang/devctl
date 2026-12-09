import { render } from "@solidjs/web";
import { createAgent } from "@ui-sdk/solid/agent";
import { flush } from "solid-js";
import { expect, it, vi } from "vite-plus/test";
import { HomePage } from "../../src/web/pages/HomePage";

const agent = createAgent();

it("switches install platforms, copies commands, and is agent-ready", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: vi.fn(async (text: string) => {
        copied.push(text);
      }),
    },
  });

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => <HomePage origin="https://devctl.yosuang.dev" initialPlatform="unix" />,
    host,
  );
  flush();

  try {
    expect(host.textContent).toContain("curl -fsSL https://devctl.yosuang.dev/install.sh | sh");

    const components = agent
      .snapshot()
      .filter(
        (entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed",
      );
    for (const entry of components) {
      expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
    }
    const labels = components.map((entry) => entry.label);
    expect(labels).toContain("Install method");
    expect(labels).toContain("Copy install command");

    const switchResult = await agent.act({
      steps: [{ ref: "Install method", action: "setValue", args: ["Windows (PowerShell)"] }],
    });
    expect(switchResult.ok, switchResult.error?.message).toBe(true);
    flush();

    expect(host.textContent).toContain("irm https://devctl.yosuang.dev/install.ps1 | iex");

    const copyResult = await agent.act({
      steps: [{ ref: "Copy install command", action: "press" }],
    });
    expect(copyResult.ok, copyResult.error?.message).toBe(true);
    flush();
    expect(copied).toEqual(["irm https://devctl.yosuang.dev/install.ps1 | iex"]);
    const afterCopyLabels = agent
      .snapshot()
      .filter(
        (entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed",
      )
      .map((entry) => entry.label);
    expect(afterCopyLabels).toContain("Copy install command");
  } finally {
    dispose();
  }
});
