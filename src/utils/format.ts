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

export function formatQualityBadge(
  audioQuality?: string | null,
  extOrPath?: string | null,
  bitrateKbps?: number | null
): { label: string; className: string; tooltip: string } {
  let q = (audioQuality || "").trim().toLowerCase();
  const ext = (extOrPath || "").trim().toLowerCase();
  if (!q) {
    if (ext.endsWith(".flac") || ext.endsWith(".wav") || ext.endsWith(".mp3")) {
      q = "max";
    } else if (ext.endsWith(".m4a") || ext.endsWith(".aac") || ext.endsWith(".opus") || ext.endsWith(".ogg")) {
      q = "high";
    } else {
      q = "high";
    }
  }
  const br = bitrateKbps && bitrateKbps > 0 ? `${bitrateKbps} kbps` : "";
  switch (q) {
    case "max":
      return {
        label: "Max",
        className: "bg-purple-500/20 text-purple-300 border border-purple-500/30",
        tooltip: br ? `Max · ${br}` : "Max (MP3 320 kbps)",
      };
    case "medium":
    case "med":
      return {
        label: "Medium",
        className: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
        tooltip: br ? `Medium · ${br}` : "Medium (M4A AAC 128 kbps)",
      };
    case "low":
      return {
        label: "Low",
        className: "bg-zinc-700/60 text-zinc-300 border border-zinc-600/50",
        tooltip: br ? `Low · ${br}` : "Low (M4A AAC 96 kbps)",
      };
    case "high":
    default:
      return {
        label: "High",
        className: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
        tooltip: br ? `High · ${br}` : "High (M4A AAC 160 kbps)",
      };
  }
}
