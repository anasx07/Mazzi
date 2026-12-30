import {
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  Heart,
  Infinity as InfinityIcon,
  ListMusic,
  Loader2,
  Maximize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useMazziStore } from "../store/useMazziStore";
import {
  formatDurationSecs,
  formatQualityBadge,
  resolveAudioSrc,
  resolveImageSrc,
} from "../utils/format";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ArtistLinks } from "./ArtistLinks";
import { CoverImage } from "./CoverImage";
import {
  getTrackPrepMeta,
  TrackProgressBar,
  TrackProgressRing,
} from "./TrackProgress";
import { useShallow } from "zustand/react/shallow";

let cachedDeviceId: string | null = null;
let cachedDeviceIdPromise: Promise<string> | null = null;
function getDeviceId(): Promise<string> {
  if (!cachedDeviceIdPromise) {
    cachedDeviceIdPromise = invoke<string>("get_device_id")
      .catch(() => "")
      .then((id) => {
        cachedDeviceId = id || "";
        return cachedDeviceId;
      });
  }
  return cachedDeviceIdPromise;
}
// Eagerly resolve deviceId on module load so it is ready before playback starts.
void getDeviceId();

function buildStreamUrl(
  baseUrl: string,
  streamPath: string,
  token: string | undefined,
  deviceId: string
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const params = new URLSearchParams();
  if (token?.trim()) params.set("token", token.trim());
  if (deviceId) params.set("did", deviceId);
  const qs = params.toString();
  return `${cleanBase}${streamPath}${qs ? `?${qs}` : ""}`;
}

interface StreamTicketResponse {
  ticket: string;
  expiresAt: number;
  streamUrl: string;
}

const STREAM_TICKET_MIN_TTL_MS = 60_000;
const streamTicketCache = new Map<string, { url: string; expiresAt: number }>();

async function resolveVpsStreamUrl(
  baseUrl: string,
  trackId: string,
  streamPath: string,
  legacyApiKey: string | undefined,
  deviceId: string
): Promise<string> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cacheKey = `${cleanBase}::${trackId}`;
  const cached = streamTicketCache.get(cacheKey);
  if (cached && cached.expiresAt - STREAM_TICKET_MIN_TTL_MS > Date.now()) {
    return cached.url;
  }

  try {
    const res = await invoke<StreamTicketResponse | null>(
      "server_create_stream_ticket",
      { trackId }
    );
    if (res && res.streamUrl) {
      const fullUrl = `${cleanBase}${res.streamUrl}`;
      streamTicketCache.set(cacheKey, {
        url: fullUrl,
        expiresAt: res.expiresAt,
      });
      if (streamTicketCache.size > 120) {
        const oldest = streamTicketCache.keys().next().value;
        if (oldest) streamTicketCache.delete(oldest);
      }
      return fullUrl;
    }
  } catch {
    // Fall through to legacy query token only if ticket minting fails on an older server.
  }

  return buildStreamUrl(cleanBase, streamPath, legacyApiKey, deviceId);
}

export function PlayerBar() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadRef = useRef<HTMLAudioElement | null>(null);
  const prefetchedForRef = useRef<Set<string>>(new Set());
  const {
    currentTrack,
    queue,
    queueOpen,
    toggleQueue,
    isPlaying,
    shuffle,
    repeat,
    prefetchCount,
    autoplayEnabled,
    volume,
    library,
    togglePlayPause,
    toggleShuffle,
    cycleRepeat,
    toggleAutoplay,
    recordTasteEvent,
    setVolume,
    playNext,
    playPrevious,
    setIsPlaying,
    toggleLikeTrack,
    openArtist,
    openTrackContextMenu,
    downloads,
    downloadTrack,
    config,
    serverTracks,
    tempLocalAudio,
    preparingStreamId,
    prepareTrackForVpsStream,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      queue: s.queue,
      queueOpen: s.queueOpen,
      toggleQueue: s.toggleQueue,
      isPlaying: s.isPlaying,
      shuffle: s.shuffle,
      repeat: s.repeat,
      prefetchCount: s.prefetchCount,
      autoplayEnabled: s.autoplayEnabled,
      volume: s.volume,
      library: s.library,
      togglePlayPause: s.togglePlayPause,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      toggleAutoplay: s.toggleAutoplay,
      recordTasteEvent: s.recordTasteEvent,
      setVolume: s.setVolume,
      playNext: s.playNext,
      playPrevious: s.playPrevious,
      setIsPlaying: s.setIsPlaying,
      toggleLikeTrack: s.toggleLikeTrack,
      openArtist: s.openArtist,
      openTrackContextMenu: s.openTrackContextMenu,
      downloads: s.downloads,
      downloadTrack: s.downloadTrack,
      config: s.config,
      serverTracks: s.serverTracks,
      tempLocalAudio: s.tempLocalAudio,
      preparingStreamId: s.preparingStreamId,
      prepareTrackForVpsStream: s.prepareTrackForVpsStream,
      showToast: s.showToast,
    }))
  );

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [forceVpsFallback, setForceVpsFallback] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const extrasRef = useRef<HTMLDivElement | null>(null);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);
  const [activeSleepMins, setActiveSleepMins] = useState<number | null>(null);
  const [sleepRemainSec, setSleepRemainSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    if (!extrasOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (extrasRef.current && !extrasRef.current.contains(e.target as Node)) {
        setExtrasOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExtrasOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [extrasOpen]);

  useEffect(() => {
    if (!sleepEndAt) {
      setSleepRemainSec(0);
      return;
    }
    const tick = () => {
      const remain = Math.max(0, Math.ceil((sleepEndAt - Date.now()) / 1000));
      setSleepRemainSec(remain);
      if (remain <= 0) {
        setSleepEndAt(null);
        setActiveSleepMins(null);
        setIsPlaying(false);
        showToast("Sleep timer ended — playback paused");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sleepEndAt, setIsPlaying, showToast]);
  const [deviceId, setDeviceId] = useState<string>(cachedDeviceId ?? "");
  const [deviceIdReady, setDeviceIdReady] = useState<boolean>(
    cachedDeviceId !== null
  );

  useEffect(() => {
    if (deviceIdReady) return;
    let active = true;
    void getDeviceId().then((id) => {
      if (!active) return;
      setDeviceId(id);
      setDeviceIdReady(true);
    });
    return () => {
      active = false;
    };
  }, [deviceIdReady]);

  const serverTrack = currentTrack ? serverTracks[currentTrack.id] : undefined;
  const [vpsStreamUrl, setVpsStreamUrl] = useState<string | null>(null);
  const localAudioSrc = resolveAudioSrc(
    currentTrack?.localAudioPath ??
      (currentTrack ? tempLocalAudio[currentTrack.id] : null)
  );

  useEffect(() => {
    const baseUrl = config.serverUrl?.trim();
    if (!deviceIdReady || !currentTrack || !serverTrack || !baseUrl) {
      setVpsStreamUrl(null);
      return;
    }
    if (!forceVpsFallback && localAudioSrc) {
      setVpsStreamUrl(null);
      return;
    }
    let cancelled = false;
    setVpsStreamUrl(null);
    void resolveVpsStreamUrl(
      baseUrl,
      currentTrack.id,
      serverTrack.streamUrl,
      config.serverApiKey,
      deviceId
    ).then((url) => {
      if (!cancelled) setVpsStreamUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [
    deviceIdReady,
    currentTrack?.id,
    serverTrack?.streamUrl,
    config.serverUrl,
    config.serverApiKey,
    deviceId,
    forceVpsFallback,
    localAudioSrc,
  ]);
  const audioSrc =
    !forceVpsFallback && localAudioSrc ? localAudioSrc : vpsStreamUrl;
  const usingLocalAudio = Boolean(!forceVpsFallback && localAudioSrc);
  const isPreparingStream = Boolean(
    currentTrack && preparingStreamId === currentTrack.id
  );
  const activePrep = currentTrack
    ? getTrackPrepMeta(downloads[currentTrack.id], isPreparingStream)
    : getTrackPrepMeta(null, false);
  const isLiked = currentTrack
    ? library.savedTracks.some((t) => t.id === currentTrack.id)
    : false;

  useEffect(() => {
    const onToggleMute = () => setMuted((m) => !m);
    const onRestartTrack = () => {
      const el = audioRef.current;
      if (!el) return;
      el.currentTime = 0;
      setCurrentTime(0);
      if (el.getAttribute("src")) {
        el.play().catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setIsPlaying(false);
        });
      }
    };
    const onSeekTo = (e: Event) => {
      const el = audioRef.current;
      const sec = (e as CustomEvent<number>).detail;
      if (!el || typeof sec !== "number" || !Number.isFinite(sec)) return;
      if (el.getAttribute("src")) {
        el.currentTime = Math.max(0, sec);
        setCurrentTime(Math.max(0, sec));
        el.play().catch(() => {});
        setIsPlaying(true);
      }
    };
    const onSeekDelta = (e: Event) => {
      const el = audioRef.current;
      const delta = (e as CustomEvent<number>).detail;
      if (!el || typeof delta !== "number" || !Number.isFinite(delta)) return;
      if (el.getAttribute("src")) {
        const next = Math.max(
          0,
          Math.min(el.duration || Infinity, el.currentTime + delta)
        );
        el.currentTime = next;
        setCurrentTime(next);
      }
    };
    window.addEventListener("mazzi:toggle-mute", onToggleMute);
    window.addEventListener("mazzi:restart-track", onRestartTrack);
    window.addEventListener("mazzi:seek-to", onSeekTo);
    window.addEventListener("mazzi:seek-delta", onSeekDelta);
    return () => {
      window.removeEventListener("mazzi:toggle-mute", onToggleMute);
      window.removeEventListener("mazzi:restart-track", onRestartTrack);
      window.removeEventListener("mazzi:seek-to", onSeekTo);
      window.removeEventListener("mazzi:seek-delta", onSeekDelta);
    };
  }, [setIsPlaying]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const playbackRateRef = useRef<number>(playbackRate);
  playbackRateRef.current = playbackRate;
  const audioSrcRef = useRef<string | null>(audioSrc);
  audioSrcRef.current = audioSrc;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.playbackRate = playbackRate;
  }, [playbackRate, audioSrc]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    let cancelled = false;
    if (!audioSrc) {
      el.pause();
      if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        el.load();
      }
      setCurrentTime(0);
      setDuration(0);
      return;
    }
    if (el.getAttribute("src") !== audioSrc) {
      el.setAttribute("src", audioSrc);
      el.load();
      el.playbackRate = playbackRateRef.current;
    }
    if (isPlaying) {
      el.play().catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setIsPlaying(false);
      });
    } else {
      el.pause();
    }
    return () => {
      cancelled = true;
    };
  }, [audioSrc, isPlaying, setIsPlaying]);

  useEffect(() => {
    prefetchedForRef.current.clear();
    setForceVpsFallback(false);
  }, [currentTrack?.id]);

  // Windows Media Keys, Bluetooth headset controls & system overlay (MediaSession API)
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;

    if (!currentTrack) {
      ms.metadata = null;
      ms.playbackState = "none";
      return;
    }

    const coverSrc =
      resolveImageSrc(currentTrack.localCoverPath, currentTrack.coverUrl) ??
      currentTrack.coverUrl ??
      null;

    ms.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || "Mazzi",
      artwork: coverSrc ? [{ src: coverSrc, sizes: "512x512" }] : [],
    });
  }, [
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.album,
    currentTrack?.coverUrl,
    currentTrack?.localCoverPath,
  ]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = currentTrack
      ? isPlaying
        ? "playing"
        : "paused"
      : "none";
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;

    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this WebView version
      }
    };

    safeSet("play", () => {
      if (audioSrc) {
        setIsPlaying(true);
      } else {
        togglePlayPause();
      }
    });
    safeSet("pause", () => setIsPlaying(false));
    safeSet("nexttrack", () => playNext());
    safeSet("previoustrack", () => {
      const el = audioRef.current;
      if (el && audioSrc && el.currentTime > 3) {
        el.currentTime = 0;
        setCurrentTime(0);
        if (!isPlaying) setIsPlaying(true);
        return;
      }
      playPrevious();
    });
    safeSet("seekto", (details) => {
      const el = audioRef.current;
      if (!el || !audioSrc || typeof details.seekTime !== "number") return;
      el.currentTime = details.seekTime;
      setCurrentTime(details.seekTime);
    });
    safeSet("seekbackward", (details) => {
      const el = audioRef.current;
      if (!el || !audioSrc) return;
      const offset = details.seekOffset ?? 10;
      const next = Math.max(0, el.currentTime - offset);
      el.currentTime = next;
      setCurrentTime(next);
    });
    safeSet("seekforward", (details) => {
      const el = audioRef.current;
      if (!el || !audioSrc) return;
      const offset = details.seekOffset ?? 10;
      const next = Math.min(el.duration || Infinity, el.currentTime + offset);
      el.currentTime = next;
      setCurrentTime(next);
    });

    return () => {
      safeSet("play", null);
      safeSet("pause", null);
      safeSet("nexttrack", null);
      safeSet("previoustrack", null);
      safeSet("seekto", null);
      safeSet("seekbackward", null);
      safeSet("seekforward", null);
    };
  }, [audioSrc, isPlaying, playNext, playPrevious, setIsPlaying, togglePlayPause]);

  // Windows Taskbar thumbnail preview toolbar (Prev / Play-Pause / Next)
  useEffect(() => {
    void invoke("update_taskbar_controls", {
      isPlaying,
      hasTrack: Boolean(currentTrack),
    }).catch(() => {
      // No-op on non-Windows platforms
    });
  }, [isPlaying, currentTrack?.id]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void listen<string>("mazzi:taskbar-action", (event) => {
      const st = useMazziStore.getState();
      if (event.payload === "play-pause") {
        st.togglePlayPause();
      } else if (event.payload === "next") {
        st.playNext();
      } else if (event.payload === "prev") {
        const el = audioRef.current;
        if (el && audioSrcRef.current && el.currentTime > 3) {
          el.currentTime = 0;
          setCurrentTime(0);
          if (!isPlayingRef.current) st.setIsPlaying(true);
          return;
        }
        st.playPrevious();
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== "function") return;
    const total = duration || (currentTrack ? currentTrack.durationMs / 1000 : 0);
    if (!total || !Number.isFinite(total)) return;
    try {
      ms.setPositionState({
        duration: total,
        playbackRate,
        position: Math.max(0, Math.min(currentTime, total)),
      });
    } catch {
      // Ignore transient invalid position states during track switch
    }
  }, [currentTrack, duration, currentTime, playbackRate]);

  const passedPrefetchDelay = currentTime >= 5;

  // Dual-<audio> preload for next track + sequential background pre-warming (respects Shuffle & prefetchCount)
  useEffect(() => {
    if (
      !currentTrack ||
      !isPlaying ||
      !passedPrefetchDelay ||
      repeat === "one" ||
      prefetchCount <= 0
    ) {
      return;
    }

    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (idx === -1 || queue.length <= 1) return;

    // Collect up to `prefetchCount` unique upcoming tracks (wrapping if repeat === "all")
    const upcoming: typeof queue = [];
    const seen = new Set<string>([currentTrack.id]);
    for (let offset = 1; offset <= prefetchCount; offset++) {
      const targetIdx = idx + offset;
      const candidate =
        targetIdx < queue.length
          ? queue[targetIdx]
          : repeat === "all"
            ? queue[targetIdx % queue.length]
            : undefined;
      if (candidate && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        upcoming.push(candidate);
      }
    }
    if (upcoming.length === 0) return;

    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "");

    // 1. Preload the immediate next track into the hidden <audio> element for 0ms gapless transition
    const nextTrack = upcoming[0];
    const nextLocalSrc = resolveAudioSrc(
      nextTrack.localAudioPath ?? tempLocalAudio[nextTrack.id]
    );
    const nextOnVps = serverTracks[nextTrack.id];
    let preloadCancelled = false;

    if (nextLocalSrc && preloadRef.current) {
      if (preloadRef.current.getAttribute("src") !== nextLocalSrc) {
        preloadRef.current.setAttribute("src", nextLocalSrc);
        preloadRef.current.load();
      }
    } else if (deviceIdReady && nextOnVps && baseUrl && preloadRef.current) {
      void resolveVpsStreamUrl(
        baseUrl,
        nextTrack.id,
        nextOnVps.streamUrl,
        config.serverApiKey,
        deviceId
      ).then((nextVpsUrl) => {
        if (preloadCancelled || !preloadRef.current) return;
        if (preloadRef.current.getAttribute("src") !== nextVpsUrl) {
          preloadRef.current.setAttribute("src", nextVpsUrl);
          preloadRef.current.load();
        }
      });
    }

    // 2. Sequentially pre-warm the first uncached, unattempted track inside the `prefetchCount` window
    if (!baseUrl || preparingStreamId) return;
    const firstUncached = upcoming.find(
      (t) =>
        !t.localAudioPath &&
        !tempLocalAudio[t.id] &&
        !serverTracks[t.id] &&
        !prefetchedForRef.current.has(t.id)
    );
    if (!firstUncached) return;

    prefetchedForRef.current.add(firstUncached.id);
    void prepareTrackForVpsStream(firstUncached, { silent: true });
    return () => {
      preloadCancelled = true;
    };
  }, [
    currentTrack,
    passedPrefetchDelay,
    isPlaying,
    repeat,
    prefetchCount,
    queue,
    serverTracks,
    tempLocalAudio,
    config.serverUrl,
    config.serverApiKey,
    deviceId,
    deviceIdReady,
    preparingStreamId,
    prepareTrackForVpsStream,
  ]);

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el || !audioSrc) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const maxSec = duration || (currentTrack ? currentTrack.durationMs / 1000 : 1);
  const seekPercent = maxSec > 0 ? Math.min(100, (currentTime / maxSec) * 100) : 0;
  const volPercent = muted ? 0 : Math.round(volume * 100);

  return (
    <footer className="h-[84px] shrink-0 bg-canvas px-4 flex items-center justify-between gap-4">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          window.dispatchEvent(new CustomEvent("mazzi:time-update", { detail: t }));
        }}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = playbackRateRef.current;
          const d = e.currentTarget.duration || 0;
          setDuration(d);
          window.dispatchEvent(new CustomEvent("mazzi:duration-update", { detail: d }));
        }}
        onEnded={() => {
          if (currentTrack) {
            recordTasteEvent(currentTrack, "complete");
          }
          if (sleepEndOfTrack) {
            setSleepEndOfTrack(false);
            setIsPlaying(false);
            showToast("Sleep timer ended — playback paused");
            return;
          }
          if (repeat === "one") {
            const el = audioRef.current;
            if (el && audioSrc) {
              el.currentTime = 0;
              setCurrentTime(0);
              el.play().catch(() => setIsPlaying(false));
            }
            return;
          }
          playNext();
        }}
        onError={() => {
          if (!currentTrack || !audioSrc) return;
          if (usingLocalAudio && vpsStreamUrl) {
            setForceVpsFallback(true);
            showToast("Local audio unavailable — falling back to VPS stream");
            return;
          }
          setIsPlaying(false);
          showToast(
            usingLocalAudio
              ? `Could not play "${currentTrack.title}" (local file missing or unreadable)`
              : `Stream error for "${currentTrack.title}" — check VPS connection`
          );
        }}
      />

      <audio
        ref={preloadRef}
        preload="auto"
        muted
        aria-hidden="true"
        className="hidden"
      />
      {/* Left: Current Track */}
      <div
        onContextMenu={(e) => {
          if (currentTrack) {
            openTrackContextMenu(e, currentTrack, { queue });
          }
        }}
        className="flex items-center gap-3.5 w-[30%] min-w-[210px]"
      >
        {currentTrack ? (
          <>
            <CoverImage
              localPath={currentTrack.localCoverPath}
              remoteUrl={currentTrack.coverUrl}
              alt={currentTrack.title}
              className="w-14 h-14 rounded-md shadow-lg"
              iconSize={22}
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-white truncate">
                {currentTrack.title}
              </div>
              <ArtistLinks
                artist={currentTrack.artist}
                artistId={currentTrack.artistId}
                trackId={currentTrack.id}
                enrich
                onOpenArtist={openArtist}
                className="block max-w-full text-left text-xs text-zinc-400 mt-0.5"
              />
              <div className="mt-1 flex items-center gap-1.5">
                {currentTrack.localAudioPath ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                      <HardDrive size={10} /> Local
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
                          className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded ${q.className}`}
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
                      className="inline-flex items-center justify-center p-1 rounded bg-sky-500/15 text-sky-400"
                    >
                      <Cloud size={11} />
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
                          className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded ${q.className}`}
                        >
                          {q.label}
                        </span>
                      );
                    })()}
                  </>
                ) : activePrep.active ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-accent/15 text-accent tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                    {activePrep.stageLabel}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {currentTrack.localAudioPath ? (
                <span
                  title="Downloaded locally"
                  className="p-1.5 text-accent inline-flex items-center justify-center"
                >
                  <CheckCircle2 size={17} />
                </span>
              ) : (
                (() => {
                  const dl = downloads[currentTrack.id];
                  const busy =
                    dl &&
                    (dl.status === "searching" ||
                      dl.status === "downloading" ||
                      dl.status === "processing");
                  return (
                    <button
                      disabled={Boolean(busy)}
                      onClick={() => void downloadTrack(currentTrack, true)}
                      title={
                        busy
                          ? dl.status === "downloading"
                            ? `Downloading ${Math.round(dl.percent)}%`
                            : "Downloading..."
                          : "Download for offline playback"
                      }
                      className="p-1.5 text-zinc-400 hover:text-accent cursor-pointer transition-colors disabled:opacity-75"
                    >
                      {busy ? (
                        <Loader2 size={17} className="animate-spin text-accent" />
                      ) : (
                        <Download size={17} />
                      )}
                    </button>
                  );
                })()
              )}
              <AddToPlaylistMenu track={currentTrack} iconSize={17} />
              <button
                onClick={() => void toggleLikeTrack(currentTrack)}
                title={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
                className="p-1.5 text-zinc-400 hover:text-white cursor-pointer transition-colors"
              >
                <Heart
                  size={17}
                  className={isLiked ? "fill-accent text-accent" : ""}
                />
              </button>
            </div>
          </>
        ) : (
          <div className="text-xs text-zinc-500">Nothing playing</div>
        )}
      </div>

      {/* Center: Transport Controls + Filled Seek Bar */}
      <div className="flex flex-col items-center gap-1.5 w-[40%] max-w-[560px]">
        <div className="flex items-center gap-5">
          <button
            onClick={toggleShuffle}
            title="Shuffle"
            aria-label="Shuffle"
            aria-pressed={shuffle}
            className={`relative cursor-pointer transition-colors ${
              shuffle ? "text-accent" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Shuffle size={15} />
            {shuffle && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
            )}
          </button>
          <button
            onClick={() => {
              const el = audioRef.current;
              if (el && audioSrc && el.currentTime > 3) {
                el.currentTime = 0;
                setCurrentTime(0);
                if (!isPlaying) setIsPlaying(true);
                return;
              }
              playPrevious();
            }}
            title="Previous"
            aria-label="Previous track"
            className="text-zinc-300 hover:text-white cursor-pointer transition-colors"
          >
            <SkipBack size={18} className="fill-current" />
          </button>
          <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
            {activePrep.active && (
              <TrackProgressRing
                size={42}
                strokeWidth={2.5}
                percent={activePrep.percent}
                indeterminate={activePrep.indeterminate}
                className="absolute -inset-[1px]"
              />
            )}
            <button
              onClick={togglePlayPause}
              title={activePrep.active ? activePrep.stageLabel : "Play / Pause (Space)"}
              aria-label={
                activePrep.active
                  ? activePrep.stageLabel
                  : isPlaying
                  ? "Pause"
                  : "Play"
              }
              className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shadow-md"
            >
              {activePrep.active ? (
                <span className="text-[9px] font-extrabold tabular-nums">
                  {activePrep.indeterminate ? "…" : `${activePrep.percent}%`}
                </span>
              ) : isPlaying ? (
                <Pause size={17} className="fill-black" />
              ) : (
                <Play size={17} className="fill-black ml-0.5" />
              )}
            </button>
          </div>
          <button
            onClick={() => {
              if (currentTrack && currentTime > 0 && currentTime < 15) {
                recordTasteEvent(currentTrack, "skip");
              }
              playNext();
            }}
            title="Next"
            aria-label="Next track"
            className="text-zinc-300 hover:text-white cursor-pointer transition-colors"
          >
            <SkipForward size={18} className="fill-current" />
          </button>
          <button
            onClick={cycleRepeat}
            title={`Repeat: ${repeat}`}
            aria-label={`Repeat: ${repeat}`}
            aria-pressed={repeat !== "off"}
            className={`relative cursor-pointer transition-colors ${
              repeat !== "off"
                ? "text-accent"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
            {repeat !== "off" && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
            )}
          </button>
          <button
            onClick={toggleAutoplay}
            title={`Radio Autoplay: ${autoplayEnabled ? "ON" : "OFF"}`}
            aria-label="Radio Autoplay"
            aria-pressed={autoplayEnabled}
            className={`relative cursor-pointer transition-colors ${
              autoplayEnabled
                ? "text-accent"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <InfinityIcon size={15} />
            {autoplayEnabled && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
            )}
          </button>
        </div>

        <div className="group/slider w-full flex items-center gap-2.5 text-[11px] text-zinc-400 tabular-nums">
          <span className="w-9 text-right">
            {formatDurationSecs(currentTime)}
          </span>
          {activePrep.active ? (
            <div className="flex-1 flex items-center h-3" title={activePrep.stageLabel}>
              <TrackProgressBar
                percent={activePrep.percent}
                indeterminate={activePrep.indeterminate}
                className="h-1"
              />
            </div>
          ) : (
            <input
              type="range"
              aria-label="Seek position"
              title="Seek position"
              min={0}
              max={maxSec}
              step={0.5}
              value={currentTime}
              disabled={!audioSrc}
              style={{ "--progress": `${seekPercent}%` } as React.CSSProperties}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="mazzi-slider flex-1"
            />
          )}
          <span className="w-9">
            {formatDurationSecs(
              duration || (currentTrack ? currentTrack.durationMs / 1000 : 0)
            )}
          </span>
        </div>
      </div>

      {/* Right: Extras + Queue + Volume */}
      <div className="group/slider flex items-center justify-end gap-2.5 w-[30%] min-w-[180px]">
        <div ref={extrasRef} className="relative">
          <button
            type="button"
            onClick={() => setExtrasOpen((v) => !v)}
            title="Sleep Timer & Playback Speed"
            aria-label="Sleep Timer and Playback Speed"
            aria-expanded={extrasOpen}
            className={`relative p-1.5 cursor-pointer transition-colors ${
              sleepEndAt || sleepEndOfTrack || playbackRate !== 1 || extrasOpen
                ? "text-accent"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Moon size={16} />
            {(sleepEndAt || sleepEndOfTrack || playbackRate !== 1) && (
              <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
            )}
          </button>

          {extrasOpen && (
            <div className="absolute bottom-11 right-0 z-50 w-64 rounded-2xl bg-card ring-1 ring-white/10 shadow-2xl p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Sleep Timer
                  </span>
                  {sleepEndAt && sleepRemainSec > 0 ? (
                    <span className="text-[11px] font-mono text-accent tabular-nums">
                      {Math.floor(sleepRemainSec / 60)}:
                      {String(sleepRemainSec % 60).padStart(2, "0")}
                    </span>
                  ) : sleepEndOfTrack ? (
                    <span className="text-[11px] font-semibold text-accent">
                      End of track
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { label: "Off", mins: 0 },
                      { label: "15m", mins: 15 },
                      { label: "30m", mins: 30 },
                      { label: "45m", mins: 45 },
                      { label: "1h", mins: 60 },
                    ] as const
                  ).map((opt) => {
                    const isActive =
                      opt.mins === 0
                        ? !sleepEndAt && !sleepEndOfTrack
                        : sleepEndAt !== null && activeSleepMins === opt.mins;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setSleepEndOfTrack(false);
                          setActiveSleepMins(opt.mins > 0 ? opt.mins : null);
                          setSleepEndAt(
                            opt.mins > 0 ? Date.now() + opt.mins * 60_000 : null
                          );
                          showToast(
                            opt.mins > 0
                              ? `Sleep timer set for ${opt.label}`
                              : "Sleep timer off"
                          );
                        }}
                        className={`px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          isActive
                            ? "bg-accent text-black"
                            : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setSleepEndAt(null);
                      setActiveSleepMins(null);
                      setSleepEndOfTrack(true);
                      showToast("Will pause at end of track");
                    }}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      sleepEndOfTrack
                        ? "bg-accent text-black"
                        : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                    }`}
                  >
                    Track end
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Playback Speed
                  </span>
                  <span className="text-[11px] font-mono text-accent tabular-nums">
                    {playbackRate}×
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        playbackRate === rate
                          ? "bg-accent text-black"
                          : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                      }`}
                    >
                      {rate}×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={toggleQueue}
          title="Up Next Queue"
          aria-label="Toggle queue"
          className={`relative p-1.5 cursor-pointer transition-colors ${
            queueOpen ? "text-accent" : "text-zinc-400 hover:text-white"
          }`}
        >
          <ListMusic size={17} />
          {queueOpen && (
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
          )}
        </button>
        <button
          onClick={() => setMuted((m) => !m)}
          title="Mute / Unmute (M)"
          aria-label={muted || volume === 0 ? "Unmute" : "Mute"}
          aria-pressed={muted || volume === 0}
          className="text-zinc-400 hover:text-white cursor-pointer transition-colors"
        >
          {muted || volume === 0 ? (
            <VolumeX size={18} />
          ) : (
            <Volume2 size={18} />
          )}
        </button>
        <input
          type="range"
          aria-label="Volume"
          title="Volume"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          style={{ "--progress": `${volPercent}%` } as React.CSSProperties}
          onChange={(e) => {
            setMuted(false);
            setVolume(Number(e.target.value));
          }}
          className="mazzi-slider w-24"
        />
        <button
          onClick={() =>
            window.dispatchEvent(new Event("mazzi:toggle-fullscreen"))
          }
          disabled={!currentTrack}
          title="Full Screen Lyrics"
          aria-label="Full Screen Lyrics"
          className="p-1.5 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer transition-colors"
        >
          <Maximize2 size={16} />
        </button>
      </div>
    </footer>
  );
}
