import {
  ArrowRight,
  Download,
  Heart,
  Link2,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { TrackMetadata } from "../types/music";

export function HomeView() {
  const {
    library,
    homeFeed,
    isLoadingHome,
    loadHomeFeed,
    setActiveView,
    playTrack,
    toggleLikeTrack,
    fetchImportPreview,
  } = useMazziStore();

  const handleImportDeezer = async (id: string, kind: "playlist" | "album") => {
    setActiveView("import");
    await fetchImportPreview(`deezer:${kind}:${id}`);
  };

  const renderTrackCard = (track: TrackMetadata, list: TrackMetadata[], rank?: number) => {
    const liked = library.savedTracks.some((t) => t.id === track.id);
    return (
      <div
        key={track.id}
        className="group p-3 rounded-xl bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800/60 transition-all flex flex-col gap-2.5"
      >
        <div className="relative">
          <button
            onClick={() => playTrack(track, list)}
            className="w-full block cursor-pointer"
          >
            <CoverImage
              localPath={track.localCoverPath}
              remoteUrl={track.coverUrl}
              alt={track.title}
              className="w-full aspect-square rounded-lg shadow-md"
              iconSize={28}
            />
          </button>
          {rank !== undefined && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-white tabular-nums">
              #{rank + 1}
            </span>
          )}
          <button
            onClick={() => void toggleLikeTrack(track)}
            title={liked ? "Unlike" : "Save to Liked Songs"}
            className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/75 hover:bg-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            <Heart
              size={14}
              className={liked ? "fill-[#1DB954] text-[#1DB954]" : "text-white"}
            />
          </button>
        </div>

        <button
          onClick={() => playTrack(track, list)}
          className="text-left min-w-0 cursor-pointer"
        >
          <div className="text-sm font-semibold truncate group-hover:text-[#1DB954] transition-colors">
            {track.title}
          </div>
          <div className="text-xs text-zinc-400 truncate mt-0.5">
            {track.artist}
          </div>
        </button>
      </div>
    );
  };

  return (
    <div className="p-8 space-y-10 max-w-6xl mx-auto">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Discover</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Live charts & picks from Deezer and Apple Music Morocco — no API key required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void loadHomeFeed()}
            disabled={isLoadingHome}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-60"
          >
            {isLoadingHome ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            Refresh
          </button>
          <button
            onClick={() => setActiveView("search")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1DB954] text-black text-xs font-semibold hover:bg-[#1ed760] cursor-pointer"
          >
            <Search size={14} /> Search
          </button>
          <button
            onClick={() => setActiveView("import")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-medium cursor-pointer"
          >
            <Link2 size={14} /> Import URL
          </button>
        </div>
      </div>

      {/* Loading State */}
      {isLoadingHome &&
        homeFeed.trendingTracks.length === 0 &&
        homeFeed.moroccoTracks.length === 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/50 animate-pulse space-y-2.5"
              >
                <div className="w-full aspect-square rounded-lg bg-zinc-800" />
                <div className="h-3.5 w-3/4 rounded bg-zinc-800" />
                <div className="h-3 w-1/2 rounded bg-zinc-800" />
              </div>
            ))}
          </div>
        )}

      {/* Top in Morocco */}
      {homeFeed.moroccoTracks.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight">
              Top in Morocco
              <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                Apple RSS · MA
              </span>
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {homeFeed.moroccoTracks.slice(0, 10).map((t, i) =>
              renderTrackCard(t, homeFeed.moroccoTracks, i)
            )}
          </div>
        </section>
      )}

      {/* Global Trending Tracks */}
      {homeFeed.trendingTracks.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight">
              Trending Now
              <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                Deezer Charts
              </span>
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {homeFeed.trendingTracks.slice(0, 10).map((t, i) =>
              renderTrackCard(t, homeFeed.trendingTracks, i)
            )}
          </div>
        </section>
      )}

      {/* Featured Playlists */}
      {homeFeed.topPlaylists.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">
            Featured Playlists
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {homeFeed.topPlaylists.slice(0, 10).map((pl) => (
              <div
                key={pl.id}
                className="group p-3 rounded-xl bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800/60 flex flex-col gap-2.5 transition-all"
              >
                <CoverImage
                  remoteUrl={pl.coverUrl}
                  alt={pl.name}
                  className="w-full aspect-square rounded-lg shadow-md"
                  iconSize={28}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{pl.name}</div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {pl.owner} · {pl.totalTracks} tracks
                  </div>
                </div>
                <button
                  onClick={() => void handleImportDeezer(pl.id, "playlist")}
                  className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#1DB954] hover:text-black text-xs font-medium transition-colors cursor-pointer"
                >
                  <Download size={13} /> Import
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top Albums */}
      {homeFeed.topAlbums.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Top Albums</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {homeFeed.topAlbums.slice(0, 10).map((al) => (
              <div
                key={al.id}
                className="group p-3 rounded-xl bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800/60 flex flex-col gap-2.5 transition-all"
              >
                <CoverImage
                  remoteUrl={al.coverUrl}
                  alt={al.name}
                  className="w-full aspect-square rounded-lg shadow-md"
                  iconSize={28}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{al.name}</div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {al.artist}
                  </div>
                </div>
                <button
                  onClick={() => void handleImportDeezer(al.id, "album")}
                  className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#1DB954] hover:text-black text-xs font-medium transition-colors cursor-pointer"
                >
                  <Download size={13} /> Import
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Your Playlists */}
      {library.playlists.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight">Your Library</h2>
            <button
              onClick={() => setActiveView("import")}
              className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              Import more <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {library.playlists.map((pl) => (
              <button
                key={pl.id}
                onClick={() => setActiveView("playlist", pl.id)}
                className="group text-left p-3 rounded-xl bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800/60 transition-all cursor-pointer"
              >
                <CoverImage
                  localPath={pl.localCoverPath}
                  remoteUrl={pl.coverUrl}
                  alt={pl.name}
                  className="w-full aspect-square rounded-lg mb-3 shadow-md"
                  iconSize={32}
                />
                <div className="text-sm font-semibold truncate group-hover:text-[#1DB954] transition-colors">
                  {pl.name}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5 capitalize">
                  {pl.sourceType} · {pl.tracks.length} tracks
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
