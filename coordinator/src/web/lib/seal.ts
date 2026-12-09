import { concat, decodeB64Url, encodeB64Url, sha256, utf8 } from "../../shared/bytes";
import { PAIR_PROTOCOL } from "./pair-constants";

export interface SessionParams {
  sc: string;
  scBytes: Uint8Array;
  keyBytes: Uint8Array;
}

export type PairPost = (
  path: string,
  body: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

export function sessionParamsFromHash(hash: string): SessionParams | null {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  let sc = "";
  let k = "";
  for (const part of body.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq);
    const val = part.slice(eq + 1);
    if (name === PAIR_PROTOCOL.sessionParam) sc = val;
    else if (name === PAIR_PROTOCOL.keyParam) k = val;
  }
  if (!sc || !k) return null;
  const scBytes = decodeB64Url(sc);
  const keyBytes = decodeB64Url(k);
  if (
    !scBytes ||
    scBytes.length !== PAIR_PROTOCOL.capabilityBytes ||
    !keyBytes ||
    keyBytes.length !== PAIR_PROTOCOL.keyBytes
  ) {
    return null;
  }
  return { sc, scBytes, keyBytes };
}

export function wipeSessionParams(params: SessionParams | null): void {
  if (!params) return;
  params.scBytes.fill(0);
  params.keyBytes.fill(0);
}

export async function sealPayload(params: SessionParams, plaintext: string): Promise<string> {
  const plainBytes = utf8(plaintext);
  const nonce = new Uint8Array(PAIR_PROTOCOL.nonceBytes);
  crypto.getRandomValues(nonce);
  const sessionHash = await sha256(params.scBytes);
  const aad = concat([utf8(PAIR_PROTOCOL.envelopeName), new Uint8Array([0]), sessionHash]);
  try {
    const aesKey = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(params.keyBytes),
      { name: "AES-GCM" },
      false,
      ["encrypt"],
    );
    const ctBuf = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: nonce,
        additionalData: new Uint8Array(aad),
        tagLength: PAIR_PROTOCOL.tagBytes * 8,
      },
      aesKey,
      new Uint8Array(plainBytes),
    );
    return JSON.stringify({
      v: PAIR_PROTOCOL.version,
      aead: PAIR_PROTOCOL.aead,
      nonce: encodeB64Url(nonce),
      ct: encodeB64Url(new Uint8Array(ctBuf)),
    });
  } finally {
    plainBytes.fill(0);
    aad.fill(0);
  }
}

export async function postPairJson(
  path: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}
