import type { ArtifactDetailResponse, ArtifactIndexResponse } from "../../shared/artifacts";

export type ApiFetchResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; kind: "not_found" | "error" | "network" };

async function fetchJson<T>(path: string): Promise<ApiFetchResult<T>> {
  const separator = path.includes("?") ? "&" : "?";
  try {
    const response = await fetch(`${path}${separator}format=json`, {
      headers: { accept: "application/json" },
    });
    if (response.status === 404) {
      return { ok: false, status: 404, kind: "not_found" };
    }
    if (!response.ok) {
      return { ok: false, status: response.status, kind: "error" };
    }
    const body = (await response.json()) as T;
    if (!body || typeof body !== "object") {
      return { ok: false, status: response.status, kind: "error" };
    }
    return { ok: true, status: response.status, data: body };
  } catch {
    return { ok: false, status: 0, kind: "network" };
  }
}

export function fetchArtifactsIndex(): Promise<ApiFetchResult<ArtifactIndexResponse>> {
  return fetchJson<ArtifactIndexResponse>("/artifacts");
}

export function fetchArtifactDetail(name: string): Promise<ApiFetchResult<ArtifactDetailResponse>> {
  return fetchJson<ArtifactDetailResponse>(`/artifacts/${encodeURIComponent(name)}`);
}
