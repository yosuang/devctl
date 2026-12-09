import { Hono } from "hono";
import { logResult, routeName } from "../log";
import { baseSecurityHeaders } from "../security";

async function serveInstallScript(request: Request, assets?: Fetcher): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD") {
    const headers = baseSecurityHeaders("no-store");
    headers.set("content-type", "application/json; charset=utf-8");
    headers.set("allow", "GET, HEAD");
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers,
    });
  }

  if (!assets) {
    const headers = baseSecurityHeaders("no-store");
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers,
    });
  }

  const assetRes = await assets.fetch(
    new Request(new URL(url.pathname, url), { method: request.method }),
  );
  if (!assetRes.ok) {
    await assetRes.body?.cancel();
    const headers = baseSecurityHeaders("no-store");
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers,
    });
  }

  const headers = baseSecurityHeaders("public, max-age=300");
  headers.set("content-type", "text/plain; charset=utf-8");

  if (request.method === "HEAD") {
    await assetRes.body?.cancel();
    return new Response(null, { status: 200, headers });
  }

  return new Response(assetRes.body, { status: 200, headers });
}

export function createInstallRoutes(): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  for (const path of ["/install.sh", "/install.ps1"] as const) {
    router.on(["GET", "HEAD"], path, async (c) => {
      const response = await serveInstallScript(c.req.raw, c.env?.ASSETS);
      logResult(routeName(path), response.status);
      return response;
    });
    router.all(path, async (c) => {
      const response = await serveInstallScript(c.req.raw, c.env?.ASSETS);
      logResult(routeName(path), response.status);
      return response;
    });
  }

  return router;
}
