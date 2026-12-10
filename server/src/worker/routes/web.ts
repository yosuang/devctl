import { Hono } from "hono";
import { protocol } from "../../shared/protocol";
import { logResult, routeName } from "../log";
import {
  applyHtmlSecurityHeaders,
  baseSecurityHeaders,
  generateCspNonce,
  routeSecurityPolicy,
} from "../security";

export interface PageRenderOptions {
  nonce: { script: string; style: string | false };
  renderMode: "stream" | "async";
  event?: Record<string, unknown>;
}

export type PageRenderer = (request: Request, options: PageRenderOptions) => Promise<Response>;

const isDevRuntime = (): boolean => (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

export async function renderWebPage(
  request: Request,
  renderPage: PageRenderer | undefined,
  locals?: Record<string, unknown>,
): Promise<Response> {
  if (!renderPage) {
    const headers = baseSecurityHeaders("no-store");
    headers.set("content-type", "text/plain; charset=utf-8");
    return new Response("SSR renderer unavailable", { status: 500, headers });
  }

  const pathname = new URL(request.url).pathname;
  const policy = routeSecurityPolicy(pathname);
  const nonce = generateCspNonce();
  const allowDevStyleNonce = isDevRuntime();

  const renderRequest =
    request.method === "HEAD"
      ? new Request(request.url, { method: "GET", headers: request.headers })
      : request;

  const rendered = await renderPage(renderRequest, {
    nonce: {
      script: nonce,
      style: allowDevStyleNonce ? nonce : false,
    },
    renderMode: policy.renderMode,
    event: locals ? { locals } : undefined,
  });

  const headers = new Headers(rendered.headers);
  if (!headers.has("content-type")) {
    headers.set("content-type", "text/html; charset=utf-8");
  }
  applyHtmlSecurityHeaders(headers, {
    policy,
    scriptNonce: nonce,
    styleNonce: allowDevStyleNonce ? nonce : undefined,
  });

  if (request.method === "HEAD") {
    await rendered.body?.cancel();
    return new Response(null, { status: rendered.status, headers });
  }

  return new Response(rendered.body, { status: rendered.status, headers });
}

export function createWebRoutes(renderPage?: PageRenderer): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  router.on(["GET", "HEAD"], "/", (c) => renderWebPage(c.req.raw, renderPage));
  router.on(["GET", "HEAD"], "/index.html", (c) => renderWebPage(c.req.raw, renderPage));
  router.on(["GET", "HEAD"], protocol.routes.page, (c) => renderWebPage(c.req.raw, renderPage));
  router.on(["GET", "HEAD"], "/p.html", (c) => renderWebPage(c.req.raw, renderPage));

  router.on(["GET", "HEAD"], "*", (c) => c.env.ASSETS.fetch(c.req.raw));

  router.all("*", (c) => {
    const route = routeName(new URL(c.req.url).pathname);
    const headers = baseSecurityHeaders(protocol.http.cache_control);
    headers.set("content-type", "application/json; charset=utf-8");
    logResult(route, protocol.http.method_not_allowed, "bad_request");
    return new Response(JSON.stringify({ v: protocol.version, error: "bad_request" }), {
      status: protocol.http.method_not_allowed,
      headers,
    });
  });

  return router;
}
