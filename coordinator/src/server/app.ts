import { Hono } from "hono";
import { protocol } from "../shared/protocol";
import { logError, routeName } from "./log";
import { createArtifactRoutes } from "./routes/artifacts";
import { createInstallRoutes } from "./routes/install";
import { createSessionRoutes } from "./routes/sessions";
import { createWebRoutes } from "./routes/web";
import { baseSecurityHeaders } from "./security";

export function createApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();

  app.onError((_err, c) => {
    const pathname = new URL(c.req.url).pathname;
    logError(routeName(pathname), 500, "bad_request");
    const headers = baseSecurityHeaders(protocol.http.cache_control);
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ v: protocol.version, error: "bad_request" }), {
      status: 500,
      headers,
    });
  });

  app.route("/", createArtifactRoutes());
  app.route("/", createInstallRoutes());
  app.route("/", createSessionRoutes());
  app.route("/", createWebRoutes());

  return app;
}

export const app = createApp();

export default app;
