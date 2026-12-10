import { getRequestEvent, isServer } from "@solidjs/web";
import { isSafeName } from "../../shared/artifacts";

export const DEFAULT_ORIGIN = "https://devctl.yosuang.dev";

export type AppRoute =
  | { kind: "home" }
  | { kind: "artifacts" }
  | { kind: "artifact"; name: string }
  | { kind: "pair" }
  | { kind: "not_found" };

export function parseAppRoute(pathname: string): AppRoute {
  if (pathname === "/" || pathname === "/index.html") {
    return { kind: "home" };
  }
  if (pathname === "/p" || pathname === "/p.html") {
    return { kind: "pair" };
  }
  if (pathname === "/artifacts" || pathname === "/artifacts/") {
    return { kind: "artifacts" };
  }
  if (pathname.startsWith("/artifacts/")) {
    const rest = pathname.slice("/artifacts/".length);
    const parts = rest.split("/").filter((part) => part.length > 0);
    if (parts.length === 1 && isSafeName(parts[0])) {
      return { kind: "artifact", name: parts[0] };
    }
  }
  return { kind: "not_found" };
}

export function isSensitiveRoute(route: AppRoute): boolean {
  return route.kind === "pair";
}

export function pageTitle(route: AppRoute): string {
  switch (route.kind) {
    case "home":
      return "DevCTL — Development CLI";
    case "artifacts":
      return "Artifacts — DevCTL";
    case "artifact":
      return `${route.name} — Artifacts — DevCTL`;
    case "pair":
      return "Send configuration — DevCTL";
    case "not_found":
      return "Not Found — DevCTL";
  }
}

export function currentPathname(override?: string): string {
  if (override !== undefined) return override;
  if (isServer) {
    const reqUrl = getRequestEvent()?.request.url;
    if (reqUrl) return new URL(reqUrl).pathname;
    return "/";
  }
  return window.location.pathname;
}

export function currentOrigin(override?: string): string {
  if (override !== undefined) {
    return override.startsWith("https://") || override.startsWith("http://")
      ? override
      : DEFAULT_ORIGIN;
  }
  if (isServer) {
    const reqUrl = getRequestEvent()?.request.url;
    if (reqUrl) {
      const origin = new URL(reqUrl).origin;
      if (origin.startsWith("https://") || origin.startsWith("http://")) return origin;
    }
    return DEFAULT_ORIGIN;
  }
  const raw = window.location.origin;
  return raw.startsWith("https://") || raw.startsWith("http://") ? raw : DEFAULT_ORIGIN;
}
