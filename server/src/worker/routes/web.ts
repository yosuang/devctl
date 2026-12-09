import { Hono } from "hono";
import { protocol } from "../../shared/protocol";
import { logResult, routeName } from "../log";
import { applyHtmlSecurityHeaders, baseSecurityHeaders } from "../security";

async function serveHtmlAsset(
  request: Request,
  assets: Fetcher,
  assetPath: string,
  allowCamera: boolean,
): Promise<Response> {
  const assetReq = new Request(new URL(assetPath, request.url), { method: request.method });
  const assetRes = await assets.fetch(assetReq);
  const headers = new Headers(assetRes.headers);
  applyHtmlSecurityHeaders(headers, {
    allowCamera,
    cacheControl: allowCamera ? "no-store" : undefined,
  });
  if (request.method === "HEAD") {
    await assetRes.body?.cancel();
    return new Response(null, { status: assetRes.status, headers });
  }
  return new Response(assetRes.body, { status: assetRes.status, headers });
}

export function createWebRoutes(): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  router.on(["GET", "HEAD"], "/", (c) =>
    serveHtmlAsset(c.req.raw, c.env.ASSETS, "/index.html", false),
  );
  router.on(["GET", "HEAD"], "/index.html", (c) =>
    serveHtmlAsset(c.req.raw, c.env.ASSETS, "/index.html", false),
  );
  router.on(["GET", "HEAD"], protocol.routes.page, (c) =>
    serveHtmlAsset(c.req.raw, c.env.ASSETS, "/index.html", true),
  );
  router.on(["GET", "HEAD"], "/p.html", (c) =>
    serveHtmlAsset(c.req.raw, c.env.ASSETS, "/index.html", true),
  );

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
