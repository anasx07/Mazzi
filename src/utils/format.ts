import { convertFileSrc } from "@tauri-apps/api/core";

export function formatDurationMs(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatDurationSecs(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatTotalDuration(totalMs: number): string {
  const totalMins = Math.floor(totalMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) return `${hours} hr ${mins} min`;
  return `${mins} min`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function resolveImageSrc(
  localPath: string | null | undefined,
  remoteUrl: string | null | undefined
): string | null {
  if (localPath) {
    try {
      return convertFileSrc(localPath);
    } catch {
      return remoteUrl ?? null;
    }
  }
  return remoteUrl ?? null;
}

export function resolveAudioSrc(localPath: string | null | undefined): string | null {
  if (!localPath) return null;
  try {
    return convertFileSrc(localPath);
  } catch {
    return null;
  }
}

export function stripHtml(raw: string): string {
  return raw.replace(/<[^>]*>/g, "").trim();
}
