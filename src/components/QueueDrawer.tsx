import { invoke } from "@tauri-apps/api/core";
import {
  AlignCenter,
  AlignLeft,
  CheckCircle2,
  Cloud,
  Download,
  GripVertical,
  HardDrive,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Radio,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import type { ArtistProfile, UserProfileSummary } from "../types/music";
import { useDominantColor } from "../utils/dominantColor";
import {
  fetchLyrics,
  formatLyricsOffset,
  getLyricsAlign,
  getLyricsOffset,
  LYRICS_ALIGN_CHANGE_EVENT,
  LYRICS_OFFSET_CHANGE_EVENT,
  setLyricsAlign,
  setLyricsOffset,
  type LyricsAlign,
  type LyricsResult,
} from "../utils/lyrics";
import { setTrackDragData } from "../utils/trackDrag";
import {
  formatDurationMs,
  formatQualityBadge,
  resolveImageSrc,
} from "../utils/format";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ArtistLinks } from "./ArtistLinks";
import { CoverImage } from "./CoverImage";
import { LikeHeart } from "./LikeHeart";
import { useShallow } from "zustand/react/shallow";

type PanelTab = "now" | "queue" | "lyrics";

const MIN_WIDTH = 280;
const DEFAULT_WIDTH = 312;
const MAX_WIDTH = 540;
const WIDTH_STORAGE_KEY = "mazzi:right-sidebar-width";

const MAX_ARTIST_CACHE = 150;
const artistBannerCache = new Map<string, ArtistProfile>();
const trackReleaseDateCache = new Map<string, string | null>();

function setTrackReleaseDateCache(key: string, value: string | null) {
  if (trackReleaseDateCache.has(key)) trackReleaseDateCache.delete(key);
  trackReleaseDateCache.set(key, value);
  if (trackReleaseDateCache.size > MAX_ARTIST_CACHE) {
    const oldest = trackReleaseDateCache.keys().next().value;
    if (oldest !== undefined) trackReleaseDateCache.delete(oldest);
  }
}

function setArtistBannerCache(key: string, value: ArtistProfile) {
  if (artistBannerCache.has(key)) artistBannerCache.delete(key);
  artistBannerCache.set(key, value);
  if (artistBannerCache.size > MAX_ARTIST_CACHE) {
    const oldest = artistBannerCache.keys().next().value;
    if (oldest !== undefined) artistBannerCache.delete(oldest);
  }
}
let followedArtistIdsCache: Set<string> | null = null;

function getArtistCacheKey(artistId?: string | null, artistName?: string): string {
  return (artistId?.trim() || artistName?.trim() || "").toLowerCase();
}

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
  return DEFAULT_WIDTH;
}

export function QueueDrawer() {
  const {
    queueOpen,
    setQueueOpen,
    currentTrack,
    isPlaying,
    queue,
    playTrack,
    openArtist,
    openUserProfile,
    removeFromQueue,
    clearQueue,
    reorderUpNext,
    toggleLikeTrack,
    downloadTrack,
    downloads,
    library,
    serverTracks,
    preparingStreamId,
    config,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      queueOpen: s.queueOpen,
      setQueueOpen: s.setQueueOpen,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      queue: s.queue,
      playTrack: s.playTrack,
      openArtist: s.openArtist,
      openUserProfile: s.openUserProfile,
      removeFromQueue: s.removeFromQueue,
      clearQueue: s.clearQueue,
      reorderUpNext: s.reorderUpNext,
      toggleLikeTrack: s.toggleLikeTrack,
      downloadTrack: s.downloadTrack,
      downloads: s.downloads,
      library: s.library,
      serverTracks: s.serverTracks,
      preparingStreamId: s.preparingStreamId,
      config: s.config,
      showToast: s.showToast,
    }))
  );

  const [tab, setTab] = useState<PanelTab>("now");
  const tabButtonRefs = useRef<Record<PanelTab, HTMLButtonElement | null>>({
    now: null,
    queue: null,
    lyrics: null,
  });
  const [tabPill, setTabPill] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });
  const [panelWidth, setPanelWidth] = useState<number>(readInitialWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [liveFriends, setLiveFriends] = useState<UserProfileSummary[]>([]);
  const [aboutArtist, setAboutArtist] = useState<ArtistProfile | null>(null);
  const [aboutArtistLoading, setAboutArtistLoading] = useState(false);
  const [aboutFollowing, setAboutFollowing] = useState(false);
  const [fetchedReleaseDate, setFetchedReleaseDate] = useState<string | null>(
    null
  );
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [playbackSec, setPlaybackSec] = useState(0);
  const [queueDragIdx, setQueueDragIdx] = useState<number | null>(null);
  const [queueDropIdx, setQueueDropIdx] = useState<number | null>(null);
  const panelWidthRef = useRef<number>(panelWidth);
  const preferredWidthRef = useRef<number>(panelWidth);
  panelWidthRef.current = panelWidth;
  const lyricsBoxRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!queueOpen || tab !== "now" || !config.serverUrl?.trim()) return;
    let active = true;
    const loadLive = () => {
      if (document.visibilityState !== "visible") return;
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
    document.addEventListener("visibilitychange", loadLive);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", loadLive);
    };
  }, [queueOpen, tab, config.serverUrl]);

  useEffect(() => {
    if (!queueOpen || tab !== "lyrics") return;
    const onTime = (e: Event) => {
      const sec = (e as CustomEvent<number>).detail;
      if (typeof sec === "number") setPlaybackSec(sec);
    };
    window.addEventListener("mazzi:time-update", onTime);
    return () => window.removeEventListener("mazzi:time-update", onTime);
  }, [queueOpen, tab]);

  useEffect(() => {
    if (!queueOpen || tab !== "lyrics" || !currentTrack) return;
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
  }, [queueOpen, tab, currentTrack?.id]);

  const [lyricOffset, setLyricOffset] = useState<number>(() =>
    getLyricsOffset(currentTrack?.id)
  );
  const [lyricAlign, setLyricAlign] = useState<LyricsAlign>(() =>
    getLyricsAlign()
  );

  useEffect(() => {
    const onAlignChanged = (e: Event) => {
      const next = (e as CustomEvent<LyricsAlign>).detail;
      if (next === "center" || next === "left") {
        setLyricAlign(next);
      }
    };
    window.addEventListener(LYRICS_ALIGN_CHANGE_EVENT, onAlignChanged);
    return () =>
      window.removeEventListener(LYRICS_ALIGN_CHANGE_EVENT, onAlignChanged);
  }, []);

  useEffect(() => {
    setLyricOffset(getLyricsOffset(currentTrack?.id));
  }, [currentTrack?.id]);

  useEffect(() => {
    const onOffsetChanged = (e: Event) => {
      const detail = (
        e as CustomEvent<{ trackId: string; offsetSec: number }>
      ).detail;
      if (detail && detail.trackId === currentTrack?.id) {
        setLyricOffset(detail.offsetSec);
      }
    };
    window.addEventListener(LYRICS_OFFSET_CHANGE_EVENT, onOffsetChanged);
    return () =>
      window.removeEventListener(LYRICS_OFFSET_CHANGE_EVENT, onOffsetChanged);
  }, [currentTrack?.id]);

  const activeLyricIdx =
    lyrics && lyrics.synced.length > 0
      ? (() => {
          let idx = -1;
          for (let i = 0; i < lyrics.synced.length; i++) {
            if (lyrics.synced[i].timeSec <= playbackSec + lyricOffset + 0.2)
              idx = i;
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
  const ambientRgb = useDominantColor(queueOpen ? activeCover : null);

  useEffect(() => {
    if (!queueOpen || tab !== "now" || !currentTrack) {
      setFetchedReleaseDate(null);
      return;
    }
    if (currentTrack.releaseDate?.trim()) {
      setFetchedReleaseDate(currentTrack.releaseDate.trim());
      return;
    }
    const id = currentTrack.id;
    if (!id.startsWith("dz_")) {
      setFetchedReleaseDate(null);
      return;
    }
    if (trackReleaseDateCache.has(id)) {
      setFetchedReleaseDate(trackReleaseDateCache.get(id) ?? null);
      return;
    }
    let active = true;
    setFetchedReleaseDate(null);
    void invoke<string | null>("deezer_get_track_release_date", { trackId: id })
      .then((date) => {
        if (!active) return;
        const clean = date?.trim() || null;
        setTrackReleaseDateCache(id, clean);
        setFetchedReleaseDate(clean);
      })
      .catch(() => {
        if (!active) return;
        setTrackReleaseDateCache(id, null);
        setFetchedReleaseDate(null);
      });
    return () => {
      active = false;
    };
  }, [queueOpen, tab, currentTrack?.id, currentTrack?.releaseDate]);

  useEffect(() => {
    const onFollowChanged = () => {
      followedArtistIdsCache = null;
    };
    window.addEventListener("mazzi:artist-follow-changed", onFollowChanged);
    return () =>
      window.removeEventListener("mazzi:artist-follow-changed", onFollowChanged);
  }, []);

  useEffect(() => {
    if (!queueOpen || tab !== "now") return;
    if (!currentTrack) {
      setAboutArtist(null);
      setAboutArtistLoading(false);
      return;
    }
    const cacheKey = getArtistCacheKey(
      currentTrack.artistId,
      currentTrack.artist
    );
    const cached = cacheKey ? artistBannerCache.get(cacheKey) : undefined;
    let cancelled = false;

    const syncFollowStatus = (prof: ArtistProfile) => {
      if (!config.serverUrl?.trim()) {
        setAboutFollowing(false);
        return;
      }
      if (followedArtistIdsCache) {
        setAboutFollowing(followedArtistIdsCache.has(prof.id));
        return;
      }
      void invoke<{ artists: { artistId: string }[] }>(
        "server_list_followed_artists"
      )
        .then((res) => {
          const ids = new Set((res.artists || []).map((a) => a.artistId));
          followedArtistIdsCache = ids;
          if (!cancelled) {
            setAboutFollowing(ids.has(prof.id));
          }
        })
        .catch(() => {});
    };

    if (cached) {
      setAboutArtist(cached);
      setAboutArtistLoading(false);
      syncFollowStatus(cached);
      return () => {
        cancelled = true;
      };
    }

    setAboutArtist(null);
    setAboutArtistLoading(true);
    void invoke<ArtistProfile>("fetch_artist_profile", {
      artistId: currentTrack.artistId ?? null,
      artistName: currentTrack.artist,
    })
      .then((prof) => {
        if (cacheKey) setArtistBannerCache(cacheKey, prof);
        if (prof.id) setArtistBannerCache(prof.id.toLowerCase(), prof);
        if (cancelled) return;
        setAboutArtist(prof);
        setAboutArtistLoading(false);
        syncFollowStatus(prof);
      })
      .catch(() => {
        if (!cancelled) {
          setAboutArtist(null);
          setAboutArtistLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [queueOpen, tab, currentTrack?.id, currentTrack?.artistId, currentTrack?.artist, config.serverUrl]);

  useEffect(() => {
    const clampToWindow = () => {
      // Keep at least 380px for the main view alongside the ~260px sidebar,
      // and never let the right panel exceed 34% of narrow windows.
      const vw = window.innerWidth;
      const pctCap = vw < 1360 ? Math.floor(vw * 0.34) : Math.floor(vw * 0.45);
      const maxForViewport = Math.max(
        MIN_WIDTH,
        Math.min(MAX_WIDTH, pctCap, vw - 260 - 380 - 32)
      );
      const next = Math.min(preferredWidthRef.current, maxForViewport);
      if (panelWidthRef.current !== next) {
        panelWidthRef.current = next;
        setPanelWidth(next);
      }
    };
    clampToWindow();
    window.addEventListener("resize", clampToWindow);
    return () => window.removeEventListener("resize", clampToWindow);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => {
      const vw = window.innerWidth;
      const pctCap = vw < 1360 ? Math.floor(vw * 0.34) : Math.floor(vw * 0.45);
      const dynamicMax = Math.max(
        MIN_WIDTH,
        Math.min(MAX_WIDTH, pctCap, vw - 260 - 380 - 32)
      );
      const next = Math.min(
        dynamicMax,
        Math.max(MIN_WIDTH, vw - e.clientX - 8)
      );
      panelWidthRef.current = next;
      preferredWidthRef.current = next;
      setPanelWidth(next);
    };
    const onUp = () => {
      setIsResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        localStorage.setItem(WIDTH_STORAGE_KEY, String(panelWidthRef.current));
      } catch {
        // ignore
      }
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

  const currentIdx = currentTrack
    ? queue.findIndex((t) => t.id === currentTrack.id)
    : -1;
  const upNext =
    currentIdx >= 0
      ? queue.slice(currentIdx + 1)
      : queue.filter((t) => t.id !== currentTrack?.id);

  useLayoutEffect(() => {
    if (!queueOpen) return;
    const el = tabButtonRefs.current[tab];
    if (!el) return;
    setTabPill((prev) => ({
      left: el.offsetLeft,
      width: el.offsetWidth,
      ready: prev.width > 0 || prev.ready,
    }));
  }, [tab, upNext.length, queueOpen]);

  if (!queueOpen) return null;

  const isLiked = currentTrack
    ? library.savedTracks.some((t) => t.id === currentTrack.id)
    : false;
  const serverTrack = currentTrack ? serverTracks[currentTrack.id] : undefined;
  const isLocal = Boolean(currentTrack?.localAudioPath);
  const currentDl = currentTrack ? downloads[currentTrack.id] : undefined;
  const isCurrentDlBusy = Boolean(
    currentDl &&
      (currentDl.status === "searching" ||
        currentDl.status === "downloading" ||
        currentDl.status === "processing")
  );

  return (
    <aside
      className={`relative shrink-0 rounded-xl bg-panel ring-1 ring-white/[0.04] flex flex-col overflow-hidden ${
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
        onDoubleClick={() => {
          panelWidthRef.current = MIN_WIDTH;
          setPanelWidth(MIN_WIDTH);
          try {
            localStorage.setItem(WIDTH_STORAGE_KEY, String(MIN_WIDTH));
          } catch {
            // ignore
          }
        }}
        className={`absolute left-0 top-0 bottom-0 w-1.5 z-20 cursor-col-resize transition-colors ${
          isResizing
            ? "bg-accent/70"
            : "bg-transparent hover:bg-accent/45"
        }`}
      />
      {/* Header with Clean Segmented Tab Switcher */}
      <div className="h-14 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-white/[0.06]">
        <div
          role="tablist"
          aria-label="Now Playing panel tabs"
          className="relative inline-flex items-center p-0.5 rounded-lg bg-white/[0.06]"
        >
          {/* Sliding active tab pill */}
          {tabPill.width > 0 && (
            <span
              aria-hidden="true"
              style={{
                transform: `translateX(${tabPill.left}px)`,
                width: `${tabPill.width}px`,
              }}
              className={`pointer-events-none absolute left-0 top-0.5 bottom-0.5 rounded-md bg-white/15 shadow-sm ${
                tabPill.ready
                  ? "transition-[transform,width] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                  : ""
              }`}
            />
          )}
          <button
            ref={(node) => {
              tabButtonRefs.current.now = node;
            }}
            role="tab"
            aria-selected={tab === "now"}
            onClick={() => setTab("now")}
            className={`relative z-10 px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors duration-150 cursor-pointer ${
              tab === "now" ? "text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            Playing
          </button>
          <button
            ref={(node) => {
              tabButtonRefs.current.queue = node;
            }}
            role="tab"
            aria-selected={tab === "queue"}
            onClick={() => setTab("queue")}
            className={`relative z-10 px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors duration-150 cursor-pointer inline-flex items-center gap-1 ${
              tab === "queue" ? "text-white" : "text-zinc-400 hover:text-white"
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
            ref={(node) => {
              tabButtonRefs.current.lyrics = node;
            }}
            role="tab"
            aria-selected={tab === "lyrics"}
            onClick={() => setTab("lyrics")}
            className={`relative z-10 px-2.5 py-1 rounded-md text-xs font-semibold outline-none transition-colors duration-150 cursor-pointer ${
              tab === "lyrics" ? "text-white" : "text-zinc-400 hover:text-white"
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
              {/* Large Square Cover Art — Apple Music breathe on play/pause */}
              <div className="relative">
                <CoverImage
                  localPath={currentTrack.localCoverPath}
                  remoteUrl={currentTrack.coverUrl}
                  alt={currentTrack.title}
                  crossfade
                  className={`w-full aspect-square rounded-xl transition-[transform,opacity,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none motion-reduce:scale-100 ${
                    isPlaying
                      ? "scale-100 opacity-100 shadow-2xl shadow-black/60"
                      : "scale-[0.97] opacity-85 shadow-lg shadow-black/30"
                  }`}
                  iconSize={48}
                />
              </div>

              {/* Track Info + Actions */}
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="text-lg font-extrabold text-white truncate leading-tight">
                    {currentTrack.title}
                  </div>
                  <ArtistLinks
                    artist={currentTrack.artist}
                    artistId={currentTrack.artistId}
                    trackId={currentTrack.id}
                    enrich
                    onOpenArtist={openArtist}
                    className="block max-w-full text-left text-sm text-zinc-300/80 mt-1"
                  />
                  {(currentTrack.album || fetchedReleaseDate) && (
                    <div
                      className="text-xs text-zinc-500 truncate mt-0.5"
                      title={
                        fetchedReleaseDate
                          ? `Released ${fetchedReleaseDate}`
                          : undefined
                      }
                    >
                      {currentTrack.album}
                      {currentTrack.album && fetchedReleaseDate ? " · " : ""}
                      {fetchedReleaseDate
                        ? fetchedReleaseDate.slice(0, 4)
                        : ""}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {isLocal ? (
                    <span
                      title="Downloaded locally"
                      className="p-1.5 text-accent inline-flex items-center justify-center"
                    >
                      <CheckCircle2 size={17} />
                    </span>
                  ) : (
                    <button
                      disabled={isCurrentDlBusy}
                      onClick={() => void downloadTrack(currentTrack, true)}
                      title={
                        isCurrentDlBusy
                          ? currentDl?.status === "downloading"
                            ? `Downloading ${Math.round(currentDl.percent)}%`
                            : "Downloading..."
                          : "Download for offline playback"
                      }
                      className="p-1.5 text-zinc-400 hover:text-accent cursor-pointer transition-colors disabled:opacity-75"
                    >
                      {isCurrentDlBusy ? (
                        <Loader2 size={17} className="animate-spin text-accent" />
                      ) : (
                        <Download size={17} />
                      )}
                    </button>
                  )}
                  <AddToPlaylistMenu track={currentTrack} iconSize={17} />
                  <button
                    onClick={() => void toggleLikeTrack(currentTrack)}
                    title={isLiked ? "Unlike" : "Save to Liked Songs"}
                    className="p-1.5 text-zinc-400 hover:text-white cursor-pointer transition-colors"
                  >
                    <LikeHeart
                      liked={isLiked}
                      size={18}
                      className={isLiked ? "text-accent" : ""}
                    />
                  </button>
                </div>
              </div>

              {/* Source & Audio Quality Badges */}
              <div className="flex flex-wrap items-center gap-1.5">
                {isLocal ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-accent/15 text-accent">
                      <HardDrive size={10} /> Local Offline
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
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${q.className}`}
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
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400"
                    >
                      <Cloud size={10} /> Mazzi Server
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
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${q.className}`}
                        >
                          {q.label}
                        </span>
                      );
                    })()}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/[0.08] text-zinc-400">
                    Metadata only
                  </span>
                )}
              </div>

              {/* About the Artist Card (Spotify-style, cached & prefetched) */}
              {aboutArtistLoading && !aboutArtist ? (
                <div
                  aria-label="Loading artist info"
                  className="flex-1 flex flex-col min-h-[280px] rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06] overflow-hidden"
                >
                  <div className="w-full flex-1 min-h-[210px] mazzi-shimmer" />
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-28 rounded mazzi-shimmer" />
                      <div className="h-2.5 w-16 rounded mazzi-shimmer" />
                    </div>
                    <div className="h-7 w-16 rounded-full mazzi-shimmer shrink-0" />
                  </div>
                </div>
              ) : aboutArtist && (
                <div className="flex-1 flex flex-col min-h-[280px] rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06] overflow-hidden">
                  {aboutArtist.pictureUrl && (
                    <button
                      onClick={() =>
                        void openArtist({
                          id: aboutArtist.id,
                          name: aboutArtist.name,
                        })
                      }
                      className="relative w-full flex-1 min-h-[210px] block overflow-hidden cursor-pointer group"
                    >
                      <img
                        src={aboutArtist.pictureUrl}
                        alt={aboutArtist.name}
                        className="w-full h-full object-cover object-[center_35%] group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/65" />
                      <span className="absolute top-2.5 left-3 text-[11px] font-bold text-white drop-shadow">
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
                            ? "bg-accent/20 text-accent ring-1 ring-accent/40"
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
                    <Radio size={12} className="text-accent" />
                    <span>Friends Live</span>
                  </div>
                  <div className="space-y-1.5">
                    {liveFriends.slice(0, 3).map((f) => (
                      <button
                        key={f.id}
                        onClick={() => openUserProfile(f.id)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-full bg-accent/20 text-accent text-xs font-extrabold flex items-center justify-center shrink-0">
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
                      className="text-accent hover:underline capitalize font-semibold cursor-pointer"
                    >
                      Open queue
                    </button>
                  </div>
                  <div className="space-y-1">
                    {upNext.slice(0, 3).map((nextTrack, idx) => {
                      const nextIsLocal = Boolean(nextTrack.localAudioPath);
                      const nextOnVps =
                        !nextIsLocal && Boolean(serverTracks[nextTrack.id]);
                      const nextPreparing =
                        preparingStreamId === nextTrack.id;
                      return (
                        <button
                          key={`${nextTrack.id}-${idx}`}
                          onClick={() => playTrack(nextTrack, queue)}
                          className="w-full flex items-center gap-2.5 p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-left transition-colors cursor-pointer"
                        >
                          <CoverImage
                            localPath={nextTrack.localCoverPath}
                            remoteUrl={nextTrack.coverUrl}
                            alt={nextTrack.title}
                            className="w-9 h-9 rounded shrink-0"
                            iconSize={14}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-white truncate">
                              {nextTrack.title}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {nextTrack.artist}
                            </div>
                          </div>
                          {nextPreparing ? (
                            <span title="Preparing next track...">
                              <Loader2
                                size={12}
                                className="animate-spin text-accent shrink-0"
                              />
                            </span>
                          ) : nextIsLocal ? (
                            <span title="Ready offline">
                              <HardDrive
                                size={11}
                                className="text-accent shrink-0"
                              />
                            </span>
                          ) : nextOnVps ? (
                            <span title="Ready on Mazzi Server">
                              <Cloud
                                size={11}
                                className="text-sky-400 shrink-0"
                              />
                            </span>
                          ) : null}
                          {nextTrack.durationMs > 0 && (
                            <span className="text-[10px] text-zinc-500 tabular-nums shrink-0 pr-1">
                              {formatDurationMs(nextTrack.durationMs)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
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
        <div className="relative flex-1 min-h-0 flex flex-col">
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
              <Loader2 size={22} className="animate-spin text-accent" />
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
            <div
              className={`py-6 space-y-3.5 ${
                lyricAlign === "center" ? "px-1" : "pr-2"
              }`}
            >
              {lyrics.synced.map((line, i) => {
                const isActive = i === activeLyricIdx;
                const isPast = i < activeLyricIdx;
                const distance = activeLyricIdx >= 0 ? Math.abs(i - activeLyricIdx) : 0;
                return (
                  <button
                    key={`${line.timeSec}-${i}`}
                    ref={isActive ? activeLineRef : null}
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent("mazzi:seek-to", {
                          detail: Math.max(0, line.timeSec - lyricOffset),
                        })
                      )
                    }
                    dir="auto"
                    className={`block w-full leading-snug outline-none font-extrabold text-[16px] transform-gpu transition-[transform,color,opacity,filter] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:scale-100 motion-reduce:blur-0 cursor-pointer ${
                      lyricAlign === "center"
                        ? "text-center origin-center"
                        : "text-left origin-left"
                    } ${
                      isActive
                        ? "text-white scale-[1.03] opacity-100 blur-0 drop-shadow-[0_0_14px_rgba(255,255,255,0.24)]"
                        : isPast
                        ? `text-white scale-100 opacity-30 hover:opacity-80 hover:blur-0 ${
                            distance > 1 ? "blur-[0.6px]" : "blur-0"
                          }`
                        : `text-white scale-100 opacity-45 hover:opacity-90 hover:blur-0 ${
                            distance > 2 ? "blur-[0.6px]" : "blur-0"
                          }`
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : lyrics?.plain ? (
            <div
              dir="auto"
              className={`py-4 whitespace-pre-wrap leading-relaxed font-medium text-white/80 text-[14px] ${
                lyricAlign === "center" ? "text-center" : "text-left"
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
        {currentTrack &&
          lyrics &&
          (lyrics.synced.length > 0 || Boolean(lyrics.plain)) && (
            <div className="shrink-0 px-3 py-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] bg-black/20">
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setLyricAlign(
                      setLyricsAlign(
                        lyricAlign === "center" ? "left" : "center"
                      )
                    )
                  }
                  title={
                    lyricAlign === "center"
                      ? "Align lyrics left"
                      : "Center lyrics"
                  }
                  aria-label={
                    lyricAlign === "center"
                      ? "Align lyrics left"
                      : "Center lyrics"
                  }
                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer"
                >
                  {lyricAlign === "center" ? (
                    <AlignCenter size={13} />
                  ) : (
                    <AlignLeft size={13} />
                  )}
                </button>
                {lyrics.synced.length > 0 && (
                  <span className="text-zinc-400 font-medium">Lyrics Sync</span>
                )}
              </div>
              {lyrics.synced.length > 0 && (
                <div className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setLyricOffset(
                        setLyricsOffset(currentTrack.id, lyricOffset - 0.5)
                      )
                    }
                    title="Delay lyrics by 0.5s (use if video has an intro)"
                    aria-label="Delay lyrics by 0.5 seconds"
                    className="px-2 py-0.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer tabular-nums"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    disabled={lyricOffset === 0}
                    onClick={() =>
                      setLyricOffset(setLyricsOffset(currentTrack.id, 0))
                    }
                    title={
                      lyricOffset !== 0
                        ? "Reset sync offset to 0.0s"
                        : "In sync"
                    }
                    className={`px-2 py-0.5 rounded-full font-mono text-[10px] tabular-nums transition-colors ${
                      lyricOffset !== 0
                        ? "bg-accent/20 text-accent hover:bg-accent/30 cursor-pointer"
                        : "text-zinc-400 cursor-default"
                    }`}
                  >
                    {formatLyricsOffset(lyricOffset)}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLyricOffset(
                        setLyricsOffset(currentTrack.id, lyricOffset + 0.5)
                      )
                    }
                    title="Advance lyrics by 0.5s"
                    aria-label="Advance lyrics by 0.5 seconds"
                    className="px-2 py-0.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer tabular-nums"
                  >
                    +0.5s
                  </button>
                </div>
              )}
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
                  <div className="text-xs font-bold text-accent truncate">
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
              <span>Next Up ({upNext.length})</span>
              {upNext.length > 0 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="text-[10px] font-semibold normal-case tracking-normal text-zinc-400 hover:text-white cursor-pointer transition-colors"
                >
                  Clear
                </button>
              )}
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
                        e.dataTransfer.effectAllowed = "copyMove";
                        setTrackDragData(e, track);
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
                      } ${isDropBefore ? "border-t-2 border-accent" : ""} ${
                        isDropAfter ? "border-b-2 border-accent" : ""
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
                                className="text-accent shrink-0"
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
