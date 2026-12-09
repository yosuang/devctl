import { Hono } from "hono";
import { originFromUrl } from "../../shared/bytes";
import { errorStatus, protocol, type ServerError } from "../../shared/protocol";
import { admit, sourceKey } from "../domain/gate-client";
import {
  isHex64,
  parseAckBody,
  parseHelloBody,
  parsePreviewBody,
  parseSubmitBody,
  parseWaitBody,
  readBoundedBody,
} from "../domain/validation";
import { logResult, routeName } from "../log";
import { baseSecurityHeaders } from "../security";

function sessionJson(
  route: string,
  body: Record<string, unknown>,
  status: number,
  error?: ServerError,
): Response {
  const headers = baseSecurityHeaders(protocol.http.cache_control);
  headers.set("content-type", "application/json; charset=utf-8");
  logResult(route, status, error);
  return new Response(JSON.stringify(body), { status, headers });
}

function sessionError(
  route: string,
  error: ServerError,
  status = errorStatus(error),
): Response {
  return sessionJson(route, { v: protocol.version, error }, status, error);
}

async function readJsonPayload(
  request: Request,
): Promise<{ ok: true; data: unknown } | { ok: false; error: ServerError }> {
  const body = await readBoundedBody(request);
  if (!body.ok) return body;
  try {
    return { ok: true, data: JSON.parse(body.text) };
  } catch {
    return { ok: false, error: "bad_request" };
  }
}

export function createSessionRoutes(): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  router.get(protocol.routes.session_socket, async (c) => {
    const route = routeName(protocol.routes.session_socket);
    const upgrade = c.req.header("Upgrade");
    if (c.req.method !== "GET" || upgrade?.toLowerCase() !== "websocket") {
      return sessionError(route, "bad_request", protocol.http.method_not_allowed);
    }
    const hash = c.req.header(protocol.session_header) ?? "";
    if (!isHex64(hash)) {
      return sessionError(route, "unauthorized");
    }
    const response = await c.env.SESSION.getByName(hash).fetch(c.req.raw);
    logResult(route, response.status);
    return response;
  });

  router.post(protocol.routes.session_hello, async (c) => {
    const route = routeName(protocol.routes.session_hello);
    const json = await readJsonPayload(c.req.raw);
    if (!json.ok) return sessionError(route, json.error);
    const parsed = await parseHelloBody(json.data);
    if (!parsed.ok) return sessionError(route, parsed.error);

    const origin = originFromUrl(new URL(c.req.url));
    const { sessionHash, pubkey, signature } = parsed.value;
    const stub = c.env.SESSION.getByName(sessionHash);

    let result = await stub.hello({ sessionHash, pubkey, signature, origin });
    if (result.error === "unauthorized") {
      const granted = await admit(c.env, sourceKey(c.req.raw));
      if ("error" in granted) return sessionError(route, granted.error);
      result = await stub.hello({
        sessionHash,
        pubkey,
        signature,
        origin,
        grant_id: granted.id,
        grant_source: granted.source_name,
      });
    }

    const bodyOut: Record<string, unknown> = { v: protocol.version };
    if (result.fingerprint) bodyOut.fingerprint = result.fingerprint;
    if (result.expires_at !== undefined) bodyOut.expires_at = result.expires_at;
    if (result.error) bodyOut.error = result.error;
    const status = result.error ? errorStatus(result.error) : protocol.http.success;
    return sessionJson(route, bodyOut, status, result.error);
  });

  router.post(protocol.routes.session_preview, async (c) => {
    const route = routeName(protocol.routes.session_preview);
    const json = await readJsonPayload(c.req.raw);
    if (!json.ok) return sessionError(route, json.error);
    const parsed = await parsePreviewBody(json.data);
    if (!parsed.ok) return sessionError(route, parsed.error);

    const result = await c.env.SESSION.getByName(parsed.value.sessionHash).preview({
      sessionHash: parsed.value.sessionHash,
    });
    if (result.error) return sessionError(route, result.error);
    return sessionJson(
      route,
      {
        v: protocol.version,
        state: result.state,
        fingerprint: result.fingerprint,
        expires_at: result.expires_at,
        remaining_ms: result.remaining_ms,
      },
      protocol.http.success,
    );
  });

  router.post(protocol.routes.session_submit, async (c) => {
    const route = routeName(protocol.routes.session_submit);
    const json = await readJsonPayload(c.req.raw);
    if (!json.ok) return sessionError(route, json.error);
    const parsed = await parseSubmitBody(json.data);
    if (!parsed.ok) return sessionError(route, parsed.error);

    const result = await c.env.SESSION.getByName(parsed.value.sessionHash).submit({
      sessionHash: parsed.value.sessionHash,
      envelope: parsed.value.envelope,
    });
    if (result.error) return sessionError(route, result.error);
    return sessionJson(route, { v: protocol.version, state: result.state }, protocol.http.success);
  });

  router.post(protocol.routes.session_wait, async (c) => {
    const route = routeName(protocol.routes.session_wait);
    const json = await readJsonPayload(c.req.raw);
    if (!json.ok) return sessionError(route, json.error);
    const parsed = await parseWaitBody(json.data);
    if (!parsed.ok) return sessionError(route, parsed.error);

    const origin = originFromUrl(new URL(c.req.url));
    const result = await c.env.SESSION.getByName(parsed.value.sessionHash).wait({
      sessionHash: parsed.value.sessionHash,
      pubkey: parsed.value.pubkey,
      counter: parsed.value.counter,
      signature: parsed.value.signature,
      origin,
    });
    if (result.error) return sessionError(route, result.error);
    const bodyOut: Record<string, unknown> = { v: protocol.version, state: result.state };
    if (result.envelope !== undefined) bodyOut.envelope = result.envelope;
    if (result.envelope_sha256 !== undefined) bodyOut.envelope_sha256 = result.envelope_sha256;
    return sessionJson(route, bodyOut, protocol.http.success);
  });

  router.post(protocol.routes.session_ack, async (c) => {
    const route = routeName(protocol.routes.session_ack);
    const json = await readJsonPayload(c.req.raw);
    if (!json.ok) return sessionError(route, json.error);
    const parsed = await parseAckBody(json.data);
    if (!parsed.ok) return sessionError(route, parsed.error);

    const origin = originFromUrl(new URL(c.req.url));
    const result = await c.env.SESSION.getByName(parsed.value.sessionHash).ack({
      sessionHash: parsed.value.sessionHash,
      pubkey: parsed.value.pubkey,
      counter: parsed.value.counter,
      envelopeSha256: parsed.value.envelopeSha256,
      signature: parsed.value.signature,
      origin,
    });
    if (result.error) return sessionError(route, result.error);
    return sessionJson(route, { v: protocol.version, state: result.state }, protocol.http.success);
  });

  router.post("/v1/*", (c) => {
    const route = routeName(new URL(c.req.url).pathname);
    return sessionError(route, "bad_request", 404);
  });

  router.all("/v1/*", (c) => {
    const route = routeName(new URL(c.req.url).pathname);
    return sessionError(route, "bad_request", protocol.http.method_not_allowed);
  });

  return router;
}
