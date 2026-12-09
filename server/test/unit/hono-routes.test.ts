import { describe, expect, it } from "bun:test";
import { app } from "../../src/worker/app";
import { protocol } from "../../src/shared/protocol";

describe("Hono v5 app request handling in Bun", () => {
  it("enforces HTTP method allow-lists and security headers without bindings", async () => {
    const postInstall = await app.request("/install.sh", { method: "POST" });
    expect(postInstall.status).toBe(405);
    expect(postInstall.headers.get("allow")).toBe("GET, HEAD");
    expect(postInstall.headers.get("cache-control")).toBe("no-store");
    expect(postInstall.headers.get("x-content-type-options")).toBe("nosniff");
    expect(postInstall.headers.get("x-frame-options")).toBe("DENY");
    expect(await postInstall.json()).toEqual({ error: "method_not_allowed" });

    const putArtifacts = await app.request("/artifacts", { method: "PUT" });
    expect(putArtifacts.status).toBe(405);
    expect(await putArtifacts.json()).toEqual({ error: "method_not_allowed" });

    const getSession = await app.request(protocol.routes.session_preview, { method: "GET" });
    expect(getSession.status).toBe(405);
    expect(getSession.headers.get("cache-control")).toBe("no-store");
    expect(await getSession.json()).toEqual({ v: 1, error: "bad_request" });

    const headSocket = await app.request(protocol.routes.session_socket, {
      method: "HEAD",
      headers: {
        Upgrade: "websocket",
        [protocol.session_header]: "a".repeat(64),
      },
    });
    expect(headSocket.status).toBe(405);

    const unknownV1 = await app.request("/v1/nonexistent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(unknownV1.status).toBe(404);
    expect(await unknownV1.json()).toEqual({ v: 1, error: "bad_request" });
  });

  it("rejects declared oversized session bodies with 413 before DO lookup", async () => {
    const res = await app.request(protocol.routes.session_submit, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(protocol.limits.request_max_bytes + 1),
      },
      body: JSON.stringify({ v: 1 }),
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ v: 1, error: "too_large" });
  });

  it("rejects invalid JSON or wrong protocol version on session routes", async () => {
    const badJson = await app.request(protocol.routes.session_preview, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{broken",
    });
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toEqual({ v: 1, error: "bad_request" });

    const wrongVersion = await app.request(protocol.routes.session_preview, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ v: 2, session_capability: "x" }),
    });
    expect(wrongVersion.status).toBe(400);
    expect(await wrongVersion.json()).toEqual({ v: 1, error: "unsupported_version" });
  });
});
