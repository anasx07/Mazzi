import { invoke } from "@tauri-apps/api/core";
import {
  BarChart3,
  Clock,
  Disc3,
  Flame,
  HardDrive,
  ListMusic,
  Monitor,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CoverImage } from "../components/CoverImage";
import { StatsViewSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import type { MyStatsResponse, TrackMetadata } from "../types/music";
import { formatBytes, formatDurationMs } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

type RangeKey = "7d" | "30d" | "all";

function formatListeningTime(ms: number): string {
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 60) return `${totalMin}m`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs}h ${mins}m`;
}

function formatHourRange(h: number): string {
  if (h < 0) return "—";
  const fmt = (hr: number) => {
    const mod = ((hr % 24) + 24) % 24;
    const suffix = mod >= 12 ? "PM" : "AM";
    const h12 = mod % 12 === 0 ? 12 : mod % 12;
    return `${h12} ${suffix}`;
  };
  return `${fmt(h)} – ${fmt(h + 2)}`;
}

export function StatsView() {
  const {
    config,
    library,
    playTrack,
    openArtist,
    setActiveView,
    createCustomPlaylist,
    addTrackToPlaylist,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      config: s.config,
      library: s.library,
      playTrack: s.playTrack,
      openArtist: s.openArtist,
      setActiveView: s.setActiveView,
      createCustomPlaylist: s.createCustomPlaylist,
      addTrackToPlaylist: s.addTrackToPlaylist,
      showToast: s.showToast,
    }))
  );

  const [range, setRange] = useState<RangeKey>("30d");
  const [stats, setStats] = useState<MyStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingTop, setSavingTop] = useState(false);

  const loadStats = useCallback(
    async (r: RangeKey) => {
      if (!config.serverUrl?.trim()) {
        setError("Connect to Mazzi Server in Settings to view your listening stats.");
        setStats(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await invoke<MyStatsResponse>("server_fetch_my_stats", {
          range: r,
        });
        setStats(res);
      } catch (e) {
        setError(String(e));
      } finally {
        setLoading(false);
      }
    },
    [config.serverUrl]
  );

  useEffect(() => {
    void loadStats(range);
  }, [range, loadStats]);

  // Rank user's Top 10 Playlists based on plays of tracks inside each playlist
  const topPlaylists = useMemo(() => {
    const playsMap = stats?.trackPlays ?? {};
    const entries: {
      id: string;
      name: string;
      coverUrl: string | null;
      localCoverPath: string | null;
      trackCount: number;
      plays: number;
      isLiked?: boolean;
    }[] = [];

    if (library.savedTracks.length > 0) {
      const likedPlays = library.savedTracks.reduce(
        (sum, t) => sum + (playsMap[t.id] || 0),
        0
      );
      entries.push({
        id: "liked",
        name: "Liked Songs",
        coverUrl: library.savedTracks[0]?.coverUrl ?? null,
        localCoverPath: library.savedTracks[0]?.localCoverPath ?? null,
        trackCount: library.savedTracks.length,
        plays: likedPlays,
        isLiked: true,
      });
    }

    for (const pl of library.playlists) {
      const plPlays = pl.tracks.reduce(
        (sum, t) => sum + (playsMap[t.id] || 0),
        0
      );
      entries.push({
        id: pl.id,
        name: pl.name,
        coverUrl: pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
        localCoverPath: pl.localCoverPath ?? pl.tracks[0]?.localCoverPath ?? null,
        trackCount: pl.tracks.length,
        plays: plPlays,
      });
    }

    return entries
      .sort((a, b) => b.plays - a.plays || b.trackCount - a.trackCount)
      .slice(0, 10);
  }, [library, stats?.trackPlays]);

  const toTrackMetadata = (
    t: MyStatsResponse["topTracks"][number]
  ): TrackMetadata => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    artistId: t.artistId ?? null,
    album: t.album || "Single",
    durationMs: t.durationMs || 0,
    coverUrl: t.coverUrl ?? null,
    localCoverPath: null,
    localAudioPath: null,
    releaseDate: null,
    spotifyUrl: null,
    isLiked: library.savedTracks.some((s) => s.id === t.id),
    addedAt: Date.now(),
  });

  const handleSaveTopPlaylist = async () => {
    if (!stats?.topTracks?.length || savingTop) return;
    setSavingTop(true);
    try {
      const label =
        range === "7d" ? "7 Days" : range === "30d" ? "30 Days" : "All Time";
      const tracks = stats.topTracks.map(toTrackMetadata);
      const plId = await createCustomPlaylist(`My Top 10 (${label})`, {
        navigate: false,
        initialTrack: tracks[0],
      });
      if (plId) {
        for (const t of tracks.slice(1)) {
          await addTrackToPlaylist(plId, t);
        }
        showToast(`Created playlist "My Top 10 (${label})"`);
      }
    } finally {
      setSavingTop(false);
    }
  };

  const maxTrackPlays = Math.max(
    1,
    ...(stats?.topTracks?.map((t) => t.playCount) ?? [1])
  );
  const maxDayPlays = Math.max(
    1,
    ...(stats?.dailyActivity?.map((d) => d.plays) ?? [1])
  );

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-6 pb-16">
      {/* Header + Range Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-accent/15 ring-1 ring-accent/30 flex items-center justify-center text-accent">
            <BarChart3 size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              My Listening Stats
            </h1>
            <p className="text-xs text-zinc-400">
              Your top tracks, playlists, artists, and community contributions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-card p-1 rounded-full ring-1 ring-white/[0.06]">
            {(
              [
                { id: "7d", label: "7 Days" },
                { id: "30d", label: "30 Days" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setRange(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  range === tab.id
                    ? "bg-accent text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => void loadStats(range)}
            disabled={loading}
            title="Refresh stats"
            className="w-9 h-9 rounded-full bg-card hover:bg-card-hover ring-1 ring-white/[0.06] flex items-center justify-center text-zinc-300 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 ring-1 ring-red-500/30 p-4 text-sm text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            onClick={() => setActiveView("settings")}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            Open Settings
          </button>
        </div>
      )}

      {loading && !stats && <StatsViewSkeleton />}

      {stats && (
        <>
          {/* Hero Bento Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {/* Profile + Listening Time */}
            <div className="md:col-span-2 rounded-2xl bg-gradient-to-br from-accent/20 via-card to-panel ring-1 ring-white/[0.08] p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-extrabold text-white">
                      {stats.profile.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/10 text-zinc-200">
                      {stats.profile.role}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-accent/20 text-accent">
                      {stats.profile.balanceBadge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    {stats.listening.uniqueTracks} unique tracks ·{" "}
                    {stats.listening.uniqueArtists} artists
                  </p>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent/15 text-accent text-xs font-bold">
                  <Flame size={14} />
                  <span>{stats.listening.streakDays}d streak</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/[0.06]">
                <div>
                  <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Clock size={12} /> Listening Time
                  </div>
                  <div className="text-lg font-extrabold text-white mt-0.5">
                    {formatListeningTime(stats.listening.totalMs)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Disc3 size={12} /> Total Plays
                  </div>
                  <div className="text-lg font-extrabold text-white mt-0.5">
                    {stats.listening.totalPlays}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Moon size={12} /> {stats.listening.peakLabel}
                  </div>
                  <div className="text-sm font-bold text-zinc-200 mt-1">
                    {formatHourRange(stats.listening.peakHour)}
                  </div>
                </div>
              </div>
            </div>

            {/* Contributions Card */}
            <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Your Contributions
                </span>
                <Upload size={16} className="text-accent" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-white">
                  {stats.contribution.tracksUploaded}{" "}
                  <span className="text-sm font-semibold text-zinc-400">
                    songs
                  </span>
                </div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  {formatBytes(stats.contribution.bytesUploaded)} shared to Mazzi Server
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-accent font-semibold bg-accent/10 px-2.5 py-1.5 rounded-lg w-fit">
                <Share2 size={13} />
                <span>Helped friends {stats.contribution.helpedPlays}×</span>
              </div>
            </div>

            {/* Account Quota & Devices */}
            <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Account Status
                </span>
                <Monitor size={16} className="text-blue-400" />
              </div>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Devices</span>
                  <span className="font-bold text-white">
                    {stats.quota.activeDevices} /{" "}
                    {stats.quota.maxDevices > 0 ? stats.quota.maxDevices : "∞"}
                  </span>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-zinc-400 flex items-center gap-1">
                      <HardDrive size={12} /> This Month
                    </span>
                    <span className="font-mono font-semibold text-zinc-200">
                      {formatBytes(stats.quota.monthlyBytesUsed)}
                      {stats.quota.monthlyLimitBytes > 0
                        ? ` / ${formatBytes(stats.quota.monthlyLimitBytes)}`
                        : ""}
                    </span>
                  </div>
                  {stats.quota.monthlyLimitBytes > 0 && (
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-accent rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (stats.quota.monthlyBytesUsed /
                                stats.quota.monthlyLimitBytes) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-zinc-500">
                {stats.quota.allowUpload
                  ? "Uploads enabled"
                  : "Stream-only account"}
              </div>
            </div>
          </div>

          {/* 14-Day Activity + Community Podium */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    14-Day Listening Activity
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Daily track plays across your devices
                  </p>
                </div>
                <Sparkles size={16} className="text-accent" />
              </div>
              <div className="flex items-end gap-1.5 h-28 pt-2">
                {stats.dailyActivity.map((d) => {
                  const pct = Math.max(
                    6,
                    Math.round((d.plays / maxDayPlays) * 100)
                  );
                  return (
                    <div
                      key={d.day}
                      title={`${d.day}: ${d.plays} plays (${d.minutes} min)`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
                    >
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          d.plays > 0
                            ? "bg-accent/80 group-hover:bg-accent-hover"
                            : "bg-white/[0.06]"
                        }`}
                        style={{ height: `${d.plays > 0 ? pct : 6}%` }}
                      />
                      <span className="text-[9px] text-zinc-500 font-mono">
                        {d.day.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Top Contributors
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Friends sharing the most tracks
                  </p>
                </div>
                <Trophy size={16} className="text-accent" />
              </div>
              {stats.leaderboard.length === 0 ? (
                <div className="text-xs text-zinc-500 py-6 text-center">
                  Play new tracks to be #1 on the board!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {stats.leaderboard.map((entry, idx) => (
                    <div
                      key={entry.name}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl ${
                        entry.isMe
                          ? "bg-accent/15 ring-1 ring-accent/30"
                          : "bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-sm">
                          {idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉"}
                        </span>
                        <span className="text-xs font-bold text-white truncate">
                          {entry.name}
                          {entry.isMe ? " (You)" : ""}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-zinc-300 shrink-0">
                        ↑ {entry.tracksUploaded} · {entry.helpedPlays}×
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Top 10 Tracks */}
          <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Top 10 Tracks
                </h2>
                <p className="text-xs text-zinc-400">
                  Your most played songs in this period
                </p>
              </div>
              {stats.topTracks.length > 0 && (
                <button
                  onClick={() => void handleSaveTopPlaylist()}
                  disabled={savingTop}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} />
                  <span>Save as Playlist</span>
                </button>
              )}
            </div>

            {stats.topTracks.length === 0 ? (
              <div className="text-sm text-zinc-500 py-8 text-center">
                No plays recorded yet in this period. Start listening!
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-white/[0.04]">
                {stats.topTracks.map((t, i) => {
                  const pct = Math.round((t.playCount / maxTrackPlays) * 100);
                  const queue = stats.topTracks.map(toTrackMetadata);
                  return (
                    <div
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => playTrack(queue[i], queue)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          playTrack(queue[i], queue);
                        }
                      }}
                      className="group flex items-center gap-3.5 py-2.5 px-2 rounded-lg hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 transition-colors cursor-pointer"
                    >
                      <span className="w-6 text-center text-xs font-bold text-zinc-400 group-hover:hidden">
                        {i + 1}
                      </span>
                      <span className="w-6 hidden group-hover:flex items-center justify-center text-accent">
                        <Play size={14} fill="currentColor" />
                      </span>
                      <CoverImage
                        remoteUrl={t.coverUrl ?? null}
                        localPath={null}
                        alt={t.title}
                        className="w-10 h-10 rounded-md object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {t.title}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          {t.artist}
                        </div>
                      </div>
                      <div className="hidden sm:flex items-center gap-3 w-40">
                        <div className="flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            className="h-full bg-accent rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono text-zinc-300 w-14 text-right">
                          {t.playCount}×
                        </span>
                      </div>
                      <span className="text-xs font-mono text-zinc-500 w-11 text-right">
                        {formatDurationMs(t.durationMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Top 10 Artists */}
          <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
            <div className="mb-4">
              <h2 className="text-base font-extrabold text-white">
                Top 10 Artists
              </h2>
              <p className="text-xs text-zinc-400">
                Click any artist to open their profile
              </p>
            </div>
            {stats.topArtists.length === 0 ? (
              <div className="text-sm text-zinc-500 py-6 text-center">
                No artist stats yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {stats.topArtists.map((a, i) => (
                  <button
                    key={a.name}
                    onClick={() =>
                      void openArtist({
                        id: a.artistId || null,
                        name: a.name,
                      })
                    }
                    className="group p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] transition-colors text-left flex flex-col items-center gap-2 cursor-pointer"
                  >
                    <div className="relative">
                      <CoverImage
                        remoteUrl={a.coverUrl ?? null}
                        localPath={null}
                        alt={a.name}
                        className="w-20 h-20 rounded-full object-cover shadow-lg"
                      />
                      <span className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-black/80 ring-1 ring-white/15 text-[10px] font-bold text-white flex items-center justify-center">
                        {i + 1}
                      </span>
                    </div>
                    <div className="w-full text-center">
                      <div className="text-xs font-bold text-white truncate">
                        {a.name}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {a.playCount} plays · {formatListeningTime(a.totalMs)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Top 10 Playlists */}
          <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Top 10 Playlists
                </h2>
                <p className="text-xs text-zinc-400">
                  Your library playlists ranked by plays
                </p>
              </div>
              <ListMusic size={18} className="text-zinc-400" />
            </div>
            {topPlaylists.length === 0 ? (
              <div className="text-sm text-zinc-500 py-6 text-center">
                No playlists in your library yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {topPlaylists.map((pl, idx) => (
                  <button
                    key={pl.id}
                    onClick={() =>
                      pl.isLiked
                        ? setActiveView("liked")
                        : setActiveView("playlist", pl.id)
                    }
                    className="group p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] transition-colors text-left flex flex-col gap-2 cursor-pointer"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg">
                      <CoverImage
                        remoteUrl={pl.coverUrl}
                        localPath={pl.localCoverPath}
                        alt={pl.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white">
                        #{idx + 1}
                      </span>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white truncate">
                        {pl.name}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {pl.plays} plays · {pl.trackCount} songs
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
