import {
  ArrowLeft,
  BookmarkPlus,
  Clock3,
  Cloud,
  Download,
  HardDrive,
  Heart,
  Loader2,
  Play,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { ArtistLinks } from "../components/ArtistLinks";
import { CoverImage } from "../components/CoverImage";
import { TrackRowsSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import { useDominantColor } from "../utils/dominantColor";
import {
  formatDurationMs,
  formatTotalDuration,
  stripHtml,
} from "../utils/format";
import { setTrackDragData } from "../utils/trackDrag";
import { useShallow } from "zustand/react/shallow";

export function CollectionView() {
  const {
    importPreview,
    isImporting,
    importError,
    saveImportedPlaylist,
    fetchImportPreview,
    goBack,
    library,
    currentTrack,
    isPlaying,
    playTrack,
    openArtist,
    openTrackContextMenu,
    toggleLikeTrack,
    downloads,
    downloadTrack,
    serverTracks,
  } = useMazziStore(
    useShallow((s) => ({
      importPreview: s.importPreview,
      isImporting: s.isImporting,
      importError: s.importError,
      saveImportedPlaylist: s.saveImportedPlaylist,
      fetchImportPreview: s.fetchImportPreview,
      goBack: s.goBack,
      library: s.library,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      playTrack: s.playTrack,
      openArtist: s.openArtist,
      openTrackContextMenu: s.openTrackContextMenu,
      toggleLikeTrack: s.toggleLikeTrack,
      downloads: s.downloads,
      downloadTrack: s.downloadTrack,
      serverTracks: s.serverTracks,
    }))
  );

  const ambientRgb = useDominantColor(importPreview?.coverUrl ?? null);
  const previewTracks = importPreview?.tracks ?? [];
  const [filterQuery, setFilterQuery] = useState("");

  useEffect(() => {
    setFilterQuery("");
  }, [importPreview?.id]);

  const filteredTracks = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return previewTracks;
    return previewTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [previewTracks, filterQuery]);

  const shouldVirtualize = filteredTracks.length >= 50;
  const listRef = useRef<HTMLDivElement | null>(null);
  const [listOffsetTop, setListOffsetTop] = useState(0);

  useLayoutEffect(() => {
    if (!shouldVirtualize || !listRef.current) return;
    setListOffsetTop(listRef.current.offsetTop);
  }, [shouldVirtualize, importPreview?.id, filteredTracks.length]);

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? filteredTracks.length : 0,
    getScrollElement: () => document.getElementById("mazzi-main-scroll"),
    estimateSize: () => 56,
    overscan: 10,
    scrollMargin: listOffsetTop,
  });

  if (isImporting) {
    return (
      <div className="min-h-full pb-12">
        <div className="px-6 pt-10 pb-6 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-48 h-48 rounded-lg mazzi-shimmer shrink-0" />
          <div className="space-y-3 flex-1 pb-2">
            <div className="h-3.5 w-16 rounded mazzi-shimmer" />
            <div className="h-12 w-72 max-w-full rounded-xl mazzi-shimmer" />
            <div className="h-4 w-48 rounded mazzi-shimmer" />
          </div>
        </div>
        <div className="px-6 pt-4">
          <TrackRowsSkeleton count={8} />
        </div>
      </div>
    );
  }

  if (importError || !importPreview) {
    const retryTarget = importPreview?.spotifyUrl || importPreview?.id || "";
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="text-base font-bold text-white">
          Could not open album or playlist
        </div>
        <div className="text-xs text-red-300 bg-red-500/10 rounded-xl px-4 py-3">
          {importError || "No album or playlist selected."}
        </div>
        <div className="flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer"
          >
            <ArrowLeft size={13} /> Go Back
          </button>
          {retryTarget && (
            <button
              type="button"
              onClick={() => void fetchImportPreview(retryTarget)}
              className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-xs font-bold text-black cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  const totalMs = importPreview.tracks.reduce(
    (sum, t) => sum + (t.durationMs || 0),
    0
  );
  const alreadySaved = library.playlists.some((p) => p.id === importPreview.id);
  const isAlbum = importPreview.sourceType === "album";

  const handlePlayAll = () => {
    if (importPreview.tracks.length === 0) return;
    playTrack(importPreview.tracks[0], importPreview.tracks);
  };

  const handleShufflePlay = () => {
    if (importPreview.tracks.length === 0) return;
    const idx = Math.floor(Math.random() * importPreview.tracks.length);
    playTrack(importPreview.tracks[idx], importPreview.tracks);
  };

  return (
    <div
      className="min-h-full pb-12"
      style={{
        background: `linear-gradient(180deg, rgba(${ambientRgb}, 0.34) 0%, #141210 340px, #141210 100%)`,
      }}
    >
      {/* Top Back Link */}
      <div className="px-6 pt-4">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer transition-colors"
        >
          <ArrowLeft size={14} /> Back
        </button>
      </div>

      {/* Hero Header */}
      <div className="px-6 pt-3 pb-6 flex flex-col sm:flex-row items-start sm:items-end gap-6">
        <CoverImage
          localPath={importPreview.localCoverPath}
          remoteUrl={importPreview.coverUrl}
          alt={importPreview.name}
          className="w-48 h-48 rounded-lg shadow-2xl shadow-black/60 shrink-0"
          iconSize={48}
        />

        <div className="min-w-0 flex-1 space-y-2.5 pb-1">
          <div className="text-[11px] font-bold uppercase tracking-widest text-zinc-200">
            {isAlbum ? "Album" : "Playlist"}
          </div>
          <h1 className="text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight break-words">
            {importPreview.name}
          </h1>
          {importPreview.description && (
            <p className="text-xs text-zinc-300/90 max-w-2xl line-clamp-2">
              {stripHtml(importPreview.description)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-300 pt-1">
            <span className="font-bold text-white">{importPreview.owner}</span>
            <span>·</span>
            <span>
              {importPreview.tracks.length}{" "}
              {importPreview.tracks.length === 1 ? "song" : "songs"}
            </span>
            {totalMs > 0 && (
              <>
                <span>·</span>
                <span className="text-zinc-400">
                  {formatTotalDuration(totalMs)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="px-6 py-4 flex flex-wrap items-center gap-3">
        <button
          onClick={handlePlayAll}
          disabled={importPreview.tracks.length === 0}
          title="Play"
          className="w-14 h-14 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl shadow-black/40 disabled:opacity-40 transition-all cursor-pointer"
        >
          <Play size={22} className="fill-black ml-0.5" />
        </button>

        <button
          onClick={handleShufflePlay}
          disabled={importPreview.tracks.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-40"
        >
          <Shuffle size={14} /> Shuffle
        </button>

        <button
          onClick={() => void saveImportedPlaylist(importPreview, false)}
          disabled={alreadySaved}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default ${
            alreadySaved
              ? "bg-accent/15 text-accent ring-1 ring-accent/30"
              : "bg-white/[0.08] hover:bg-white/[0.15] text-white"
          }`}
        >
          <BookmarkPlus size={14} />
          {alreadySaved ? "Saved in Library" : "Save to Library"}
        </button>

        {importPreview.tracks.length > 10 && (
          <div className="ml-auto relative w-full sm:w-56">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter tracks..."
              className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-card-hover rounded-full pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-zinc-400 outline-none ring-1 ring-transparent focus:ring-white/20 transition-colors"
            />
            {filterQuery && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setFilterQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tracklist */}
      <div className="px-6">
        <div className="sticky top-0 z-10 bg-panel/95 backdrop-blur-md grid grid-cols-[36px_minmax(0,1fr)_auto_48px] items-center gap-4 px-4 py-2 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
          <span className="text-center">#</span>
          <span>Title</span>
          <span className="text-right">Status</span>
          <span className="flex justify-end">
            <Clock3 size={13} />
          </span>
        </div>

        {(() => {
          const renderRow = (
            track: (typeof importPreview.tracks)[number],
            idx: number
          ) => {
            const isCurrent = currentTrack?.id === track.id;
            const isActivelyPlaying = isCurrent && isPlaying;
            const savedTrack = library.savedTracks.find(
              (t) => t.id === track.id
            );
            const isLiked = Boolean(savedTrack);
            const isLocal = Boolean(savedTrack?.localAudioPath);
            const onVps = !isLocal && Boolean(serverTracks[track.id]);
            const dl = downloads[track.id];
            const busy =
              dl &&
              (dl.status === "searching" ||
                dl.status === "downloading" ||
                dl.status === "processing");

            return (
              <div
                key={`${track.id}-${idx}`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "copy";
                  setTrackDragData(e, track);
                }}
                onContextMenu={(e) =>
                  openTrackContextMenu(e, track, {
                    queue: importPreview.tracks,
                  })
                }
                className={`group grid grid-cols-[36px_minmax(0,1fr)_auto_48px] items-center gap-4 px-4 py-2 rounded-lg transition-colors cursor-grab active:cursor-grabbing ${
                  isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
                }`}
              >
                {/* Index / Equalizer / Play */}
                <button
                  onClick={() => playTrack(track, importPreview.tracks)}
                  className="w-7 h-7 flex items-center justify-center text-xs text-zinc-400 group-hover:text-white cursor-pointer"
                >
                  {isActivelyPlaying ? (
                    <span className="group-hover:hidden flex items-end gap-[2px] h-3.5">
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                    </span>
                  ) : (
                    <span
                      className={`group-hover:hidden tabular-nums ${
                        isCurrent ? "text-accent font-bold" : ""
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}
                  <Play
                    size={14}
                    className="hidden group-hover:inline-block fill-current"
                  />
                </button>

                {/* Cover + Title + Clickable Artists */}
                <button
                  onClick={() => playTrack(track, importPreview.tracks)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <CoverImage
                    localPath={track.localCoverPath}
                    remoteUrl={track.coverUrl}
                    alt={track.title}
                    className="w-10 h-10 rounded shrink-0"
                    iconSize={16}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-semibold truncate ${
                        isCurrent ? "text-accent" : "text-white"
                      }`}
                    >
                      {track.title}
                    </div>
                    <ArtistLinks
                      artist={track.artist}
                      artistId={track.artistId}
                      trackId={track.id}
                      enrich
                      onOpenArtist={openArtist}
                      className="block text-xs text-zinc-400"
                    />
                  </div>
                </button>

                {/* Status / Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  {isLocal && (
                    <span
                      title="Downloaded locally"
                      className="inline-flex items-center justify-center p-1 rounded-full bg-accent/15 text-accent"
                    >
                      <HardDrive size={11} />
                    </span>
                  )}
                  {onVps && (
                    <span
                      title="Available on Mazzi Server"
                      className="inline-flex items-center justify-center p-1 rounded-full bg-sky-500/15 text-sky-400"
                    >
                      <Cloud size={11} />
                    </span>
                  )}
                  {!isLocal && (
                    <button
                      disabled={Boolean(busy)}
                      onClick={(e) => {
                        e.stopPropagation();
                        void downloadTrack(track, true);
                      }}
                      title="Download"
                      className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-1 text-zinc-400 hover:text-accent cursor-pointer transition-opacity disabled:opacity-100"
                    >
                      {busy ? (
                        <Loader2 size={13} className="animate-spin text-accent" />
                      ) : (
                        <Download size={13} />
                      )}
                    </button>
                  )}
                  <AddToPlaylistMenu
                    track={track}
                    iconSize={15}
                    className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
                  />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleLikeTrack(track);
                    }}
                    title={isLiked ? "Unlike" : "Save to Liked Songs"}
                    className={`p-1 cursor-pointer transition-colors ${
                      isLiked
                        ? "text-accent"
                        : "text-zinc-500 hover:text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                    }`}
                  >
                    <Heart
                      size={14}
                      className={isLiked ? "fill-accent text-accent" : ""}
                    />
                  </button>
                </div>

                {/* Duration */}
                <span className="text-xs text-zinc-400 tabular-nums text-right">
                  {track.durationMs > 0
                    ? formatDurationMs(track.durationMs)
                    : "—"}
                </span>
              </div>
            );
          };

          if (filteredTracks.length === 0) {
            return (
              <div className="rounded-xl bg-card p-10 mt-3 text-center text-sm text-zinc-400">
                No songs matching &ldquo;{filterQuery}&rdquo;.
              </div>
            );
          }

          if (shouldVirtualize) {
            return (
              <div
                ref={listRef}
                className="relative w-full"
                style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
              >
                {rowVirtualizer.getVirtualItems().map((vItem) => {
                  const track = filteredTracks[vItem.index];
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
                        transform: `translateY(${vItem.start - rowVirtualizer.options.scrollMargin}px)`,
                      }}
                    >
                      {renderRow(track, vItem.index)}
                    </div>
                  );
                })}
              </div>
            );
          }

          return (
            <div className="space-y-0.5">
              {filteredTracks.map(renderRow)}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
