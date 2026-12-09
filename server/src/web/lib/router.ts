import { isSafeName } from "../../shared/artifacts";

export type AppRoute =
  | { kind: "home" }
  | { kind: "artifacts" }
  | { kind: "artifact"; name: string }
  | { kind: "not_found" };

export function parseAppRoute(pathname: string): AppRoute {
  if (pathname === "/" || pathname === "/index.html") {
    return { kind: "home" };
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
