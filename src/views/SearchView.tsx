import {
  Download,
  ExternalLink,
  Heart,
  Loader2,
  Search,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CoverImage } from "../components/CoverImage";
import { useMazziStore } from "../store/useMazziStore";
import type { MetadataSource } from "../types/music";
import { formatDurationMs } from "../utils/format";

const SOURCES: { id: MetadataSource; label: string; badge: string }[] = [
  { id: "deezer", label: "Deezer", badge: "Free" },
  { id: "itunes", label: "iTunes", badge: "Free" },
  { id: "spotify", label: "Spotify", badge: "Premium" },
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

  return (
    <div className="p-8 space-y-8 max-w-6xl mx-auto">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Search Music Metadata
            </h1>
            <p className="text-sm text-zinc-400">
              Retrieve high-res cover art, titles, artists, albums, and
              playlists — no API key needed for Deezer or iTunes.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-zinc-900 border border-zinc-800">
            {SOURCES.map((s) => {
              const active = searchSource === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setSearchSource(s.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? "bg-[#1DB954] text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <span>{s.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      active
                        ? "bg-black/20 text-black"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {s.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        className="flex gap-2.5 max-w-2xl"
      >
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tracks, albums, or playlists..."
            className="w-full bg-zinc-900 border border-zinc-700 rounded-full pl-11 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#1DB954]"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="px-6 py-2.5 rounded-full bg-[#1DB954] text-black text-sm font-semibold hover:bg-[#1ed760] disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center gap-2"
        >
          {isSearching && <Loader2 size={15} className="animate-spin" />}
          Search
        </button>
      </form>

      {searchError && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300">
          {searchError}
        </div>
      )}

      {/* Tracks */}
      {searchResults.tracks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Tracks</h2>
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 divide-y divide-zinc-800/60 overflow-hidden">
            {searchResults.tracks.map((track) => {
              const liked = library.savedTracks.some((t) => t.id === track.id);
              return (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-zinc-800/50 transition-colors group"
                >
                  <button
                    onClick={() => playTrack(track, searchResults.tracks)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <CoverImage
                      remoteUrl={track.coverUrl}
                      alt={track.title}
                      className="w-11 h-11 rounded-md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">
                        {track.title}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {track.artist} · {track.album}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs text-zinc-500 tabular-nums">
                      {formatDurationMs(track.durationMs)}
                    </span>
                    {(() => {
                      const dl = downloads[track.id];
                      const busy =
                        dl &&
                        (dl.status === "searching" ||
                          dl.status === "downloading" ||
                          dl.status === "processing");
                      const savedTrack = library.savedTracks.find(
                        (t) => t.id === track.id
                      );
                      if (savedTrack?.localAudioPath) {
                        return (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1DB954]/15 text-[#1DB954] font-medium">
                            Local
                          </span>
                        );
                      }
                      return (
                        <button
                          disabled={Boolean(busy)}
                          onClick={() => void downloadTrack(track, true)}
                          title="Download MP3 (320 kbps) and save to Liked Songs"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-800 hover:bg-[#1DB954] hover:text-black text-[11px] font-medium text-zinc-300 transition-colors cursor-pointer disabled:opacity-70"
                        >
                          {busy ? (
                            <>
                              <Loader2 size={12} className="animate-spin" />
                              {dl.status === "downloading"
                                ? `${Math.round(dl.percent)}%`
                                : "..."}
                            </>
                          ) : (
                            <Download size={12} />
                          )}
                        </button>
                      );
                    })()}
                    <button
                      onClick={() => void toggleLikeTrack(track)}
                      title={liked ? "Unlike" : "Save to Liked Songs"}
                      className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <Heart
                        size={16}
                        className={liked ? "fill-[#1DB954] text-[#1DB954]" : ""}
                      />
                    </button>
                    {track.spotifyUrl && (
                      <button
                        onClick={() => void openUrl(track.spotifyUrl!)}
                        title="Open in Spotify"
                        className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <ExternalLink size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Albums */}
      {searchResults.albums.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Albums</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.albums.map((album) => (
              <div
                key={album.id}
                className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/70 flex flex-col gap-2"
              >
                <CoverImage
                  remoteUrl={album.coverUrl}
                  alt={album.name}
                  className="w-full aspect-square rounded-lg"
                  iconSize={28}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {album.name}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {album.artist}
                  </div>
                </div>
                <button
                  onClick={() =>
                    void handleImportCard(album.spotifyUrl, album.id, "album")
                  }
                  className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#1DB954] hover:text-black text-xs font-medium transition-colors cursor-pointer"
                >
                  <Download size={13} /> Import Album
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Playlists */}
      {searchResults.playlists.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Playlists</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {searchResults.playlists.map((pl) => (
              <div
                key={pl.id}
                className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/70 flex flex-col gap-2"
              >
                <CoverImage
                  remoteUrl={pl.coverUrl}
                  alt={pl.name}
                  className="w-full aspect-square rounded-lg"
                  iconSize={28}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{pl.name}</div>
                  <div className="text-xs text-zinc-400 truncate">
                    {pl.owner} · {pl.totalTracks} tracks
                  </div>
                </div>
                <button
                  onClick={() =>
                    void handleImportCard(pl.spotifyUrl, pl.id, "playlist")
                  }
                  className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#1DB954] hover:text-black text-xs font-medium transition-colors cursor-pointer"
                >
                  <Download size={13} /> Import Playlist
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
