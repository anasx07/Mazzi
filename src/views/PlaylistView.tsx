import {
  Cloud,
  Download,
  FileJson,
  HardDrive,
  Heart,
  Link2,
  Loader2,
  Play,
  Trash2,
  Unlink,
} from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { PlaylistMetadata, TrackMetadata } from "../types/music";
import {
  formatDurationMs,
  formatQualityBadge,
  formatTotalDuration,
  stripHtml,
} from "../utils/format";

interface PlaylistViewProps {
  mode: "playlist" | "liked";
}

export function PlaylistView({ mode }: PlaylistViewProps) {
  const {
    library,
    activePlaylistId,
    currentTrack,
    playTrack,
    toggleLikeTrack,
    linkLocalAudioForTrack,
    clearLocalAudioForTrack,
    removePlaylist,
    downloads,
    isBatchDownloading,
    downloadTrack,
    downloadPlaylistMissing,
    serverTracks,
    preparingStreamId,
    showToast,
  } = useMazziStore();

  const playlist: PlaylistMetadata | null =
    mode === "liked"
      ? {
          id: "liked",
          name: "Liked Songs",
          description: "Your saved Spotify metadata & linked offline tracks.",
          owner: "You",
          coverUrl: null,
          localCoverPath: null,
          spotifyUrl: null,
          sourceType: "custom",
          tracks: library.savedTracks,
          importedAt: 0,
        }
      : library.playlists.find((p) => p.id === activePlaylistId) ?? null;

  if (!playlist) {
    return (
      <div className="p-8 text-sm text-zinc-500">
        Playlist not found. Select another playlist from the sidebar.
      </div>
    );
  }

  const totalMs = playlist.tracks.reduce((s, t) => s + t.durationMs, 0);
  const linkedCount = playlist.tracks.filter((t) =>
    Boolean(t.localAudioPath)
  ).length;
  const missingCount = playlist.tracks.length - linkedCount;

  const handlePlayAll = () => {
    const firstPlayable =
      playlist.tracks.find((t) => Boolean(t.localAudioPath)) ??
      playlist.tracks[0];
    if (firstPlayable) {
      playTrack(firstPlayable, playlist.tracks);
    }
  };

  const handleExportJson = async () => {
    try {
      const path = await save({
        title: "Export Playlist Metadata (JSON)",
        defaultPath: `${playlist.name.replace(/[^\w\- ]+/g, "_")}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return;
      await writeTextFile(path, JSON.stringify(playlist, null, 2));
      showToast("Playlist metadata exported to JSON");
    } catch (e) {
      showToast(`Export failed: ${String(e)}`);
    }
  };

  const renderTrackRow = (track: TrackMetadata, idx: number) => {
    const isCurrent = currentTrack?.id === track.id;
    const isLiked = library.savedTracks.some((t) => t.id === track.id);

    return (
      <div
        key={`${track.id}-${idx}`}
        className={`group flex items-center gap-4 px-4 py-2.5 rounded-lg transition-colors ${
          isCurrent ? "bg-zinc-800/80" : "hover:bg-zinc-800/40"
        }`}
      >
        <button
          onClick={() => playTrack(track, playlist.tracks)}
          className="w-6 text-center text-xs text-zinc-500 group-hover:text-white cursor-pointer"
        >
          <span className="group-hover:hidden tabular-nums">{idx + 1}</span>
          <Play
            size={14}
            className="hidden group-hover:inline-block fill-current"
          />
        </button>

        <CoverImage
          localPath={track.localCoverPath}
          remoteUrl={track.coverUrl}
          alt={track.title}
          className="w-10 h-10 rounded"
        />

        <button
          onClick={() => playTrack(track, playlist.tracks)}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <div
            className={`text-sm font-medium truncate ${
              isCurrent ? "text-[#1DB954]" : "text-white"
            }`}
          >
            {track.title}
          </div>
          <div className="text-xs text-zinc-400 truncate">{track.artist}</div>
        </button>

        <div className="hidden lg:block text-xs text-zinc-500 truncate max-w-[200px]">
          {track.album}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {track.localAudioPath ? (
            <div className="inline-flex items-center gap-1">
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-[#1DB954]/15 text-[#1DB954] font-medium">
                <HardDrive size={11} /> Local
              </span>
              <button
                onClick={() =>
                  void clearLocalAudioForTrack(track.id, playlist.id)
                }
                title="Unlink local file"
                className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <Unlink size={14} />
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
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-sky-500/15 text-sky-400 font-medium">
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
                      : "Download MP3 (320 kbps) via yt-dlp"
                  }
                  className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full cursor-pointer transition-colors disabled:opacity-80 ${
                    busy
                      ? "bg-[#1DB954]/20 text-[#1DB954]"
                      : dl?.status === "error"
                      ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                      : onVps
                      ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                      : "bg-[#1DB954]/15 hover:bg-[#1DB954] text-[#1DB954] hover:text-black font-medium"
                  }`}
                >
                  {busy ? (
                    <>
                      <Loader2 size={11} className="animate-spin" />
                      {dl?.status === "downloading"
                        ? `${Math.round(dl.percent)}%`
                        : dl?.status === "processing"
                        ? "MP3..."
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
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                >
                  <Link2 size={11} />
                </button>
              </div>
            );
          })()}

          <button
            onClick={() => void toggleLikeTrack(track)}
            className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
          >
            <Heart
              size={15}
              className={isLiked ? "fill-[#1DB954] text-[#1DB954]" : ""}
            />
          </button>

          <span className="text-xs text-zinc-500 tabular-nums w-11 text-right">
            {formatDurationMs(track.durationMs)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="p-8 space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-6 items-start sm:items-end">
        {mode === "liked" ? (
          <div className="w-44 h-44 rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-400 flex items-center justify-center shadow-2xl shrink-0">
            <Heart size={64} className="text-white fill-white" />
          </div>
        ) : (
          <CoverImage
            localPath={playlist.localCoverPath}
            remoteUrl={playlist.coverUrl}
            alt={playlist.name}
            className="w-44 h-44 rounded-xl shadow-2xl"
            iconSize={56}
          />
        )}

        <div className="space-y-2 min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            {playlist.sourceType}
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight truncate">
            {playlist.name}
          </h1>
          {playlist.description && (
            <p className="text-sm text-zinc-400 max-w-2xl line-clamp-2">
              {stripHtml(playlist.description)}
            </p>
          )}
          <div className="text-xs text-zinc-300">
            <span className="font-semibold">{playlist.owner}</span> ·{" "}
            {playlist.tracks.length} tracks · {formatTotalDuration(totalMs)} ·{" "}
            <span className="text-[#1DB954]">{linkedCount} local linked</span>
          </div>

          <div className="pt-3 flex flex-wrap items-center gap-2.5">
            <button
              onClick={handlePlayAll}
              disabled={playlist.tracks.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1DB954] text-black text-sm font-semibold hover:bg-[#1ed760] disabled:opacity-50 cursor-pointer"
            >
              <Play size={16} className="fill-black" /> Play
            </button>
            {missingCount > 0 && (
              <button
                onClick={() => void downloadPlaylistMissing(playlist)}
                disabled={isBatchDownloading}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {isBatchDownloading ? (
                  <Loader2 size={15} className="animate-spin text-[#1DB954]" />
                ) : (
                  <Download size={15} className="text-[#1DB954]" />
                )}
                {isBatchDownloading
                  ? "Downloading..."
                  : `Download Missing (${missingCount})`}
              </button>
            )}
            <button
              onClick={() => void handleExportJson()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-sm font-medium cursor-pointer"
            >
              <FileJson size={15} /> Export JSON
            </button>
            {mode === "playlist" && (
              <button
                onClick={() => void removePlaylist(playlist.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-900 border border-zinc-800 hover:border-red-500/50 hover:text-red-400 text-sm font-medium cursor-pointer"
              >
                <Trash2 size={15} /> Delete
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tracks Table */}
      <div className="space-y-1">
        {playlist.tracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">
            No tracks in this playlist yet.
          </div>
        ) : (
          playlist.tracks.map(renderTrackRow)
        )}
      </div>
    </div>
  );
}
