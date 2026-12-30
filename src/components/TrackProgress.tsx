import type { DownloadProgress } from "../types/music";

export interface TrackPrepMeta {
  active: boolean;
  percent: number;
  indeterminate: boolean;
  stageLabel: string;
  shortLabel: string;
}

/**
 * Compute consistent, user-friendly progress metadata from the real-time
 * `downloads[trackId]` state and `preparingStreamId`.
 */
export function getTrackPrepMeta(
  dl?: DownloadProgress | null,
  isPreparing = false
): TrackPrepMeta {
  if (dl && dl.status === "searching") {
    return {
      active: true,
      percent: 12,
      indeterminate: true,
      stageLabel: "Finding audio…",
      shortLabel: "Finding…",
    };
  }
  if (dl && dl.status === "downloading") {
    const pct = Math.max(0, Math.min(100, Math.round(dl.percent || 0)));
    return {
      active: true,
      percent: pct,
      indeterminate: pct <= 0,
      stageLabel: pct > 0 ? `Downloading ${pct}%…` : "Downloading…",
      shortLabel: pct > 0 ? `${pct}%` : "DL…",
    };
  }
  if (dl && dl.status === "processing") {
    return {
      active: true,
      percent: 96,
      indeterminate: true,
      stageLabel: "Converting audio…",
      shortLabel: "Converting…",
    };
  }
  if (isPreparing) {
    return {
      active: true,
      percent: 15,
      indeterminate: true,
      stageLabel: "Preparing stream…",
      shortLabel: "Preparing…",
    };
  }
  return {
    active: false,
    percent: 0,
    indeterminate: false,
    stageLabel: "",
    shortLabel: "",
  };
}

/** Circular SVG progress ring sized to wrap a Play FAB or row slot. */
export function TrackProgressRing({
  size = 44,
  strokeWidth = 3,
  percent = 0,
  indeterminate = false,
  className = "",
}: {
  size?: number;
  strokeWidth?: number;
  percent?: number;
  indeterminate?: boolean;
  className?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = indeterminate
    ? circumference * 0.72
    : circumference * (1 - clamped / 100);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className={`pointer-events-none -rotate-90 ${
        indeterminate ? "animate-spin" : ""
      } ${className}`}
      style={indeterminate ? { animationDuration: "1.1s" } : undefined}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgba(255, 255, 255, 0.16)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        className="transition-[stroke-dashoffset] duration-200 ease-out"
      />
    </svg>
  );
}

/** Thin 2px horizontal progress bar for card covers, track rows, or PlayerBar seek bar. */
export function TrackProgressBar({
  percent = 0,
  indeterminate = false,
  className = "",
}: {
  percent?: number;
  indeterminate?: boolean;
  className?: string;
}) {
  const clamped = Math.max(2, Math.min(100, percent));
  return (
    <div
      className={`relative w-full h-[3px] overflow-hidden rounded-full bg-white/15 pointer-events-none ${className}`}
      aria-hidden="true"
    >
      {indeterminate ? (
        <div className="mazzi-progress-indeterminate h-full w-full rounded-full" />
      ) : (
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200 ease-out shadow-[0_0_8px_rgba(var(--accent-rgb),0.55)]"
          style={{ width: `${clamped}%` }}
        />
      )}
    </div>
  );
}

/** Compact stage badge shown on covers or rows during download/conversion. */
export function TrackStagePill({
  label,
  className = "",
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/15 backdrop-blur-md text-[10px] font-semibold text-accent tabular-nums whitespace-nowrap ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse shrink-0" />
      {label}
    </span>
  );
}
