import {
  Check,
  ClipboardPaste,
  Download,
  Link2,
  Loader2,
  Pause,
  Play,
  X,
} from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState } from "react";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { TrackMetadata } from "../types/music";
import {
  formatDurationMs,
  formatTotalDuration,
  stripHtml,
} from "../utils/format";
import { useShallow } from "zustand/react/shallow";

export function ImportView() {
  const [urlInput, setUrlInput] = useState("");
  const [cacheCovers, setCacheCovers] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const {
    importPreview,
    isImporting,
    importError,
    cachingProgress,
    currentTrack,
    isPlaying,
    fetchImportPreview,
    saveImportedPlaylist,
    clearImportPreview,
    playTrack,
    togglePlayPause,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      importPreview: s.importPreview,
      isImporting: s.isImporting,
      importError: s.importError,
      cachingProgress: s.cachingProgress,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      fetchImportPreview: s.fetchImportPreview,
      saveImportedPlaylist: s.saveImportedPlaylist,
      clearImportPreview: s.clearImportPreview,
      playTrack: s.playTrack,
      togglePlayPause: s.togglePlayPause,
      showToast: s.showToast,
    }))
  );

  const handleFetch = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchImportPreview(urlInput);
  };

  const handlePasteUrl = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        showToast("Clipboard is empty");
        return;
      }
      setUrlInput(text);
      inputRef.current?.focus();
    } catch {
      showToast("Could not read clipboard");
    }
  };

  const handleClearUrl = () => {
    setUrlInput("");
    inputRef.current?.focus();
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

  const handleAuditionTrack = (track: TrackMetadata) => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
    } else {
      playTrack(track, previewTracks);
    }
  };

  const renderPreviewRowContent = (track: TrackMetadata, index: number) => {
    const isActive = currentTrack?.id === track.id;
    return (
      <>
        <span className="w-6 shrink-0 flex items-center justify-end text-xs tabular-nums">
          <span
            className={`${
              isActive
                ? "hidden"
                : "text-zinc-500 group-hover:hidden group-focus-visible:hidden"
            }`}
          >
            {index + 1}
          </span>
          {isActive && isPlaying ? (
            <Pause
              size={14}
              className="text-accent fill-accent"
              aria-hidden="true"
            />
          ) : (
            <Play
              size={14}
              className={
                isActive
                  ? "text-accent fill-accent"
                  : "hidden group-hover:block group-focus-visible:block text-white fill-white"
              }
              aria-hidden="true"
            />
          )}
        </span>
        <CoverImage
          remoteUrl={track.coverUrl}
          alt={track.title}
          className="w-10 h-10 rounded shrink-0"
        />
        <div className="min-w-0 flex-1 text-left">
          <div
            className={`font-semibold truncate ${
              isActive ? "text-accent" : "text-white"
            }`}
          >
            {track.title}
          </div>
          <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
        </div>
        <div className="hidden md:block text-xs text-zinc-400 truncate max-w-[180px] text-left">
          {track.album}
        </div>
        <div className="text-xs text-zinc-400 tabular-nums w-12 text-right shrink-0">
          {formatDurationMs(track.durationMs)}
        </div>
      </>
    );
  };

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
              ref={inputRef}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste playlist or album URL..."
              className="w-full bg-card-hover rounded-full pl-11 pr-20 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none ring-1 ring-transparent focus:ring-accent"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {urlInput ? (
                <button
                  type="button"
                  onClick={handleClearUrl}
                  title="Clear URL"
                  aria-label="Clear URL"
                  className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handlePasteUrl()}
                  title="Paste from clipboard"
                  aria-label="Paste URL from clipboard"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-300 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  <ClipboardPaste size={12} />
                  Paste
                </button>
              )}
            </div>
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
                  const isActive = currentTrack?.id === track.id;
                  return (
                    <button
                      key={vItem.key}
                      type="button"
                      data-index={vItem.index}
                      ref={rowVirtualizer.measureElement}
                      onClick={() => handleAuditionTrack(track)}
                      aria-label={`${isActive && isPlaying ? "Pause" : "Preview"} ${track.title} by ${track.artist}`}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${vItem.start}px)`,
                      }}
                      className={`group w-full flex items-center gap-4 px-5 py-2.5 text-sm transition-colors cursor-pointer border-b border-white/[0.05] ${
                        isActive ? "bg-accent/[0.08]" : "hover:bg-white/[0.04]"
                      }`}
                    >
                      {renderPreviewRowContent(track, vItem.index)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {previewTracks.map((track, i) => {
                  const isActive = currentTrack?.id === track.id;
                  return (
                    <button
                      key={`${track.id}-${i}`}
                      type="button"
                      onClick={() => handleAuditionTrack(track)}
                      aria-label={`${isActive && isPlaying ? "Pause" : "Preview"} ${track.title} by ${track.artist}`}
                      className={`group w-full flex items-center gap-4 px-5 py-2.5 text-sm transition-colors cursor-pointer ${
                        isActive ? "bg-accent/[0.08]" : "hover:bg-white/[0.04]"
                      }`}
                    >
                      {renderPreviewRowContent(track, i)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
