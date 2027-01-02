import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CheckCircle2, Link2, Loader2, Search, Wrench, X } from "lucide-react";
import { useMazziStore } from "../store/useMazziStore";
import type { ServerTrackInfo, TrackMetadata } from "../types/music";
import { formatDurationMs } from "../utils/format";
import { CoverImage } from "./CoverImage";

interface YouTubeCandidate {
  id: string;
  title: string;
  channel: string;
  durationSec: number;
  viewCount: number;
  url: string;
  thumbnailUrl: string | null;
  score: number;
}

interface FixTrackAudioResult {
  localPath: string;
  serverTrack: ServerTrackInfo | null;
}

function formatViews(views: number): string {
  if (!views || views <= 0) return "";
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${Math.round(views / 1_000)}K views`;
  return `${views} views`;
}

export function FixAudioModal() {
  const [track, setTrack] = useState<TrackMetadata | null>(null);
  const [query, setQuery] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [candidates, setCandidates] = useState<YouTubeCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [replacingUrl, setReplacingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = useMazziStore((s) => s.showToast);
  const refreshServerTracks = useMazziStore((s) => s.refreshServerTracks);
  const hasServer = useMazziStore((s) => Boolean(s.config.serverUrl?.trim()));

  const runSearch = useCallback(async (t: TrackMetadata, customQ?: string) => {
    setLoading(true);
    setError(null);
    try {
      const results = await invoke<YouTubeCandidate[]>(
        "youtube_search_candidates",
        {
          artist: t.artist,
          title: t.title,
          durationMs: t.durationMs || 0,
          query: customQ?.trim() || null,
        }
      );
      setCandidates(results);
    } catch (e) {
      setError(String(e));
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<TrackMetadata>).detail;
      if (!detail) return;
      setTrack(detail);
      const q = `${detail.artist} - ${detail.title}`;
      setQuery(q);
      setCustomUrl("");
      setCandidates([]);
      setReplacingUrl(null);
      setError(null);
      void runSearch(detail, q);
    };
    window.addEventListener("mazzi:fix-audio", onOpen);
    return () => window.removeEventListener("mazzi:fix-audio", onOpen);
  }, [runSearch]);

  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !replacingUrl) {
        setTrack(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [track, replacingUrl]);

  if (!track) return null;

  const targetSec = Math.round((track.durationMs || 0) / 1000);

  const handleApply = async (url: string) => {
    const trimmed = url.trim();
    if (!trimmed || replacingUrl) return;
    setReplacingUrl(trimmed);
    setError(null);
    try {
      const res = await invoke<FixTrackAudioResult>("fix_track_audio", {
        track,
        youtubeUrl: trimmed,
        quality: null,
      });
      if (hasServer && res.serverTrack) {
        await refreshServerTracks(true);
      }
      showToast(
        hasServer
          ? `Fixed audio for "${track.title}" (updated on server)`
          : `Fixed local audio for "${track.title}"`
      );
      setTrack(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setReplacingUrl(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-label="Fix wrong audio"
      onClick={() => {
        if (!replacingUrl) setTrack(null);
      }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#1A1714] border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <CoverImage
              localPath={track.localCoverPath}
              remoteUrl={track.coverUrl}
              alt={track.title}
              className="w-11 h-11 rounded-lg shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Wrench size={14} className="text-accent shrink-0" />
                <h2 className="text-sm font-bold text-white truncate">
                  Fix Audio Match — {track.title}
                </h2>
              </div>
              <p className="text-xs text-zinc-400 truncate">
                {track.artist}
                {targetSec > 0
                  ? ` · Expected ${formatDurationMs(track.durationMs)}`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(replacingUrl)}
            onClick={() => setTrack(null)}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search & Paste URL */}
        <div className="px-5 py-3.5 space-y-2.5 border-b border-white/[0.06] bg-white/[0.02]">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(track, query);
            }}
          >
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search YouTube..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-accent/60"
              />
            </div>
            <button
              type="submit"
              disabled={loading || Boolean(replacingUrl)}
              className="px-3.5 py-2 rounded-lg bg-white/[0.09] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              Search
            </button>
          </form>

          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void handleApply(customUrl);
            }}
          >
            <div className="relative flex-1">
              <Link2
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Or paste exact YouTube URL (https://youtube.com/watch?v=...)"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-accent/60"
              />
            </div>
            <button
              type="submit"
              disabled={!customUrl.trim() || Boolean(replacingUrl)}
              className="px-3.5 py-2 rounded-lg bg-accent hover:brightness-110 text-xs font-bold text-black cursor-pointer disabled:opacity-40"
            >
              Use URL
            </button>
          </form>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {error && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
              <Loader2 size={20} className="animate-spin text-accent" />
              Searching & scoring YouTube matches...
            </div>
          ) : candidates.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No matches found. Try editing the search query or paste a YouTube URL above.
            </div>
          ) : (
            candidates.map((c) => {
              const diff =
                targetSec > 0 && c.durationSec > 0
                  ? Math.abs(c.durationSec - targetSec)
                  : null;
              const goodDur = diff !== null && diff <= 8;
              const isBusy = replacingUrl === c.url;
              return (
                <div
                  key={c.id || c.url}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
                >
                  {c.thumbnailUrl ? (
                    <img
                      src={c.thumbnailUrl}
                      alt={c.title}
                      className="w-24 h-14 rounded-lg object-cover shrink-0 bg-black/40"
                    />
                  ) : (
                    <div className="w-24 h-14 rounded-lg bg-black/40 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {c.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {c.channel}
                      {c.viewCount > 0 ? ` · ${formatViews(c.viewCount)}` : ""}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      {c.durationSec > 0 && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            goodDur
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-white/[0.08] text-zinc-300"
                          }`}
                        >
                          {formatDurationMs(c.durationSec * 1000)}
                          {goodDur && " ✓"}
                        </span>
                      )}
                      {c.score >= 80 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent">
                          <CheckCircle2 size={10} /> Best match
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(replacingUrl)}
                    onClick={() => void handleApply(c.url)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent hover:brightness-110 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 size={12} className="animate-spin" />
                        Fixing...
                      </>
                    ) : (
                      "Use This"
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
