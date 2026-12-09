export const WEB_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export const DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
export const CAMERA_PERMISSIONS_POLICY = "camera=(self), microphone=(), geolocation=()";

export interface HtmlHeaderOptions {
  allowCamera: boolean;
  cacheControl?: string;
  varyAccept?: boolean;
}

export function applyHtmlSecurityHeaders(headers: Headers, options: HtmlHeaderOptions): void {
  headers.set("content-security-policy", WEB_CSP);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set(
    "permissions-policy",
    options.allowCamera ? CAMERA_PERMISSIONS_POLICY : DEFAULT_PERMISSIONS_POLICY,
  );
  if (options.cacheControl) {
    headers.set("cache-control", options.cacheControl);
  }
  if (options.varyAccept) {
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
