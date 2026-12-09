import { decodeB64Url, encodeHex, sha256 } from "../../shared/bytes";
import { protocol, type ServerError } from "../../shared/protocol";

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: ServerError };

export interface HelloPayload {
  sessionHash: string;
  pubkey: string;
  signature: string;
}

export interface PreviewPayload {
  sessionHash: string;
}

export interface SubmitPayload {
  sessionHash: string;
  envelope: string;
}

export interface WaitPayload {
  sessionHash: string;
  pubkey: string;
  counter: number;
  signature: string;
}

export interface AckPayload {
  sessionHash: string;
  pubkey: string;
  counter: number;
  envelopeSha256: string;
  signature: string;
}

export function isHex64(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

export async function locateSession(capability: string): Promise<string | null> {
  const raw = decodeB64Url(capability);
  if (!raw || raw.length !== protocol.capability_bytes) return null;
  return encodeHex(await sha256(raw));
}

export async function readBoundedBody(
  request: Request,
): Promise<{ ok: true; text: string } | { ok: false; error: ServerError }> {
  const max = protocol.limits.request_max_bytes;
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > max) return { ok: false, error: "too_large" };
  if (!request.body) return { ok: false, error: "bad_request" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const step = await reader.read();
    if (step.done) break;
    total += step.value.byteLength;
    if (total > max) {
      await reader.cancel();
      return { ok: false, error: "too_large" };
    }
    chunks.push(step.value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function parseExactObject(
  value: unknown,
  keys: readonly string[],
): ParseResult<Record<string, unknown>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "bad_request" };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) return { ok: false, error: "unsupported_version" };
  }
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) return { ok: false, error: "bad_request" };
  }
  if (record.v !== protocol.version) return { ok: false, error: "unsupported_version" };
  return { ok: true, value: record };
}

function textField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function intField(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export async function parseHelloBody(raw: unknown): Promise<ParseResult<HelloPayload>> {
  const shaped = parseExactObject(raw, protocol.bodies.hello);
  if (!shaped.ok) return shaped;
  const capability = textField(shaped.value, "session_capability");
  const pubkey = textField(shaped.value, "pubkey");
  const signature = textField(shaped.value, "signature");
  const sessionHash = capability ? await locateSession(capability) : null;
  if (!pubkey || !signature || !sessionHash) return { ok: false, error: "bad_request" };
  return { ok: true, value: { sessionHash, pubkey, signature } };
}

export async function parsePreviewBody(raw: unknown): Promise<ParseResult<PreviewPayload>> {
  const shaped = parseExactObject(raw, protocol.bodies.session_preview);
  if (!shaped.ok) return shaped;
  const capability = textField(shaped.value, "session_capability");
  const sessionHash = capability ? await locateSession(capability) : null;
  if (!sessionHash) return { ok: false, error: "bad_request" };
  return { ok: true, value: { sessionHash } };
}

export async function parseSubmitBody(raw: unknown): Promise<ParseResult<SubmitPayload>> {
  const shaped = parseExactObject(raw, protocol.bodies.submit);
  if (!shaped.ok) return shaped;
  const capability = textField(shaped.value, "session_capability");
  const envelope = textField(shaped.value, "envelope");
  const sessionHash = capability ? await locateSession(capability) : null;
  if (!envelope || !sessionHash) return { ok: false, error: "bad_request" };
  return { ok: true, value: { sessionHash, envelope } };
}

export async function parseWaitBody(raw: unknown): Promise<ParseResult<WaitPayload>> {
  const shaped = parseExactObject(raw, protocol.bodies.wait);
  if (!shaped.ok) return shaped;
  const capability = textField(shaped.value, "session_capability");
  const pubkey = textField(shaped.value, "pubkey");
  const signature = textField(shaped.value, "signature");
  const counter = intField(shaped.value, "counter");
  const sessionHash = capability ? await locateSession(capability) : null;
  if (!pubkey || !signature || counter === null || !sessionHash) {
    return { ok: false, error: "bad_request" };
  }
  return { ok: true, value: { sessionHash, pubkey, counter, signature } };
}

export async function parseAckBody(raw: unknown): Promise<ParseResult<AckPayload>> {
  const shaped = parseExactObject(raw, protocol.bodies.ack);
  if (!shaped.ok) return shaped;
  const capability = textField(shaped.value, "session_capability");
  const pubkey = textField(shaped.value, "pubkey");
  const envelopeSha256 = textField(shaped.value, "envelope_sha256");
  const signature = textField(shaped.value, "signature");
  const counter = intField(shaped.value, "counter");
  const sessionHash = capability ? await locateSession(capability) : null;
  if (
    !pubkey ||
    !envelopeSha256 ||
    !isHex64(envelopeSha256) ||
    !signature ||
    counter === null ||
    !sessionHash
  ) {
    return { ok: false, error: "bad_request" };
  }
  return { ok: true, value: { sessionHash, pubkey, counter, envelopeSha256, signature } };
}
