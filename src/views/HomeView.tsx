import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  Heart,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";
import { useRef } from "react";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { TrackMetadata } from "../types/music";

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function CarouselSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(360, el.clientWidth * 0.75), behavior: "smooth" });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold tracking-tight text-white">{title}</h2>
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
    serverTracks,
    currentTrack,
    isPlaying,
  } = useMazziStore();

  const handleImportDeezer = async (id: string, kind: "playlist" | "album") => {
    setActiveView("import");
    await fetchImportPreview(`deezer:${kind}:${id}`);
  };

  const renderTrackCard = (
    track: TrackMetadata,
    list: TrackMetadata[],
    rank?: number
  ) => {
    const liked = library.savedTracks.some((t) => t.id === track.id);
    const onVps = Boolean(serverTracks[track.id]);
    const isCurrent = currentTrack?.id === track.id;

    return (
      <div
        key={track.id}
        className="group w-[182px] shrink-0 p-3.5 rounded-xl bg-[#181818] hover:bg-[#242424] transition-colors flex flex-col gap-3"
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
              className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
              iconSize={28}
            />
          </button>

          {rank !== undefined && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-sm text-[10px] font-bold text-white tabular-nums">
              #{rank + 1}
            </span>
          )}

          {onVps && (
            <span
              title="Ready to stream from VPS"
              className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 backdrop-blur-sm text-sky-400 flex items-center justify-center"
            >
              <Cloud size={12} />
            </span>
          )}

          {/* Floating Emerald Play FAB */}
          <button
            onClick={() => playTrack(track, list)}
            title={`Play ${track.title}`}
            className={`absolute bottom-2 right-2 w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-2xl shadow-black/60 transition-all duration-200 cursor-pointer hover:scale-105 ${
              isCurrent && isPlaying
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0"
            }`}
          >
            <Play size={19} className="fill-black ml-0.5" />
          </button>
        </div>

        <div className="flex items-start justify-between gap-2 min-w-0">
          <button
            onClick={() => playTrack(track, list)}
            className="text-left min-w-0 flex-1 cursor-pointer"
          >
            <div
              className={`text-sm font-bold truncate ${
                isCurrent ? "text-[#1DB954]" : "text-white"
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
                  ? "opacity-100 text-[#1DB954]"
                  : "opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white"
              }`}
            >
              <Heart size={14} className={liked ? "fill-[#1DB954]" : ""} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Quick-Pick Hero Items (Liked Songs + up to 5 playlists or featured playlists)
  const quickPlaylists = library.playlists.slice(0, 5);
  const quickFeatured =
    quickPlaylists.length < 5
      ? homeFeed.topPlaylists.slice(0, 5 - quickPlaylists.length)
      : [];

  return (
    <div className="min-h-full bg-gradient-to-b from-emerald-950/30 via-[#121212] to-[#121212] px-6 pb-10 pt-2 space-y-9">
      {/* Greeting Header */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          {getGreeting()}
        </h1>
        <button
          onClick={() => void loadHomeFeed()}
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

      {/* Quick-Pick Hero Grid (2x3 compact horizontal cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <button
          onClick={() => setActiveView("liked")}
          className="group relative h-14 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] overflow-hidden flex items-center gap-3.5 pr-4 transition-colors cursor-pointer text-left"
        >
          <div className="w-14 h-14 bg-gradient-to-br from-indigo-500 via-purple-500 to-emerald-400 flex items-center justify-center shrink-0">
            <Heart size={20} className="text-white fill-white" />
          </div>
          <span className="text-sm font-bold text-white truncate flex-1">
            Liked Songs
          </span>
          <span className="w-9 h-9 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <Play size={15} className="fill-black ml-0.5" />
          </span>
        </button>

        {quickPlaylists.map((pl) => (
          <button
            key={pl.id}
            onClick={() => setActiveView("playlist", pl.id)}
            className="group relative h-14 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] overflow-hidden flex items-center gap-3.5 pr-4 transition-colors cursor-pointer text-left"
          >
            <CoverImage
              localPath={pl.localCoverPath}
              remoteUrl={pl.coverUrl}
              alt={pl.name}
              className="w-14 h-14 rounded-none"
              iconSize={18}
            />
            <span className="text-sm font-bold text-white truncate flex-1">
              {pl.name}
            </span>
            <span className="w-9 h-9 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
              <Play size={15} className="fill-black ml-0.5" />
            </span>
          </button>
        ))}

        {quickFeatured.map((pl) => (
          <button
            key={pl.id}
            onClick={() => void handleImportDeezer(pl.id, "playlist")}
            className="group relative h-14 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] overflow-hidden flex items-center gap-3.5 pr-4 transition-colors cursor-pointer text-left"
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
            <span className="w-9 h-9 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
              <Download size={15} />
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
                className="w-[182px] shrink-0 p-3.5 rounded-xl bg-[#181818] animate-pulse space-y-3"
              >
                <div className="w-full aspect-square rounded-lg bg-white/10" />
                <div className="h-3.5 w-3/4 rounded bg-white/10" />
                <div className="h-3 w-1/2 rounded bg-white/10" />
              </div>
            ))}
          </div>
        )}

      {/* Top in Morocco */}
      {homeFeed.moroccoTracks.length > 0 && (
        <CarouselSection title="Top in Morocco">
          {homeFeed.moroccoTracks.slice(0, 12).map((t, i) =>
            renderTrackCard(t, homeFeed.moroccoTracks, i)
          )}
        </CarouselSection>
      )}

      {/* Trending Now */}
      {homeFeed.trendingTracks.length > 0 && (
        <CarouselSection title="Trending Now">
          {homeFeed.trendingTracks.slice(0, 12).map((t, i) =>
            renderTrackCard(t, homeFeed.trendingTracks, i)
          )}
        </CarouselSection>
      )}

      {/* Featured Playlists */}
      {homeFeed.topPlaylists.length > 0 && (
        <CarouselSection title="Featured Playlists">
          {homeFeed.topPlaylists.slice(0, 10).map((pl) => (
            <button
              key={pl.id}
              onClick={() => void handleImportDeezer(pl.id, "playlist")}
              className="group w-[182px] shrink-0 text-left p-3.5 rounded-xl bg-[#181818] hover:bg-[#242424] transition-colors flex flex-col gap-3 cursor-pointer"
            >
              <div className="relative">
                <CoverImage
                  remoteUrl={pl.coverUrl}
                  alt={pl.name}
                  className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                  iconSize={28}
                />
                <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                  <Download size={17} />
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {pl.name}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  {pl.owner} · {pl.totalTracks} songs
                </div>
              </div>
            </button>
          ))}
        </CarouselSection>
      )}

      {/* Top Albums */}
      {homeFeed.topAlbums.length > 0 && (
        <CarouselSection title="Top Albums">
          {homeFeed.topAlbums.slice(0, 10).map((al) => (
            <button
              key={al.id}
              onClick={() => void handleImportDeezer(al.id, "album")}
              className="group w-[182px] shrink-0 text-left p-3.5 rounded-xl bg-[#181818] hover:bg-[#242424] transition-colors flex flex-col gap-3 cursor-pointer"
            >
              <div className="relative">
                <CoverImage
                  remoteUrl={al.coverUrl}
                  alt={al.name}
                  className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                  iconSize={28}
                />
                <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                  <Download size={17} />
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {al.name}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  {al.artist}
                </div>
              </div>
            </button>
          ))}
        </CarouselSection>
      )}
    </div>
  );
}
