import {
  Clock,
  Cloud,
  Download,
  ExternalLink,
  Loader2,
  Play,
  X,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState, type MouseEvent } from "react";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { ArtistLinks } from "../components/ArtistLinks";
import { CoverImage } from "../components/CoverImage";
import { ExplicitBadge } from "../components/ExplicitBadge";
import { LikeHeart } from "../components/LikeHeart";
import { SearchViewSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import type { PlaylistMetadata } from "../types/music";
import { formatDurationMs } from "../utils/format";
import { setTrackDragData } from "../utils/trackDrag";
import { useShallow } from "zustand/react/shallow";

type SearchFilter = "all" | "songs" | "artists" | "albums" | "playlists";
const RECENT_SEARCHES_KEY = "mazzi.recentSearches";

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0).slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(items: string[]) {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items.slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function SearchView() {
  const {
    searchQuery,
    searchResults,
    isSearching,
    searchError,
    runSearch,
    library,
    toggleLikeTrack,
    playTrack,
    openArtist,
    openTrackContextMenu,
    fetchImportPreview,
    setActiveView,
    downloads,
    downloadTrack,
    serverTracks,
    currentTrack,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      searchQuery: s.searchQuery,
      searchResults: s.searchResults,
      isSearching: s.isSearching,
      searchError: s.searchError,
      runSearch: s.runSearch,
      library: s.library,
      toggleLikeTrack: s.toggleLikeTrack,
      playTrack: s.playTrack,
      openArtist: s.openArtist,
      openTrackContextMenu: s.openTrackContextMenu,
      fetchImportPreview: s.fetchImportPreview,
      setActiveView: s.setActiveView,
      downloads: s.downloads,
      downloadTrack: s.downloadTrack,
      serverTracks: s.serverTracks,
      currentTrack: s.currentTrack,
      showToast: s.showToast,
    }))
  );
  const [playingCardId, setPlayingCardId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [showAllSongs, setShowAllSongs] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || isSearching) return;
    setFilter("all");
    setShowAllSongs(false);
    setRecentSearches((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 8);
      saveRecentSearches(next);
      return next;
    });
  }, [searchResults]);

  const resolveCardInput = (
    url: string | null,
    fallbackId: string,
    kind: string
  ) => {
    if (fallbackId.startsWith("dz_")) {
      return `deezer:${kind}:${fallbackId}`;
    }
    if (fallbackId.startsWith("it_")) {
      return `itunes:${kind}:${fallbackId}`;
    }
    return url ?? `deezer:${kind}:${fallbackId}`;
  };

  const handleImportCard = async (
    url: string | null,
    fallbackId: string,
    kind: string
  ) => {
    setActiveView("collection");
    await fetchImportPreview(resolveCardInput(url, fallbackId, kind));
  };

  const handlePlayCard = async (
    e: MouseEvent,
    url: string | null,
    fallbackId: string,
    kind: string
  ) => {
    e.stopPropagation();
    if (playingCardId) return;
    setPlayingCardId(fallbackId);
    try {
      const meta = await invoke<PlaylistMetadata>("spotify_import_from_url", {
        input: resolveCardInput(url, fallbackId, kind),
      });
      if (meta.tracks?.length > 0) {
        playTrack(meta.tracks[0], meta.tracks);
      } else {
        showToast(`No tracks found in this ${kind}`);
      }
    } catch (err) {
      showToast(`Could not play ${kind}: ${String(err)}`);
    } finally {
      setPlayingCardId(null);
    }
  };

  const topTrack = searchResults.tracks[0];
  const artists = searchResults.artists ?? [];
  const hasResults =
    searchResults.tracks.length > 0 ||
    artists.length > 0 ||
    searchResults.albums.length > 0 ||
    searchResults.playlists.length > 0;

  return (
    <div className="px-6 pt-4 pb-10 space-y-8 max-w-6xl">
      {searchError && (
        <div className="rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
          {searchError}
        </div>
      )}

      {isSearching && !hasResults && <SearchViewSkeleton />}

      {!hasResults && !isSearching && !searchError && (
        <div className="rounded-2xl bg-card p-10 text-center space-y-5">
          <div className="space-y-2">
            <div className="text-base font-bold text-white">
              Find your favorite music
            </div>
            <p className="text-xs text-zinc-400">
              Press <span className="text-zinc-200 font-semibold">Ctrl+K</span>{" "}
              anytime to search songs, artists, albums, and playlists.
            </p>
          </div>
          {recentSearches.length > 0 && (
            <div className="max-w-lg mx-auto space-y-2.5 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={12} /> Recent searches
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentSearches([]);
                    saveRecentSearches([]);
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {recentSearches.map((q) => (
                  <span
                    key={q}
                    className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] hover:bg-white/[0.13] px-3 py-1.5 text-xs text-zinc-200 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => void runSearch(q)}
                      className="cursor-pointer"
                    >
                      {q}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${q}`}
                      onClick={() => {
                        setRecentSearches((prev) => {
                          const next = prev.filter((item) => item !== q);
                          saveRecentSearches(next);
                          return next;
                        });
                      }}
                      className="text-zinc-500 hover:text-white cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Category Filter Pills */}
      {hasResults && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: "All" },
              { id: "songs", label: "Songs", count: searchResults.tracks.length },
              { id: "artists", label: "Artists", count: artists.length },
              { id: "albums", label: "Albums", count: searchResults.albums.length },
              { id: "playlists", label: "Playlists", count: searchResults.playlists.length },
            ] as { id: SearchFilter; label: string; count?: number }[]
          )
            .filter((p) => p.id === "all" || (p.count ?? 0) > 0)
            .map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-accent text-black"
                      : "bg-white/[0.07] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
                  }`}
                >
                  {pill.label}
                  {pill.count !== undefined ? ` (${pill.count})` : ""}
                </button>
              );
            })}
        </div>
      )}

      {/* Top Result + Songs 2-Column Hero */}
      {topTrack && (filter === "all" || filter === "songs") && (
        <div
          className={
            filter === "all"
              ? "grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6"
              : "space-y-6"
          }
        >
          {/* Top Result Card */}
          {filter === "all" && (
          <section className="space-y-3">
            <h2 className="text-xl font-bold tracking-tight">Top result</h2>
            <div
              onContextMenu={(e) =>
                openTrackContextMenu(e, topTrack, {
                  queue: searchResults.tracks,
                })
              }
              className="group relative p-5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] transition-colors flex flex-col gap-4 h-[236px] justify-between"
            >
              <CoverImage
                remoteUrl={topTrack.coverUrl}
                alt={topTrack.title}
                className="w-24 h-24 rounded-lg shadow-xl shadow-black/50"
                iconSize={32}
              />
              <div className="min-w-0 pr-16">
                <div className="text-2xl font-extrabold text-white truncate">
                  {topTrack.title}
                </div>
                <div className="text-xs text-zinc-400 mt-1 flex items-center gap-2 truncate">
                  <span className="px-2 py-0.5 rounded-full bg-black/50 text-zinc-200 font-semibold">
                    Song
                  </span>
                  {topTrack.explicit && <ExplicitBadge />}
                  <ArtistLinks
                    artist={topTrack.artist}
                    artistId={topTrack.artistId}
                    trackId={topTrack.id}
                    enrich
                    onOpenArtist={openArtist}
                    className="block max-w-full"
                  />
                </div>
              </div>
              <div className="absolute bottom-5 right-5 flex items-center gap-2">
                <AddToPlaylistMenu
                  track={topTrack}
                  iconSize={18}
                  className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 text-zinc-200 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                />
                <button
                  onClick={() => playTrack(topTrack, searchResults.tracks)}
                  title={`Play ${topTrack.title}`}
                  className="w-12 h-12 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-2xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer"
                >
                  <Play size={20} className="fill-black ml-0.5" />
                </button>
              </div>
            </div>
          </section>
          )}

          {/* Songs List */}
          <section className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight">Songs</h2>
              {filter === "all" && searchResults.tracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllSongs((v) => !v)}
                  className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
                >
                  {showAllSongs
                    ? "Show less"
                    : `See all ${searchResults.tracks.length} songs`}
                </button>
              )}
            </div>
            <div className="space-y-1">
              {(filter === "songs" || showAllSongs
                ? searchResults.tracks
                : searchResults.tracks.slice(0, 5)
              ).map((track) => {
                const liked = library.savedTracks.some(
                  (t) => t.id === track.id
                );
                const onVps = Boolean(serverTracks[track.id]);
                const isCurrent = currentTrack?.id === track.id;
                const dl = downloads[track.id];
                const busy =
                  dl &&
                  (dl.status === "searching" ||
                    dl.status === "downloading" ||
                    dl.status === "processing");
                const savedTrack = library.savedTracks.find(
                  (t) => t.id === track.id
                );

                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "copy";
                      setTrackDragData(e, track);
                    }}
                    onContextMenu={(e) =>
                      openTrackContextMenu(e, track, {
                        queue: searchResults.tracks,
                      })
                    }
                    className={`group flex items-center justify-between gap-3 px-3 py-2 rounded-lg transition-colors cursor-grab active:cursor-grabbing ${
                      isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        onClick={() => playTrack(track, searchResults.tracks)}
                        className="shrink-0 cursor-pointer"
                      >
                        <CoverImage
                          remoteUrl={track.coverUrl}
                          alt={track.title}
                          className="w-10 h-10 rounded"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => playTrack(track, searchResults.tracks)}
                          className={`block max-w-full text-left text-sm font-semibold truncate cursor-pointer ${
                            isCurrent ? "text-accent" : "text-white"
                          }`}
                        >
                          {track.title}
                        </button>
                        <div className="flex items-center gap-1.5 min-w-0">
                          {track.explicit && <ExplicitBadge />}
                          <ArtistLinks
                            artist={track.artist}
                            artistId={track.artistId}
                            trackId={track.id}
                            enrich
                            onOpenArtist={openArtist}
                            className="block min-w-0 max-w-full text-xs text-zinc-400"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onVps && !savedTrack?.localAudioPath && (
                        <span
                          title="Available on Mazzi Server"
                          className="inline-flex items-center justify-center p-1 rounded-full bg-sky-500/15 text-sky-400"
                        >
                          <Cloud size={11} />
                        </span>
                      )}
                      {savedTrack?.localAudioPath ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/15 text-accent font-medium">
                          Local
                        </span>
                      ) : (
                        <button
                          disabled={Boolean(busy)}
                          onClick={() => void downloadTrack(track, true)}
                          title="Download & save to Liked Songs"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] hover:bg-accent hover:text-black text-[11px] font-medium text-zinc-300 transition-colors cursor-pointer disabled:opacity-70"
                        >
                          {busy ? (
                            <>
                              <Loader2 size={11} className="animate-spin" />
                              {dl.status === "downloading"
                                ? `${Math.round(dl.percent)}%`
                                : "..."}
                            </>
                          ) : (
                            <Download size={12} />
                          )}
                        </button>
                      )}
                      <AddToPlaylistMenu
                        track={track}
                        iconSize={15}
                        className="opacity-0 group-hover:opacity-100"
                      />
                      <button
                        onClick={() => void toggleLikeTrack(track)}
                        title={liked ? "Unlike" : "Save to Liked Songs"}
                        className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <LikeHeart
                          liked={liked}
                          size={15}
                          className={liked ? "text-accent" : ""}
                        />
                      </button>
                      {track.spotifyUrl && (
                        <button
                          onClick={() => void openUrl(track.spotifyUrl!)}
                          title="Open link"
                          className="p-1.5 text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <ExternalLink size={14} />
                        </button>
                      )}
                      <span className="text-xs text-zinc-400 tabular-nums w-10 text-right">
                        {track.durationMs > 0
                          ? formatDurationMs(track.durationMs)
                          : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Artists */}
      {artists.length > 0 && (filter === "all" || filter === "artists") && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Artists</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {artists.slice(0, 6).map((artist) => (
              <button
                key={artist.id}
                onClick={() =>
                  void openArtist({ id: artist.id, name: artist.name })
                }
                className="group text-center p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] flex flex-col items-center gap-3 transition-colors cursor-pointer"
              >
                <CoverImage
                  remoteUrl={artist.pictureUrl}
                  alt={artist.name}
                  className="w-full aspect-square rounded-full shadow-xl shadow-black/40 group-hover:scale-[1.03] transition-transform"
                  iconSize={28}
                />
                <div className="min-w-0 w-full">
                  <div className="text-sm font-bold text-white truncate">
                    {artist.name}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">Artist</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Albums */}
      {searchResults.albums.length > 0 && (filter === "all" || filter === "albums") && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Albums</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.albums.map((album) => {
              const isLoading = playingCardId === album.id;
              return (
                <div
                  key={album.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    void handleImportCard(album.spotifyUrl, album.id, "album")
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void handleImportCard(album.spotifyUrl, album.id, "album");
                    }
                  }}
                  className="group text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] flex flex-col gap-3 transition-colors cursor-pointer"
                >
                  <div className="relative">
                    <CoverImage
                      remoteUrl={album.coverUrl}
                      alt={album.name}
                      className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                      iconSize={28}
                    />
                    <button
                      type="button"
                      title={`Play ${album.name}`}
                      disabled={isLoading}
                      onClick={(e) =>
                        void handlePlayCard(
                          e,
                          album.spotifyUrl,
                          album.id,
                          "album"
                        )
                      }
                      className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer ${
                        isLoading
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 size={16} className="animate-spin text-black" />
                      ) : (
                        <Play size={16} className="fill-black ml-0.5" />
                      )}
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {album.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                      {album.artist}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Playlists */}
      {searchResults.playlists.length > 0 && (filter === "all" || filter === "playlists") && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Playlists</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.playlists.map((pl) => {
              const isLoading = playingCardId === pl.id;
              return (
                <div
                  key={pl.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    void handleImportCard(pl.spotifyUrl, pl.id, "playlist")
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void handleImportCard(pl.spotifyUrl, pl.id, "playlist");
                    }
                  }}
                  className="group text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] flex flex-col gap-3 transition-colors cursor-pointer"
                >
                  <div className="relative">
                    <CoverImage
                      remoteUrl={pl.coverUrl}
                      alt={pl.name}
                      className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                      iconSize={28}
                    />
                    <button
                      type="button"
                      title={`Play ${pl.name}`}
                      disabled={isLoading}
                      onClick={(e) =>
                        void handlePlayCard(
                          e,
                          pl.spotifyUrl,
                          pl.id,
                          "playlist"
                        )
                      }
                      className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer ${
                        isLoading
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 size={16} className="animate-spin text-black" />
                      ) : (
                        <Play size={16} className="fill-black ml-0.5" />
                      )}
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {pl.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                      {pl.owner} · {pl.totalTracks} songs
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
