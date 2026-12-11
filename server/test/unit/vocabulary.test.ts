import { describe, expect, it } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { signedMessage } from "../../src/worker/domain/sign";
import { protocol } from "../../src/shared/protocol";
import { PAIR_PROTOCOL } from "../../src/web/lib/pair-constants";

const encoder = new TextEncoder();
const rootDir = join(import.meta.dirname, "..", "..");

function concat(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.byteLength;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

async function digest(parts: Uint8Array[]): Promise<Uint8Array> {
  const bytes = concat(parts);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
}

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else out.push(full);
  }
  return out;
}

describe("protocol vocabulary and invariants", () => {
  it("publishes one vocabulary for states, errors, envelopes, and signature order", async () => {
    expect(protocol.version).toBe(1);
    expect(protocol.session_states).toEqual(["active", "submitted", "consumed", "expired"]);
    expect(protocol.terminal_states).toEqual(["consumed", "expired"]);
    expect(protocol.errors.server).toEqual([
      "bad_request",
      "unauthorized",
      "forbidden",
      "session_not_found",
      "consumed",
      "expired",
      "too_large",
      "unsupported_version",
      "rate_limited",
      "conflict",
    ]);
    expect(protocol.envelope).toMatchObject({
      name: "devctl-pair-v1",
      aead: "aes-256-gcm",
      encoding: "base64url",
      key_bytes: 32,
      nonce_bytes: 12,
      tag_bytes: 16,
      max_bytes: 65536,
    });
    expect(protocol.limits).toMatchObject({
      source_admits_per_window: 3,
      window_ms: 300000,
      shard_count: 16,
      shard_admits_per_window: 4,
      grant_ttl_ms: 60000,
      session_ttl_ms: 300000,
      envelope_max_bytes: 65536,
      request_max_bytes: 73728,
    });

    const zero = new Uint8Array([0]);
    const counter = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 7]);
    const sessionHash = new Uint8Array(32).fill(0x44);
    const pubkey = new Uint8Array(32).fill(0x33);
    const envHash = new Uint8Array(32).fill(0x55);
    const origin = encoder.encode("http://127.0.0.1:8787");
    const ackDigest = await digest([
      encoder.encode("POST"),
      zero,
      encoder.encode("/v1/sessions/ack"),
      zero,
      origin,
      zero,
      sessionHash,
      counter,
      envHash,
    ]);
    const ackMessage = concat([
      encoder.encode("devctl-pair/ack/v1"),
      zero,
      sessionHash,
      pubkey,
      counter,
      ackDigest,
    ]);
    expect(
      await signedMessage("ack", {
        origin: "http://127.0.0.1:8787",
        session_hash: sessionHash,
        receiver_pubkey: pubkey,
        counter: 7,
        envelope_sha256: envHash,
      }),
    ).toEqual(ackMessage);
  });

  it("keeps browser pairing constants synchronized with v1.json", () => {
    expect(protocol.version).toBe(PAIR_PROTOCOL.version);
    expect(protocol.routes.session_preview).toBe(PAIR_PROTOCOL.previewRoute);
    expect(protocol.routes.session_submit).toBe(PAIR_PROTOCOL.submitRoute);
    expect(protocol.qr.session_fragment_parameter).toBe(PAIR_PROTOCOL.sessionParam);
    expect(protocol.qr.key_fragment_parameter).toBe(PAIR_PROTOCOL.keyParam);
    expect(protocol.capability_bytes).toBe(PAIR_PROTOCOL.capabilityBytes);
    expect(protocol.envelope.key_bytes).toBe(PAIR_PROTOCOL.keyBytes);
    expect(protocol.envelope.nonce_bytes).toBe(PAIR_PROTOCOL.nonceBytes);
    expect(protocol.envelope.tag_bytes).toBe(PAIR_PROTOCOL.tagBytes);
    expect(protocol.envelope.name).toBe(PAIR_PROTOCOL.envelopeName);
    expect(protocol.envelope.aead).toBe(PAIR_PROTOCOL.aead);
  });

  it("keeps DO storage local, R2 strictly read-only, and browser source free of forbidden identifiers", () => {
    const sessionSource = readFileSync(
      join(rootDir, "src/worker/durable-objects/session.ts"),
      "utf8",
    );
    const gateSource = readFileSync(join(rootDir, "src/worker/durable-objects/gate.ts"), "utf8");
    const envelopeSource = readFileSync(join(rootDir, "src/worker/domain/envelope.ts"), "utf8");
    const artifactsSource = readFileSync(join(rootDir, "src/worker/routes/artifacts.ts"), "utf8");

    for (const source of [sessionSource, gateSource]) {
      expect(source).not.toContain("deleteAll");
      expect(source).not.toContain("await fetch(");
      expect(source).not.toContain("globalThis.fetch");
      expect(source).not.toContain("TICKET");
    }
    expect(gateSource).not.toContain("fetch(");
    expect(sessionSource).not.toContain("argon2id");
    expect(envelopeSource).not.toContain("argon2id");
    expect(envelopeSource).not.toContain("deriveBits");

    expect(artifactsSource).not.toContain(".put(");
    expect(artifactsSource).not.toContain(".delete(");
    expect(artifactsSource).not.toContain("createMultipartUpload");

    for (const file of collectFiles(join(rootDir, "src/web"))) {
      const content = readFileSync(file, "utf8");
      for (const word of protocol.browser_forbidden_identifiers) {
        expect(content.includes(word)).toBe(false);
      }
      expect(content).not.toContain("outerHTML");
      expect(content).not.toContain("insertAdjacentHTML");
      expect(content).not.toContain("document.write");
      expect(content).not.toContain("eval(");
    }

    const docSource = readFileSync(join(rootDir, "src/web/Document.tsx"), "utf8");
    expect(docSource).not.toContain("<style");
    expect(docSource).not.toContain("style=");
    expect(docSource).not.toContain("javascript:");
    for (const word of protocol.browser_forbidden_identifiers) {
      expect(docSource.includes(word)).toBe(false);
    }

    const proxyKeywords = [
      "vless",
      "vmess",
      "trojan",
      "shadowsocks",
      "ss://",
      "hy2",
      "hysteria",
      "mihomo",
      "clash",
    ];
    for (const file of collectFiles(join(rootDir, "src"))) {
      const lower = readFileSync(file, "utf8").toLowerCase();
      for (const word of proxyKeywords) {
        expect(lower.includes(word), `${file} contains "${word}"`).toBe(false);
      }
    }
  });
});
