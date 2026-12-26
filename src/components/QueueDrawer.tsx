import { invoke } from "@tauri-apps/api/core";
import {
  Cloud,
  Download,
  GripVertical,
  HardDrive,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import type { ArtistProfile, UserProfileSummary } from "../types/music";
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

const MIN_WIDTH = 312;
const MAX_WIDTH = 540;
const WIDTH_STORAGE_KEY = "mazzi:right-sidebar-width";

function readInitialWidth(): number {
  try {
    const raw = localStorage.getItem(WIDTH_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : NaN;
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, parsed));
    }
  } catch {
    // ignore storage errors
  }
  return MIN_WIDTH;
}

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
    reorderUpNext,
    toggleLikeTrack,
    downloadTrack,
    library,
    serverTracks,
    preparingStreamId,
    config,
    showToast,
  } = useMazziStore();

  const [tab, setTab] = useState<PanelTab>("now");
  const [panelWidth, setPanelWidth] = useState<number>(readInitialWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [liveFriends, setLiveFriends] = useState<UserProfileSummary[]>([]);
  const [aboutArtist, setAboutArtist] = useState<ArtistProfile | null>(null);
  const [aboutFollowing, setAboutFollowing] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [playbackSec, setPlaybackSec] = useState(0);
  const [queueDragIdx, setQueueDragIdx] = useState<number | null>(null);
  const [queueDropIdx, setQueueDropIdx] = useState<number | null>(null);
  const lyricsBoxRef = useRef<HTMLDivElement | null>(null);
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
    const box = lyricsBoxRef.current;
    const line = activeLineRef.current;
    if (tab === "lyrics" && box && line) {
      const targetTop =
        line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2;
      box.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    }
  }, [tab, activeLyricIdx]);

  const activeCover = currentTrack
    ? resolveImageSrc(currentTrack.localCoverPath, currentTrack.coverUrl) ??
      currentTrack.coverUrl
    : null;
  const ambientRgb = useDominantColor(activeCover);

  useEffect(() => {
    if (!queueOpen || tab !== "now" || !currentTrack) {
      setAboutArtist(null);
      return;
    }
    let cancelled = false;
    void invoke<ArtistProfile>("fetch_artist_profile", {
      artistId: currentTrack.artistId ?? null,
      artistName: currentTrack.artist,
    })
      .then((prof) => {
        if (cancelled) return;
        setAboutArtist(prof);
        if (config.serverUrl?.trim()) {
          void invoke<{ artists: { artistId: string }[] }>(
            "server_list_followed_artists"
          )
            .then((res) => {
              if (!cancelled) {
                setAboutFollowing(
                  (res.artists || []).some((a) => a.artistId === prof.id)
                );
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setAboutArtist(null);
      });
    return () => {
      cancelled = true;
    };
  }, [queueOpen, tab, currentTrack?.id, config.serverUrl]);

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => {
      const dynamicMax = Math.max(
        MIN_WIDTH,
        Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.45))
      );
      const next = Math.min(
        dynamicMax,
        Math.max(MIN_WIDTH, window.innerWidth - e.clientX - 8)
      );
      setPanelWidth(next);
    };
    const onUp = () => {
      setIsResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing]);

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_STORAGE_KEY, String(panelWidth));
    } catch {
      // ignore
    }
  }, [panelWidth]);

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
  const isLoadingStream = Boolean(
    currentTrack && preparingStreamId === currentTrack.id
  );

  return (
    <aside
      className={`relative shrink-0 rounded-xl bg-[#141210] ring-1 ring-white/[0.04] flex flex-col overflow-hidden ${
        isResizing ? "" : "transition-colors duration-200"
      }`}
      style={{
        width: `${panelWidth}px`,
        background:
          (tab === "now" || tab === "lyrics") && currentTrack
            ? tab === "lyrics"
              ? `linear-gradient(180deg, rgba(${ambientRgb}, 0.34) 0%, rgba(${ambientRgb}, 0.14) 55%, #141210 100%)`
              : `linear-gradient(180deg, rgba(${ambientRgb}, 0.24) 0%, #141210 42%, #141210 100%)`
            : undefined,
      }}
    >
      {/* Left-Edge Drag Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize right sidebar"
        title="Drag to resize · Double-click to reset"
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        onDoubleClick={() => setPanelWidth(MIN_WIDTH)}
        className={`absolute left-0 top-0 bottom-0 w-1.5 z-20 cursor-col-resize transition-colors ${
          isResizing
            ? "bg-[#F59E0B]/70"
            : "bg-transparent hover:bg-[#F59E0B]/45"
        }`}
      />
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
              onClick={() =>
                window.dispatchEvent(new Event("mazzi:open-fullscreen"))
              }
              title="Open Full Screen Lyrics"
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 outline-none transition-colors cursor-pointer"
            >
              <Maximize2 size={14} />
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
                      className={isLiked ? "fill-[#F59E0B] text-[#F59E0B]" : ""}
                    />
                  </button>
                </div>
              </div>

              {/* Source & Audio Quality Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {isLocal ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#F59E0B]/15 text-[#F59E0B]">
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
                    <span
                      title="Available on Mazzi Server"
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-400"
                    >
                      <Cloud size={11} /> Mazzi Server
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
                  className="w-11 h-11 rounded-full bg-[#F59E0B] hover:bg-[#FBBF24] hover:scale-105 text-black flex items-center justify-center shadow-lg transition-all cursor-pointer"
                >
                  {isLoadingStream ? (
                    <Loader2 size={18} className="animate-spin text-black" />
                  ) : isPlaying ? (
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
                  <Download size={14} className="text-[#F59E0B]" />
                  Download
                </button>
              )}

              {/* About the Artist Card (Spotify-style) */}
              {aboutArtist && (
                <div className="rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06] overflow-hidden">
                  {aboutArtist.pictureUrl && (
                    <button
                      onClick={() =>
                        void openArtist({
                          id: aboutArtist.id,
                          name: aboutArtist.name,
                        })
                      }
                      className="relative w-full h-32 block overflow-hidden cursor-pointer group"
                    >
                      <img
                        src={aboutArtist.pictureUrl}
                        alt={aboutArtist.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <span className="absolute top-2.5 left-3 text-[11px] font-bold text-white/90 drop-shadow">
                        About the artist
                      </span>
                    </button>
                  )}
                  <div className="p-3 flex items-center justify-between gap-2">
                    <button
                      onClick={() =>
                        void openArtist({
                          id: aboutArtist.id,
                          name: aboutArtist.name,
                        })
                      }
                      className="min-w-0 text-left cursor-pointer group"
                    >
                      <div className="text-sm font-bold text-white group-hover:underline truncate">
                        {aboutArtist.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {aboutArtist.fans >= 1_000_000
                          ? `${(aboutArtist.fans / 1_000_000).toFixed(1)}M fans`
                          : aboutArtist.fans >= 1_000
                          ? `${Math.round(aboutArtist.fans / 1_000)}K fans`
                          : `${aboutArtist.albumsCount} releases`}
                      </div>
                    </button>
                    {config.serverUrl?.trim() && (
                      <button
                        onClick={async () => {
                          const next = !aboutFollowing;
                          try {
                            await invoke("server_set_follow_artist", {
                              artistId: aboutArtist.id,
                              name: aboutArtist.name,
                              pictureUrl: aboutArtist.pictureUrl,
                              follow: next,
                            });
                            setAboutFollowing(next);
                            window.dispatchEvent(
                              new Event("mazzi:artist-follow-changed")
                            );
                            showToast(
                              next
                                ? `Following ${aboutArtist.name}`
                                : `Unfollowed ${aboutArtist.name}`
                            );
                          } catch (e) {
                            showToast(String(e));
                          }
                        }}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
                          aboutFollowing
                            ? "bg-[#F59E0B]/20 text-[#F59E0B] ring-1 ring-[#F59E0B]/40"
                            : "bg-white/10 hover:bg-white/20 text-white"
                        }`}
                      >
                        {aboutFollowing ? "Following" : "Follow"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Friends Live Activity */}
              {liveFriends.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <Radio size={12} className="text-[#F59E0B]" />
                    <span>Friends Live</span>
                  </div>
                  <div className="space-y-1.5">
                    {liveFriends.slice(0, 3).map((f) => (
                      <button
                        key={f.id}
                        onClick={() => openUserProfile(f.id)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-full bg-[#F59E0B]/20 text-[#F59E0B] text-xs font-extrabold flex items-center justify-center shrink-0">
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
                      className="text-[#F59E0B] hover:underline capitalize font-semibold cursor-pointer"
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
          ref={lyricsBoxRef}
          className="relative flex-1 overflow-y-auto px-5 py-4"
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
              <Loader2 size={22} className="animate-spin text-[#F59E0B]" />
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
                    dir="auto"
                    className={`block w-full text-left leading-snug outline-none font-extrabold text-[16px] transform-gpu origin-left transition-[transform,color,opacity,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                      isActive
                        ? "text-white scale-[1.08] opacity-100 drop-shadow-[0_0_14px_rgba(255,255,255,0.24)]"
                        : isPast
                        ? "text-white scale-[0.9] opacity-25 hover:opacity-70"
                        : "text-white scale-[0.9] opacity-55 hover:opacity-90"
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : lyrics?.plain ? (
            <div className="py-4 whitespace-pre-wrap leading-relaxed font-medium text-white/80 text-[14px]">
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
                  <div className="text-xs font-bold text-[#F59E0B] truncate">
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
                  const isDragging = queueDragIdx === idx;
                  const isDropBefore =
                    queueDragIdx !== null &&
                    queueDropIdx === idx &&
                    idx < queueDragIdx;
                  const isDropAfter =
                    queueDragIdx !== null &&
                    queueDropIdx === idx &&
                    idx > queueDragIdx;
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      draggable
                      onDragStart={(e) => {
                        setQueueDragIdx(idx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                      }}
                      onDragOver={(e) => {
                        if (queueDragIdx === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (queueDropIdx !== idx) setQueueDropIdx(idx);
                      }}
                      onDragLeave={() => {
                        if (queueDropIdx === idx) setQueueDropIdx(null);
                      }}
                      onDrop={(e) => {
                        if (queueDragIdx === null) return;
                        e.preventDefault();
                        const from = queueDragIdx;
                        setQueueDragIdx(null);
                        setQueueDropIdx(null);
                        if (from !== idx) {
                          reorderUpNext(from, idx);
                        }
                      }}
                      onDragEnd={() => {
                        setQueueDragIdx(null);
                        setQueueDropIdx(null);
                      }}
                      className={`group flex items-center gap-2 px-1.5 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors ${
                        isDragging ? "opacity-40" : ""
                      } ${isDropBefore ? "border-t-2 border-[#F59E0B]" : ""} ${
                        isDropAfter ? "border-b-2 border-[#F59E0B]" : ""
                      }`}
                    >
                      <GripVertical
                        size={12}
                        className="text-zinc-600 opacity-0 group-hover:opacity-100 cursor-grab active:cursor-grabbing shrink-0 transition-opacity"
                      />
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
                                className="text-[#F59E0B] shrink-0"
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
