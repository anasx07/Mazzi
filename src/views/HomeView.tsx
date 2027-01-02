import { invoke } from "@tauri-apps/api/core";
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Globe,
  Heart,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { CoverImage } from "../components/CoverImage";
import { LikeHeart } from "../components/LikeHeart";
import {
  getTrackPrepMeta,
  TrackProgressBar,
  TrackProgressRing,
  TrackStagePill,
} from "../components/TrackProgress";
import { useMazziStore } from "../store/useMazziStore";
import { getRecentContexts, type RecentContext } from "../utils/recentContexts";
import type {
  ArtistProfile,
  CommunityFeedResponse,
  CommunityPlaylist,
  CommunityTrack,
  TrackMetadata,
} from "../types/music";
import { useDominantColor } from "../utils/dominantColor";
import { formatDurationMs, resolveImageSrc } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function CarouselSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * Math.max(360, el.clientWidth * 0.75),
      behavior: "smooth",
    });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-white">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-zinc-400 mt-0.5 truncate">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => scrollBy(-1)}
            aria-label={`Scroll ${title} left`}
            className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => scrollBy(1)}
            aria-label={`Scroll ${title} right`}
            className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div
        ref={scrollerRef}
        className="flex gap-4 overflow-x-auto no-scrollbar pb-1 scroll-smooth"
      >
        {children}
      </div>
    </section>
  );
}

const ARTIST_AVATAR_CACHE_KEY = "mazzi:artist-avatars-v1";
const ARTIST_AVATAR_CACHE_MAX = 80;

function readArtistAvatarCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(ARTIST_AVATAR_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeArtistAvatarCache(cache: Record<string, string>): void {
  try {
    const entries = Object.entries(cache).slice(-ARTIST_AVATAR_CACHE_MAX);
    localStorage.setItem(
      ARTIST_AVATAR_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface RadioSeedItem {
  artistId?: string;
  name: string;
  pictureUrl?: string;
}

function RadioStationCard({
  seed,
  leftArtist,
  rightArtist,
  busy,
  onOpen,
  onPlay,
}: {
  seed: RadioSeedItem;
  leftArtist: RadioSeedItem | null;
  rightArtist: RadioSeedItem | null;
  busy: boolean;
  onOpen: () => void;
  onPlay: () => void;
}) {
  const cardRgb = useDominantColor(seed.pictureUrl ?? null);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{
        background: `linear-gradient(160deg, rgba(${cardRgb}, 0.42) 0%, #1B1815 58%, #141210 100%)`,
      }}
      className="group w-[192px] shrink-0 text-left p-3.5 rounded-xl ring-1 ring-white/[0.07] hover:ring-white/[0.18] transition-all duration-300 flex flex-col gap-3 cursor-pointer overflow-hidden"
    >
      <div className="relative h-[116px] flex items-center justify-center pt-3">
        <span className="absolute top-0 left-0 inline-flex items-center gap-1 text-[9px] font-extrabold tracking-widest uppercase text-white/80 z-20">
          <Radio size={10} className="text-accent" /> Radio
        </span>
        {leftArtist && (
          <CoverImage
            remoteUrl={leftArtist.pictureUrl ?? null}
            localPath={null}
            alt={leftArtist.name}
            className="absolute left-1.5 w-[64px] h-[64px] rounded-full opacity-80 shadow-lg shadow-black/60 ring-1 ring-black/40 transition-all duration-300 ease-out group-hover:-translate-x-2 group-hover:-rotate-6 group-hover:opacity-100"
            iconSize={20}
          />
        )}
        {rightArtist && (
          <CoverImage
            remoteUrl={rightArtist.pictureUrl ?? null}
            localPath={null}
            alt={rightArtist.name}
            className="absolute right-1.5 w-[64px] h-[64px] rounded-full opacity-80 shadow-lg shadow-black/60 ring-1 ring-black/40 transition-all duration-300 ease-out group-hover:translate-x-2 group-hover:rotate-6 group-hover:opacity-100"
            iconSize={20}
          />
        )}
        <CoverImage
          remoteUrl={seed.pictureUrl ?? null}
          localPath={null}
          alt={seed.name}
          className="relative z-10 w-[88px] h-[88px] rounded-full shadow-2xl shadow-black/75 ring-2 ring-black/45 transition-transform duration-300 ease-out group-hover:scale-105"
          iconSize={30}
        />
        <button
          type="button"
          disabled={busy}
          title={`Play ${seed.name} Radio`}
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          className="absolute bottom-0 right-0 z-20 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer disabled:opacity-100"
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Play size={17} className="fill-black ml-0.5" />
          )}
        </button>
      </div>
      <div className="min-w-0">
        <div className="text-sm font-extrabold text-white truncate">
          {seed.name}
        </div>
        <div className="text-[11px] text-zinc-400 truncate mt-0.5">
          {leftArtist && rightArtist
            ? `With ${leftArtist.name}, ${rightArtist.name} and more`
            : "Mix · Non-stop radio"}
        </div>
      </div>
    </div>
  );
}

export function HomeView() {
  const {
    library,
    homeFeed,
    recentTracks,
    forYouFeed,
    isLoadingHome,
    loadHomeFeed,
    loadTasteFeeds,
    refreshServerTracks,
    setActiveView,
    playTrack,
    fillQueueFromRadio,
    togglePlayPause,
    openArtist,
    openUserProfile,
    openRadioMix,
    openTrackContextMenu,
    toggleLikeTrack,
    fetchImportPreview,
    openPlaylistPreview,
    serverTracks,
    downloads,
    preparingStreamId,
    currentTrack,
    isPlaying,
    config,
    saveImportedPlaylist,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      library: s.library,
      homeFeed: s.homeFeed,
      recentTracks: s.recentTracks,
      forYouFeed: s.forYouFeed,
      isLoadingHome: s.isLoadingHome,
      loadHomeFeed: s.loadHomeFeed,
      loadTasteFeeds: s.loadTasteFeeds,
      refreshServerTracks: s.refreshServerTracks,
      setActiveView: s.setActiveView,
      playTrack: s.playTrack,
      fillQueueFromRadio: s.fillQueueFromRadio,
      togglePlayPause: s.togglePlayPause,
      openArtist: s.openArtist,
      openUserProfile: s.openUserProfile,
      openRadioMix: s.openRadioMix,
      openTrackContextMenu: s.openTrackContextMenu,
      toggleLikeTrack: s.toggleLikeTrack,
      fetchImportPreview: s.fetchImportPreview,
      openPlaylistPreview: s.openPlaylistPreview,
      serverTracks: s.serverTracks,
      downloads: s.downloads,
      preparingStreamId: s.preparingStreamId,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      config: s.config,
      saveImportedPlaylist: s.saveImportedPlaylist,
      showToast: s.showToast,
    }))
  );

  const [community, setCommunity] = useState<CommunityFeedResponse | null>(null);
  const [radioSeeds, setRadioSeeds] = useState<
    { artistId?: string; name: string; pictureUrl?: string }[]
  >([]);
  const [startingRadio, setStartingRadio] = useState<string | null>(null);

  const loadRadioSeeds = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setRadioSeeds([]);
      return;
    }
    const [statsRes, followRes] = await Promise.all([
      invoke<{
        topArtists?: { name: string; artistId?: string; coverUrl?: string }[];
      }>("server_fetch_my_stats", { range: "all" }).catch(() => null),
      invoke<{
        artists?: { artistId: string; name: string; pictureUrl?: string }[];
      }>("server_list_followed_artists").catch(() => null),
    ]);
    const followedPic = new Map<string, string>();
    for (const f of followRes?.artists || []) {
      const k = f.name.trim().toLowerCase();
      if (k && f.pictureUrl) followedPic.set(k, f.pictureUrl);
    }
    const avatarCache = readArtistAvatarCache();

    const seen = new Set<string>();
    const merged: { artistId?: string; name: string; pictureUrl?: string }[] =
      [];
    for (const a of statsRes?.topArtists || []) {
      const k = a.name.trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push({
        artistId: a.artistId,
        name: a.name,
        // Prefer real artist avatar (followed list or cached Deezer portrait) over track cover
        pictureUrl: followedPic.get(k) || avatarCache[k] || a.coverUrl,
      });
    }
    for (const f of followRes?.artists || []) {
      const k = f.name.trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push({
        artistId: f.artistId,
        name: f.name,
        pictureUrl: f.pictureUrl || avatarCache[k],
      });
    }
    const topSeeds = merged.slice(0, 8);
    setRadioSeeds(topSeeds);

    // Enrich any seed missing a real cached/followed artist portrait via Deezer
    const missing = topSeeds.filter((s) => {
      const k = s.name.trim().toLowerCase();
      return !followedPic.get(k) && !avatarCache[k];
    });
    if (missing.length === 0) return;

    const results = await Promise.allSettled(
      missing.map(async (seed) => {
        const profile = await invoke<ArtistProfile>("fetch_artist_profile", {
          artistId: seed.artistId || null,
          artistName: seed.name,
        });
        return {
          key: seed.name.trim().toLowerCase(),
          pictureUrl: profile.pictureUrl || "",
        };
      })
    );
    let updated = false;
    const nextCache = { ...avatarCache };
    for (const r of results) {
      if (r.status === "fulfilled" && r.value.pictureUrl) {
        nextCache[r.value.key] = r.value.pictureUrl;
        updated = true;
      }
    }
    if (updated) {
      writeArtistAvatarCache(nextCache);
      setRadioSeeds((prev) =>
        prev.map((s) => {
          const k = s.name.trim().toLowerCase();
          return nextCache[k] ? { ...s, pictureUrl: nextCache[k] } : s;
        })
      );
    }
  }, [config.serverUrl]);

  const handleStartRadio = async (seed: {
    artistId?: string;
    name: string;
  }) => {
    setStartingRadio(seed.name);
    try {
      const tracks = await invoke<TrackMetadata[]>("server_fetch_radio", {
        artistId: seed.artistId || null,
        artistName: seed.name,
        exclude: [],
        limit: 20,
      });
      if (!tracks.length) {
        showToast(`No radio tracks found for ${seed.name}`);
        return;
      }
      playTrack(tracks[0], tracks);
      showToast(`Playing ${seed.name} Radio`);
    } catch (e) {
      showToast(String(e));
    } finally {
      setStartingRadio(null);
    }
  };

  const loadCommunity = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setCommunity(null);
      return;
    }
    try {
      const [data] = await Promise.all([
        invoke<CommunityFeedResponse>("server_fetch_community_feed"),
        refreshServerTracks(),
      ]);
      setCommunity(data);
    } catch {
      // silent if offline or older server
    }
  }, [config.serverUrl, refreshServerTracks]);

  useEffect(() => {
    void loadCommunity();
    void loadRadioSeeds();
  }, [loadCommunity, loadRadioSeeds]);

  const toMeta = (t: CommunityTrack): TrackMetadata => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album || "Single",
    durationMs: t.durationMs || 0,
    coverUrl: t.coverUrl ?? null,
    localCoverPath: null,
    localAudioPath: null,
    releaseDate: null,
    spotifyUrl: null,
    isLiked: library.savedTracks.some((s) => s.id === t.id),
    addedAt: t.uploadedAt || Date.now(),
  });

  const handleSaveCommunityPlaylist = async (pl: CommunityPlaylist) => {
    await saveImportedPlaylist(
      {
        id: `comm_${pl.ownerId}_${pl.id}`,
        name: pl.name,
        description: pl.description || `Shared by ${pl.ownerName}`,
        owner: pl.ownerName,
        coverUrl: pl.coverUrl,
        localCoverPath: null,
        spotifyUrl: null,
        sourceType: "custom",
        isPublic: true,
        tracks: pl.tracks,
        importedAt: Date.now(),
      },
      false
    );
    showToast(`Saved "${pl.name}" from ${pl.ownerName}`);
  };

  const handleImportDeezer = async (id: string, kind: "playlist" | "album") => {
    setActiveView("collection");
    await fetchImportPreview(`deezer:${kind}:${id}`);
  };

  const [playingAlbumId, setPlayingAlbumId] = useState<string | null>(null);

  const handlePlayDeezerAlbum = async (
    e: React.MouseEvent,
    id: string,
    name: string
  ) => {
    e.stopPropagation();
    if (playingAlbumId === id) return;
    setPlayingAlbumId(id);
    try {
      const album = await invoke<import("../types/music").PlaylistMetadata>(
        "spotify_import_from_url",
        { input: `deezer:album:${id}` }
      );
      if (album.tracks?.length > 0) {
        playTrack(album.tracks[0], album.tracks);
        if (album.tracks.length === 1) {
          void fillQueueFromRadio(album.tracks[0]);
        }
      } else {
        showToast(`No tracks found in "${name}"`);
      }
    } catch (err) {
      showToast(`Could not play "${name}": ${String(err)}`);
    } finally {
      setPlayingAlbumId((cur) => (cur === id ? null : cur));
    }
  };

  // Hero featured track: active playing track, else #1 Morocco, else #1 Trending
  const heroTrack =
    currentTrack ??
    homeFeed.moroccoTracks[0] ??
    homeFeed.trendingTracks[0] ??
    null;
  const heroQueue =
    heroTrack && homeFeed.moroccoTracks.some((t) => t.id === heroTrack.id)
      ? homeFeed.moroccoTracks
      : heroTrack && homeFeed.trendingTracks.some((t) => t.id === heroTrack.id)
      ? homeFeed.trendingTracks
      : heroTrack
      ? [heroTrack]
      : [];
  const heroCover = heroTrack
    ? resolveImageSrc(heroTrack.localCoverPath, heroTrack.coverUrl) ??
      heroTrack.coverUrl
    : null;
  const ambientRgb = useDominantColor(heroCover);
  const heroLiked = heroTrack
    ? library.savedTracks.some((t) => t.id === heroTrack.id)
    : false;
  const heroIsNowPlaying = Boolean(
    currentTrack && heroTrack?.id === currentTrack.id
  );

  // Split Top Charts source (Top 5 Morocco or Trending)
  const chartTracks =
    homeFeed.moroccoTracks.length > 0
      ? homeFeed.moroccoTracks.slice(0, 5)
      : homeFeed.trendingTracks.slice(0, 5);
  const chartFullList =
    homeFeed.moroccoTracks.length > 0
      ? homeFeed.moroccoTracks
      : homeFeed.trendingTracks;

  const renderTrackCard = (
    track: TrackMetadata,
    list: TrackMetadata[],
    rank?: number
  ) => {
    const liked = library.savedTracks.some((t) => t.id === track.id);
    const onVps = Boolean(serverTracks[track.id]);
    const isCurrent = currentTrack?.id === track.id;
    const prep = getTrackPrepMeta(
      downloads[track.id],
      preparingStreamId === track.id
    );

    return (
      <div
        key={track.id}
        onContextMenu={(e) => openTrackContextMenu(e, track, { queue: list })}
        className="group w-[182px] shrink-0 p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-3"
      >
        <div className="relative overflow-hidden rounded-lg">
          <button
            onClick={() => playTrack(track, list)}
            className="w-full block cursor-pointer"
          >
            <CoverImage
              localPath={track.localCoverPath}
              remoteUrl={track.coverUrl}
              alt={track.title}
              className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
              iconSize={28}
            />
          </button>

          {prep.active ? (
            <TrackStagePill
              label={prep.shortLabel}
              className="absolute top-2 left-2"
            />
          ) : (
            rank !== undefined && (
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-sm text-[10px] font-bold text-white tabular-nums">
                #{rank + 1}
              </span>
            )
          )}

          {onVps && !prep.active && (
            <span
              title="Ready to stream from Mazzi Server"
              className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 backdrop-blur-sm text-sky-400 flex items-center justify-center"
            >
              <Cloud size={12} />
            </span>
          )}

          {/* Floating Play FAB with Circular Progress Ring while loading/converting */}
          <div
            className={`absolute bottom-2 right-2 w-11 h-11 transition-all duration-200 ${
              prep.active || (isCurrent && isPlaying)
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0"
            }`}
          >
            <button
              onClick={() =>
                isCurrent ? togglePlayPause() : playTrack(track, list)
              }
              title={
                prep.active
                  ? prep.stageLabel
                  : isCurrent && isPlaying
                  ? `Pause ${track.title}`
                  : `Play ${track.title}`
              }
              aria-label={
                prep.active
                  ? prep.stageLabel
                  : isCurrent && isPlaying
                  ? `Pause ${track.title}`
                  : `Play ${track.title}`
              }
              className={`relative w-11 h-11 rounded-full flex items-center justify-center shadow-2xl shadow-black/60 cursor-pointer transition-transform ${
                prep.active
                  ? "bg-black/80 backdrop-blur-md text-accent"
                  : "bg-accent hover:bg-accent-hover text-black hover:scale-105"
              }`}
            >
              {prep.active ? (
                <>
                  <TrackProgressRing
                    size={44}
                    strokeWidth={3}
                    percent={prep.percent}
                    indeterminate={prep.indeterminate}
                    className="absolute inset-0"
                  />
                  <span className="text-[10px] font-bold tabular-nums">
                    {prep.indeterminate ? "…" : `${prep.percent}%`}
                  </span>
                </>
              ) : isCurrent && isPlaying ? (
                <>
                  <span className="group-hover:hidden flex items-end gap-[2.5px] h-4">
                    <span className="eq-bar !bg-black !h-4" />
                    <span className="eq-bar !bg-black !h-4" />
                    <span className="eq-bar !bg-black !h-4" />
                  </span>
                  <Pause
                    size={19}
                    className="hidden group-hover:block fill-black"
                  />
                </>
              ) : (
                <Play size={19} className="fill-black ml-0.5" />
              )}
            </button>
          </div>

          {prep.active && (
            <TrackProgressBar
              percent={prep.percent}
              indeterminate={prep.indeterminate}
              className="absolute bottom-0 left-0 right-0 rounded-none bg-black/45 h-[3px]"
            />
          )}
        </div>

        <div className="flex items-start justify-between gap-2 min-w-0">
          <button
            onClick={() => playTrack(track, list)}
            className="text-left min-w-0 flex-1 cursor-pointer"
          >
            <div
              className={`text-sm font-bold truncate ${
                isCurrent ? "text-accent" : "text-white"
              }`}
            >
              {track.title}
            </div>
            <div className="text-xs text-zinc-400 truncate mt-0.5">
              {track.artist}
            </div>
          </button>
          <div className="flex items-center shrink-0">
            <AddToPlaylistMenu
              track={track}
              iconSize={14}
              className="p-1 opacity-0 group-hover:opacity-100"
            />
            <button
              onClick={() => void toggleLikeTrack(track)}
              title={liked ? "Unlike" : "Save to Liked Songs"}
              className={`p-1 shrink-0 transition-opacity cursor-pointer ${
                liked
                  ? "opacity-100 text-accent"
                  : "opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white"
              }`}
            >
              <LikeHeart liked={liked} size={14} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const [recentContexts, setRecentContexts] = useState<RecentContext[]>(() =>
    getRecentContexts()
  );

  useEffect(() => {
    const sync = () => setRecentContexts(getRecentContexts());
    window.addEventListener("mazzi:recent-contexts-changed", sync);
    return () =>
      window.removeEventListener("mazzi:recent-contexts-changed", sync);
  }, []);

  // Build up to 6 Spotify-style Quick-Pick tiles:
  // 1. Recent playlists / Liked Songs / Radio Stations you actually opened
  // 2. Remaining slots filled with your Library playlists -> your Radio Seeds -> Community/Mazzi playlists
  //    (Deezer global charts ONLY if literally nothing else exists)
  const quickPickItems = (() => {
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const items: RecentContext[] = [];
    const push = (item: RecentContext) => {
      const titleKey = `${item.kind === "radio" ? "radio" : "pl"}::${item.title.trim().toLowerCase()}`;
      if (seenIds.has(item.id) || seenTitles.has(titleKey) || items.length >= 6) {
        return;
      }
      seenIds.add(item.id);
      seenTitles.add(titleKey);
      items.push(item);
    };

    for (const rc of recentContexts) {
      if (rc.kind === "playlist" && rc.playlistId) {
        const livePl = library.playlists.find((p) => p.id === rc.playlistId);
        if (!livePl) continue;
        push({
          ...rc,
          title: livePl.name,
          coverUrl: livePl.coverUrl ?? livePl.tracks[0]?.coverUrl ?? rc.coverUrl,
          localCoverPath: livePl.localCoverPath ?? rc.localCoverPath,
        });
      } else if (rc.kind === "radio" && rc.artistName) {
        const liveSeed = radioSeeds.find(
          (s) =>
            s.name.trim().toLowerCase() === rc.artistName!.trim().toLowerCase()
        );
        push({
          ...rc,
          coverUrl: liveSeed?.pictureUrl || rc.coverUrl,
        });
      } else {
        push(rc);
      }
    }

    push({
      id: "liked",
      kind: "liked",
      title: "Liked Songs",
      coverUrl: null,
      lastPlayedAt: 0,
    });

    for (const pl of library.playlists) {
      push({
        id: `pl:${pl.id}`,
        kind: "playlist",
        title: pl.name,
        coverUrl: pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
        localCoverPath: pl.localCoverPath ?? null,
        playlistId: pl.id,
        lastPlayedAt: 0,
      });
    }

    for (const seed of radioSeeds) {
      push({
        id: `radio:${seed.name.trim().toLowerCase()}`,
        kind: "radio",
        title: `${seed.name} Radio`,
        coverUrl: seed.pictureUrl ?? null,
        artistName: seed.name,
        artistId: seed.artistId,
        lastPlayedAt: 0,
      });
    }

    for (const pl of community?.publicPlaylists ?? []) {
      push({
        id: `community_${pl.ownerId}_${pl.id}`,
        kind: "community",
        title: pl.name,
        coverUrl: pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
        lastPlayedAt: 0,
      });
    }

    return items;
  })();

  const quickFallbackDeezer =
    quickPickItems.length < 6
      ? homeFeed.topPlaylists.slice(0, 6 - quickPickItems.length)
      : [];

  return (
    <div
      className="min-h-full px-6 pb-10 pt-2 space-y-8 transition-colors duration-500"
      style={{
        background: `linear-gradient(180deg, rgba(${ambientRgb}, 0.16) 0%, #141210 360px, #141210 100%)`,
      }}
    >
      {/* Greeting Header */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          {getGreeting()}
        </h1>
        <button
          onClick={() => {
            void loadHomeFeed();
            void loadTasteFeeds();
            void loadCommunity();
            void loadRadioSeeds();
          }}
          disabled={isLoadingHome}
          title="Refresh charts"
          className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
        >
          {isLoadingHome ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <RefreshCw size={14} />
          )}
        </button>
      </div>

      {/* Featured Hero Banner (inspired by Design #2 + Adaptive Ambient Glow) */}
      {heroTrack && (
        <section
          className="relative overflow-hidden rounded-2xl ring-1 ring-white/[0.08] p-5 @xl:p-7 flex flex-col @xl:flex-row items-start @xl:items-center justify-between gap-5 @xl:gap-6"
          style={{
            background: `linear-gradient(135deg, rgba(${ambientRgb}, 0.34) 0%, rgba(20, 18, 16, 0.92) 68%)`,
          }}
        >
          <div className="space-y-3 min-w-0 flex-1 z-10 w-full">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 text-[10px] font-bold uppercase tracking-widest text-white/90">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              {heroIsNowPlaying ? "Now Playing" : "Featured #1"}
            </span>
            <div>
              <h2 className="text-2xl @xl:text-4xl font-extrabold tracking-tight text-white truncate">
                {heroTrack.title}
              </h2>
              <p className="text-sm @xl:text-base text-zinc-200/80 mt-1 truncate">
                <button
                  onClick={() =>
                    void openArtist({
                      id: heroTrack.artistId,
                      name: heroTrack.artist,
                    })
                  }
                  className="hover:underline hover:text-white cursor-pointer"
                >
                  {heroTrack.artist}
                </button>
                {heroTrack.album ? ` · ${heroTrack.album}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                onClick={() => playTrack(heroTrack, heroQueue)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover hover:scale-[1.03] active:scale-[0.98] text-black text-sm font-bold shadow-xl shadow-black/40 transition-all cursor-pointer"
              >
                <Play size={16} className="fill-black ml-0.5" />
                {heroIsNowPlaying && isPlaying ? "Playing" : "Listen Now"}
              </button>
              <button
                onClick={() => void toggleLikeTrack(heroTrack)}
                title={heroLiked ? "Unlike" : "Save to Liked Songs"}
                className="w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <LikeHeart
                  liked={heroLiked}
                  size={18}
                  className={heroLiked ? "text-accent" : ""}
                />
              </button>
              <AddToPlaylistMenu
                track={heroTrack}
                iconSize={18}
                className="w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center"
              />
            </div>
          </div>

          <button
            onClick={() => playTrack(heroTrack, heroQueue)}
            className="group relative shrink-0 cursor-pointer"
          >
            <CoverImage
              localPath={heroTrack.localCoverPath}
              remoteUrl={heroTrack.coverUrl}
              alt={heroTrack.title}
              className="w-32 h-32 @xl:w-44 @xl:h-44 rounded-xl shadow-2xl shadow-black/70 ring-1 ring-white/10 group-hover:scale-[1.03] transition-transform"
              iconSize={48}
            />
          </button>
        </section>
      )}

      {/* Quick-Pick Hero Grid (2x3 Spotify-style recent playlists & radio stations) */}
      <div className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3 gap-3">
        {quickPickItems.map((item) => {
          const isLiked = item.kind === "liked";
          const isRadio = item.kind === "radio";
          const livePl =
            item.kind === "playlist" && item.playlistId
              ? library.playlists.find((p) => p.id === item.playlistId)
              : undefined;
          const communityPl =
            item.kind === "community"
              ? (community?.publicPlaylists ?? []).find(
                  (p) => `community_${p.ownerId}_${p.id}` === item.id
                )
              : undefined;

          const handleOpen = () => {
            if (isLiked) {
              setActiveView("liked");
            } else if (item.kind === "playlist" && item.playlistId) {
              setActiveView("playlist", item.playlistId);
            } else if (isRadio && item.artistName) {
              void openRadioMix({
                artistId: item.artistId ?? null,
                artistName: item.artistName,
                pictureUrl: item.coverUrl ?? null,
              });
            } else if (communityPl) {
              const isOfficial =
                communityPl.sourceType === "official" ||
                communityPl.ownerId === "admin";
              openPlaylistPreview({
                id: item.id,
                name: communityPl.name,
                description: isOfficial
                  ? "Official playlist curated by Mazzi"
                  : `Public playlist by ${communityPl.ownerName}`,
                owner: isOfficial ? "Mazzi" : communityPl.ownerName,
                coverUrl:
                  communityPl.coverUrl ??
                  communityPl.tracks[0]?.coverUrl ??
                  null,
                localCoverPath: null,
                spotifyUrl: null,
                sourceType: isOfficial ? "official" : "custom",
                isPublic: true,
                tracks: communityPl.tracks.map((t) => ({ ...t })),
                importedAt: Date.now(),
              });
            }
          };

          const canPlayDirect =
            (isLiked && library.savedTracks.length > 0) ||
            (Boolean(livePl) && (livePl?.tracks.length ?? 0) > 0) ||
            (Boolean(communityPl) && (communityPl?.tracks.length ?? 0) > 0) ||
            (isRadio && Boolean(item.artistName));

          const handlePlay = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (isLiked && library.savedTracks.length > 0) {
              playTrack(library.savedTracks[0], library.savedTracks);
            } else if (livePl && livePl.tracks.length > 0) {
              playTrack(livePl.tracks[0], livePl.tracks);
            } else if (communityPl && communityPl.tracks.length > 0) {
              playTrack(communityPl.tracks[0], communityPl.tracks);
            } else if (isRadio && item.artistName) {
              void handleStartRadio({
                artistId: item.artistId ?? undefined,
                name: item.artistName,
              });
            }
          };

          const isStartingThisRadio =
            isRadio && Boolean(item.artistName) && startingRadio === item.artistName;

          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={handleOpen}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleOpen();
                }
              }}
              className="group relative h-14 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 overflow-hidden flex items-center gap-3.5 pr-4 transition-colors cursor-pointer text-left"
            >
              {isLiked ? (
                <div className="w-14 h-14 bg-gradient-to-br from-accent via-[#EA580C] to-[#BE123C] flex items-center justify-center shrink-0">
                  <Heart size={20} className="text-white fill-white" />
                </div>
              ) : (
                <div className="relative w-14 h-14 shrink-0">
                  <CoverImage
                    localPath={item.localCoverPath ?? null}
                    remoteUrl={item.coverUrl}
                    alt={item.title}
                    className="w-14 h-14 rounded-none"
                    iconSize={18}
                  />
                  {isRadio && (
                    <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-accent text-black flex items-center justify-center shadow">
                      <Radio size={9} />
                    </span>
                  )}
                </div>
              )}
              <span className="text-sm font-bold text-white truncate flex-1">
                {item.title}
              </span>
              {canPlayDirect && (
                <button
                  type="button"
                  disabled={isStartingThisRadio}
                  aria-label={`Play ${item.title}`}
                  title={`Play ${item.title}`}
                  onClick={handlePlay}
                  className={`w-9 h-9 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-lg shadow-black/40 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 shrink-0 cursor-pointer disabled:opacity-100 ${
                    isStartingThisRadio
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                  }`}
                >
                  {isStartingThisRadio ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Play size={15} className="fill-black ml-0.5" />
                  )}
                </button>
              )}
            </div>
          );
        })}

        {quickFallbackDeezer.map((pl) => (
          <button
            key={pl.id}
            onClick={() => void handleImportDeezer(pl.id, "playlist")}
            className="group relative h-14 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/[0.03] overflow-hidden flex items-center gap-3.5 pr-4 transition-colors cursor-pointer text-left"
          >
            <CoverImage
              remoteUrl={pl.coverUrl}
              alt={pl.name}
              className="w-14 h-14 rounded-none"
              iconSize={18}
            />
            <span className="text-sm font-bold text-white truncate flex-1">
              {pl.name}
            </span>
            <span className="w-9 h-9 rounded-full bg-accent text-black flex items-center justify-center shadow-lg shadow-black/40 opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 group-active:scale-90 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 shrink-0">
              <Play size={15} className="fill-black ml-0.5" />
            </span>
          </button>
        ))}
      </div>

      {/* Loading Skeleton */}
      {isLoadingHome &&
        homeFeed.trendingTracks.length === 0 &&
        homeFeed.moroccoTracks.length === 0 && (
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="w-[182px] shrink-0 p-3.5 rounded-xl bg-card mazzi-shimmer space-y-3"
              >
                <div className="w-full aspect-square rounded-lg bg-white/10" />
                <div className="h-3.5 w-3/4 rounded bg-white/10" />
                <div className="h-3 w-1/2 rounded bg-white/10" />
              </div>
            ))}
          </div>
        )}

      {/* Offline / Empty Charts Fallback */}
      {!isLoadingHome &&
        homeFeed.trendingTracks.length === 0 &&
        homeFeed.moroccoTracks.length === 0 &&
        homeFeed.topPlaylists.length === 0 && (
          <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-white">
              Could not load charts right now
            </p>
            <p className="text-xs text-zinc-400">
              You may be offline or the catalog service is temporarily unreachable.
            </p>
            <button
              onClick={() => void loadHomeFeed()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        )}

      {/* Split Section: Top Songs on Mazzi (Left) + Top Playlists on Mazzi 2x3 Tiles (Right) */}
      {(() => {
        const hasMazziTopSongs = Boolean(
          community && community.mostPlayed.length > 0
        );
        const topSongsQueue = hasMazziTopSongs
          ? community!.mostPlayed.map(toMeta)
          : chartFullList;
        const topSongsRows = hasMazziTopSongs
          ? topSongsQueue.slice(0, 5)
          : chartTracks;
        const playCountById = new Map<string, number>();
        if (hasMazziTopSongs) {
          for (const ct of community!.mostPlayed) {
            playCountById.set(ct.id, ct.playCount);
          }
        }

        const mazziPlaylists = [...(community?.publicPlaylists ?? [])]
          .sort((a, b) => {
            const aOfficial =
              a.sourceType === "official" || a.ownerId === "admin" ? 1 : 0;
            const bOfficial =
              b.sourceType === "official" || b.ownerId === "admin" ? 1 : 0;
            if (aOfficial !== bOfficial) return bOfficial - aOfficial;
            if ((b.likesCount ?? 0) !== (a.likesCount ?? 0)) {
              return (b.likesCount ?? 0) - (a.likesCount ?? 0);
            }
            return b.trackCount - a.trackCount;
          })
          .slice(0, 6);
        const hasMazziPlaylists = mazziPlaylists.length > 0;

        if (
          topSongsRows.length === 0 &&
          !hasMazziPlaylists &&
          homeFeed.topPlaylists.length === 0
        ) {
          return null;
        }

        return (
          <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-6 items-start">
            {/* Top Songs on Mazzi (falls back to Deezer Top Charts when offline/empty) */}
            {topSongsRows.length > 0 && (
              <section className="@3xl:col-span-7 space-y-3">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  {hasMazziTopSongs ? "Top Songs on Mazzi" : "Top Charts"}
                </h2>
                <div className="rounded-2xl bg-card ring-1 ring-white/[0.04] p-2 space-y-1">
                  {topSongsRows.map((track, idx) => {
                    const isCurrent = currentTrack?.id === track.id;
                    const liked = library.savedTracks.some(
                      (t) => t.id === track.id
                    );
                    const onVps = Boolean(serverTracks[track.id]);
                    const plays = playCountById.get(track.id);
                    return (
                      <div
                        key={track.id}
                        onContextMenu={(e) =>
                          openTrackContextMenu(e, track, {
                            queue: topSongsQueue,
                          })
                        }
                        className={`group flex items-center gap-3 px-3 py-2 rounded-xl transition-all ${
                          isCurrent
                            ? "bg-accent/15 ring-1 ring-accent/30"
                            : "hover:bg-white/[0.06]"
                        }`}
                      >
                        <button
                          onClick={() => playTrack(track, topSongsQueue)}
                          className="w-6 text-center text-xs font-bold tabular-nums text-zinc-500 group-hover:text-white cursor-pointer shrink-0"
                        >
                          {isCurrent && isPlaying ? (
                            <span className="inline-flex items-end gap-[2px] h-3 group-hover:hidden">
                              <span className="eq-bar" />
                              <span className="eq-bar" />
                              <span className="eq-bar" />
                            </span>
                          ) : (
                            <span
                              className={`group-hover:hidden ${
                                isCurrent ? "text-accent" : ""
                              }`}
                            >
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <Play
                            size={13}
                            className="hidden group-hover:inline-block fill-current"
                          />
                        </button>

                        <button
                          onClick={() => playTrack(track, topSongsQueue)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <CoverImage
                            localPath={track.localCoverPath}
                            remoteUrl={track.coverUrl}
                            alt={track.title}
                            className="w-10 h-10 rounded-md"
                            iconSize={16}
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-semibold truncate ${
                                isCurrent ? "text-accent" : "text-white"
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                              {onVps && (
                                <Cloud
                                  size={10}
                                  className="text-sky-400 shrink-0"
                                />
                              )}
                              <span
                                role="link"
                                tabIndex={0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openArtist({
                                    id: track.artistId,
                                    name: track.artist,
                                  });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.stopPropagation();
                                    void openArtist({
                                      id: track.artistId,
                                      name: track.artist,
                                    });
                                  }
                                }}
                                className="truncate hover:underline hover:text-white cursor-pointer"
                              >
                                {track.artist}
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {typeof plays === "number" && plays > 0 && (
                            <span className="hidden sm:inline-flex text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300 tabular-nums mr-1">
                              {plays}×
                            </span>
                          )}
                          {track.durationMs > 0 && (
                            <span className="text-xs text-zinc-400 tabular-nums mr-1.5">
                              {formatDurationMs(track.durationMs)}
                            </span>
                          )}
                          <AddToPlaylistMenu
                            track={track}
                            iconSize={14}
                            className="opacity-0 group-hover:opacity-100"
                          />
                          <button
                            onClick={() => void toggleLikeTrack(track)}
                            title={liked ? "Unlike" : "Save to Liked Songs"}
                            className={`p-1.5 transition-opacity cursor-pointer ${
                              liked
                                ? "text-accent opacity-100"
                                : "text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            <LikeHeart liked={liked} size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Top Playlists on Mazzi (Official + Community; falls back to Deezer only when empty/offline) */}
            {(hasMazziPlaylists || homeFeed.topPlaylists.length > 0) && (
              <section className="@3xl:col-span-5 space-y-3">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  {hasMazziPlaylists ? "Top Playlists on Mazzi" : "Playlists"}
                </h2>
                <div className="grid grid-cols-1 @sm:grid-cols-2 gap-3">
                  {hasMazziPlaylists
                    ? mazziPlaylists.map((pl) => {
                        const isOfficial =
                          pl.sourceType === "official" ||
                          pl.ownerId === "admin";
                        const handleOpen = () =>
                          openPlaylistPreview({
                            id: `community_${pl.ownerId}_${pl.id}`,
                            name: pl.name,
                            description: isOfficial
                              ? "Official playlist curated by Mazzi"
                              : `Public playlist by ${pl.ownerName}`,
                            owner: isOfficial ? "Mazzi" : pl.ownerName,
                            coverUrl:
                              pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
                            localCoverPath: null,
                            spotifyUrl: null,
                            sourceType: isOfficial ? "official" : "custom",
                            isPublic: true,
                            tracks: pl.tracks.map((t) => ({ ...t })),
                            importedAt: Date.now(),
                          });
                        return (
                          <div
                            key={`${pl.ownerId}-${pl.id}`}
                            role="button"
                            tabIndex={0}
                            onClick={handleOpen}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                handleOpen();
                              }
                            }}
                            className="group relative h-[92px] rounded-xl overflow-hidden bg-card ring-1 ring-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 text-left cursor-pointer"
                          >
                            <CoverImage
                              remoteUrl={
                                pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null
                              }
                              alt={pl.name}
                              className="absolute inset-0 w-full h-full rounded-none opacity-65 group-hover:opacity-80 group-hover:scale-105 transition-all duration-300"
                              iconSize={28}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
                            {isOfficial && (
                              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-full bg-accent/90 text-black text-[9px] font-extrabold uppercase tracking-wider">
                                Mazzi
                              </span>
                            )}
                            <div className="relative h-full p-3 flex flex-col justify-end">
                              <div className="text-xs font-bold text-white truncate">
                                {pl.name}
                              </div>
                              <div className="text-[10px] text-zinc-300/85 truncate mt-0.5">
                                {isOfficial ? "by Mazzi" : `by ${pl.ownerName}`}{" "}
                                · {pl.trackCount} songs
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={`Play ${pl.name}`}
                              title={`Play ${pl.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (pl.tracks.length > 0) {
                                  playTrack(pl.tracks[0], pl.tracks);
                                }
                              }}
                              className="absolute top-2 right-2 w-7 h-7 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-lg shadow-black/40 opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer"
                            >
                              <Play size={13} className="fill-black ml-0.5" />
                            </button>
                          </div>
                        );
                      })
                    : homeFeed.topPlaylists.slice(0, 6).map((pl) => (
                        <button
                          key={pl.id}
                          onClick={() =>
                            void handleImportDeezer(pl.id, "playlist")
                          }
                          className="group relative h-[92px] rounded-xl overflow-hidden bg-card ring-1 ring-white/[0.05] text-left cursor-pointer"
                        >
                          <CoverImage
                            remoteUrl={pl.coverUrl}
                            alt={pl.name}
                            className="absolute inset-0 w-full h-full rounded-none opacity-65 group-hover:opacity-80 group-hover:scale-105 transition-all duration-300"
                            iconSize={28}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
                          <div className="relative h-full p-3 flex flex-col justify-end">
                            <div className="text-xs font-bold text-white truncate">
                              {pl.name}
                            </div>
                            <div className="text-[10px] text-zinc-300/85 truncate mt-0.5">
                              {pl.totalTracks} songs
                            </div>
                          </div>
                          <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-accent text-black flex items-center justify-center shadow-lg shadow-black/40 opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 group-active:scale-90 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0">
                            <Play size={13} className="fill-black ml-0.5" />
                          </span>
                        </button>
                      ))}
                </div>
              </section>
            )}
          </div>
        );
      })()}

      {/* New Releases · Popular in Morocco Carousel */}
      {homeFeed.moroccoNewReleases && homeFeed.moroccoNewReleases.length > 0 && (
        <CarouselSection
          title="New Releases in Morocco"
          subtitle="Latest drops from artists trending in Morocco"
        >
          {homeFeed.moroccoNewReleases.slice(0, 20).map((al) => {
            const typeLabel =
              al.recordType === "single"
                ? "Single"
                : al.recordType === "ep"
                ? "EP"
                : al.recordType === "album"
                ? "Album"
                : al.recordType === "compile"
                ? "Compilation"
                : null;
            return (
              <div
                key={al.id}
                role="button"
                tabIndex={0}
                onClick={() => void handleImportDeezer(al.id, "album")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void handleImportDeezer(al.id, "album");
                  }
                }}
                title={
                  al.releaseDate
                    ? `${al.name}${typeLabel ? ` (${typeLabel})` : ""} — Released ${al.releaseDate}`
                    : al.name
                }
                className="group w-[182px] shrink-0 text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={al.coverUrl}
                    alt={al.name}
                    className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                    iconSize={28}
                  />
                  {al.releaseDate && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10px] font-semibold text-zinc-200 tabular-nums">
                      {al.releaseDate}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => void handlePlayDeezerAlbum(e, al.id, al.name)}
                    title={`Play ${al.name}`}
                    aria-label={`Play ${al.name}`}
                    className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer ${
                      playingAlbumId === al.id
                        ? "opacity-100 translate-y-0"
                        : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                    }`}
                  >
                    {playingAlbumId === al.id ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <Play size={17} className="fill-black ml-0.5" />
                    )}
                  </button>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {al.name}
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {al.artist}
                    {typeLabel ? ` · ${typeLabel}` : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </CarouselSection>
      )}

      {/* Made For You (VPS Taste Engine) */}
      {forYouFeed.tracks.length > 0 && (
        <CarouselSection
          title="Made For You"
          subtitle={
            forYouFeed.seedArtists.length > 0
              ? `Based on ${forYouFeed.seedArtists
                  .slice(0, 3)
                  .map((a) => a.name)
                  .join(", ")}`
              : undefined
          }
        >
          {forYouFeed.tracks.slice(0, 14).map((t) =>
            renderTrackCard(t, forYouFeed.tracks)
          )}
        </CarouselSection>
      )}

      {/* Recently Played (VPS Synced) */}
      {recentTracks.length > 0 && (
        <CarouselSection title="Recently Played">
          {recentTracks.slice(0, 12).map((t) =>
            renderTrackCard(t, recentTracks)
          )}
        </CarouselSection>
      )}

      {/* Artist Radio Stations (Dynamic Artist Glow + 3-Artist Fan-Out Hover) */}
      {radioSeeds.length > 0 && (
        <CarouselSection
          title="Radio Stations"
          subtitle="Endless mixes inspired by your most listened & followed artists"
        >
          {radioSeeds.map((seed, idx) => (
            <RadioStationCard
              key={seed.artistId || seed.name}
              seed={seed}
              leftArtist={
                radioSeeds.length >= 3
                  ? radioSeeds[(idx + 1) % radioSeeds.length]
                  : null
              }
              rightArtist={
                radioSeeds.length >= 3
                  ? radioSeeds[(idx + 2) % radioSeeds.length]
                  : null
              }
              busy={startingRadio === seed.name}
              onOpen={() =>
                void openRadioMix({
                  artistId: seed.artistId ?? null,
                  artistName: seed.name,
                  pictureUrl: seed.pictureUrl ?? null,
                })
              }
              onPlay={() => void handleStartRadio(seed)}
            />
          ))}
        </CarouselSection>
      )}

      {/* (Most Played on Mazzi is now promoted to "Top Songs on Mazzi" above) */}

      {/* Official Mazzi Playlists (Curated by Admin) */}
      {(() => {
        const officialPlaylists = (community?.publicPlaylists ?? []).filter(
          (pl) => pl.sourceType === "official" || pl.ownerId === "admin"
        );
        if (officialPlaylists.length === 0) return null;
        return (
          <CarouselSection
            title="Mazzi Playlists"
            subtitle="Official playlists curated by Mazzi"
          >
            {officialPlaylists.map((pl) => (
              <div
                key={`mp-${pl.ownerId}-${pl.id}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (pl.tracks.length > 0) playTrack(pl.tracks[0], pl.tracks);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (pl.tracks.length > 0) playTrack(pl.tracks[0], pl.tracks);
                  }
                }}
                className="group w-[196px] shrink-0 text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-accent/20 transition-colors flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={pl.coverUrl}
                    localPath={null}
                    alt={pl.name}
                    className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                    iconSize={28}
                  />
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-extrabold uppercase tracking-wide shadow">
                    Mazzi
                  </span>
                  <button
                    type="button"
                    title="Save to my library"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleSaveCommunityPlaylist(pl);
                    }}
                    className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Plus size={15} />
                  </button>
                  <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 group-active:scale-90 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0">
                    <Play size={18} className="fill-black ml-0.5" />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {pl.name}
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    Mazzi · {pl.trackCount}{" "}
                    {pl.trackCount === 1 ? "song" : "songs"}
                  </div>
                </div>
              </div>
            ))}
          </CarouselSection>
        );
      })()}

      {/* Community: Public Playlists */}
      {(() => {
        const communityOnly = (community?.publicPlaylists ?? []).filter(
          (pl) => pl.sourceType !== "official" && pl.ownerId !== "admin"
        );
        if (communityOnly.length === 0) return null;
        return (
        <CarouselSection
          title="Community Playlists"
          subtitle="Public playlists shared by Friends & Family"
        >
          {communityOnly.map((pl) => (
            <div
              key={`cp-${pl.ownerId}-${pl.id}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (pl.tracks.length > 0) playTrack(pl.tracks[0], pl.tracks);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (pl.tracks.length > 0) playTrack(pl.tracks[0], pl.tracks);
                }
              }}
              className="group w-[196px] shrink-0 text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-3 cursor-pointer"
            >
              <div className="relative">
                <CoverImage
                  remoteUrl={pl.coverUrl}
                  localPath={null}
                  alt={pl.name}
                  className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                  iconSize={28}
                />
                <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-sky-300">
                  <Globe size={10} /> Public
                </span>
                <button
                  type="button"
                  title="Save to my library"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleSaveCommunityPlaylist(pl);
                  }}
                  className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <Plus size={15} />
                </button>
                <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                  <Play size={18} className="fill-black ml-0.5" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {pl.name}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  by{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openUserProfile(pl.ownerId);
                    }}
                    className="hover:underline hover:text-white cursor-pointer"
                  >
                    {pl.isMine ? "You" : pl.ownerName}
                  </button>{" "}
                  · {pl.trackCount} songs
                </div>
              </div>
            </div>
          ))}
        </CarouselSection>
        );
      })()}

      {/* Community: Fresh on Mazzi */}
      {community && community.recentlyAdded.length > 0 && (
        <CarouselSection
          title="Fresh on Mazzi"
          subtitle="Latest songs added to the server by your group"
        >
          {community.recentlyAdded.map((ct, idx) => {
            const queue = community.recentlyAdded.map(toMeta);
            const meta = queue[idx];
            return (
              <div
                key={`fr-${ct.id}`}
                role="button"
                tabIndex={0}
                onClick={() => playTrack(meta, queue)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    playTrack(meta, queue);
                  }
                }}
                className="group w-[182px] shrink-0 text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={ct.coverUrl ?? null}
                    localPath={null}
                    alt={ct.title}
                    className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                    iconSize={28}
                  />
                  <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 group-active:scale-90 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0">
                    <Play size={18} className="fill-black ml-0.5" />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {ct.title}
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {ct.artist}
                    {ct.uploadedByName ? ` · ${ct.uploadedByName}` : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </CarouselSection>
      )}

      {/* Trending Now Carousel */}
      {homeFeed.trendingTracks.length > 0 && (
        <CarouselSection title="Trending Now">
          {homeFeed.trendingTracks.slice(0, 12).map((t, i) =>
            renderTrackCard(t, homeFeed.trendingTracks, i)
          )}
        </CarouselSection>
      )}

      {/* Top Albums Carousel */}
      {homeFeed.topAlbums.length > 0 && (
        <CarouselSection title="Top Albums">
          {homeFeed.topAlbums.slice(0, 10).map((al) => (
            <div
              key={al.id}
              role="button"
              tabIndex={0}
              onClick={() => void handleImportDeezer(al.id, "album")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  void handleImportDeezer(al.id, "album");
                }
              }}
              className="group w-[182px] shrink-0 text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-3 cursor-pointer"
            >
              <div className="relative">
                <CoverImage
                  remoteUrl={al.coverUrl}
                  alt={al.name}
                  className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                  iconSize={28}
                />
                <button
                  type="button"
                  onClick={(e) => void handlePlayDeezerAlbum(e, al.id, al.name)}
                  title={`Play ${al.name}`}
                  aria-label={`Play ${al.name}`}
                  className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer ${
                    playingAlbumId === al.id
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                  }`}
                >
                  {playingAlbumId === al.id ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Play size={17} className="fill-black ml-0.5" />
                  )}
                </button>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {al.name}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  {al.artist}
                </div>
              </div>
            </div>
          ))}
        </CarouselSection>
      )}
    </div>
  );
}
