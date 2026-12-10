import { render } from "@solidjs/web";
import { createAgent } from "@ui-sdk/solid/agent";
import { flush } from "solid-js";
import { expect, it, vi } from "vite-plus/test";
import { decodeB64Url, encodeB64Url, sha256, utf8 } from "../../src/shared/bytes";
import { protocol } from "../../src/shared/protocol";
import { PairCard } from "../../src/web/components/PairCard";

let approveConfirm = false;
const agent = createAgent({
  allow: (step) => !step.confirm || approveConfirm,
});

async function settleAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 20));
  flush();
}

it("encrypts payload locally, enforces agent secret/confirm boundaries, and clears secrets on submit", async () => {
  approveConfirm = false;
  const scBytes = new Uint8Array(32).fill(0x31);
  const keyBytes = new Uint8Array(32).fill(0x42);
  const capability = encodeB64Url(scBytes);
  const hash = `#sc=${capability}&k=${encodeB64Url(keyBytes)}`;
  const shareUri = "hysteria2://example-auth@192.0.2.1:443/?sni=example.invalid";

  const posted: Array<{ path: string; body: Record<string, unknown> }> = [];
  let clearedHash = false;

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => (
      <PairCard
        hash={hash}
        clearHash={() => {
          clearedHash = true;
        }}
        post={async (path, body) => {
          posted.push({ path, body });
          if (path === protocol.routes.session_preview) {
            return {
              v: 1,
              state: "active",
              fingerprint: "0123-4567-89ab-cdef",
              remaining_ms: 180_000,
            };
          }
          if (path === protocol.routes.session_submit) {
            return { v: 1, state: "submitted" };
          }
          return { v: 1, error: "bad_request" };
        }}
      />
    ),
    host,
  );
  await settleAsync();

  try {
    expect(host.querySelector("#card")?.getAttribute("data-state")).toBe("active");
    expect(host.querySelector("#fingerprint")?.textContent).toBe("0123-4567-89ab-cdef");
    expect(host.querySelector("#countdown")?.textContent).toBe("03:00");

    const components = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more");
    for (const entry of components) {
      expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
    }
    const labels = components.map((entry) => entry.label);
    expect(labels).toContain("Node URI or Mihomo YAML");
    expect(labels).toContain("Scan QR");
    expect(labels).toContain("Send");

    const fillRes = await agent.act({
      steps: [{ ref: "Node URI or Mihomo YAML", action: "setValue", args: [shareUri] }],
    });
    expect(fillRes.ok, fillRes.error?.message).toBe(true);
    flush();

    const afterFillSnapshot = agent
      .snapshot()
      .find((entry) => !entry.offPage && entry.label === "Node URI or Mihomo YAML");
    expect(JSON.stringify(afterFillSnapshot)).not.toContain(shareUri);

    const refused = await agent.act({
      steps: [{ ref: "Send", action: "press" }],
    });
    expect(refused.ok).toBe(false);
    expect(posted).toHaveLength(1);

    approveConfirm = true;
    const approved = await agent.act({
      steps: [{ ref: "Send", action: "press" }],
    });
    expect(approved.ok, approved.error?.message).toBe(true);
    await settleAsync();

    expect(posted.map((entry) => entry.path)).toEqual([
      protocol.routes.session_preview,
      protocol.routes.session_submit,
    ]);
    expect(clearedHash).toBe(true);
    expect(host.querySelector("#card")?.getAttribute("data-state")).toBe("sent");
    expect(host.querySelector("#status")?.textContent).toContain("Sent securely");
    expect((host.querySelector("#payload") as HTMLTextAreaElement).value).toBe("");

    const rawEnvelope = posted[1]?.body.envelope;
    const envelopeRaw = typeof rawEnvelope === "string" ? rawEnvelope : "";
    expect(envelopeRaw).not.toContain(shareUri);
    const envObj = JSON.parse(envelopeRaw) as {
      v: number;
      aead: string;
      nonce: string;
      ct: string;
    };
    const sessionHash = await sha256(scBytes);
    const aadPrefix = utf8(protocol.envelope.name);
    const aad = new Uint8Array(aadPrefix.length + 1 + 32);
    aad.set(aadPrefix, 0);
    aad[aadPrefix.length] = 0;
    aad.set(sessionHash, aadPrefix.length + 1);
    const aesKey = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(keyBytes),
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
    const decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(decodeB64Url(envObj.nonce)!),
        additionalData: aad,
        tagLength: 128,
      },
      aesKey,
      new Uint8Array(decodeB64Url(envObj.ct)!),
    );
    expect(new TextDecoder().decode(decrypted)).toBe(shareUri);
  } finally {
    dispose();
  }
});

it("keeps camera hidden on permission denial and stops media tracks when toggling scanner off", async () => {
  const scBytes = new Uint8Array(32).fill(0x55);
  const keyBytes = new Uint8Array(32).fill(0x66);
  const hash = `#sc=${encodeB64Url(scBytes)}&k=${encodeB64Url(keyBytes)}`;

  let allowCamera = false;
  let stoppedTracks = 0;
  const fakeStream = {
    getTracks() {
      return [{ stop: () => (stoppedTracks += 1) }];
    },
  };

  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        if (!allowCamera) throw new Error("NotAllowedError");
        return fakeStream;
      }),
    },
  });
  HTMLMediaElement.prototype.play = vi.fn(async () => {});

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => (
      <PairCard
        hash={hash}
        post={async () => ({
          v: 1,
          state: "active",
          fingerprint: "aaaa-bbbb-cccc-dddd",
          remaining_ms: 180_000,
        })}
      />
    ),
    host,
  );
  await settleAsync();

  try {
    const scanButton = host.querySelector("#scan") as HTMLButtonElement;
    const scannerBox = host.querySelector("#scanner-box") as HTMLDivElement;
    const video = host.querySelector("#camera") as HTMLVideoElement;

    expect(scannerBox.hidden).toBe(true);
    expect(video.hidden).toBe(true);

    scanButton.click();
    await vi.waitFor(() => {
      flush();
      expect(host.querySelector("#status")?.textContent).toContain("Camera permission was denied");
    });
    expect(scannerBox.hidden).toBe(true);
    expect(video.hidden).toBe(true);

    allowCamera = true;
    scanButton.click();
    await vi.waitFor(() => {
      flush();
      expect(scannerBox.hidden).toBe(false);
    });
    expect(video.hidden).toBe(false);
    expect(scanButton.getAttribute("aria-pressed")).toBe("true");
    expect(scanButton.textContent).toContain("Stop scan");

    scanButton.click();
    await vi.waitFor(() => {
      flush();
      expect(stoppedTracks).toBe(1);
    });
    expect(scannerBox.hidden).toBe(true);
    expect(video.hidden).toBe(true);
    expect(scanButton.getAttribute("aria-pressed")).toBe("false");
    expect(scanButton.textContent).toContain("Scan QR");
  } finally {
    dispose();
  }
});

it("handles invalid hash, Clear button, and cancelling camera mid-flight", async () => {
  const invalidHost = document.createElement("div");
  document.body.append(invalidHost);
  const disposeInvalid = render(() => <PairCard hash="" />, invalidHost);
  await settleAsync();
  expect(invalidHost.querySelector("#card")?.getAttribute("data-state")).toBe("invalid");
  expect(invalidHost.querySelector("#status")?.textContent).toContain("terminal QR code");
  disposeInvalid();

  const scBytes = new Uint8Array(32).fill(0x77);
  const keyBytes = new Uint8Array(32).fill(0x88);
  const hash = `#sc=${encodeB64Url(scBytes)}&k=${encodeB64Url(keyBytes)}`;

  let resolveMedia: ((stream: unknown) => void) | undefined;
  let lateStopped = 0;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveMedia = resolve;
          }),
      ),
    },
  });

  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(
    () => (
      <PairCard
        hash={hash}
        post={async () => ({
          v: 1,
          state: "active",
          fingerprint: "1111-2222-3333-4444",
          remaining_ms: 180_000,
        })}
      />
    ),
    host,
  );
  await settleAsync();

  const clearBtn = host.querySelector("#clear") as HTMLButtonElement;
  expect(clearBtn.hidden).toBe(true);

  const fill = await agent.act({
    steps: [{ ref: "Node URI or Mihomo YAML", action: "setValue", args: ["vless://demo"] }],
  });
  expect(fill.ok, fill.error?.message).toBe(true);
  flush();
  expect(clearBtn.hidden).toBe(false);

  clearBtn.click();
  flush();
  expect((host.querySelector("#payload") as HTMLTextAreaElement).value).toBe("");
  expect(clearBtn.hidden).toBe(true);

  const scanBtn = host.querySelector("#scan") as HTMLButtonElement;
  scanBtn.click();
  await vi.waitFor(() => {
    expect(resolveMedia).toBeTypeOf("function");
  });
  dispose();

  resolveMedia?.({
    getTracks() {
      return [{ stop: () => (lateStopped += 1) }];
    },
  });
  await vi.waitFor(() => {
    expect(lateStopped).toBe(1);
  });
});
