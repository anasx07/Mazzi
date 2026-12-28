import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { CoverImage } from "./CoverImage";
import { useShallow } from "zustand/react/shallow";

export function DownloadManager() {
  const {
    downloadManagerOpen,
    setDownloadManagerOpen,
    downloads,
    downloadTrackMeta,
    isBatchDownloading,
    downloadTrack,
    retryFailedDownloads,
    clearFinishedDownloads,
    cancelBatchDownload,
  } = useMazziStore(
    useShallow((s) => ({
      downloadManagerOpen: s.downloadManagerOpen,
      setDownloadManagerOpen: s.setDownloadManagerOpen,
      downloads: s.downloads,
      downloadTrackMeta: s.downloadTrackMeta,
      isBatchDownloading: s.isBatchDownloading,
      downloadTrack: s.downloadTrack,
      retryFailedDownloads: s.retryFailedDownloads,
      clearFinishedDownloads: s.clearFinishedDownloads,
      cancelBatchDownload: s.cancelBatchDownload,
    }))
  );

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadManagerOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest("[data-download-toggle]")) return;
      setDownloadManagerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDownloadManagerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [downloadManagerOpen, setDownloadManagerOpen]);

  if (!downloadManagerOpen) return null;

  const entries = Object.values(downloads);
  const active = entries.filter(
    (d) =>
      d.status === "searching" ||
      d.status === "downloading" ||
      d.status === "processing"
  );
  const failed = entries.filter((d) => d.status === "error");
  const done = entries.filter((d) => d.status === "done");

  return (
    <div
      ref={panelRef}
      className="fixed top-16 right-4 z-50 w-[340px] max-h-[70vh] rounded-2xl bg-card ring-1 ring-white/10 shadow-2xl shadow-black/70 flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Download size={16} className="text-accent" />
          <span className="text-sm font-bold text-white">Downloads</span>
          {active.length > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-accent/20 text-accent tabular-nums">
              {active.length} active
            </span>
          )}
        </div>
        <button
          onClick={() => setDownloadManagerOpen(false)}
          title="Close"
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>

      {/* Bulk Controls */}
      {(isBatchDownloading || failed.length > 0 || done.length > 0) && (
        <div className="px-3 py-2 border-b border-white/[0.06] flex flex-wrap items-center gap-1.5 bg-black/20">
          {isBatchDownloading && (
            <button
              onClick={cancelBatchDownload}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/20 hover:bg-red-500/30 text-[11px] font-semibold text-red-300 cursor-pointer"
            >
              <X size={11} /> Cancel Batch
            </button>
          )}
          {failed.length > 0 && (
            <button
              onClick={() => void retryFailedDownloads()}
              disabled={isBatchDownloading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/15 hover:bg-accent/25 text-[11px] font-semibold text-accent disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw size={11} /> Retry Failed ({failed.length})
            </button>
          )}
          {done.length > 0 && (
            <button
              onClick={clearFinishedDownloads}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-300 cursor-pointer ml-auto"
            >
              <Trash2 size={11} /> Clear Done
            </button>
          )}
        </div>
      )}

      {/* List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {entries.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">
            No downloads yet.
          </div>
        ) : (
          [...active, ...failed, ...done].map((item) => {
            const meta = downloadTrackMeta[item.trackId];
            const isActive =
              item.status === "searching" ||
              item.status === "downloading" ||
              item.status === "processing";
            return (
              <div
                key={item.trackId}
                className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors"
              >
                <CoverImage
                  localPath={meta?.localCoverPath}
                  remoteUrl={meta?.coverUrl}
                  alt={meta?.title || item.trackId}
                  className="w-9 h-9 rounded"
                  iconSize={14}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-white truncate">
                    {meta?.title || item.trackId}
                  </div>
                  {isActive ? (
                    <>
                      <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-accent transition-all duration-150"
                          style={{ width: `${Math.max(4, Math.round(item.percent))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="truncate">{item.message}</span>
                        <span className="tabular-nums shrink-0 ml-1">
                          {Math.round(item.percent)}%
                        </span>
                      </div>
                    </>
                  ) : item.status === "error" ? (
                    <div className="text-[10px] text-red-300 truncate">
                      {item.message}
                    </div>
                  ) : (
                    <div className="text-[10px] text-accent truncate">
                      {item.message}
                    </div>
                  )}
                </div>

                {isActive ? (
                  <Loader2 size={14} className="animate-spin text-accent shrink-0" />
                ) : item.status === "error" ? (
                  meta ? (
                    <button
                      onClick={() => void downloadTrack(meta, false)}
                      title="Retry download"
                      className="p-1.5 rounded-full bg-white/[0.08] hover:bg-accent hover:text-black text-accent transition-colors cursor-pointer shrink-0"
                    >
                      <RotateCcw size={12} />
                    </button>
                  ) : (
                    <AlertCircle size={14} className="text-red-400 shrink-0" />
                  )
                ) : (
                  <CheckCircle2 size={14} className="text-accent shrink-0" />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
