import {
  Camera,
  Check,
  Clock3,
  Cloud,
  Download,
  FileJson,
  Globe,
  GripVertical,
  HardDrive,
  Heart,
  Loader2,
  Lock,
  Pencil,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { ArtistLinks } from "../components/ArtistLinks";
import { CoverImage } from "../components/CoverImage";
import { ExplicitBadge } from "../components/ExplicitBadge";
import { LikeHeart } from "../components/LikeHeart";
import { SaharaSelect } from "../components/SaharaSelect";
import { useMazziStore } from "../store/useMazziStore";
import type { PlaylistMetadata, TrackMetadata } from "../types/music";
import { useDominantColor } from "../utils/dominantColor";
import { setTrackDragData } from "../utils/trackDrag";
import {
  formatDurationMs,
  formatQualityBadge,
  formatTotalDuration,
  resolveImageSrc,
  stripHtml,
} from "../utils/format";
import { useShallow } from "zustand/react/shallow";

type PlaylistSort = "custom" | "title" | "artist" | "duration" | "source";

interface PlaylistViewProps {
  mode: "playlist" | "liked";
}

export function PlaylistView({ mode }: PlaylistViewProps) {
  const {
    library,
    activePlaylistId,
    currentTrack,
    isPlaying,
    playTrack,
    openArtist,
    openTrackContextMenu,
    toggleLikeTrack,
    clearLocalAudioForTrack,
    removePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    renamePlaylist,
    persistLibrary,
    togglePlaylistVisibility,
    autoDownloadIds,
    togglePlaylistAutoDownload,
    downloads,
    isBatchDownloading,
    downloadTrack,
    downloadPlaylistMissing,
    cancelBatchDownload,
    serverTracks,
    preparingStreamId,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      library: s.library,
      activePlaylistId: s.activePlaylistId,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      playTrack: s.playTrack,
      openArtist: s.openArtist,
      openTrackContextMenu: s.openTrackContextMenu,
      toggleLikeTrack: s.toggleLikeTrack,
      clearLocalAudioForTrack: s.clearLocalAudioForTrack,
      removePlaylist: s.removePlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      reorderPlaylistTracks: s.reorderPlaylistTracks,
      renamePlaylist: s.renamePlaylist,
      persistLibrary: s.persistLibrary,
      togglePlaylistVisibility: s.togglePlaylistVisibility,
      autoDownloadIds: s.autoDownloadIds,
      togglePlaylistAutoDownload: s.togglePlaylistAutoDownload,
      downloads: s.downloads,
      isBatchDownloading: s.isBatchDownloading,
      downloadTrack: s.downloadTrack,
      downloadPlaylistMissing: s.downloadPlaylistMissing,
      cancelBatchDownload: s.cancelBatchDownload,
      serverTracks: s.serverTracks,
      preparingStreamId: s.preparingStreamId,
      showToast: s.showToast,
    }))
  );

  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [filterQuery, setFilterQuery] = useState("");
  const [sortBy, setSortBy] = useState<PlaylistSort>("custom");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [activePlaylistId, mode]);

  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(false), 4000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  const sortOptions: { value: PlaylistSort; label: string }[] = [
    { value: "custom", label: "Custom order" },
    { value: "title", label: "Title (A–Z)" },
    { value: "artist", label: "Artist (A–Z)" },
    { value: "duration", label: "Duration" },
    { value: "source", label: "Offline / Mazzi Server" },
  ];

  useEffect(() => {
    setFilterQuery("");
    setRenaming(false);
    setSortBy("custom");
  }, [activePlaylistId, mode]);

  const playlist: PlaylistMetadata | null =
    mode === "liked"
      ? {
          id: "liked",
          name: "Liked Songs",
          description: "Your saved tracks and offline favorites.",
          owner: "You",
          coverUrl: null,
          localCoverPath: null,
          spotifyUrl: null,
          sourceType: "playlist",
          tracks: library.savedTracks,
          importedAt: 0,
        }
      : library.playlists.find((p) => p.id === activePlaylistId) ?? null;

  const heroCover = playlist
    ? resolveImageSrc(playlist.localCoverPath, playlist.coverUrl) ??
      playlist.coverUrl ??
      playlist.tracks[0]?.coverUrl ??
      null
    : null;
  const ambientRgb = useDominantColor(heroCover);

  const filteredTracks = useMemo(() => {
    if (!playlist) return [];
    const q = filterQuery.trim().toLowerCase();
    const list = q
      ? playlist.tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q)
        )
      : [...playlist.tracks];

    if (sortBy === "title") {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === "artist") {
      list.sort((a, b) => a.artist.localeCompare(b.artist));
    } else if (sortBy === "duration") {
      list.sort((a, b) => b.durationMs - a.durationMs);
    } else if (sortBy === "source") {
      const rank = (t: TrackMetadata) =>
        t.localAudioPath ? 0 : serverTracks[t.id] ? 1 : 2;
      list.sort((a, b) => rank(a) - rank(b));
    }
    return list;
  }, [playlist, filterQuery, sortBy, serverTracks]);

  const listRef = useRef<HTMLDivElement | null>(null);
  const [listOffsetTop, setListOffsetTop] = useState(0);
  const shouldVirtualize = filteredTracks.length >= 50;

  useLayoutEffect(() => {
    if (!shouldVirtualize || !listRef.current) return;
    setListOffsetTop(listRef.current.offsetTop);
  }, [shouldVirtualize, activePlaylistId, mode, filteredTracks.length]);

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? filteredTracks.length : 0,
    getScrollElement: () => document.getElementById("mazzi-main-scroll"),
    estimateSize: () => 56,
    overscan: 10,
    scrollMargin: listOffsetTop,
  });

  if (!playlist) {
    return (
      <div className="p-8 text-sm text-zinc-500">
        Playlist not found. Select another playlist from Your Library.
      </div>
    );
  }

  const totalMs = playlist.tracks.reduce((s, t) => s + t.durationMs, 0);
  const linkedCount = playlist.tracks.filter((t) =>
    Boolean(t.localAudioPath)
  ).length;
  const vpsCount = playlist.tracks.filter(
    (t) => !t.localAudioPath && Boolean(serverTracks[t.id])
  ).length;
  const missingCount = playlist.tracks.length - linkedCount;

  const handlePlayAll = () => {
    const firstPlayable =
      playlist.tracks.find(
        (t) => Boolean(t.localAudioPath) || Boolean(serverTracks[t.id])
      ) ?? playlist.tracks[0];
    if (firstPlayable) {
      playTrack(firstPlayable, playlist.tracks);
    }
  };

  const handleShuffleAll = () => {
    if (playlist.tracks.length === 0) return;
    const idx = Math.floor(Math.random() * playlist.tracks.length);
    playTrack(playlist.tracks[idx], playlist.tracks);
  };

  const handleResetPlaylistCover = async () => {
    if (!playlist || mode !== "playlist") return;
    const nextPlaylists = library.playlists.map((p) =>
      p.id === playlist.id ? { ...p, localCoverPath: null } : p
    );
    await persistLibrary({ ...library, playlists: nextPlaylists });
    showToast("Playlist cover reset");
  };

  const handleExportJson = async () => {
    try {
      const path = await save({
        title: "Export Playlist (JSON)",
        defaultPath: `${playlist.name.replace(/[^\w\- ]+/g, "_")}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return;
      await writeTextFile(path, JSON.stringify(playlist, null, 2));
      showToast("Playlist exported to JSON");
    } catch (e) {
      showToast(`Export failed: ${String(e)}`);
    }
  };

  const handleSaveRename = async () => {
    if (!playlist || mode !== "playlist") return;
    if (renameDraft.trim() && renameDraft.trim() !== playlist.name) {
      await renamePlaylist(playlist.id, renameDraft);
    }
    setRenaming(false);
  };

  const handlePickPlaylistCover = async () => {
    if (!playlist || mode !== "playlist") return;
    try {
      const selected = await open({
        multiple: false,
        title: "Choose playlist cover image",
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
      });
      if (!selected || typeof selected !== "string") return;
      const savedPath = await invoke<string>("save_playlist_cover", {
        playlistId: playlist.id,
        filePath: selected,
      });
      const nextPlaylists = library.playlists.map((p) =>
        p.id === playlist.id ? { ...p, localCoverPath: savedPath } : p
      );
      await persistLibrary({ ...library, playlists: nextPlaylists });
      showToast("Playlist cover updated");
    } catch (e) {
      showToast(`Failed to update cover: ${String(e)}`);
    }
  };

  const renderTrackRow = (track: TrackMetadata, idx: number) => {
    const isCurrent = currentTrack?.id === track.id;
    const isActivelyPlaying = isCurrent && isPlaying;
    const isLiked = library.savedTracks.some((t) => t.id === track.id);

    const canReorder =
      mode === "playlist" && sortBy === "custom" && !filterQuery.trim();
    const isDragging = dragIdx === idx;
    const isDropBefore =
      canReorder && dragIdx !== null && dropIdx === idx && idx < dragIdx;
    const isDropAfter =
      canReorder && dragIdx !== null && dropIdx === idx && idx > dragIdx;

    return (
      <div
        key={`${track.id}-${idx}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = canReorder ? "copyMove" : "copy";
          setTrackDragData(e, track);
          if (canReorder) {
            setDragIdx(idx);
            e.dataTransfer.setData("text/plain", String(idx));
          }
        }}
        onDragOver={(e) => {
          if (!canReorder || dragIdx === null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dropIdx !== idx) setDropIdx(idx);
        }}
        onDragLeave={() => {
          if (dropIdx === idx) setDropIdx(null);
        }}
        onDrop={(e) => {
          if (!canReorder || dragIdx === null) return;
          e.preventDefault();
          const from = dragIdx;
          setDragIdx(null);
          setDropIdx(null);
          if (from !== idx) {
            void reorderPlaylistTracks(playlist.id, from, idx);
          }
        }}
        onDragEnd={() => {
          setDragIdx(null);
          setDropIdx(null);
        }}
        onContextMenu={(e) =>
          openTrackContextMenu(e, track, {
            queue: playlist.tracks,
            playlistId: mode === "playlist" ? playlist.id : null,
          })
        }
        className={`relative group grid grid-cols-[36px_minmax(0,1fr)_minmax(0,220px)_auto_48px] items-center gap-4 px-4 py-2 rounded-lg transition-colors ${
          isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
        } ${isDragging ? "opacity-40" : ""} ${
          isDropBefore ? "border-t-2 border-accent" : ""
        } ${isDropAfter ? "border-b-2 border-accent" : ""}`}
      >
        {canReorder && (
          <GripVertical
            size={12}
            className="hidden group-hover:block absolute left-1 top-1/2 -translate-y-1/2 text-zinc-500 cursor-grab active:cursor-grabbing"
          />
        )}
        {/* Index / Equalizer / Play */}
        <button
          onClick={() => playTrack(track, playlist.tracks)}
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

        {/* Artwork + Title / Artist */}
        <button
          onClick={() => playTrack(track, playlist.tracks)}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
        >
          <CoverImage
            localPath={track.localCoverPath}
            remoteUrl={track.coverUrl}
            alt={track.title}
            className="w-10 h-10 rounded"
          />
          <div className="min-w-0">
            <div
              className={`text-sm font-semibold truncate ${
                isCurrent ? "text-accent" : "text-white"
              }`}
            >
              {track.title}
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              {track.explicit && <ExplicitBadge />}
              <ArtistLinks
                artist={track.artist}
                artistId={track.artistId}
                trackId={track.id}
                enrich
                onOpenArtist={openArtist}
                className="block min-w-0 text-xs text-zinc-400"
              />
            </div>
          </div>
        </button>

        {/* Album */}
        <div className="hidden lg:block text-xs text-zinc-400 truncate">
          {track.album}
        </div>

        {/* Source / Quality / Actions */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          {track.localAudioPath ? (
            <div className="inline-flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-accent/15 text-accent font-medium">
                <HardDrive size={11} /> Local
              </span>
              {(() => {
                const q = formatQualityBadge(null, track.localAudioPath, null);
                return (
                  <span
                    title={q.tooltip}
                    className={`inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-semibold ${q.className}`}
                  >
                    {q.label}
                  </span>
                );
              })()}
              <button
                onClick={() =>
                  void clearLocalAudioForTrack(track.id, playlist.id)
                }
                title="Unlink local file"
                className="p-1 text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <Unlink size={13} />
              </button>
            </div>
          ) : (() => {
            const onVps = Boolean(serverTracks[track.id]);
            const dl = downloads[track.id];
            const busy =
              preparingStreamId === track.id ||
              (dl &&
                (dl.status === "searching" ||
                  dl.status === "downloading" ||
                  dl.status === "processing"));
            return (
              <div className="inline-flex items-center gap-1.5">
                {onVps && !busy && (() => {
                  const sTrack = serverTracks[track.id];
                  const q = formatQualityBadge(
                    sTrack?.audioQuality,
                    sTrack?.ext || sTrack?.fileName,
                    sTrack?.bitrateKbps
                  );
                  return (
                    <>
                      <span
                        title="Available on Mazzi Server"
                        className="inline-flex items-center justify-center p-1 rounded-full bg-sky-500/15 text-sky-400"
                      >
                        <Cloud size={12} />
                      </span>
                      <span
                        title={q.tooltip}
                        className={`inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-semibold ${q.className}`}
                      >
                        {q.label}
                      </span>
                    </>
                  );
                })()}
                <button
                  disabled={Boolean(busy)}
                  onClick={() => void downloadTrack(track, false)}
                  title={
                    dl?.status === "error"
                      ? dl.message
                      : onVps
                      ? "Keep offline copy on PC"
                      : "Download audio"
                  }
                  className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full cursor-pointer transition-all disabled:opacity-80 ${
                    busy
                      ? "bg-accent/20 text-accent"
                      : dl?.status === "error"
                      ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                      : onVps
                      ? "bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                      : "bg-accent/15 hover:bg-accent text-accent hover:text-black font-semibold opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                  }`}
                >
                  {busy ? (
                    <>
                      <Loader2 size={11} className="animate-spin" />
                      {dl?.status === "downloading"
                        ? `${Math.round(dl.percent)}%`
                        : dl?.status === "processing"
                        ? "Saving..."
                        : "Uploading..."}
                    </>
                  ) : (
                    <>
                      <Download size={11} />
                      {dl?.status === "error"
                        ? "Retry"
                        : "Download"}
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          <AddToPlaylistMenu
            track={track}
            iconSize={15}
            className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
          />

          <button
            onClick={() => void toggleLikeTrack(track)}
            aria-label={isLiked ? "Remove from Liked Songs" : "Add to Liked Songs"}
            title={isLiked ? "Remove from Liked Songs" : "Add to Liked Songs"}
            className={`p-1.5 transition-opacity cursor-pointer ${
              isLiked
                ? "text-accent opacity-100"
                : "text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
            }`}
          >
            <LikeHeart liked={isLiked} size={15} />
          </button>

          {mode === "playlist" && (
            <button
              onClick={() => void removeTrackFromPlaylist(playlist.id, track.id)}
              title="Remove from playlist"
              className="p-1.5 text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Duration */}
        <span className="text-xs text-zinc-400 tabular-nums text-right">
          {track.durationMs > 0 ? formatDurationMs(track.durationMs) : "—"}
        </span>
      </div>
    );
  };

  return (
    <div
      className="min-h-full pb-12"
      style={{
        background:
          mode === "liked"
            ? "linear-gradient(180deg, rgba(234, 88, 12, 0.32) 0%, #141210 360px, #141210 100%)"
            : `linear-gradient(180deg, rgba(${ambientRgb}, 0.32) 0%, #141210 360px, #141210 100%)`,
      }}
    >
      {/* Editorial Hero Header */}
      <div className="px-6 pt-4 pb-6 flex flex-col sm:flex-row gap-6 items-start sm:items-end">
        {mode === "liked" ? (
          <div className="w-48 h-48 rounded-lg bg-gradient-to-br from-accent via-[#EA580C] to-[#BE123C] flex items-center justify-center shadow-2xl shadow-black/60 shrink-0">
            <Heart size={72} className="text-white fill-white" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handlePickPlaylistCover()}
            title="Change playlist cover"
            aria-label="Change playlist cover"
            className="group/cover relative w-48 h-48 rounded-lg overflow-hidden shadow-2xl shadow-black/60 shrink-0 cursor-pointer"
          >
            <CoverImage
              localPath={playlist.localCoverPath}
              remoteUrl={playlist.coverUrl}
              alt={playlist.name}
              className="w-48 h-48 rounded-lg"
              iconSize={56}
            />
            <span className="absolute inset-0 bg-black/55 opacity-0 group-hover/cover:opacity-100 group-focus-visible/cover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-white text-xs font-semibold">
              <Camera size={24} />
              Change cover
            </span>
          </button>
        )}

        <div className="space-y-2.5 min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            {playlist.sourceType}
          </div>
          {renaming && mode === "playlist" ? (
            <div className="flex items-center gap-2 max-w-xl">
              <input
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSaveRename();
                  if (e.key === "Escape") setRenaming(false);
                }}
                className="flex-1 min-w-0 bg-card-hover rounded-xl px-3.5 py-2 text-2xl sm:text-3xl font-extrabold text-white outline-none ring-1 ring-white/15 focus:ring-accent"
              />
              <button
                onClick={() => void handleSaveRename()}
                title="Save name"
                className="w-9 h-9 rounded-full bg-accent text-black flex items-center justify-center hover:bg-accent-hover cursor-pointer shrink-0"
              >
                <Check size={17} />
              </button>
              <button
                onClick={() => setRenaming(false)}
                title="Cancel"
                className="w-9 h-9 rounded-full bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={17} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white truncate">
                {playlist.name}
              </h1>
              {mode === "playlist" && (
                <button
                  onClick={() => {
                    setRenameDraft(playlist.name);
                    setRenaming(true);
                  }}
                  title="Rename playlist"
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <Pencil size={18} />
                </button>
              )}
            </div>
          )}
          {playlist.description && (
            <p className="text-sm text-zinc-300/80 max-w-2xl line-clamp-2">
              {stripHtml(playlist.description)}
            </p>
          )}
          <div className="text-xs text-zinc-300 flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-white">{playlist.owner}</span>
            <span>·</span>
            <span>{playlist.tracks.length} songs</span>
            <span>·</span>
            <span className="text-zinc-400">{formatTotalDuration(totalMs)}</span>
            {linkedCount > 0 && (
              <>
                <span>·</span>
                <span className="text-accent font-medium">
                  {linkedCount} offline
                </span>
              </>
            )}
            {vpsCount > 0 && (
              <>
                <span>·</span>
                <span className="text-sky-400 font-medium">
                  {vpsCount} on Mazzi Server
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="px-6 py-4 flex flex-wrap items-center gap-4">
        <button
          onClick={handlePlayAll}
          disabled={playlist.tracks.length === 0}
          title="Play"
          aria-label="Play"
          className="w-14 h-14 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl shadow-black/40 disabled:opacity-40 transition-all cursor-pointer"
        >
          <Play size={24} className="fill-black ml-0.5" />
        </button>

        <button
          type="button"
          onClick={handleShuffleAll}
          disabled={playlist.tracks.length === 0}
          title="Shuffle play"
          aria-label="Shuffle play"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-40 transition-colors"
        >
          <Shuffle size={14} /> Shuffle
        </button>

        {mode === "playlist" && playlist.localCoverPath && (
          <button
            type="button"
            onClick={() => void handleResetPlaylistCover()}
            title="Reset custom cover"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-300 hover:text-white cursor-pointer transition-colors"
          >
            <RotateCcw size={13} /> Reset cover
          </button>
        )}

        {missingCount > 0 && (
          <div className="inline-flex items-center gap-2">
            <button
              onClick={() => void downloadPlaylistMissing(playlist)}
              disabled={isBatchDownloading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-60 transition-colors"
            >
              {isBatchDownloading ? (
                <Loader2 size={14} className="animate-spin text-accent" />
              ) : (
                <Download size={14} className="text-accent" />
              )}
              {isBatchDownloading
                ? "Downloading..."
                : `Download All (${missingCount})`}
            </button>
            {isBatchDownloading && (
              <button
                onClick={cancelBatchDownload}
                title="Cancel remaining downloads"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold text-red-300 cursor-pointer transition-colors"
              >
                <X size={13} /> Cancel
              </button>
            )}
          </div>
        )}

        <button
          onClick={() => togglePlaylistAutoDownload(playlist.id)}
          title={
            autoDownloadIds.includes(playlist.id)
              ? "Auto-Download ON — new songs added to this playlist download automatically"
              : "Enable Auto-Download for new songs added to this playlist"
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
            autoDownloadIds.includes(playlist.id)
              ? "bg-accent/15 hover:bg-accent/25 text-accent ring-1 ring-accent/35"
              : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 ring-1 ring-white/10"
          }`}
        >
          <Check
            size={13}
            className={
              autoDownloadIds.includes(playlist.id) ? "opacity-100" : "opacity-35"
            }
          />
          Auto-Download
        </button>

        {mode === "playlist" && (
          <button
            onClick={() => void togglePlaylistVisibility(playlist.id)}
            title={
              playlist.isPublic !== false
                ? "Public — visible to all Friends & Family. Click to make Private."
                : "Private — only visible to you. Click to make Public."
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              playlist.isPublic !== false
                ? "bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/30"
                : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 ring-1 ring-white/10"
            }`}
          >
            {playlist.isPublic !== false ? (
              <>
                <Globe size={13} /> Public
              </>
            ) : (
              <>
                <Lock size={13} /> Private
              </>
            )}
          </button>
        )}

        <button
          onClick={() => void handleExportJson()}
          title="Export playlist JSON"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-300 hover:text-white cursor-pointer transition-colors"
        >
          <FileJson size={14} /> Export
        </button>

        {mode === "playlist" && (
          <button
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              setConfirmDelete(false);
              void removePlaylist(playlist.id);
            }}
            title={confirmDelete ? "Click again to confirm deletion" : "Delete playlist"}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              confirmDelete
                ? "bg-red-500/25 text-red-200 ring-1 ring-red-400/50 hover:bg-red-500/35"
                : "bg-white/[0.04] hover:bg-red-500/20 text-zinc-400 hover:text-red-300"
            }`}
          >
            <Trash2 size={14} /> {confirmDelete ? "Confirm delete?" : "Delete"}
          </button>
        )}

        {playlist.tracks.length > 0 && (
          <div className="ml-auto flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-52">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter in playlist..."
                className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-card-hover rounded-full pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-zinc-400 outline-none ring-1 ring-transparent focus:ring-white/20 transition-colors"
              />
              {filterQuery && (
                <button
                  onClick={() => setFilterQuery("")}
                  title="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <SaharaSelect<PlaylistSort>
              value={sortBy}
              onChange={setSortBy}
              options={sortOptions}
              variant="pill"
              align="right"
              ariaLabel="Sort playlist"
            />
          </div>
        )}
      </div>

      {/* Tracklist Table */}
      <div className="px-6">
        <div className="sticky top-0 z-10 bg-panel/95 backdrop-blur-md grid grid-cols-[36px_minmax(0,1fr)_minmax(0,220px)_auto_48px] items-center gap-4 px-4 py-2 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
          <span className="text-center">#</span>
          <span>Title</span>
          <span className="hidden lg:block">Album</span>
          <span className="text-right">Status</span>
          <span className="flex justify-end">
            <Clock3 size={13} />
          </span>
        </div>

        {playlist.tracks.length === 0 ? (
          <div className="rounded-xl bg-card p-12 mt-4 text-center text-sm text-zinc-400">
            No tracks in this playlist yet.
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="rounded-xl bg-card p-12 mt-4 text-center text-sm text-zinc-400">
            No songs matching &ldquo;{filterQuery}&rdquo;.
          </div>
        ) : shouldVirtualize ? (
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
                  {renderTrackRow(track, vItem.index)}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredTracks.map(renderTrackRow)}
          </div>
        )}
      </div>
    </div>
  );
}
