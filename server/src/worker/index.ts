import { handleRequest } from "virtual:solid-ssr-handler";
import { createApp } from "./app";

export { CreateGate } from "./durable-objects/gate";
export { SessionDO } from "./durable-objects/session";

const workerApp = createApp({
  renderPage: handleRequest,
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return workerApp.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
