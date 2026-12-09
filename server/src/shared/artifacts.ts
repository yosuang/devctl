export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const PLATFORM_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
export const SHA256_RE = /^[0-9a-f]{64}$/i;
export const SAFE_DOWNLOAD_RE =
  /^\/artifacts\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export type ArtifactType = "app" | "data";

export interface RootArtifactItem {
  name: string;
  href: string;
  latest?: string;
  type?: ArtifactType;
}

export interface ArtifactIndexResponse {
  source: "manifest" | "list";
  items: RootArtifactItem[];
}

export interface ArtifactFileEntry {
  name: string;
  size: number;
  download_url: string;
  sha256?: string;
  os?: string;
  arch?: string;
  etag?: string;
  uploaded?: string;
}

export interface ArtifactVersionEntry {
  version: string;
  upstream_url?: string;
  files: ArtifactFileEntry[];
}

export interface ArtifactDetailResponse {
  name: string;
  source: "manifest" | "list";
  type?: ArtifactType;
  latest: string | null;
  versions: ArtifactVersionEntry[];
}

export type ArtifactRoute =
  | { ok: true; kind: "root" }
  | { ok: true; kind: "artifact"; name: string }
  | { ok: true; kind: "file"; name: string; version: string; filename: string }
  | { ok: false; status: 400 | 404; error: "bad_request" | "not_found" };

export function isArtifactType(value: unknown): value is ArtifactType {
  return value === "app" || value === "data";
}

export function isSafeSegment(value: string, pattern: RegExp): boolean {
  return pattern.test(value) && !value.includes("..");
}

export function isSafeName(value: unknown): value is string {
  return typeof value === "string" && isSafeSegment(value, NAME_RE);
}

export function isSafeDownloadPath(value: unknown): value is string {
  return typeof value === "string" && SAFE_DOWNLOAD_RE.test(value) && !value.includes("..");
}

export function isValidSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_RE.test(value);
}

function hasControlOrWhitespace(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return /\s/.test(value);
}

export function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return false;
  }
  if (!/^https:\/\//i.test(value) || hasControlOrWhitespace(value)) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.length > 0 &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function parseArtifactPath(pathname: string): ArtifactRoute {
  if (pathname.includes("%") || pathname.includes("\\") || pathname.includes("..")) {
    return { ok: false, status: 400, error: "bad_request" };
  }
  if (pathname === "/artifacts" || pathname === "/artifacts/") {
    return { ok: true, kind: "root" };
  }
  if (!pathname.startsWith("/artifacts/")) {
    return { ok: false, status: 404, error: "not_found" };
  }
  const rest = pathname.slice("/artifacts/".length);
  const parts = rest.split("/");
  if (parts.some((part) => part.length === 0)) {
    return { ok: false, status: 400, error: "bad_request" };
  }
  if (parts.length === 1) {
    const name = parts[0];
    if (!name || !isSafeSegment(name, NAME_RE)) {
      return { ok: false, status: 400, error: "bad_request" };
    }
    return { ok: true, kind: "artifact", name };
  }
  if (parts.length === 3) {
    const [name, version, filename] = parts;
    if (
      !name ||
      !version ||
      !filename ||
      !isSafeSegment(name, NAME_RE) ||
      !isSafeSegment(version, VERSION_RE) ||
      !isSafeSegment(filename, FILE_RE)
    ) {
      return { ok: false, status: 400, error: "bad_request" };
    }
    return { ok: true, kind: "file", name, version, filename };
  }
  return { ok: false, status: 404, error: "not_found" };
}
