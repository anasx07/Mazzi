import {
  Check,
  ChevronRight,
  Download,
  Heart,
  ListEnd,
  ListMusic,
  ListPlus,
  Play,
  Trash2,
  User,
  Wrench,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { useShallow } from "zustand/react/shallow";

export function TrackContextMenu() {
  const {
    contextMenu,
    closeContextMenu,
    playTrack,
    playNextInQueue,
    addToQueue,
    openArtist,
    toggleLikeTrack,
    downloadTrack,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    library,
  } = useMazziStore(
    useShallow((s) => ({
      contextMenu: s.contextMenu,
      closeContextMenu: s.closeContextMenu,
      playTrack: s.playTrack,
      playNextInQueue: s.playNextInQueue,
      addToQueue: s.addToQueue,
      openArtist: s.openArtist,
      toggleLikeTrack: s.toggleLikeTrack,
      downloadTrack: s.downloadTrack,
      addTrackToPlaylist: s.addTrackToPlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      library: s.library,
    }))
  );

  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [showPlaylists, setShowPlaylists] = useState(false);

  useEffect(() => {
    setShowPlaylists(false);
  }, [contextMenu]);

  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const left = Math.min(
      contextMenu.x,
      Math.max(8, window.innerWidth - rect.width - 8)
    );
    const top = Math.min(
      contextMenu.y,
      Math.max(8, window.innerHeight - rect.height - 8)
    );
    setCoords({ left, top });
  }, [contextMenu, showPlaylists]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeContextMenu();
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      closeContextMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;

  const { track, queue, playlistId } = contextMenu;
  const isLiked = library.savedTracks.some((t) => t.id === track.id);
  const playlists = [...library.playlists].sort((a, b) => {
    if (a.sourceType === "custom" && b.sourceType !== "custom") return -1;
    if (a.sourceType !== "custom" && b.sourceType === "custom") return 1;
    return b.importedAt - a.importedAt;
  });

  const itemClass =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.09] transition-colors cursor-pointer text-left";

  return (
    <div
      ref={menuRef}
      style={{ left: coords.left, top: coords.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] w-[224px] rounded-xl bg-card-hover ring-1 ring-white/10 shadow-2xl shadow-black/80 p-1.5 origin-top-left animate-popover-in"
    >
      {/* Track header */}
      <div className="px-3 py-1.5 border-b border-white/[0.07] mb-1">
        <div className="text-xs font-bold text-white truncate">
          {track.title}
        </div>
        <div className="text-[10px] text-zinc-400 truncate">{track.artist}</div>
      </div>

      <button
        onClick={() => {
          playTrack(track, queue);
          closeContextMenu();
        }}
        className={itemClass}
      >
        <Play size={14} className="text-accent fill-accent" /> Play
      </button>

      <button
        onClick={() => {
          playNextInQueue(track);
          closeContextMenu();
        }}
        className={itemClass}
      >
        <ListMusic size={14} /> Play Next
      </button>

      <button
        onClick={() => {
          addToQueue(track);
          closeContextMenu();
        }}
        className={itemClass}
      >
        <ListEnd size={14} /> Add to Queue
      </button>

      <div className="my-1 border-t border-white/[0.07]" />

      {/* Add to Playlist expandable section */}
      <button
        onClick={() => setShowPlaylists((v) => !v)}
        className={`${itemClass} justify-between`}
      >
        <span className="inline-flex items-center gap-2.5">
          <ListPlus size={14} /> Add to Playlist
        </span>
        <ChevronRight
          size={13}
          className={`text-zinc-400 transition-transform ${
            showPlaylists ? "rotate-90" : ""
          }`}
        />
      </button>

      {showPlaylists && (
        <div className="mt-0.5 mb-1 pl-2 pr-1 max-h-40 overflow-y-auto space-y-0.5">
          {playlists.length === 0 ? (
            <div className="px-2 py-1.5 text-[11px] text-zinc-500">
              No playlists yet
            </div>
          ) : (
            playlists.map((pl) => {
              const alreadyIn = pl.tracks.some((t) => t.id === track.id);
              return (
                <button
                  key={pl.id}
                  onClick={() => {
                    if (alreadyIn) {
                      void removeTrackFromPlaylist(pl.id, track.id);
                    } else {
                      void addTrackToPlaylist(pl.id, track);
                    }
                    closeContextMenu();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer text-left"
                >
                  <span className="truncate">{pl.name}</span>
                  {alreadyIn && (
                    <Check size={12} className="text-accent shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      <button
        onClick={() => {
          void openArtist({ id: track.artistId, name: track.artist });
          closeContextMenu();
        }}
        className={itemClass}
      >
        <User size={14} /> Go to Artist
      </button>

      <button
        onClick={() => {
          void toggleLikeTrack(track);
          closeContextMenu();
        }}
        className={itemClass}
      >
        <Heart
          size={14}
          className={isLiked ? "fill-accent text-accent" : ""}
        />
        {isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      </button>

      {!track.localAudioPath && (
        <button
          onClick={() => {
            void downloadTrack(track, false);
            closeContextMenu();
          }}
          className={itemClass}
        >
          <Download size={14} />
          Download
        </button>
      )}

      <button
        onClick={() => {
          window.dispatchEvent(
            new CustomEvent("mazzi:fix-audio", { detail: track })
          );
          closeContextMenu();
        }}
        className={itemClass}
      >
        <Wrench size={14} />
        Fix Wrong Audio
      </button>

      {playlistId && (
        <>
          <div className="my-1 border-t border-white/[0.07]" />
          <button
            onClick={() => {
              void removeTrackFromPlaylist(playlistId, track.id);
              closeContextMenu();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-300 hover:text-red-200 hover:bg-red-500/15 transition-colors cursor-pointer text-left"
          >
            <Trash2 size={14} /> Remove from Playlist
          </button>
        </>
      )}
    </div>
  );
}
