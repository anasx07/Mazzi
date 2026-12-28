import { Check, Download, Link2, Loader2, X } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState } from "react";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import {
  formatDurationMs,
  formatTotalDuration,
  stripHtml,
} from "../utils/format";
import { useShallow } from "zustand/react/shallow";

export function ImportView() {
  const [urlInput, setUrlInput] = useState("");
  const [cacheCovers, setCacheCovers] = useState(true);

  const {
    importPreview,
    isImporting,
    importError,
    cachingProgress,
    fetchImportPreview,
    saveImportedPlaylist,
    clearImportPreview,
  } = useMazziStore(
    useShallow((s) => ({
      importPreview: s.importPreview,
      isImporting: s.isImporting,
      importError: s.importError,
      cachingProgress: s.cachingProgress,
      fetchImportPreview: s.fetchImportPreview,
      saveImportedPlaylist: s.saveImportedPlaylist,
      clearImportPreview: s.clearImportPreview,
    }))
  );

  const handleFetch = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchImportPreview(urlInput);
  };

  const totalMs =
    importPreview?.tracks.reduce((sum, t) => sum + t.durationMs, 0) ?? 0;
  const previewTracks = importPreview?.tracks ?? [];
  const shouldVirtualize = previewTracks.length >= 50;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? previewTracks.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 60,
    overscan: 8,
  });

  return (
    <div className="px-6 pt-4 pb-10 space-y-6 max-w-5xl">
      <div className="rounded-2xl bg-card p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Import Playlist or Album
          </h1>
          <p className="text-xs text-zinc-400">
            Paste a link from{" "}
            <span className="text-zinc-200 font-semibold">Deezer</span>,{" "}
            <span className="text-zinc-200 font-semibold">Apple Music</span>, or{" "}
            <span className="text-zinc-200 font-semibold">Spotify</span>.
          </p>
        </div>

        <form onSubmit={handleFetch} className="flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Link2
              size={16}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste playlist or album URL..."
              className="w-full bg-card-hover rounded-full pl-11 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none ring-1 ring-transparent focus:ring-accent"
            />
          </div>
          <button
            type="submit"
            disabled={isImporting}
            className="px-6 py-2.5 rounded-full bg-accent text-black text-sm font-bold hover:bg-accent-hover disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center gap-2"
          >
            {isImporting && <Loader2 size={15} className="animate-spin" />}
            Fetch
          </button>
        </form>
      </div>

      {importError && (
        <div className="rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
          {importError}
        </div>
      )}

      {importPreview && (
        <div className="rounded-2xl bg-card overflow-hidden">
          <div className="p-6 flex flex-col sm:flex-row gap-6 items-start sm:items-end bg-gradient-to-b from-white/[0.06] to-transparent">
            <CoverImage
              remoteUrl={importPreview.coverUrl}
              alt={importPreview.name}
              className="w-40 h-40 rounded-lg shadow-2xl shadow-black/50"
              iconSize={48}
            />
            <div className="flex-1 min-w-0 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                {importPreview.sourceType}
              </span>
              <h2 className="text-3xl font-extrabold tracking-tight truncate">
                {importPreview.name}
              </h2>
              {importPreview.description && (
                <p className="text-xs text-zinc-400 line-clamp-2">
                  {stripHtml(importPreview.description)}
                </p>
              )}
              <div className="text-xs text-zinc-300">
                <span className="font-bold text-white">
                  {importPreview.owner}
                </span>{" "}
                · {importPreview.tracks.length} songs ·{" "}
                {formatTotalDuration(totalMs)}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  disabled={Boolean(cachingProgress)}
                  onClick={() =>
                    void saveImportedPlaylist(importPreview, cacheCovers)
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent text-black text-sm font-bold hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {cachingProgress ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      {cachingProgress}
                    </>
                  ) : (
                    <>
                      <Download size={15} /> Save to Library
                    </>
                  )}
                </button>

                <button
                  onClick={() => setCacheCovers((c) => !c)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                    cacheCovers
                      ? "bg-accent/15 text-accent"
                      : "bg-white/[0.06] text-zinc-400 hover:text-white"
                  }`}
                >
                  {cacheCovers && <Check size={13} />} Cache covers offline
                </button>

                <button
                  onClick={clearImportPreview}
                  title="Close preview"
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="max-h-[380px] overflow-y-auto"
          >
            {shouldVirtualize ? (
              <div
                className="relative w-full"
                style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
              >
                {rowVirtualizer.getVirtualItems().map((vItem) => {
                  const track = previewTracks[vItem.index];
                  if (!track) return null;
                  return (
                    <div
                      key={vItem.key}
                      data-index={vItem.index}
                      ref={rowVirtualizer.measureElement}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${vItem.start}px)`,
                      }}
                      className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-white/[0.04] border-b border-white/[0.05]"
                    >
                      <span className="w-6 text-right text-xs text-zinc-500 tabular-nums">
                        {vItem.index + 1}
                      </span>
                      <CoverImage
                        remoteUrl={track.coverUrl}
                        alt={track.title}
                        className="w-10 h-10 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-white truncate">
                          {track.title}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          {track.artist}
                        </div>
                      </div>
                      <div className="hidden md:block text-xs text-zinc-400 truncate max-w-[180px]">
                        {track.album}
                      </div>
                      <div className="text-xs text-zinc-400 tabular-nums w-12 text-right">
                        {formatDurationMs(track.durationMs)}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {previewTracks.map((track, i) => (
                  <div
                    key={`${track.id}-${i}`}
                    className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-white/[0.04]"
                  >
                    <span className="w-6 text-right text-xs text-zinc-500 tabular-nums">
                      {i + 1}
                    </span>
                    <CoverImage
                      remoteUrl={track.coverUrl}
                      alt={track.title}
                      className="w-10 h-10 rounded"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">
                        {track.title}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {track.artist}
                      </div>
                    </div>
                    <div className="hidden md:block text-xs text-zinc-400 truncate max-w-[180px]">
                      {track.album}
                    </div>
                    <div className="text-xs text-zinc-400 tabular-nums w-12 text-right">
                      {formatDurationMs(track.durationMs)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
