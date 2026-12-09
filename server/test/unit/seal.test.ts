import { describe, expect, it } from "vite-plus/test";
import { checkEnvelope } from "../../src/worker/domain/envelope";
import { decodeB64Url, encodeB64Url, sha256, utf8 } from "../../src/shared/bytes";
import { protocol } from "../../src/shared/protocol";
import { sealPayload, sessionParamsFromHash, wipeSessionParams } from "../../src/web/lib/seal";

describe("browser payload sealing", () => {
  it("parses #sc and #k and seals AES-256-GCM envelopes verifiable with protocol AAD", async () => {
    const scBytes = new Uint8Array(32).fill(0x11);
    const keyBytes = new Uint8Array(32).fill(0x22);
    const hash = `#sc=${encodeB64Url(scBytes)}&k=${encodeB64Url(keyBytes)}`;

    const params = sessionParamsFromHash(hash);
    expect(params).not.toBeNull();
    expect(sessionParamsFromHash(`#sc=${encodeB64Url(scBytes)}`)).toBeNull();
    expect(sessionParamsFromHash("#sc=short&k=short")).toBeNull();

    const plaintext = "hysteria2://example-auth@192.0.2.1:443/?sni=example.invalid";
    const sealed = await sealPayload(params!, plaintext);
    expect(checkEnvelope(sealed)).toBeNull();

    const parsed = JSON.parse(sealed) as { v: number; aead: string; nonce: string; ct: string };
    expect(parsed.v).toBe(1);
    expect(parsed.aead).toBe("aes-256-gcm");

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
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(decodeB64Url(parsed.nonce)!),
        additionalData: aad,
        tagLength: 128,
      },
      aesKey,
      new Uint8Array(decodeB64Url(parsed.ct)!),
    );
    expect(new TextDecoder().decode(plainBuf)).toBe(plaintext);

    wipeSessionParams(params);
    expect(params!.scBytes.every((b) => b === 0)).toBe(true);
    expect(params!.keyBytes.every((b) => b === 0)).toBe(true);
  });
});
