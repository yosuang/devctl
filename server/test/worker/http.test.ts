import { SELF, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { expect, it, vi } from "vite-plus/test";
import app from "../../src/worker/app";
import { logError, logEvent, type LogFields } from "../../src/worker/log";
import { buildWebCsp, CAMERA_PERMISSIONS_POLICY } from "../../src/worker/security";
import { decodeB64Url, encodeB64Url, encodeHex, sha256, utf8 } from "../../src/shared/bytes";
import { protocol } from "../../src/shared/protocol";
import { sealPayload, sessionParamsFromHash } from "../../src/web/lib/seal";
import {
  CIPHERTEXT,
  ORIGIN,
  SHARE_URI,
  dumpSession,
  exampleBytes,
  exampleEnvelope,
  openSession,
  post,
  receiver,
  signedAck,
  signedHello,
  signedWait,
} from "./support";

it("GET on session API fails closed and unknown sessions return 404 without DB writes", async () => {
  const absent = exampleBytes("getnone");
  const name = encodeHex(await sha256(absent));
  const missing = await SELF.fetch(
    `${ORIGIN}${protocol.routes.session_preview}?sc=${encodeB64Url(absent)}`,
    { method: "GET" },
  );
  expect(missing.status).toBe(405);
  expect(await missing.text()).not.toContain(encodeB64Url(absent));
  expect((await dumpSession(name)).state).toBeNull();

  const headSocket = await SELF.fetch(`${ORIGIN}${protocol.routes.session_socket}`, {
    method: "HEAD",
    headers: { [protocol.session_header]: name },
  });
  expect(headSocket.status).toBe(405);

  const headCtx = createExecutionContext();
  const headUpgrade = await app.fetch(
    new Request(`${ORIGIN}${protocol.routes.session_socket}`, {
      method: "HEAD",
      headers: { Upgrade: "websocket", [protocol.session_header]: name },
    }),
    env,
    headCtx,
  );
  await waitOnExecutionContext(headCtx);
  expect(headUpgrade.status).toBe(405);
  expect((await dumpSession(name)).state).toBeNull();

  const notFound = await post(protocol.routes.session_preview, {
    v: 1,
    session_capability: encodeB64Url(absent),
  });
  expect(notFound.status).toBe(404);
  expect(notFound.json).toEqual({ v: 1, error: "session_not_found" });
  expect((await dumpSession(name)).state).toBeNull();
});

it("full HTTP hello, preview, submit, wait, and ack lifecycle", async () => {
  const who = await receiver();
  const secret = exampleBytes("httpflow");
  const capability = encodeB64Url(secret);
  const name = encodeHex(await sha256(secret));

  const helloRes = await post(protocol.routes.session_hello, {
    v: 1,
    session_capability: capability,
    pubkey: who.b64,
    signature: await signedHello(who, name),
  });
  expect(helloRes.status).toBe(200);
  expect(helloRes.headers.get("cache-control")).toBe("no-store");
  expect(helloRes.json.fingerprint).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);

  const previewRes = await post(protocol.routes.session_preview, {
    v: 1,
    session_capability: capability,
  });
  expect(previewRes.status).toBe(200);
  expect(previewRes.json.state).toBe("active");
  expect(previewRes.json.fingerprint).toBe(helloRes.json.fingerprint);
  expect(previewRes.json.remaining_ms).toBeTypeOf("number");
  expect(previewRes.json.pubkey).toBeUndefined();

  const waitEmpty = await post(protocol.routes.session_wait, {
    v: 1,
    session_capability: capability,
    pubkey: who.b64,
    counter: 0,
    signature: await signedWait(who, name, 0),
  });
  expect(waitEmpty.status).toBe(200);
  expect(waitEmpty.json).toEqual({ v: 1, state: "active" });

  const envBody = exampleEnvelope();
  const submitRes = await post(protocol.routes.session_submit, {
    v: 1,
    session_capability: capability,
    envelope: envBody,
  });
  expect(submitRes.status).toBe(200);
  expect(submitRes.json).toEqual({ v: 1, state: "submitted" });

  const wrongOriginWait = await post(protocol.routes.session_wait, {
    v: 1,
    session_capability: capability,
    pubkey: who.b64,
    counter: 1,
    signature: await signedWait(who, name, 1, "http://127.0.0.1"),
  });
  expect(wrongOriginWait.status).toBe(401);
  expect(wrongOriginWait.text).not.toContain(CIPHERTEXT);

  const waitRes = await post(protocol.routes.session_wait, {
    v: 1,
    session_capability: capability,
    pubkey: who.b64,
    counter: 1,
    signature: await signedWait(who, name, 1),
  });
  expect(waitRes.status).toBe(200);
  expect(waitRes.json.state).toBe("submitted");
  expect(waitRes.json.envelope).toBe(envBody);
  const envHash =
    typeof waitRes.json.envelope_sha256 === "string" ? waitRes.json.envelope_sha256 : "";
  expect(envHash).toMatch(/^[0-9a-f]{64}$/);

  const ackRes = await post(protocol.routes.session_ack, {
    v: 1,
    session_capability: capability,
    pubkey: who.b64,
    counter: 2,
    envelope_sha256: envHash,
    signature: await signedAck(who, name, 2, envHash),
  });
  expect(ackRes.status).toBe(200);
  expect(ackRes.json).toEqual({ v: 1, state: "consumed" });

  const after = await dumpSession(name);
  expect(after.state).toBe("consumed");
  expect(after.envelope).toBeNull();
});

it("enforces CreateGate rate limit on session_hello", async () => {
  const source = "192.0.2.240";
  const who = await receiver();
  for (let i = 0; i < 3; i++) {
    const secret = exampleBytes(`rate${i}`);
    const name = encodeHex(await sha256(secret));
    const response = await post(
      protocol.routes.session_hello,
      {
        v: 1,
        session_capability: encodeB64Url(secret),
        pubkey: who.b64,
        signature: await signedHello(who, name),
      },
      source,
    );
    expect(response.status).toBe(200);
  }
  const secret = exampleBytes("rate3");
  const name = encodeHex(await sha256(secret));
  const denied = await post(
    protocol.routes.session_hello,
    {
      v: 1,
      session_capability: encodeB64Url(secret),
      pubkey: who.b64,
      signature: await signedHello(who, name),
    },
    source,
  );
  expect(denied.status).toBe(429);
  expect(denied.json).toEqual({ v: 1, error: "rate_limited" });
  expect((await dumpSession(name)).state).toBeNull();
});

it("logs and error bodies omit sensitive material", async () => {
  const who = await receiver();
  const session = await openSession("logme", who);
  const directLines: string[] = [];
  const directSpy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    directLines.push(args.map((arg) => String(arg)).join(" "));
  });
  try {
    logEvent("result", {
      route: "session_hello",
      status: 400,
      error: "bad_request",
      ...({
        session_capability: session.capability,
        envelope: exampleEnvelope(),
        uri: SHARE_URI,
      } as object),
    } as LogFields);
  } finally {
    directSpy.mockRestore();
  }
  const direct = directLines.at(-1) ?? "";
  expect(direct).not.toContain(session.capability);
  expect(direct).not.toContain(CIPHERTEXT);
  expect(direct).not.toContain(SHARE_URI);
  expect(direct).toContain("bad_request");

  const errorLines: string[] = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errorLines.push(args.map((arg) => String(arg)).join(" "));
  });
  try {
    logError("session_hello", 500, "bad_request");
  } finally {
    errorSpy.mockRestore();
  }
  expect(errorLines).toHaveLength(1);
  expect(errorLines[0]).toContain('"event":"error"');
});

it("GET /p enforces per-request CSP nonce, no-store, camera Permissions-Policy, and SSR markup", async () => {
  const response = await SELF.fetch(`${ORIGIN}/p`);
  expect(response.status).toBe(200);
  const csp = response.headers.get("content-security-policy") ?? "";
  const nonceMatch = /script-src 'self' 'nonce-([A-Za-z0-9_-]+)'/.exec(csp);
  expect(nonceMatch).not.toBeNull();
  const nonce = nonceMatch![1]!;
  expect(csp).toBe(buildWebCsp({ scriptNonce: nonce }));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("permissions-policy")).toBe(CAMERA_PERMISSIONS_POLICY);

  const html = await response.text();
  expect(html).toContain("<title>Send configuration — DevCTL</title>");
  expect(html).toMatch(/<main\b[^>]*id="card"/);
  expect(html).toContain("Send configuration");
  expect(html).toMatch(/<link rel="stylesheet" href="\/assets\/[^"]+\.css"/);
  expect(html).not.toContain("<style");
  expect(html).not.toContain("style=");

  const scriptTags = html.match(/<script\b[^>]*>/g) ?? [];
  expect(scriptTags.length).toBeGreaterThanOrEqual(2);
  for (const tag of scriptTags) {
    expect(tag).toContain(`nonce="${nonce}"`);
  }

  for (const word of protocol.browser_forbidden_identifiers) {
    expect(html.includes(word), word).toBe(false);
  }

  const secondResponse = await SELF.fetch(`${ORIGIN}/p`);
  const secondCsp = secondResponse.headers.get("content-security-policy") ?? "";
  const secondNonce = /script-src 'self' 'nonce-([A-Za-z0-9_-]+)'/.exec(secondCsp)?.[1];
  expect(secondNonce).toBeTruthy();
  expect(secondNonce).not.toBe(nonce);
  await secondResponse.body?.cancel();
});

it("a declared oversized body is refused before a durable object write", async () => {
  const secret = exampleBytes("toobig");
  const response = await SELF.fetch(`${ORIGIN}${protocol.routes.session_submit}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": String(protocol.limits.request_max_bytes + 1),
      "CF-Connecting-IP": "192.0.2.241",
    },
    body: JSON.stringify({ v: 1 }),
  });
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ v: 1, error: "too_large" });
  expect((await dumpSession(encodeHex(await sha256(secret)))).state).toBeNull();
});

it("browser sealPayload submits through Worker to SessionDO and decrypts cleanly on wait", async () => {
  const who = await receiver();
  const session = await openSession("e2eseal", who);
  const params = sessionParamsFromHash(`#sc=${session.capability}&k=${encodeB64Url(session.key)}`);
  expect(params).not.toBeNull();

  const sealed = await sealPayload(params!, SHARE_URI);
  const submitRes = await post(protocol.routes.session_submit, {
    v: 1,
    session_capability: session.capability,
    envelope: sealed,
  });
  expect(submitRes.status).toBe(200);
  expect(submitRes.json).toEqual({ v: 1, state: "submitted" });

  const waitRes = await post(protocol.routes.session_wait, {
    v: 1,
    session_capability: session.capability,
    pubkey: who.b64,
    counter: 0,
    signature: await signedWait(who, session.name, 0),
  });
  expect(waitRes.status).toBe(200);
  const envelopeStr = typeof waitRes.json.envelope === "string" ? waitRes.json.envelope : "";
  expect(envelopeStr).not.toContain(SHARE_URI);

  const parsed = JSON.parse(envelopeStr) as { nonce: string; ct: string };
  const aadPrefix = utf8(protocol.envelope.name);
  const aad = new Uint8Array(aadPrefix.length + 1 + 32);
  aad.set(aadPrefix, 0);
  aad[aadPrefix.length] = 0;
  aad.set(await sha256(params!.scBytes), aadPrefix.length + 1);
  const aesKey = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(session.key),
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
  expect(new TextDecoder().decode(plainBuf)).toBe(SHARE_URI);
});
