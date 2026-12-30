import {
  ArrowLeft,
  ChevronDown,
  ListPlus,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Shuffle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoverImage } from "../components/CoverImage";
import { TrackRowsSkeleton } from "../components/Skeletons";
import { TrackRow } from "../components/TrackRow";
import { useMazziStore } from "../store/useMazziStore";
import { useDominantColor } from "../utils/dominantColor";
import { formatTotalDuration } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

export function RadioView() {
  const {
    activeRadio,
    refreshActiveRadio,
    setActiveView,
    playTrack,
    currentTrack,
    isPlaying,
    openArtist,
    openTrackContextMenu,
    library,
    toggleLikeTrack,
    saveImportedPlaylist,
    addTracksToPlaylistDedup,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      activeRadio: s.activeRadio,
      refreshActiveRadio: s.refreshActiveRadio,
      setActiveView: s.setActiveView,
      playTrack: s.playTrack,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      openArtist: s.openArtist,
      openTrackContextMenu: s.openTrackContextMenu,
      library: s.library,
      toggleLikeTrack: s.toggleLikeTrack,
      saveImportedPlaylist: s.saveImportedPlaylist,
      addTracksToPlaylistDedup: s.addTracksToPlaylistDedup,
      showToast: s.showToast,
    }))
  );

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    if (addMenuOpen) document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [addMenuOpen]);

  const ambientRgb = useDominantColor(activeRadio?.pictureUrl ?? null);

  if (!activeRadio) {
    return (
      <div className="p-8 text-center text-sm text-zinc-400 space-y-3">
        <div>No Radio Mix selected.</div>
        <button
          onClick={() => setActiveView("home")}
          className="px-4 py-2 rounded-full bg-accent text-black text-xs font-bold cursor-pointer"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const totalMs = activeRadio.tracks.reduce(
    (s, t) => s + (t.durationMs || 0),
    0
  );

  const handleSaveNewPlaylist = async () => {
    if (activeRadio.tracks.length === 0) return;
    const title = `${activeRadio.artistName} Radio`;
    await saveImportedPlaylist(
      {
        id: `radio_${Date.now()}`,
        name: title,
        description: `Mix inspired by ${activeRadio.artistName}`,
        owner: "Mazzi Radio",
        coverUrl:
          activeRadio.pictureUrl ?? activeRadio.tracks[0]?.coverUrl ?? null,
        localCoverPath: null,
        spotifyUrl: null,
        sourceType: "custom",
        isPublic: true,
        tracks: activeRadio.tracks.map((t) => ({ ...t })),
        importedAt: Date.now(),
      },
      false
    );
    showToast(`Saved "${title}" (${activeRadio.tracks.length} songs)`);
  };

  const handlePlayAll = () => {
    if (activeRadio.tracks.length === 0) return;
    playTrack(activeRadio.tracks[0], activeRadio.tracks);
  };

  const handleShuffle = () => {
    if (activeRadio.tracks.length === 0) return;
    const shuffled = [...activeRadio.tracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    playTrack(shuffled[0], shuffled);
  };

  return (
    <div
      className="min-h-full pb-12"
      style={{
        background: `linear-gradient(180deg, rgba(${ambientRgb}, 0.34) 0%, #141210 340px, #141210 100%)`,
      }}
    >
      {/* Hero */}
      <div className="px-6 pt-5 pb-6 space-y-4">
        <button
          onClick={() => setActiveView("home")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300/80 hover:text-white cursor-pointer"
        >
          <ArrowLeft size={14} /> Back to Home
        </button>

        <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="relative shrink-0">
            <CoverImage
              remoteUrl={activeRadio.pictureUrl ?? null}
              localPath={null}
              alt={activeRadio.artistName}
              className="w-40 h-40 rounded-full shadow-2xl shadow-black/60 ring-2 ring-white/15"
              iconSize={52}
            />
            <span className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-accent text-black flex items-center justify-center shadow-lg">
              <Radio size={18} />
            </span>
          </div>

          <div className="min-w-0 space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-accent">
              <Radio size={13} /> Radio Station
            </span>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white truncate">
              {activeRadio.artistName} Radio
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300/80">
              {activeRadio.tracks.length} songs ·{" "}
              {formatTotalDuration(totalMs)} · Inspired by{" "}
              <button
                onClick={() =>
                  void openArtist({
                    id: activeRadio.artistId ?? null,
                    name: activeRadio.artistName,
                  })
                }
                className="font-semibold text-white hover:underline cursor-pointer"
              >
                {activeRadio.artistName}
              </button>
            </p>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="px-6 py-4 flex flex-wrap items-center gap-3">
        <button
          onClick={handlePlayAll}
          disabled={activeRadio.tracks.length === 0 || activeRadio.loading}
          title="Play all"
          className="w-14 h-14 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-all cursor-pointer disabled:opacity-40"
        >
          <Play size={24} className="fill-black ml-0.5" />
        </button>

        <button
          onClick={handleShuffle}
          disabled={activeRadio.tracks.length === 0 || activeRadio.loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
        >
          <Shuffle size={14} /> Shuffle
        </button>

        <button
          onClick={() => void refreshActiveRadio()}
          disabled={activeRadio.loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={activeRadio.loading ? "animate-spin text-accent" : ""}
          />
          Refresh Mix
        </button>

        <button
          onClick={() => void handleSaveNewPlaylist()}
          disabled={activeRadio.tracks.length === 0 || activeRadio.loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent/15 hover:bg-accent/25 text-accent ring-1 ring-accent/35 text-xs font-bold cursor-pointer disabled:opacity-40"
        >
          <Plus size={14} /> Save as New Playlist
        </button>

        {/* Add to Existing Playlist (with smart deduplication) */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            disabled={activeRadio.tracks.length === 0 || activeRadio.loading}
            onClick={() => setAddMenuOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
          >
            <ListPlus size={14} />
            <span>Add to Playlist</span>
            <ChevronDown
              size={13}
              className={`transition-transform ${addMenuOpen ? "rotate-180" : ""}`}
            />
          </button>

          {addMenuOpen && (
            <div className="absolute left-0 top-11 w-56 p-1.5 rounded-xl bg-card ring-1 ring-white/10 shadow-2xl z-40 max-h-64 overflow-y-auto">
              {library.playlists.length === 0 ? (
                <div className="px-3 py-3 text-xs text-zinc-400 text-center">
                  No playlists yet. Click &ldquo;Save as New Playlist&rdquo;!
                </div>
              ) : (
                library.playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      void addTracksToPlaylistDedup(pl.id, activeRadio.tracks);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white cursor-pointer text-left"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="text-[10px] text-zinc-500 shrink-0">
                      {pl.tracks.length}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tracklist */}
      <div className="px-6">
        {activeRadio.loading ? (
          <div className="py-2">
            <TrackRowsSkeleton count={10} />
          </div>
        ) : activeRadio.tracks.length === 0 ? (
          <div className="py-16 text-center text-sm text-zinc-500">
            No tracks found for this radio station.
          </div>
        ) : (
          <div className="space-y-0.5">
            {activeRadio.tracks.map((track, idx) => (
              <TrackRow
                key={`${track.id}-${idx}`}
                track={track}
                index={idx}
                isCurrent={currentTrack?.id === track.id}
                isPlaying={isPlaying}
                isLiked={library.savedTracks.some((t) => t.id === track.id)}
                showAlbum
                onPlay={() => playTrack(track, activeRadio.tracks)}
                onToggleLike={() => void toggleLikeTrack(track)}
                onOpenArtist={openArtist}
                onContextMenu={(e) =>
                  openTrackContextMenu(e, track, {
                    queue: activeRadio.tracks,
                  })
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
