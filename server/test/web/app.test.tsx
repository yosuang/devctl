import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { expect, it, vi } from "vite-plus/test";
import { App } from "../../src/web/App";

it("renders App navigation across public routes and registers WebMCP tools only in PublicLayout", async () => {
  const registered = new Map<string, { execute: (input: object) => Promise<unknown> }>();
  Object.assign(document, {
    modelContext: {
      registerTool: async (tool: {
        name: string;
        execute: (input: object) => Promise<unknown>;
      }) => {
        registered.set(tool.name, tool);
      },
    },
  });

  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ source: "list", items: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <App initialPath="/" />, host);
  flush();

  try {
    expect(host.textContent).toContain("Developer control, in a single CLI.");
    expect(registered.has("snapshot")).toBe(true);
    const snap = await registered.get("snapshot")!.execute({});
    expect(Array.isArray(snap)).toBe(true);

    const artifactsLink = host.querySelector('a[href="/artifacts"]') as HTMLAnchorElement;
    artifactsLink.click();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 20));
    flush();

    expect(window.location.pathname).toBe("/artifacts");
    expect(host.textContent).toContain("No artifacts published yet");
  } finally {
    dispose();
    vi.unstubAllGlobals();
    delete (document as { modelContext?: unknown }).modelContext;
  }
});

it("renders /p inside SensitiveLayout without SiteHeader or WebMCP registration", () => {
  const registered = new Map<string, unknown>();
  Object.assign(document, {
    modelContext: {
      registerTool: async (tool: { name: string }) => {
        registered.set(tool.name, tool);
      },
    },
  });

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <App initialPath="/p" />, host);
  flush();

  try {
    expect(host.querySelector("#card")).not.toBeNull();
    expect(host.textContent).toContain("Send configuration");
    expect(host.querySelector('nav[aria-label="Primary"]')).toBeNull();
    expect(registered.size).toBe(0);
  } finally {
    dispose();
    delete (document as { modelContext?: unknown }).modelContext;
  }
});
