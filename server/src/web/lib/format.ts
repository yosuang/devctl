import type { ArtifactFileEntry } from "../../shared/artifacts";

export function formatPlatform(file: ArtifactFileEntry): string {
  const os = typeof file.os === "string" && file.os.length > 0 ? file.os : "";
  const arch = typeof file.arch === "string" && file.arch.length > 0 ? file.arch : "";
  if (os && arch) return `${os}/${arch}`;
  return os || arch;
}

export function newestDateFromFiles(files: readonly ArtifactFileEntry[]): string {
  let newestMs = -1;
  for (const file of files) {
    if (typeof file.uploaded !== "string") continue;
    const parsed = Date.parse(file.uploaded);
    if (!Number.isNaN(parsed) && parsed > newestMs) {
      newestMs = parsed;
    }
  }
  return newestMs >= 0 ? new Date(newestMs).toISOString().slice(0, 10) : "—";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"] as const;
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const precision = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(precision)} ${units[idx]}`;
}

export function formatDate(iso: string | undefined): string {
  if (typeof iso !== "string") return "—";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "—";
  return new Date(parsed).toISOString().slice(0, 10);
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
