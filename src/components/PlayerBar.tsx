import {
  Cloud,
  Download,
  HardDrive,
  Heart,
  Infinity as InfinityIcon,
  Link2,
  ListMusic,
  Loader2,
  Maximize2,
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
import { useMazziStore } from "../store/useMazziStore";
import {
  formatDurationSecs,
  formatQualityBadge,
  resolveAudioSrc,
  resolveImageSrc,
} from "../utils/format";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { CoverImage } from "./CoverImage";

let cachedDeviceIdPromise: Promise<string> | null = null;
function getDeviceId(): Promise<string> {
  if (!cachedDeviceIdPromise) {
    cachedDeviceIdPromise = invoke<string>("get_device_id").catch(() => "");
  }
  return cachedDeviceIdPromise;
}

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

export function PlayerBar() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadRef = useRef<HTMLAudioElement | null>(null);
  const prefetchedForRef = useRef<string | null>(null);
  const {
    currentTrack,
    queue,
    queueOpen,
    toggleQueue,
    isPlaying,
    shuffle,
    repeat,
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
    linkLocalAudioForTrack,
    downloads,
    downloadTrack,
    config,
    serverTracks,
    tempLocalAudio,
    preparingStreamId,
    prepareTrackForVpsStream,
    showToast,
  } = useMazziStore();

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [forceVpsFallback, setForceVpsFallback] = useState(false);
  const [deviceId, setDeviceId] = useState("");

  useEffect(() => {
    void getDeviceId().then((id) => {
      if (id) setDeviceId(id);
    });
  }, []);

  const serverTrack = currentTrack ? serverTracks[currentTrack.id] : undefined;
  const vpsStreamUrl =
    serverTrack && config.serverUrl?.trim()
      ? buildStreamUrl(
          config.serverUrl,
          serverTrack.streamUrl,
          config.serverApiKey,
          deviceId
        )
      : null;
  const localAudioSrc = resolveAudioSrc(
    currentTrack?.localAudioPath ??
      (currentTrack ? tempLocalAudio[currentTrack.id] : null)
  );
  const audioSrc =
    !forceVpsFallback && localAudioSrc ? localAudioSrc : vpsStreamUrl;
  const usingLocalAudio = Boolean(!forceVpsFallback && localAudioSrc);
  const isPreparingStream = Boolean(
    currentTrack && preparingStreamId === currentTrack.id
  );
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
        el.play().catch(() => setIsPlaying(false));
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

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (!audioSrc) {
      el.pause();
      setCurrentTime(0);
      setDuration(0);
      return;
    }
    if (el.getAttribute("src") !== audioSrc) {
      el.setAttribute("src", audioSrc);
      el.load();
    }
    if (isPlaying) {
      el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [audioSrc, isPlaying, setIsPlaying]);

  useEffect(() => {
    prefetchedForRef.current = null;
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

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== "function") return;
    const total = duration || (currentTrack ? currentTrack.durationMs / 1000 : 0);
    if (!total || !Number.isFinite(total)) return;
    try {
      ms.setPositionState({
        duration: total,
        playbackRate: 1,
        position: Math.max(0, Math.min(currentTime, total)),
      });
    } catch {
      // Ignore transient invalid position states during track switch
    }
  }, [currentTrack, duration, currentTime]);

  useEffect(() => {
    if (!currentTrack || !isPlaying || repeat === "one" || shuffle) return;
    if (prefetchedForRef.current === currentTrack.id) return;
    const totalSec = duration || currentTrack.durationMs / 1000;
    if (!totalSec || currentTime <= 0) return;

    const nearEnd = totalSec - currentTime <= 20 || currentTime / totalSec >= 0.75;
    if (!nearEnd) return;

    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (idx === -1) return;
    const nextIdx =
      idx < queue.length - 1 ? idx + 1 : repeat === "all" ? 0 : -1;
    if (nextIdx === -1 || nextIdx === idx) return;

    const nextTrack = queue[nextIdx];
    prefetchedForRef.current = currentTrack.id;

    const nextLocalSrc = resolveAudioSrc(
      nextTrack.localAudioPath ?? tempLocalAudio[nextTrack.id]
    );
    const nextOnVps = serverTracks[nextTrack.id];
    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "");
    const nextVpsUrl =
      nextOnVps && baseUrl
        ? buildStreamUrl(
            baseUrl,
            nextOnVps.streamUrl,
            config.serverApiKey,
            deviceId
          )
        : null;
    const nextSrc = nextLocalSrc ?? nextVpsUrl;

    if (nextSrc && preloadRef.current) {
      if (preloadRef.current.getAttribute("src") !== nextSrc) {
        preloadRef.current.setAttribute("src", nextSrc);
        preloadRef.current.load();
      }
      return;
    }

    if (!nextSrc && baseUrl && !preparingStreamId) {
      void prepareTrackForVpsStream(nextTrack);
    }
  }, [
    currentTrack,
    currentTime,
    duration,
    isPlaying,
    repeat,
    shuffle,
    queue,
    serverTracks,
    tempLocalAudio,
    config.serverUrl,
    config.serverApiKey,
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
    <footer className="h-[84px] shrink-0 bg-black px-4 flex items-center justify-between gap-4">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          window.dispatchEvent(new CustomEvent("mazzi:time-update", { detail: t }));
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          if (currentTrack) {
            recordTasteEvent(currentTrack, "complete");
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
              <button
                onClick={() =>
                  void openArtist({
                    id: currentTrack.artistId,
                    name: currentTrack.artist,
                  })
                }
                className="block max-w-full text-left text-xs text-zinc-400 hover:text-white hover:underline truncate mt-0.5 cursor-pointer"
              >
                {currentTrack.artist}
              </button>
              <div className="mt-1 flex items-center gap-1.5">
                {currentTrack.localAudioPath ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#F59E0B]">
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
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                      <Cloud size={10} /> VPS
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
                    <button
                      onClick={() => void downloadTrack(currentTrack, true)}
                      title="Keep an offline copy on PC"
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 hover:bg-white/15 cursor-pointer"
                    >
                      <Download size={10} /> Save
                    </button>
                  </>
                ) : isPreparingStream ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                    <Loader2 size={10} className="animate-spin" /> Preparing
                    stream...
                  </span>
                ) : (
                  <>
                    {(() => {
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
                          className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#F59E0B] hover:bg-[#F59E0B] hover:text-black cursor-pointer transition-colors disabled:opacity-75"
                        >
                          {busy ? (
                            <>
                              <Loader2 size={10} className="animate-spin" />
                              {dl.status === "downloading"
                                ? `${Math.round(dl.percent)}%`
                                : dl.status === "processing"
                                ? "Converting..."
                                : "..."}
                            </>
                          ) : (
                            <>
                              <Download size={10} /> Download
                            </>
                          )}
                        </button>
                      );
                    })()}
                    <button
                      onClick={() =>
                        void linkLocalAudioForTrack(currentTrack.id)
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 hover:bg-white/15 cursor-pointer"
                    >
                      <Link2 size={10} /> Link
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <AddToPlaylistMenu track={currentTrack} iconSize={17} />
              <button
                onClick={() => void toggleLikeTrack(currentTrack)}
                title={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
                className="p-1.5 text-zinc-400 hover:text-white cursor-pointer transition-colors"
              >
                <Heart
                  size={17}
                  className={isLiked ? "fill-[#F59E0B] text-[#F59E0B]" : ""}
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
            className={`relative cursor-pointer transition-colors ${
              shuffle ? "text-[#F59E0B]" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Shuffle size={15} />
            {shuffle && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#F59E0B]" />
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
            className="text-zinc-300 hover:text-white cursor-pointer transition-colors"
          >
            <SkipBack size={18} className="fill-current" />
          </button>
          <button
            onClick={togglePlayPause}
            title="Play / Pause (Space)"
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shadow-md"
          >
            {isPreparingStream ? (
              <Loader2 size={17} className="animate-spin text-black" />
            ) : isPlaying ? (
              <Pause size={17} className="fill-black" />
            ) : (
              <Play size={17} className="fill-black ml-0.5" />
            )}
          </button>
          <button
            onClick={() => {
              if (currentTrack && currentTime > 0 && currentTime < 15) {
                recordTasteEvent(currentTrack, "skip");
              }
              playNext();
            }}
            title="Next"
            className="text-zinc-300 hover:text-white cursor-pointer transition-colors"
          >
            <SkipForward size={18} className="fill-current" />
          </button>
          <button
            onClick={cycleRepeat}
            title={`Repeat: ${repeat}`}
            className={`relative cursor-pointer transition-colors ${
              repeat !== "off"
                ? "text-[#F59E0B]"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
            {repeat !== "off" && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#F59E0B]" />
            )}
          </button>
          <button
            onClick={toggleAutoplay}
            title={`Radio Autoplay: ${autoplayEnabled ? "ON" : "OFF"}`}
            className={`relative cursor-pointer transition-colors ${
              autoplayEnabled
                ? "text-[#F59E0B]"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <InfinityIcon size={15} />
            {autoplayEnabled && (
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#F59E0B]" />
            )}
          </button>
        </div>

        <div className="group/slider w-full flex items-center gap-2.5 text-[11px] text-zinc-400 tabular-nums">
          <span className="w-9 text-right">
            {formatDurationSecs(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={maxSec}
            step={0.5}
            value={currentTime}
            disabled={!audioSrc}
            style={{ "--progress": `${seekPercent}%` } as React.CSSProperties}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="mazzi-slider flex-1"
          />
          <span className="w-9">
            {formatDurationSecs(
              duration || (currentTrack ? currentTrack.durationMs / 1000 : 0)
            )}
          </span>
        </div>
      </div>

      {/* Right: Queue + Volume */}
      <div className="group/slider flex items-center justify-end gap-2.5 w-[30%] min-w-[180px]">
        <button
          onClick={toggleQueue}
          title="Up Next Queue"
          aria-label="Toggle queue"
          className={`relative p-1.5 cursor-pointer transition-colors ${
            queueOpen ? "text-[#F59E0B]" : "text-zinc-400 hover:text-white"
          }`}
        >
          <ListMusic size={17} />
          {queueOpen && (
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#F59E0B]" />
          )}
        </button>
        <button
          onClick={() => setMuted((m) => !m)}
          title="Mute / Unmute (M)"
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
