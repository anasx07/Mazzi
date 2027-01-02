import {
  AlignCenter,
  AlignLeft,
  Loader2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { useDominantColor } from "../utils/dominantColor";
import { formatDurationSecs, resolveImageSrc } from "../utils/format";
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
import { CoverImage } from "./CoverImage";
import { LikeHeart } from "./LikeHeart";
import { MazziLogo } from "./MazziLogo";
import { useShallow } from "zustand/react/shallow";

export function FullScreenPlayer() {
  const {
    currentTrack,
    isPlaying,
    preparingStreamId,
    togglePlayPause,
    playNext,
    playPrevious,
    shuffle,
    repeat,
    toggleShuffle,
    cycleRepeat,
    volume,
    setVolume,
    library,
    toggleLikeTrack,
    openArtist,
  } = useMazziStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      preparingStreamId: s.preparingStreamId,
      togglePlayPause: s.togglePlayPause,
      playNext: s.playNext,
      playPrevious: s.playPrevious,
      shuffle: s.shuffle,
      repeat: s.repeat,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      volume: s.volume,
      setVolume: s.setVolume,
      library: s.library,
      toggleLikeTrack: s.toggleLikeTrack,
      openArtist: s.openArtist,
    }))
  );

  const [open, setOpen] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const lyricsBoxRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    const onOpen = () => setOpen(true);
    const onClose = () => setOpen(false);
    const onTime = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === "number") setCurrentTime(detail);
    };
    const onDuration = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === "number") setDuration(detail);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector('[role="dialog"]')) return;
      setOpen(false);
    };
    window.addEventListener("mazzi:toggle-fullscreen", onToggle);
    window.addEventListener("mazzi:open-fullscreen", onOpen);
    window.addEventListener("mazzi:close-fullscreen", onClose);
    window.addEventListener("mazzi:time-update", onTime);
    window.addEventListener("mazzi:duration-update", onDuration);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mazzi:toggle-fullscreen", onToggle);
      window.removeEventListener("mazzi:open-fullscreen", onOpen);
      window.removeEventListener("mazzi:close-fullscreen", onClose);
      window.removeEventListener("mazzi:time-update", onTime);
      window.removeEventListener("mazzi:duration-update", onDuration);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!open || !currentTrack) return;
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
  }, [open, currentTrack?.id]);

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
            if (lyrics.synced[i].timeSec <= currentTime + lyricOffset + 0.2)
              idx = i;
            else break;
          }
          return idx;
        })()
      : -1;

  useEffect(() => {
    const box = lyricsBoxRef.current;
    const line = activeLineRef.current;
    if (open && box && line) {
      const targetTop =
        line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2;
      box.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    }
  }, [open, activeLyricIdx]);

  const coverUrl = currentTrack
    ? resolveImageSrc(currentTrack.localCoverPath, currentTrack.coverUrl) ??
      currentTrack.coverUrl
    : null;
  const ambientRgb = useDominantColor(coverUrl);

  if (!open || !currentTrack) return null;

  const isLiked = library.savedTracks.some((t) => t.id === currentTrack.id);
  const isLoadingStream = preparingStreamId === currentTrack.id;
  const maxSec = duration || currentTrack.durationMs / 1000 || 1;
  const pct = Math.min(100, Math.max(0, (currentTime / maxSec) * 100));

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col overflow-hidden bg-canvas text-white select-none"
    >
      {/* Solid Opaque Base + Dominant Color Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 24% 40%, rgba(${ambientRgb}, 0.52) 0%, rgba(${ambientRgb}, 0.18) 50%, #0A0908 100%)`,
        }}
      />
      {/* Blurred Ambient Artwork Backdrop */}
      {coverUrl && (
        <div
          className="pointer-events-none absolute inset-0 opacity-20 blur-3xl scale-110 bg-cover bg-center"
          style={{ backgroundImage: `url(${coverUrl})` }}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-black/35 to-black/75" />

      {/* Top Bar */}
      <div
        data-tauri-drag-region
        className="relative z-10 h-16 shrink-0 flex items-center justify-between px-8"
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/65 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
          <span>Now Playing · Full Screen</span>
        </div>

        <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 flex items-center gap-2">
          <MazziLogo size={28} />
          <span className="text-base font-extrabold tracking-tight text-white">
            Mazzi
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {lyrics && (lyrics.synced.length > 0 || Boolean(lyrics.plain)) && (
            <button
              type="button"
              onClick={() =>
                setLyricAlign(
                  setLyricsAlign(lyricAlign === "center" ? "left" : "center")
                )
              }
              title={
                lyricAlign === "center" ? "Align lyrics left" : "Center lyrics"
              }
              aria-label={
                lyricAlign === "center" ? "Align lyrics left" : "Center lyrics"
              }
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 ring-1 ring-white/10 text-white/80 hover:text-white active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer"
            >
              {lyricAlign === "center" ? (
                <AlignCenter size={14} />
              ) : (
                <AlignLeft size={14} />
              )}
            </button>
          )}
          {lyrics && lyrics.synced.length > 0 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-white/10 ring-1 ring-white/10 px-1.5 py-1 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setLyricOffset(
                    setLyricsOffset(currentTrack.id, lyricOffset - 0.5)
                  )
                }
                title="Delay lyrics by 0.5s"
                aria-label="Delay lyrics by 0.5 seconds"
                className="px-2 py-0.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer tabular-nums"
              >
                -0.5s
              </button>
              <button
                type="button"
                disabled={lyricOffset === 0}
                onClick={() =>
                  setLyricOffset(setLyricsOffset(currentTrack.id, 0))
                }
                title={lyricOffset !== 0 ? "Reset sync offset to 0.0s" : "Lyrics sync offset"}
                className={`px-2 py-0.5 rounded-full font-mono text-[10px] tabular-nums transition-colors ${
                  lyricOffset !== 0
                    ? "bg-accent/25 text-accent hover:bg-accent/35 cursor-pointer"
                    : "text-white/60 cursor-default"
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
                className="px-2 py-0.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 active:scale-90 transition-[color,background-color,transform] duration-150 cursor-pointer tabular-nums"
              >
                +0.5s
              </button>
            </div>
          )}
          <button
            onClick={() => setOpen(false)}
            title="Exit Full Screen (Esc)"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/12 hover:bg-white/22 ring-1 ring-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <Minimize2 size={14} />
            <span>Exit</span>
            <X size={14} className="opacity-70" />
          </button>
        </div>
      </div>

      {/* Main Two-Column Cinema Content */}
      <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(320px,440px)_1fr] gap-10 px-8 sm:px-14 py-6 items-center max-w-[1500px] w-full mx-auto">
        {/* Left: Giant Cover + Track Info + Controls */}
        <div className="flex flex-col items-center lg:items-start gap-6">
          <CoverImage
            localPath={currentTrack.localCoverPath}
            remoteUrl={currentTrack.coverUrl}
            alt={currentTrack.title}
            crossfade
            className={`w-64 h-64 sm:w-80 sm:h-80 lg:w-[360px] lg:h-[360px] rounded-2xl ring-1 ring-white/15 object-cover transition-[transform,opacity,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none motion-reduce:scale-100 ${
              isPlaying
                ? "scale-100 opacity-100 shadow-[0_32px_80px_rgba(0,0,0,0.65)]"
                : "scale-[0.96] opacity-85 shadow-[0_16px_40px_rgba(0,0,0,0.4)]"
            }`}
            iconSize={72}
          />

          <div className="w-full max-w-[360px] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white truncate">
                  {currentTrack.title}
                </h1>
                <button
                  onClick={() => {
                    setOpen(false);
                    void openArtist({
                      id: currentTrack.artistId,
                      name: currentTrack.artist,
                    });
                  }}
                  className="text-base sm:text-lg font-semibold text-white/75 hover:text-white hover:underline truncate block max-w-full cursor-pointer mt-0.5"
                >
                  {currentTrack.artist}
                </button>
                {currentTrack.album && (
                  <p className="text-xs text-white/45 truncate mt-0.5">
                    {currentTrack.album}
                  </p>
                )}
                {isLoadingStream && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-accent font-semibold mt-1.5">
                    <Loader2 size={12} className="animate-spin" />
                    Preparing stream...
                  </p>
                )}
              </div>
              <button
                onClick={() => void toggleLikeTrack(currentTrack)}
                title={isLiked ? "Unlike" : "Like"}
                className="p-2 text-white/70 hover:text-white cursor-pointer"
              >
                <LikeHeart
                  liked={isLiked}
                  size={22}
                  className={isLiked ? "text-accent" : ""}
                />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <input
                type="range"
                aria-label="Seek track position"
                min={0}
                max={maxSec}
                step={0.5}
                value={currentTime}
                style={{ "--progress": `${pct}%` } as React.CSSProperties}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  setCurrentTime(sec);
                  window.dispatchEvent(
                    new CustomEvent("mazzi:seek-to", { detail: sec })
                  );
                }}
                className="mazzi-slider w-full"
              />
              <div className="flex justify-between text-[11px] font-mono text-white/55 tabular-nums">
                <span>{formatDurationSecs(currentTime)}</span>
                <span>{formatDurationSecs(maxSec)}</span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-between px-2">
              <button
                onClick={toggleShuffle}
                aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
                title={shuffle ? "Disable shuffle" : "Enable shuffle"}
                className={`p-2 cursor-pointer transition-colors ${
                  shuffle ? "text-accent" : "text-white/60 hover:text-white"
                }`}
              >
                <Shuffle size={18} />
              </button>
              <button
                onClick={playPrevious}
                aria-label="Previous track"
                title="Previous track"
                className="p-2 text-white/80 hover:text-white cursor-pointer"
              >
                <SkipBack size={24} className="fill-current" />
              </button>
              <button
                onClick={togglePlayPause}
                aria-label={isPlaying ? "Pause" : "Play"}
                title={isPlaying ? "Pause" : "Play"}
                className="w-14 h-14 rounded-full bg-white hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-2xl transition-transform cursor-pointer"
              >
                {isLoadingStream ? (
                  <Loader2 size={24} className="animate-spin text-black" />
                ) : isPlaying ? (
                  <Pause size={24} className="fill-black" />
                ) : (
                  <Play size={24} className="fill-black ml-0.5" />
                )}
              </button>
              <button
                onClick={playNext}
                aria-label="Next track"
                title="Next track"
                className="p-2 text-white/80 hover:text-white cursor-pointer"
              >
                <SkipForward size={24} className="fill-current" />
              </button>
              <button
                onClick={cycleRepeat}
                aria-label={`Repeat: ${repeat}`}
                title={`Repeat: ${repeat}`}
                className={`p-2 cursor-pointer transition-colors ${
                  repeat !== "off"
                    ? "text-accent"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
              </button>
            </div>

            {/* Volume Control */}
            <div className="group/slider flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("mazzi:toggle-mute"))}
                aria-label={volume === 0 ? "Unmute" : "Mute"}
                title="Mute / Unmute (M)"
                className="p-1 text-white/60 hover:text-white cursor-pointer transition-colors"
              >
                {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                title="Volume"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                style={
                  {
                    "--progress": `${Math.round(volume * 100)}%`,
                  } as React.CSSProperties
                }
                onChange={(e) => setVolume(Number(e.target.value))}
                className="mazzi-slider w-36"
              />
            </div>
          </div>
        </div>

        {/* Right: Giant Cinema Synced Lyrics */}
        <div
          ref={lyricsBoxRef}
          className="relative h-full max-h-[76vh] overflow-y-auto no-scrollbar px-4 sm:px-8 py-6"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
          }}
        >
          {lyricsLoading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-white/70">
              <Loader2 size={28} className="animate-spin text-accent" />
              <span className="text-sm font-medium">
                Loading synced lyrics...
              </span>
            </div>
          ) : lyrics?.instrumental ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-white/60">
              <Mic2 size={44} className="opacity-50" />
              <span className="text-xl font-bold text-white">
                Instrumental Track
              </span>
            </div>
          ) : lyrics && lyrics.synced.length > 0 ? (
            <div
              className={`py-16 space-y-5 ${
                lyricAlign === "center" ? "px-2" : "pr-4"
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
                    className={`block w-full leading-tight outline-none font-extrabold text-2xl sm:text-3xl transform-gpu transition-[transform,color,opacity,filter] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:scale-100 motion-reduce:blur-0 cursor-pointer ${
                      lyricAlign === "center"
                        ? "text-center origin-center"
                        : "text-left origin-left"
                    } ${
                      isActive
                        ? "text-white scale-[1.04] opacity-100 blur-0 drop-shadow-[0_0_24px_rgba(255,255,255,0.32)]"
                        : isPast
                        ? `text-white scale-100 opacity-30 hover:opacity-80 hover:blur-0 ${
                            distance > 1 ? "blur-[0.8px]" : "blur-0"
                          }`
                        : `text-white scale-100 opacity-45 hover:opacity-90 hover:blur-0 ${
                            distance > 2 ? "blur-[0.8px]" : "blur-0"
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
              className={`py-6 whitespace-pre-wrap text-xl sm:text-2xl leading-relaxed font-bold text-white/80 ${
                lyricAlign === "center" ? "text-center" : "text-left"
              }`}
            >
              {lyrics.plain}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-white/50 text-center">
              <Mic2 size={44} className="opacity-40" />
              <div className="text-lg font-bold text-white/75">
                No lyrics found for &ldquo;{currentTrack.title}&rdquo;
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
