import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Minus,
  RotateCcw,
  X,
} from "lucide-react";
import { useEngineStore, type EngineName } from "../store/useEngineStore";
import { formatBytes } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

const ENGINE_META: Record<EngineName, { title: string; subtitle: string }> = {
  "yt-dlp": {
    title: "yt-dlp",
    subtitle: "Standalone audio extractor (no Python needed)",
  },
  ffmpeg: {
    title: "FFmpeg",
    subtitle: "Audio remuxing, metadata & cover embedding",
  },
};

export function EngineSetupDialog() {
  const {
    targets,
    progress,
    dialogOpen,
    isInstalling,
    minimize,
    dismiss,
    startInstall,
  } = useEngineStore(
    useShallow((s) => ({
      targets: s.targets,
      progress: s.progress,
      dialogOpen: s.dialogOpen,
      isInstalling: s.isInstalling,
      minimize: s.minimize,
      dismiss: s.dismiss,
      startInstall: s.startInstall,
    }))
  );

  if (!dialogOpen || targets.length === 0) return null;

  const doneCount = targets.filter((t) => progress[t].status === "done").length;
  const hasError = targets.some((t) => progress[t].status === "error");
  const allDone = doneCount === targets.length;

  const overallPercent = Math.round(
    targets.reduce((sum, t) => sum + (progress[t].percent || 0), 0) /
      targets.length
  );

  const handleRetry = () => {
    const failed = targets.filter((t) => progress[t].status !== "done");
    if (failed.length > 0) {
      void startInstall(failed);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio Engine Setup"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-backdrop-in"
    >
      <div className="w-full max-w-md rounded-2xl bg-card ring-1 ring-white/10 shadow-2xl shadow-black/80 overflow-hidden animate-modal-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                allDone
                  ? "bg-accent/20 text-accent"
                  : hasError
                  ? "bg-red-500/20 text-red-400"
                  : "bg-accent/15 text-accent"
              }`}
            >
              {allDone ? (
                <CheckCircle2 size={18} />
              ) : hasError ? (
                <AlertCircle size={18} />
              ) : (
                <Download size={18} />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {allDone
                  ? "Audio Engines Ready"
                  : hasError
                  ? "Setup Needs Attention"
                  : `Setting Up Audio Engines (${doneCount}/${targets.length})`}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {allDone
                  ? "You're all set — zero Python required."
                  : `One-time self-contained setup · ${overallPercent}%`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isInstalling && (
              <button
                onClick={minimize}
                title="Minimize to top bar"
                aria-label="Minimize"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Minus size={15} />
              </button>
            )}
            {!isInstalling && (
              <button
                onClick={dismiss}
                title="Close"
                aria-label="Close"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Engine Rows */}
        <div className="p-5 space-y-3">
          {targets.map((eng) => {
            const p = progress[eng];
            const meta = ENGINE_META[eng];
            const busy =
              p.status === "downloading" || p.status === "extracting";

            return (
              <div
                key={eng}
                className="rounded-xl bg-[#211D18] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      {meta.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {p.status === "error" ? p.message : meta.subtitle}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {p.status === "done" ? (
                      <CheckCircle2 size={16} className="text-accent" />
                    ) : p.status === "error" ? (
                      <AlertCircle size={16} className="text-red-400" />
                    ) : busy ? (
                      <Loader2
                        size={15}
                        className="animate-spin text-accent"
                      />
                    ) : (
                      <span className="text-[10px] text-zinc-500">Queued</span>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        p.status === "error" ? "bg-red-400" : "bg-accent"
                      }`}
                      style={{
                        width: `${Math.max(
                          p.status === "done" ? 100 : p.status === "pending" ? 0 : 4,
                          Math.round(p.percent)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 tabular-nums">
                    <span>{p.message}</span>
                    <span>
                      {p.totalBytes > 0
                        ? `${formatBytes(p.downloadedBytes)} / ${formatBytes(
                            p.totalBytes
                          )}`
                        : p.status === "done"
                        ? "100%"
                        : `${Math.round(p.percent)}%`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center justify-end gap-2 bg-black/20">
          {isInstalling && (
            <button
              onClick={minimize}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Minus size={13} /> Minimize &amp; Keep Listening
            </button>
          )}
          {!isInstalling && hasError && (
            <button
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold transition-colors cursor-pointer"
            >
              <RotateCcw size={13} /> Retry Failed
            </button>
          )}
          {!isInstalling && allDone && (
            <button
              onClick={dismiss}
              className="px-5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold transition-colors cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
