import {
  Cloud,
  Download,
  ExternalLink,
  Heart,
  Loader2,
  Play,
  Search,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { MetadataSource } from "../types/music";
import { formatDurationMs } from "../utils/format";

const SOURCES: { id: MetadataSource; label: string }[] = [
  { id: "deezer", label: "Deezer" },
  { id: "itunes", label: "iTunes" },
  { id: "spotify", label: "Spotify" },
];

export function SearchView() {
  const {
    searchQuery,
    searchSource,
    setSearchQuery,
    setSearchSource,
    searchResults,
    isSearching,
    searchError,
    runSearch,
    library,
    toggleLikeTrack,
    playTrack,
    fetchImportPreview,
    setActiveView,
    downloads,
    downloadTrack,
    serverTracks,
    currentTrack,
  } = useMazziStore();

  const handleImportCard = async (
    url: string | null,
    fallbackId: string,
    kind: string
  ) => {
    setActiveView("import");
    if (searchSource === "deezer") {
      await fetchImportPreview(`deezer:${kind}:${fallbackId}`);
    } else if (searchSource === "itunes") {
      await fetchImportPreview(`itunes:${kind}:${fallbackId}`);
    } else {
      await fetchImportPreview(url ?? `spotify:${kind}:${fallbackId}`);
    }
  };

  const topTrack = searchResults.tracks[0];
  const hasResults =
    searchResults.tracks.length > 0 ||
    searchResults.albums.length > 0 ||
    searchResults.playlists.length > 0;

  return (
    <div className="px-6 pt-3 pb-10 space-y-8 max-w-6xl">
      {/* Provider Filter Pills + Search Form */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2">
          {SOURCES.map((s) => {
            const active = searchSource === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setSearchSource(s.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-black"
                    : "bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="flex gap-2 w-full sm:w-auto sm:min-w-[320px]"
        >
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter tracks, albums, playlists..."
              className="w-full bg-[#202020] rounded-full pl-9 pr-4 py-2 text-xs text-white placeholder:text-zinc-400 outline-none ring-1 ring-transparent focus:ring-white/25"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-5 py-2 rounded-full bg-[#1DB954] text-black text-xs font-bold hover:bg-[#1ed760] disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            {isSearching && <Loader2 size={13} className="animate-spin" />}
            Search
          </button>
        </form>
      </div>

      {searchError && (
        <div className="rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
          {searchError}
        </div>
      )}

      {!hasResults && !isSearching && !searchError && (
        <div className="rounded-2xl bg-[#181818] p-12 text-center space-y-2">
          <div className="text-base font-bold text-white">
            Find your favorite music
          </div>
          <p className="text-xs text-zinc-400">
            Press <span className="text-zinc-200 font-semibold">Ctrl+K</span>{" "}
            anytime to search songs, albums, and playlists.
          </p>
        </div>
      )}

      {/* Top Result + Songs 2-Column Hero */}
      {topTrack && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6">
          {/* Top Result Card */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold tracking-tight">Top result</h2>
            <div className="group relative p-5 rounded-xl bg-[#181818] hover:bg-[#242424] transition-colors flex flex-col gap-4 h-[236px] justify-between">
              <CoverImage
                remoteUrl={topTrack.coverUrl}
                alt={topTrack.title}
                className="w-24 h-24 rounded-lg shadow-xl shadow-black/50"
                iconSize={32}
              />
              <div className="min-w-0 pr-12">
                <div className="text-2xl font-extrabold text-white truncate">
                  {topTrack.title}
                </div>
                <div className="text-xs text-zinc-400 mt-1 flex items-center gap-2 truncate">
                  <span className="px-2 py-0.5 rounded-full bg-black/50 text-zinc-200 font-semibold">
                    Song
                  </span>
                  <span className="truncate">{topTrack.artist}</span>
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
                  className="w-12 h-12 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 text-black flex items-center justify-center shadow-2xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 cursor-pointer"
                >
                  <Play size={20} className="fill-black ml-0.5" />
                </button>
              </div>
            </div>
          </section>

          {/* Songs List */}
          <section className="space-y-3 min-w-0">
            <h2 className="text-xl font-bold tracking-tight">Songs</h2>
            <div className="space-y-1">
              {searchResults.tracks.slice(0, 5).map((track) => {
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
                    className={`group flex items-center justify-between gap-3 px-3 py-2 rounded-lg transition-colors ${
                      isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
                    }`}
                  >
                    <button
                      onClick={() => playTrack(track, searchResults.tracks)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <CoverImage
                        remoteUrl={track.coverUrl}
                        alt={track.title}
                        className="w-10 h-10 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isCurrent ? "text-[#1DB954]" : "text-white"
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          {track.artist}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {onVps && !savedTrack?.localAudioPath && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 font-medium">
                          <Cloud size={10} /> VPS
                        </span>
                      )}
                      {savedTrack?.localAudioPath ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1DB954]/15 text-[#1DB954] font-medium">
                          Local
                        </span>
                      ) : (
                        <button
                          disabled={Boolean(busy)}
                          onClick={() => void downloadTrack(track, true)}
                          title="Download & save to Liked Songs"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] hover:bg-[#1DB954] hover:text-black text-[11px] font-medium text-zinc-300 transition-colors cursor-pointer disabled:opacity-70"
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
                        <Heart
                          size={15}
                          className={
                            liked ? "fill-[#1DB954] text-[#1DB954]" : ""
                          }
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
                        {formatDurationMs(track.durationMs)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Albums */}
      {searchResults.albums.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Albums</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.albums.map((album) => (
              <button
                key={album.id}
                onClick={() =>
                  void handleImportCard(album.spotifyUrl, album.id, "album")
                }
                className="group text-left p-3.5 rounded-xl bg-[#181818] hover:bg-[#242424] flex flex-col gap-3 transition-colors cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={album.coverUrl}
                    alt={album.name}
                    className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                    iconSize={28}
                  />
                  <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                    <Download size={16} />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {album.name}
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {album.artist}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Playlists */}
      {searchResults.playlists.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Playlists</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.playlists.map((pl) => (
              <button
                key={pl.id}
                onClick={() =>
                  void handleImportCard(pl.spotifyUrl, pl.id, "playlist")
                }
                className="group text-left p-3.5 rounded-xl bg-[#181818] hover:bg-[#242424] flex flex-col gap-3 transition-colors cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={pl.coverUrl}
                    alt={pl.name}
                    className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                    iconSize={28}
                  />
                  <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                    <Download size={16} />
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
          </div>
        </section>
      )}
    </div>
  );
}
