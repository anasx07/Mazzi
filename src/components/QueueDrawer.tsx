import { invoke } from "@tauri-apps/api/core";
import {
  Cloud,
  Download,
  HardDrive,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import type { UserProfileSummary } from "../types/music";
import { useDominantColor } from "../utils/dominantColor";
import { fetchLyrics, type LyricsResult } from "../utils/lyrics";
import {
  formatDurationMs,
  formatQualityBadge,
  resolveImageSrc,
} from "../utils/format";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { CoverImage } from "./CoverImage";

type PanelTab = "now" | "queue" | "lyrics";

export function QueueDrawer() {
  const {
    queueOpen,
    setQueueOpen,
    currentTrack,
    queue,
    isPlaying,
    togglePlayPause,
    playNext,
    playPrevious,
    playTrack,
    openArtist,
    openUserProfile,
    removeFromQueue,
    toggleLikeTrack,
    downloadTrack,
    library,
    serverTracks,
    config,
  } = useMazziStore();

  const [tab, setTab] = useState<PanelTab>("now");
  const [expanded, setExpanded] = useState(false);
  const [liveFriends, setLiveFriends] = useState<UserProfileSummary[]>([]);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [playbackSec, setPlaybackSec] = useState(0);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!queueOpen || tab !== "now" || !config.serverUrl?.trim()) return;
    let active = true;
    const loadLive = () => {
      void invoke<{ users: UserProfileSummary[] }>("server_list_users")
        .then((res) => {
          if (!active) return;
          const live = (res.users || []).filter((u) => !u.isMe && u.liveNow);
          setLiveFriends(live);
        })
        .catch(() => {});
    };
    loadLive();
    const timer = setInterval(loadLive, 20_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [queueOpen, tab, config.serverUrl]);

  useEffect(() => {
    const onTime = (e: Event) => {
      const sec = (e as CustomEvent<number>).detail;
      if (typeof sec === "number") setPlaybackSec(sec);
    };
    window.addEventListener("mazzi:time-update", onTime);
    return () => window.removeEventListener("mazzi:time-update", onTime);
  }, []);

  useEffect(() => {
    if (tab !== "lyrics" || !currentTrack) return;
    let cancelled = false;
    setLyricsLoading(true);
    setLyrics(null);
    void fetchLyrics({
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      durationMs: currentTrack.durationMs,
    }).then((res) => {
      if (!cancelled) {
        setLyrics(res);
        setLyricsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tab, currentTrack?.id]);

  const activeLyricIdx =
    lyrics && lyrics.synced.length > 0
      ? (() => {
          let idx = -1;
          for (let i = 0; i < lyrics.synced.length; i++) {
            if (lyrics.synced[i].timeSec <= playbackSec + 0.2) idx = i;
            else break;
          }
          return idx;
        })()
      : -1;

  useEffect(() => {
    if (tab === "lyrics" && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [tab, activeLyricIdx]);

  const activeCover = currentTrack
    ? resolveImageSrc(currentTrack.localCoverPath, currentTrack.coverUrl) ??
      currentTrack.coverUrl
    : null;
  const ambientRgb = useDominantColor(activeCover);

  if (!queueOpen) return null;

  const currentIdx = currentTrack
    ? queue.findIndex((t) => t.id === currentTrack.id)
    : -1;
  const upNext =
    currentIdx >= 0
      ? queue.slice(currentIdx + 1)
      : queue.filter((t) => t.id !== currentTrack?.id);

  const isLiked = currentTrack
    ? library.savedTracks.some((t) => t.id === currentTrack.id)
    : false;
  const serverTrack = currentTrack ? serverTracks[currentTrack.id] : undefined;
  const isLocal = Boolean(currentTrack?.localAudioPath);

  return (
    <aside
      className={`${
        expanded && tab === "lyrics" ? "w-[480px]" : "w-[312px]"
      } shrink-0 rounded-xl bg-[#121212] ring-1 ring-white/[0.04] flex flex-col overflow-hidden transition-all duration-200`}
      style={
        (tab === "now" || tab === "lyrics") && currentTrack
          ? {
              background:
                tab === "lyrics"
                  ? `linear-gradient(180deg, rgba(${ambientRgb}, 0.34) 0%, rgba(${ambientRgb}, 0.14) 55%, #121212 100%)`
                  : `linear-gradient(180deg, rgba(${ambientRgb}, 0.24) 0%, #121212 42%, #121212 100%)`,
            }
          : undefined
      }
    >
      {/* Header with Clean Segmented Tab Switcher */}
      <div className="h-14 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-white/[0.06]">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-white/[0.06]">
          <button
            onClick={() => setTab("now")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors cursor-pointer ${
              tab === "now"
                ? "bg-white/15 text-white shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Playing
          </button>
          <button
            onClick={() => setTab("queue")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors cursor-pointer inline-flex items-center gap-1 ${
              tab === "queue"
                ? "bg-white/15 text-white shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <span>Queue</span>
            {upNext.length > 0 && (
              <span className="text-[10px] tabular-nums text-zinc-200 bg-white/15 px-1.5 rounded-full">
                {upNext.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setTab("lyrics")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors cursor-pointer ${
              tab === "lyrics"
                ? "bg-white/15 text-white shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Lyrics
          </button>
        </div>

        <div className="flex items-center gap-1">
          {tab === "lyrics" && (
            <button
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? "Compact lyrics" : "Expand cinema lyrics"}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 outline-none transition-colors cursor-pointer"
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          <button
            onClick={() => setQueueOpen(false)}
            title="Close panel"
            className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 outline-none transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {tab === "now" ? (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
          {currentTrack ? (
            <>
              {/* Large Square Cover Art */}
              <div className="relative">
                <CoverImage
                  localPath={currentTrack.localCoverPath}
                  remoteUrl={currentTrack.coverUrl}
                  alt={currentTrack.title}
                  className="w-full aspect-square rounded-xl shadow-2xl shadow-black/60"
                  iconSize={48}
                />
              </div>

              {/* Track Info + Actions */}
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="text-lg font-extrabold text-white truncate leading-tight">
                    {currentTrack.title}
                  </div>
                  <button
                    onClick={() =>
                      void openArtist({
                        id: currentTrack.artistId,
                        name: currentTrack.artist,
                      })
                    }
                    className="block max-w-full text-left text-sm text-zinc-300/80 hover:text-white hover:underline truncate mt-1 cursor-pointer"
                  >
                    {currentTrack.artist}
                  </button>
                  {currentTrack.album && (
                    <div className="text-xs text-zinc-500 truncate mt-0.5">
                      {currentTrack.album}
                    </div>
                  )}
                </div>
                <div className="flex items-center shrink-0">
                  <AddToPlaylistMenu track={currentTrack} iconSize={17} />
                  <button
                    onClick={() => void toggleLikeTrack(currentTrack)}
                    title={isLiked ? "Unlike" : "Save to Liked Songs"}
                    className="p-1.5 text-zinc-400 hover:text-white cursor-pointer transition-colors"
                  >
                    <Heart
                      size={18}
                      className={isLiked ? "fill-[#1DB954] text-[#1DB954]" : ""}
                    />
                  </button>
                </div>
              </div>

              {/* Source & Audio Quality Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {isLocal ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#1DB954]/15 text-[#1DB954]">
                      <HardDrive size={11} /> Local Offline
                    </span>
                    {(() => {
                      const q = formatQualityBadge(
                        null,
                        currentTrack.localAudioPath,
                        null
                      );
                      return (
                        <span
                          title={q.tooltip}
                          className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${q.className}`}
                        >
                          {q.label}
                        </span>
                      );
                    })()}
                  </>
                ) : serverTrack ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-400">
                      <Cloud size={11} /> VPS Stream
                    </span>
                    {(() => {
                      const q = formatQualityBadge(
                        serverTrack.audioQuality,
                        serverTrack.ext || serverTrack.fileName,
                        serverTrack.bitrateKbps
                      );
                      return (
                        <span
                          title={q.tooltip}
                          className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${q.className}`}
                        >
                          {q.label}
                        </span>
                      );
                    })()}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.08] text-zinc-400">
                    Metadata only
                  </span>
                )}
              </div>

              {/* Compact Transport Card (inspired by Design #2) */}
              <div className="rounded-xl bg-white/[0.05] ring-1 ring-white/[0.06] p-3.5 flex items-center justify-center gap-5">
                <button
                  onClick={playPrevious}
                  title="Previous"
                  className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  <SkipBack size={18} className="fill-current" />
                </button>
                <button
                  onClick={togglePlayPause}
                  title="Play / Pause"
                  className="w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 text-black flex items-center justify-center shadow-lg transition-all cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause size={18} className="fill-black" />
                  ) : (
                    <Play size={18} className="fill-black ml-0.5" />
                  )}
                </button>
                <button
                  onClick={playNext}
                  title="Next"
                  className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  <SkipForward size={18} className="fill-current" />
                </button>
              </div>

              {/* Save Offline Button when not local */}
              {!isLocal && (
                <button
                  onClick={() => void downloadTrack(currentTrack, true)}
                  className="w-full py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download size={14} className="text-[#1DB954]" />
                  {serverTrack ? "Save Offline Copy" : "Download Audio"}
                </button>
              )}

              {/* Friends Live Activity */}
              {liveFriends.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <Radio size={12} className="text-[#1DB954]" />
                    <span>Friends Live</span>
                  </div>
                  <div className="space-y-1.5">
                    {liveFriends.slice(0, 3).map((f) => (
                      <button
                        key={f.id}
                        onClick={() => openUserProfile(f.id)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-full bg-[#1DB954]/20 text-[#1DB954] text-xs font-extrabold flex items-center justify-center shrink-0">
                          {f.displayName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">
                            {f.displayName}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {f.liveNow?.title} · {f.liveNow?.artist}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Up Next Preview */}
              {upNext.length > 0 && (
                <div className="mt-auto pt-2 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <span>Next in Queue</span>
                    <button
                      onClick={() => setTab("queue")}
                      className="text-[#1DB954] hover:underline capitalize font-semibold cursor-pointer"
                    >
                      Open queue
                    </button>
                  </div>
                  <button
                    onClick={() => playTrack(upNext[0], queue)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                  >
                    <CoverImage
                      localPath={upNext[0].localCoverPath}
                      remoteUrl={upNext[0].coverUrl}
                      alt={upNext[0].title}
                      className="w-9 h-9 rounded"
                      iconSize={14}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">
                        {upNext[0].title}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {upNext[0].artist}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 px-4 text-zinc-500">
              <ListMusic size={32} className="opacity-40" />
              <div className="text-xs font-medium text-zinc-400">
                Nothing playing
              </div>
              <p className="text-[11px]">
                Pick a song from Home, Search, or your Library.
              </p>
            </div>
          )}
        </div>
      ) : tab === "lyrics" ? (
        <div
          className="flex-1 overflow-y-auto px-5 py-4"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 7%, black 90%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 7%, black 90%, transparent 100%)",
          }}
        >
          {!currentTrack ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-zinc-500">
              <Mic2 size={32} className="opacity-40" />
              <div className="text-xs font-medium text-zinc-400">
                Play a track to see lyrics
              </div>
            </div>
          ) : lyricsLoading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2.5 text-zinc-400">
              <Loader2 size={22} className="animate-spin text-[#1DB954]" />
              <span className="text-xs">Finding synced lyrics...</span>
            </div>
          ) : lyrics?.instrumental ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-zinc-400">
              <Mic2 size={32} className="opacity-40" />
              <span className="text-sm font-semibold text-white">
                Instrumental track
              </span>
            </div>
          ) : lyrics && lyrics.synced.length > 0 ? (
            <div className="py-6 space-y-3.5">
              {lyrics.synced.map((line, i) => {
                const isActive = i === activeLyricIdx;
                const isPast = i < activeLyricIdx;
                return (
                  <button
                    key={`${line.timeSec}-${i}`}
                    ref={isActive ? activeLineRef : null}
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent("mazzi:seek-to", {
                          detail: line.timeSec,
                        })
                      )
                    }
                    className={`block w-full text-left leading-snug outline-none transition-all duration-300 cursor-pointer ${
                      isActive
                        ? expanded
                          ? "text-white text-2xl font-extrabold scale-[1.02] origin-left drop-shadow-[0_0_18px_rgba(255,255,255,0.28)]"
                          : "text-white text-[18px] font-extrabold scale-[1.02] origin-left drop-shadow-[0_0_14px_rgba(255,255,255,0.24)]"
                        : isPast
                        ? expanded
                          ? "text-white/25 hover:text-white/70 text-lg font-semibold"
                          : "text-white/25 hover:text-white/70 text-[14px] font-semibold"
                        : expanded
                        ? "text-white/60 hover:text-white text-lg font-semibold"
                        : "text-white/60 hover:text-white text-[14px] font-semibold"
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : lyrics?.plain ? (
            <div
              className={`py-4 whitespace-pre-wrap leading-relaxed font-medium text-white/80 ${
                expanded ? "text-base" : "text-[14px]"
              }`}
            >
              {lyrics.plain}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-zinc-500 px-4">
              <Mic2 size={32} className="opacity-40" />
              <div className="text-xs font-medium text-zinc-400">
                No lyrics found for &ldquo;{currentTrack.title}&rdquo;
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {/* Now Playing mini row */}
          <section className="space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Now Playing
            </div>
            {currentTrack ? (
              <div className="flex items-center gap-3 p-2 rounded-lg bg-white/[0.07]">
                <CoverImage
                  localPath={currentTrack.localCoverPath}
                  remoteUrl={currentTrack.coverUrl}
                  alt={currentTrack.title}
                  className="w-11 h-11 rounded-md"
                  iconSize={16}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#1DB954] truncate">
                    {currentTrack.title}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {currentTrack.artist}
                  </div>
                </div>
              </div>
            ) : (
              <div className="px-2 py-3 text-xs text-zinc-500">
                Nothing playing
              </div>
            )}
          </section>

          {/* Next Up */}
          <section className="space-y-2">
            <div className="px-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              <span>Next Up</span>
              <span className="tabular-nums font-medium">{upNext.length}</span>
            </div>

            {upNext.length === 0 ? (
              <div className="px-2 py-6 text-center text-xs text-zinc-500">
                End of queue. Play a playlist or album to fill your queue.
              </div>
            ) : (
              <div className="space-y-0.5">
                {upNext.map((track, idx) => {
                  const trackIsLocal = Boolean(track.localAudioPath);
                  const onVps =
                    !trackIsLocal && Boolean(serverTracks[track.id]);
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
                    >
                      <button
                        onClick={() => playTrack(track, queue)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <CoverImage
                          localPath={track.localCoverPath}
                          remoteUrl={track.coverUrl}
                          alt={track.title}
                          className="w-9 h-9 rounded"
                          iconSize={14}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">
                            {track.title}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate flex items-center gap-1">
                            {trackIsLocal && (
                              <HardDrive
                                size={10}
                                className="text-[#1DB954] shrink-0"
                              />
                            )}
                            {onVps && (
                              <Cloud
                                size={10}
                                className="text-sky-400 shrink-0"
                              />
                            )}
                            <span className="truncate">{track.artist}</span>
                          </div>
                        </div>
                      </button>

                      <span className="text-[10px] text-zinc-500 tabular-nums group-hover:hidden shrink-0">
                        {formatDurationMs(track.durationMs)}
                      </span>
                      <button
                        onClick={() => removeFromQueue(track.id)}
                        title="Remove from queue"
                        className="hidden group-hover:flex p-1 text-zinc-500 hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}
