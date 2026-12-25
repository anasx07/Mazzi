import {
  Cloud,
  Download,
  HardDrive,
  Heart,
  Link2,
  Loader2,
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
import { useMazziStore } from "../store/useMazziStore";
import {
  formatDurationSecs,
  formatQualityBadge,
  resolveAudioSrc,
} from "../utils/format";
import { CoverImage } from "./CoverImage";

export function PlayerBar() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prefetchedForRef = useRef<string | null>(null);
  const {
    currentTrack,
    queue,
    isPlaying,
    shuffle,
    repeat,
    volume,
    library,
    togglePlayPause,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    playNext,
    playPrevious,
    setIsPlaying,
    toggleLikeTrack,
    linkLocalAudioForTrack,
    downloads,
    downloadTrack,
    config,
    serverTracks,
    preparingStreamId,
    prepareTrackForVpsStream,
  } = useMazziStore();

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  const serverTrack = currentTrack ? serverTracks[currentTrack.id] : undefined;
  const vpsStreamUrl =
    serverTrack && config.serverUrl?.trim()
      ? `${config.serverUrl.trim().replace(/\/+$/, "")}${serverTrack.streamUrl}${
          config.serverApiKey?.trim()
            ? `?token=${encodeURIComponent(config.serverApiKey.trim())}`
            : ""
        }`
      : null;
  const audioSrc = resolveAudioSrc(currentTrack?.localAudioPath) ?? vpsStreamUrl;
  const isPreparingStream = Boolean(
    currentTrack && preparingStreamId === currentTrack.id
  );
  const isLiked = currentTrack
    ? library.savedTracks.some((t) => t.id === currentTrack.id)
    : false;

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

  // Reset pre-fetch guard whenever the active track changes.
  useEffect(() => {
    prefetchedForRef.current = null;
  }, [currentTrack?.id]);

  // Smart pre-fetch: warm the next track's opening 512 KB chunk (or prep it on VPS)
  // once the current track is within 20s of ending or >= 75% complete.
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

    // Already local → instant playback, nothing to pre-fetch.
    if (nextTrack.localAudioPath) return;

    const nextOnVps = serverTracks[nextTrack.id];
    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "");
    if (!baseUrl) return;

    if (nextOnVps) {
      const token = config.serverApiKey?.trim()
        ? `?token=${encodeURIComponent(config.serverApiKey.trim())}`
        : "";
      const url = `${baseUrl}${nextOnVps.streamUrl}${token}`;
      void fetch(url, {
        headers: { Range: "bytes=0-524287" },
      }).catch(() => {
        // Silent best-effort warm-up
      });
    } else if (!preparingStreamId) {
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

  return (
    <footer className="h-[88px] shrink-0 bg-[#0d0d0d] border-t border-zinc-800/80 px-4 flex items-center justify-between gap-4">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => playNext()}
      />

      {/* Left: Current Track */}
      <div className="flex items-center gap-3 w-[30%] min-w-[200px]">
        {currentTrack ? (
          <>
            <CoverImage
              localPath={currentTrack.localCoverPath}
              remoteUrl={currentTrack.coverUrl}
              alt={currentTrack.title}
              className="w-14 h-14 rounded-md"
              iconSize={22}
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-white truncate">
                {currentTrack.title}
              </div>
              <div className="text-xs text-zinc-400 truncate">
                {currentTrack.artist}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                {currentTrack.localAudioPath ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#1DB954]/15 text-[#1DB954]">
                      <HardDrive size={10} /> Local Audio
                    </span>
                    {(() => {
                      const q = formatQualityBadge(null, currentTrack.localAudioPath, null);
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
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                    >
                      <Download size={10} /> Save
                    </button>
                  </>
                ) : isPreparingStream ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                    <Loader2 size={10} className="animate-spin" /> Uploading to VPS...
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
                          className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#1DB954]/15 text-[#1DB954] hover:bg-[#1DB954] hover:text-black cursor-pointer transition-colors disabled:opacity-75"
                        >
                          {busy ? (
                            <>
                              <Loader2 size={10} className="animate-spin" />
                              {dl.status === "downloading"
                                ? `${Math.round(dl.percent)}%`
                                : dl.status === "processing"
                                ? "MP3..."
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
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                    >
                      <Link2 size={10} /> Link
                    </button>
                  </>
                )}
              </div>
            </div>
            <button
              onClick={() => void toggleLikeTrack(currentTrack)}
              className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
            >
              <Heart
                size={17}
                className={isLiked ? "fill-[#1DB954] text-[#1DB954]" : ""}
              />
            </button>
          </>
        ) : (
          <div className="text-xs text-zinc-500">
            Select a track to inspect metadata or play linked local audio
          </div>
        )}
      </div>

      {/* Center: Transport Controls */}
      <div className="flex flex-col items-center gap-1.5 w-[40%] max-w-[540px]">
        <div className="flex items-center gap-4">
          <button
            onClick={toggleShuffle}
            className={`cursor-pointer transition-colors ${
              shuffle ? "text-[#1DB954]" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Shuffle size={16} />
          </button>
          <button
            onClick={playPrevious}
            className="text-zinc-300 hover:text-white cursor-pointer"
          >
            <SkipBack size={18} className="fill-current" />
          </button>
          <button
            onClick={togglePlayPause}
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
          >
            {isPlaying ? (
              <Pause size={18} className="fill-black" />
            ) : (
              <Play size={18} className="fill-black ml-0.5" />
            )}
          </button>
          <button
            onClick={playNext}
            className="text-zinc-300 hover:text-white cursor-pointer"
          >
            <SkipForward size={18} className="fill-current" />
          </button>
          <button
            onClick={cycleRepeat}
            className={`cursor-pointer transition-colors ${
              repeat !== "off"
                ? "text-[#1DB954]"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        <div className="w-full flex items-center gap-2.5 text-[11px] text-zinc-400 tabular-nums">
          <span className="w-9 text-right">{formatDurationSecs(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={duration || (currentTrack ? currentTrack.durationMs / 1000 : 1)}
            step={0.5}
            value={currentTime}
            disabled={!audioSrc}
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

      {/* Right: Volume */}
      <div className="flex items-center justify-end gap-2.5 w-[30%] min-w-[160px]">
        <button
          onClick={() => setMuted((m) => !m)}
          className="text-zinc-400 hover:text-white cursor-pointer"
        >
          {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          onChange={(e) => {
            setMuted(false);
            setVolume(Number(e.target.value));
          }}
          className="mazzi-slider w-24"
        />
      </div>
    </footer>
  );
}
