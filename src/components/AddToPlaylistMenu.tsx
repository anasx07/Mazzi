import { Check, ListPlus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMazziStore } from "../store/useMazziStore";
import type { TrackMetadata } from "../types/music";
import { useShallow } from "zustand/react/shallow";

interface AddToPlaylistMenuProps {
  track: TrackMetadata;
  iconSize?: number;
  className?: string;
}

export function AddToPlaylistMenu({
  track,
  iconSize = 15,
  className = "",
}: AddToPlaylistMenuProps) {
  const {
    library,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    createCustomPlaylist,
  } = useMazziStore(
    useShallow((s) => ({
      library: s.library,
      addTrackToPlaylist: s.addTrackToPlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      createCustomPlaylist: s.createCustomPlaylist,
    }))
  );

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const playlists = [...library.playlists].sort((a, b) => {
    if (a.sourceType === "custom" && b.sourceType !== "custom") return -1;
    if (a.sourceType !== "custom" && b.sourceType === "custom") return 1;
    return b.importedAt - a.importedAt;
  });

  const updatePosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 240;
    const estHeight = Math.min(300, 120 + playlists.length * 40);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;
    const left = Math.max(
      8,
      Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth)
    );
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setPos({ top, left, openUp });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
        setCreating(false);
        setNewName("");
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setCreating(false);
        setNewName("");
      }
    };
    const onScrollOrResize = () => updatePosition();

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, playlists.length]);

  const handleTogglePlaylist = async (playlistId: string, alreadyIn: boolean) => {
    if (alreadyIn) {
      await removeTrackFromPlaylist(playlistId, track.id);
    } else {
      await addTrackToPlaylist(playlistId, track);
    }
    setOpen(false);
  };

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await createCustomPlaylist(trimmed, {
      navigate: false,
      initialTrack: track,
    });
    setNewName("");
    setCreating(false);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title="Add to playlist"
        aria-label="Add to playlist"
        className={`p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer ${className}`}
      >
        <ListPlus size={iconSize} />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              transform: pos.openUp ? "translateY(-100%)" : undefined,
              width: 240,
            }}
            className="z-[100]"
          >
            <div
              className={`rounded-xl bg-card-hover shadow-2xl shadow-black/70 ring-1 ring-white/10 p-1.5 text-sm text-white animate-popover-in ${
                pos.openUp ? "origin-bottom" : "origin-top"
              }`}
            >
            <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Add to playlist
            </div>

            {creating ? (
              <div className="px-2 py-1.5 flex gap-1.5">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreate();
                    if (e.key === "Escape") {
                      setCreating(false);
                      setNewName("");
                    }
                  }}
                  placeholder="Playlist name..."
                  className="flex-1 min-w-0 bg-card rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
                />
                <button
                  type="button"
                  onClick={() => void handleCreate()}
                  className="px-2.5 py-1.5 rounded-lg bg-accent text-black text-xs font-bold hover:bg-accent-hover cursor-pointer shrink-0"
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-accent hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>New playlist</span>
              </button>
            )}

            <div className="my-1 border-t border-white/[0.08]" />

            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {playlists.length === 0 ? (
                <div className="px-2.5 py-3 text-xs text-zinc-400 text-center">
                  No playlists yet.
                </div>
              ) : (
                playlists.map((pl) => {
                  const alreadyIn = pl.tracks.some((t) => t.id === track.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => void handleTogglePlaylist(pl.id, alreadyIn)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-white truncate">
                          {pl.name}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate capitalize">
                          {pl.sourceType} · {pl.tracks.length} songs
                        </div>
                      </div>
                      {alreadyIn && (
                        <Check size={14} className="text-accent shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
