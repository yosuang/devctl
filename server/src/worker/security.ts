import { encodeB64Url } from "../shared/bytes";

export type SecurityProfile = "public" | "sensitive";

export interface RouteSecurityPolicy {
  profile: SecurityProfile;
  cacheControl: string;
  permissionsPolicy: string;
  renderMode: "stream" | "async";
  varyAccept?: boolean;
}

export const DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
export const CAMERA_PERMISSIONS_POLICY = "camera=(self), microphone=(), geolocation=()";

export function buildWebCsp(options?: { scriptNonce?: string; styleNonce?: string }): string {
  const scriptSrc = options?.scriptNonce ? `'self' 'nonce-${options.scriptNonce}'` : "'self'";
  const styleSrc = options?.styleNonce ? `'self' 'nonce-${options.styleNonce}'` : "'self'";
  return `default-src 'self'; script-src ${scriptSrc}; style-src ${styleSrc}; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`;
}

export const WEB_CSP = buildWebCsp();

export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return encodeB64Url(bytes);
}

const PUBLIC_PAGE_POLICY: RouteSecurityPolicy = {
  profile: "public",
  cacheControl: "public, max-age=60",
  permissionsPolicy: DEFAULT_PERMISSIONS_POLICY,
  renderMode: "async",
};

const ARTIFACTS_PAGE_POLICY: RouteSecurityPolicy = {
  ...PUBLIC_PAGE_POLICY,
  varyAccept: true,
};

const PAIR_PAGE_POLICY: RouteSecurityPolicy = {
  profile: "sensitive",
  cacheControl: "no-store",
  permissionsPolicy: CAMERA_PERMISSIONS_POLICY,
  renderMode: "async",
};

export function routeSecurityPolicy(pathname: string): RouteSecurityPolicy {
  if (pathname === "/p" || pathname === "/p.html") {
    return PAIR_PAGE_POLICY;
  }
  if (pathname === "/artifacts" || pathname.startsWith("/artifacts/")) {
    return ARTIFACTS_PAGE_POLICY;
  }
  return PUBLIC_PAGE_POLICY;
}

export interface HtmlHeaderOptions {
  policy: RouteSecurityPolicy;
  scriptNonce?: string;
  styleNonce?: string;
}

export function applyHtmlSecurityHeaders(headers: Headers, options: HtmlHeaderOptions): void {
  headers.set(
    "content-security-policy",
    buildWebCsp({ scriptNonce: options.scriptNonce, styleNonce: options.styleNonce }),
  );
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set("permissions-policy", options.policy.permissionsPolicy);
  headers.set("cache-control", options.policy.cacheControl);
  if (options.policy.varyAccept) {
    headers.set("vary", "Accept");
  }
}

export function baseSecurityHeaders(cacheControl: string): Headers {
  const headers = new Headers();
  headers.set("cache-control", cacheControl);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  return headers;
}
