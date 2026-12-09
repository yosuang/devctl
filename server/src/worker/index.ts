import { app } from "./app";

export { CreateGate } from "./durable-objects/gate";
export { SessionDO } from "./durable-objects/session";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
