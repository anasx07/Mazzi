import {
  Check,
  ChevronDown,
  Clock3,
  Cloud,
  Download,
  FileJson,
  Globe,
  HardDrive,
  Heart,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Play,
  Search,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { PlaylistMetadata, TrackMetadata } from "../types/music";
import { useDominantColor } from "../utils/dominantColor";
import {
  formatDurationMs,
  formatQualityBadge,
  formatTotalDuration,
  resolveImageSrc,
  stripHtml,
} from "../utils/format";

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
    linkLocalAudioForTrack,
    clearLocalAudioForTrack,
    removePlaylist,
    removeTrackFromPlaylist,
    renamePlaylist,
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
  } = useMazziStore();

  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [filterQuery, setFilterQuery] = useState("");
  const [sortBy, setSortBy] = useState<PlaylistSort>("custom");
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    if (sortOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [sortOpen]);

  const sortOptions: { value: PlaylistSort; label: string }[] = [
    { value: "custom", label: "Custom order" },
    { value: "title", label: "Title (A–Z)" },
    { value: "artist", label: "Artist (A–Z)" },
    { value: "duration", label: "Duration" },
    { value: "source", label: "Local / VPS first" },
  ];
  const activeSortLabel =
    sortOptions.find((o) => o.value === sortBy)?.label ?? "Custom order";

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

  const renderTrackRow = (track: TrackMetadata, idx: number) => {
    const isCurrent = currentTrack?.id === track.id;
    const isActivelyPlaying = isCurrent && isPlaying;
    const isLiked = library.savedTracks.some((t) => t.id === track.id);

    return (
      <div
        key={`${track.id}-${idx}`}
        onContextMenu={(e) =>
          openTrackContextMenu(e, track, {
            queue: playlist.tracks,
            playlistId: mode === "playlist" ? playlist.id : null,
          })
        }
        className={`group grid grid-cols-[36px_minmax(0,1fr)_minmax(0,220px)_auto_48px] items-center gap-4 px-4 py-2 rounded-lg transition-colors ${
          isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
        }`}
      >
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
                isCurrent ? "text-[#F59E0B] font-bold" : ""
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
                isCurrent ? "text-[#F59E0B]" : "text-white"
              }`}
            >
              {track.title}
            </div>
            <div
              role="link"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                void openArtist({ id: track.artistId, name: track.artist });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  void openArtist({ id: track.artistId, name: track.artist });
                }
              }}
              className="text-xs text-zinc-400 hover:text-white hover:underline truncate cursor-pointer"
            >
              {track.artist}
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
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#F59E0B] font-medium">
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
                className="p-1 text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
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
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 font-medium">
                        <Cloud size={11} /> VPS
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
                      ? "bg-[#F59E0B]/20 text-[#F59E0B]"
                      : dl?.status === "error"
                      ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                      : onVps
                      ? "bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 opacity-0 group-hover:opacity-100"
                      : "bg-[#F59E0B]/15 hover:bg-[#F59E0B] text-[#F59E0B] hover:text-black font-semibold opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {busy ? (
                    <>
                      <Loader2 size={11} className="animate-spin" />
                      {dl?.status === "downloading"
                        ? `${Math.round(dl.percent)}%`
                        : dl?.status === "processing"
                        ? "Saving..."
                        : "VPS..."}
                    </>
                  ) : (
                    <>
                      <Download size={11} />
                      {dl?.status === "error"
                        ? "Retry"
                        : onVps
                        ? "Offline"
                        : "Download"}
                    </>
                  )}
                </button>
                <button
                  onClick={() =>
                    void linkLocalAudioForTrack(track.id, playlist.id)
                  }
                  title="Link existing local audio file"
                  className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <Link2 size={12} />
                </button>
              </div>
            );
          })()}

          <AddToPlaylistMenu
            track={track}
            iconSize={15}
            className="opacity-0 group-hover:opacity-100"
          />

          <button
            onClick={() => void toggleLikeTrack(track)}
            className={`p-1.5 transition-opacity cursor-pointer ${
              isLiked
                ? "text-[#F59E0B] opacity-100"
                : "text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100"
            }`}
          >
            <Heart size={15} className={isLiked ? "fill-[#F59E0B]" : ""} />
          </button>

          {mode === "playlist" && (
            <button
              onClick={() => void removeTrackFromPlaylist(playlist.id, track.id)}
              title="Remove from playlist"
              className="p-1.5 text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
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
            ? "linear-gradient(180deg, rgba(79, 70, 229, 0.35) 0%, #141210 360px, #141210 100%)"
            : `linear-gradient(180deg, rgba(${ambientRgb}, 0.32) 0%, #141210 360px, #141210 100%)`,
      }}
    >
      {/* Editorial Hero Header */}
      <div className="px-6 pt-4 pb-6 flex flex-col sm:flex-row gap-6 items-start sm:items-end">
        {mode === "liked" ? (
          <div className="w-48 h-48 rounded-lg bg-gradient-to-br from-indigo-500 via-purple-500 to-emerald-400 flex items-center justify-center shadow-2xl shadow-black/60 shrink-0">
            <Heart size={72} className="text-white fill-white" />
          </div>
        ) : (
          <CoverImage
            localPath={playlist.localCoverPath}
            remoteUrl={playlist.coverUrl}
            alt={playlist.name}
            className="w-48 h-48 rounded-lg shadow-2xl shadow-black/60"
            iconSize={56}
          />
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
                className="flex-1 min-w-0 bg-[#26221D] rounded-xl px-3.5 py-2 text-2xl sm:text-3xl font-extrabold text-white outline-none ring-1 ring-white/15 focus:ring-[#F59E0B]"
              />
              <button
                onClick={() => void handleSaveRename()}
                title="Save name"
                className="w-9 h-9 rounded-full bg-[#F59E0B] text-black flex items-center justify-center hover:bg-[#FBBF24] cursor-pointer shrink-0"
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
                <span className="text-[#F59E0B] font-medium">
                  {linkedCount} offline
                </span>
              </>
            )}
            {vpsCount > 0 && (
              <>
                <span>·</span>
                <span className="text-sky-400 font-medium">
                  {vpsCount} on VPS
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
          className="w-14 h-14 rounded-full bg-[#F59E0B] hover:bg-[#FBBF24] hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl shadow-black/40 disabled:opacity-40 transition-all cursor-pointer"
        >
          <Play size={24} className="fill-black ml-0.5" />
        </button>

        {missingCount > 0 && (
          <div className="inline-flex items-center gap-2">
            <button
              onClick={() => void downloadPlaylistMissing(playlist)}
              disabled={isBatchDownloading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-60 transition-colors"
            >
              {isBatchDownloading ? (
                <Loader2 size={14} className="animate-spin text-[#F59E0B]" />
              ) : (
                <Download size={14} className="text-[#F59E0B]" />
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
              ? "bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 text-[#F59E0B] ring-1 ring-[#F59E0B]/35"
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
            onClick={() => void removePlaylist(playlist.id)}
            title="Delete playlist"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.04] hover:bg-red-500/20 text-xs font-medium text-zinc-400 hover:text-red-300 cursor-pointer transition-colors"
          >
            <Trash2 size={14} /> Delete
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
                className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-[#26221D] rounded-full pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-zinc-400 outline-none ring-1 ring-transparent focus:ring-white/20 transition-colors"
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
            <div ref={sortRef} className="relative">
              <button
                type="button"
                onClick={() => setSortOpen((v) => !v)}
                aria-label="Sort playlist"
                className="inline-flex items-center gap-2 bg-white/[0.06] hover:bg-white/[0.11] rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white outline-none transition-colors cursor-pointer"
              >
                <span>{activeSortLabel}</span>
                <ChevronDown
                  size={13}
                  className={`text-zinc-400 transition-transform duration-150 ${
                    sortOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {sortOpen && (
                <div className="absolute right-0 top-9 w-48 p-1.5 rounded-xl bg-[#1B1815] ring-1 ring-white/[0.1] shadow-2xl shadow-black/60 z-40">
                  {sortOptions.map((opt) => {
                    const selected = sortBy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.value);
                          setSortOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                          selected
                            ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                            : "text-zinc-200 hover:bg-white/[0.08] hover:text-white"
                        }`}
                      >
                        <span>{opt.label}</span>
                        {selected && <Check size={13} className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tracklist Table */}
      <div className="px-6">
        <div className="grid grid-cols-[36px_minmax(0,1fr)_minmax(0,220px)_auto_48px] items-center gap-4 px-4 py-2 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
          <span className="text-center">#</span>
          <span>Title</span>
          <span className="hidden lg:block">Album</span>
          <span className="text-right">Status</span>
          <span className="flex justify-end">
            <Clock3 size={13} />
          </span>
        </div>

        {playlist.tracks.length === 0 ? (
          <div className="rounded-xl bg-[#1B1815] p-12 mt-4 text-center text-sm text-zinc-400">
            No tracks in this playlist yet.
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="rounded-xl bg-[#1B1815] p-12 mt-4 text-center text-sm text-zinc-400">
            No songs matching &ldquo;{filterQuery}&rdquo;.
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
