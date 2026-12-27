import { Download, Loader2, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { useUpdaterStore } from "../store/useUpdaterStore";
import { formatBytes } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

export function UpdateBanner() {
  const {
    status,
    currentVersion,
    availableVersion,
    releaseNotes,
    downloadedBytes,
    totalBytes,
    progressPercent,
    bannerDismissed,
    error,
    downloadAndInstall,
    dismissBanner,
  } = useUpdaterStore(
    useShallow((s) => ({
      status: s.status,
      currentVersion: s.currentVersion,
      availableVersion: s.availableVersion,
      releaseNotes: s.releaseNotes,
      downloadedBytes: s.downloadedBytes,
      totalBytes: s.totalBytes,
      progressPercent: s.progressPercent,
      bannerDismissed: s.bannerDismissed,
      error: s.error,
      downloadAndInstall: s.downloadAndInstall,
      dismissBanner: s.dismissBanner,
    }))
  );

  const [showNotes, setShowNotes] = useState(false);

  const visible =
    !bannerDismissed &&
    availableVersion &&
    (status === "available" ||
      status === "downloading" ||
      status === "installing" ||
      (status === "error" && Boolean(availableVersion)));

  if (!visible) return null;

  const isBusy = status === "downloading" || status === "installing";

  return (
    <div className="shrink-0 bg-[#1B1815]/95 border-b border-accent/40 px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 max-w-6xl mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles size={15} className="text-accent shrink-0" />
          <div className="min-w-0">
            <span className="font-semibold text-white">
              Mazzi v{availableVersion} is available
            </span>
            <span className="text-zinc-400 ml-2">
              (current v{currentVersion})
            </span>
            {releaseNotes && (
              <button
                onClick={() => setShowNotes((v) => !v)}
                className="ml-2 text-accent hover:underline cursor-pointer"
              >
                {showNotes ? "Hide notes" : "Release notes"}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {status === "downloading" && (
            <div className="flex items-center gap-2">
              <div className="w-28 h-1.5 rounded-full bg-[#2E2822] overflow-hidden">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.round(progressPercent))}%` }}
                />
              </div>
              <span className="text-zinc-300 tabular-nums">
                {totalBytes > 0
                  ? `${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes)}`
                  : `${formatBytes(downloadedBytes)}`}
              </span>
            </div>
          )}

          {status === "installing" && (
            <span className="inline-flex items-center gap-1.5 text-accent font-medium">
              <Loader2 size={13} className="animate-spin" /> Installing &amp; relaunching...
            </span>
          )}

          {!isBusy && (
            <button
              onClick={() => void downloadAndInstall()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent text-black font-semibold hover:bg-accent-hover cursor-pointer transition-colors"
            >
              <Download size={13} />
              Update Now
            </button>
          )}

          {!isBusy && (
            <button
              onClick={dismissBanner}
              title="Dismiss"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {status === "error" && error && (
        <div className="max-w-6xl mx-auto mt-1.5 text-[11px] text-red-300">
          Update failed: {error}
        </div>
      )}

      {showNotes && releaseNotes && (
        <pre className="max-w-6xl mx-auto mt-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#0A0908]/60 border border-white/[0.08] p-3 text-[11px] text-zinc-300 font-sans">
          {releaseNotes}
        </pre>
      )}
    </div>
  );
}
