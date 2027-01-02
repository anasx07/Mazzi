import { invoke } from "@tauri-apps/api/core";
import {
  BarChart3,
  Heart,
  Home,
  Library,
  Link2,
  Plus,
  Search,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { getDraggedTrack, hasTrackDragData } from "../utils/trackDrag";
import { CoverImage } from "./CoverImage";
import { useShallow } from "zustand/react/shallow";

interface SidebarArtistItem {
  artistId?: string;
  name: string;
  pictureUrl?: string;
  subtitle: string;
}

export function Sidebar() {
  const {
    activeView,
    activePlaylistId,
    activeArtistId,
    setActiveView,
    openArtist,
    library,
    config,
    createCustomPlaylist,
    addTrackToPlaylist,
    toggleLikeTrack,
    currentTrack,
    isPlaying,
  } = useMazziStore(
    useShallow((s) => ({
      activeView: s.activeView,
      activePlaylistId: s.activePlaylistId,
      activeArtistId: s.activeArtistId,
      setActiveView: s.setActiveView,
      openArtist: s.openArtist,
      library: s.library,
      config: s.config,
      createCustomPlaylist: s.createCustomPlaylist,
      addTrackToPlaylist: s.addTrackToPlaylist,
      toggleLikeTrack: s.toggleLikeTrack,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
    }))
  );
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [libTab, setLibTab] = useState<"playlists" | "artists">("playlists");
  const [libFilter, setLibFilter] = useState("");
  const [showFilter, setShowFilter] = useState(false);
  const [sidebarArtists, setSidebarArtists] = useState<SidebarArtistItem[]>([]);

  const loadSidebarArtists = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setSidebarArtists([]);
      return;
    }
    const followRes = await invoke<{
      artists?: { artistId: string; name: string; pictureUrl?: string }[];
    }>("server_list_followed_artists").catch(() => null);

    const seen = new Set<string>();
    const followed: SidebarArtistItem[] = [];

    for (const f of followRes?.artists || []) {
      const key = f.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      followed.push({
        artistId: f.artistId,
        name: f.name,
        pictureUrl: f.pictureUrl,
        subtitle: "Following",
      });
    }

    setSidebarArtists(followed);
  }, [config.serverUrl]);

  useEffect(() => {
    void loadSidebarArtists();
    const onChanged = () => void loadSidebarArtists();
    window.addEventListener("mazzi:artist-follow-changed", onChanged);
    return () =>
      window.removeEventListener("mazzi:artist-follow-changed", onChanged);
  }, [loadSidebarArtists]);

  const handleCreate = async () => {
    if (!newName.trim()) {
      setCreating(false);
      return;
    }
    await createCustomPlaylist(newName);
    setNewName("");
    setCreating(false);
  };

  const PRIMARY_NAV = [
    { view: "home", label: "Home", Icon: Home },
    { view: "search", label: "Search", Icon: Search },
    { view: "import", label: "Import URL", Icon: Link2 },
    { view: "stats", label: "My Stats", Icon: BarChart3 },
    { view: "people", label: "Community", Icon: Users },
  ] as const;

  const navButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{
    top: number;
    height: number;
    visible: boolean;
    animate: boolean;
  }>({ top: 8, height: 24, visible: false, animate: false });

  useLayoutEffect(() => {
    const el = navButtonRefs.current[activeView];
    if (el) {
      const top = el.offsetTop + 8;
      const height = Math.max(16, el.offsetHeight - 16);
      setPill((prev) => ({
        top,
        height,
        visible: true,
        animate: prev.visible || prev.animate,
      }));
    } else {
      setPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    }
  }, [activeView]);

  return (
    <aside className="w-[260px] shrink-0 flex flex-col gap-2 h-full">
      {/* Top Bento Card: Primary Nav */}
      <div className="rounded-xl bg-panel ring-1 ring-white/[0.04] p-3 flex flex-col">
        <nav aria-label="Primary navigation" className="relative flex flex-col gap-0.5">
          {/* Sliding vertical accent pill */}
          <span
            aria-hidden="true"
            style={{
              transform: `translateY(${pill.top}px) scaleY(${pill.visible ? 1 : 0.4})`,
              height: `${pill.height}px`,
            }}
            className={`pointer-events-none absolute left-0 top-0 z-10 w-[3px] origin-center rounded-r-full bg-accent shadow-[0_0_8px_rgba(var(--accent-rgb),0.45)] ${
              pill.animate
                ? "transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                : ""
            } ${pill.visible ? "opacity-100" : "opacity-0"}`}
          />
          {PRIMARY_NAV.map(({ view, label, Icon }) => {
            const active = activeView === view;
            return (
              <button
                key={view}
                ref={(node) => {
                  navButtonRefs.current[view] = node;
                }}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveView(view)}
                className={`relative w-full flex items-center gap-3.5 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                  active
                    ? "text-white bg-white/[0.08]"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Icon
                  size={20}
                  className={`transition-colors duration-150 ${
                    active ? "text-accent" : ""
                  }`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Bento Card: Library */}
      <div className="flex-1 min-h-0 rounded-xl bg-panel ring-1 ring-white/[0.04] p-3 flex flex-col gap-2.5 overflow-hidden">
        <div className="flex items-center justify-between px-2 pt-0.5">
          <div className="flex items-center gap-2 text-zinc-400">
            <Library size={18} />
            <span className="text-sm font-bold text-zinc-300">
              Your Library
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                setShowFilter((v) => !v);
                if (showFilter) setLibFilter("");
              }}
              title="Search in Your Library"
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                showFilter
                  ? "text-accent bg-accent/15"
                  : "text-zinc-400 hover:text-white hover:bg-white/10"
              }`}
            >
              <Search size={14} />
            </button>
            <button
              onClick={() => setCreating((v) => !v)}
              title="Create playlist"
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus size={17} />
            </button>
          </div>
        </div>

        {/* Playlists | Artists Pills */}
        <div className="flex items-center gap-1.5 px-1">
          {(
            [
              { id: "playlists", label: "Playlists" },
              {
                id: "artists",
                label: `Artists${
                  sidebarArtists.length > 0 ? ` (${sidebarArtists.length})` : ""
                }`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              onClick={() => setLibTab(pill.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                libTab === pill.id
                  ? "bg-white text-black"
                  : "bg-white/[0.07] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {showFilter && (
          <div className="px-1 relative">
            <input
              autoFocus
              value={libFilter}
              onChange={(e) => setLibFilter(e.target.value)}
              placeholder={`Filter ${libTab}...`}
              className="w-full bg-[#211D18] rounded-lg pl-2.5 pr-7 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
            />
            {libFilter && (
              <button
                onClick={() => setLibFilter("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}

        {creating && (
          <div className="px-1 flex gap-1.5">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreate();
                if (e.key === "Escape") setCreating(false);
              }}
              placeholder="Playlist name..."
              className="flex-1 bg-[#211D18] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
            />
            <button
              onClick={() => void handleCreate()}
              className="px-3 py-1.5 rounded-lg bg-accent text-black text-xs font-bold hover:bg-accent-hover cursor-pointer"
            >
              Add
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {libTab === "artists" ? (
            (() => {
              const q = libFilter.trim().toLowerCase();
              const visibleArtists = q
                ? sidebarArtists.filter((a) =>
                    a.name.toLowerCase().includes(q)
                  )
                : sidebarArtists;
              if (visibleArtists.length === 0) {
                return (
                  <div className="mx-1 mt-3 p-4 rounded-xl bg-card space-y-1.5 text-center">
                    <div className="text-xs font-bold text-white">
                      {q ? "No matching artists" : "No followed artists yet"}
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Follow artists from their page to keep them pinned here.
                    </p>
                  </div>
                );
              }
              return visibleArtists.map((a) => {
                const active =
                  activeView === "artist" &&
                  ((a.artistId && activeArtistId === a.artistId) ||
                    false);
                return (
                  <button
                    key={a.artistId || a.name}
                    onClick={() =>
                      void openArtist({ id: a.artistId || null, name: a.name })
                    }
                    className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-300 hover:bg-white/[0.05]"
                    }`}
                  >
                    <CoverImage
                      remoteUrl={a.pictureUrl ?? null}
                      localPath={null}
                      alt={a.name}
                      className="w-11 h-11 rounded-full shadow-sm"
                      iconSize={16}
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold truncate ${
                          active ? "text-accent" : "text-white"
                        }`}
                      >
                        {a.name}
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Artist · {a.subtitle}
                      </div>
                    </div>
                  </button>
                );
              });
            })()
          ) : (
            <>
              {/* Liked Songs */}
              {(!libFilter.trim() ||
                "liked songs".includes(libFilter.trim().toLowerCase())) && (
                <button
                  onClick={() => setActiveView("liked")}
                  onDragOver={(e) => {
                    if (!hasTrackDragData(e)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    if (dropTargetId !== "liked") setDropTargetId("liked");
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === "liked") setDropTargetId(null);
                  }}
                  onDrop={(e) => {
                    const track = getDraggedTrack(e);
                    setDropTargetId(null);
                    if (!track) return;
                    e.preventDefault();
                    const alreadyLiked = library.savedTracks.some(
                      (t) => t.id === track.id
                    );
                    if (!alreadyLiked) {
                      void toggleLikeTrack(track);
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-all cursor-pointer ${
                    dropTargetId === "liked"
                      ? "bg-accent/15 ring-2 ring-accent text-white"
                      : activeView === "liked"
                      ? "bg-white/[0.1] text-white"
                      : "text-zinc-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="w-11 h-11 rounded-md bg-gradient-to-br from-accent via-[#EA580C] to-[#BE123C] flex items-center justify-center shrink-0 shadow-md">
                    <Heart size={18} className="text-white fill-white" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold truncate ${
                        activeView === "liked" ? "text-accent" : "text-white"
                      }`}
                    >
                      Liked Songs
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Playlist · {library.savedTracks.length} songs
                    </div>
                  </div>
                </button>
              )}

              {/* Playlists */}
              {library.playlists.length === 0 ? (
                <div className="mx-1 mt-3 p-4 rounded-xl bg-card space-y-2.5">
                  <div className="text-xs font-bold text-white">
                    Build your library
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Create a playlist or import one from Deezer, Apple Music, or
                    Spotify.
                  </p>
                  <button
                    onClick={() => setActiveView("import")}
                    className="px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold hover:scale-105 transition-transform cursor-pointer"
                  >
                    Import Playlist
                  </button>
                </div>
              ) : (
                library.playlists
                  .filter(
                    (pl) =>
                      !libFilter.trim() ||
                      pl.name
                        .toLowerCase()
                        .includes(libFilter.trim().toLowerCase())
                  )
                  .map((pl) => {
                    const active =
                      activeView === "playlist" && activePlaylistId === pl.id;
                    const isPlayingHere = Boolean(
                      isPlaying &&
                        currentTrack &&
                        pl.tracks.some((t) => t.id === currentTrack.id)
                    );
                    return (
                      <button
                        key={pl.id}
                        onClick={() => setActiveView("playlist", pl.id)}
                        onDragOver={(e) => {
                          if (!hasTrackDragData(e)) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "copy";
                          if (dropTargetId !== pl.id) setDropTargetId(pl.id);
                        }}
                        onDragLeave={() => {
                          if (dropTargetId === pl.id) setDropTargetId(null);
                        }}
                        onDrop={(e) => {
                          const track = getDraggedTrack(e);
                          setDropTargetId(null);
                          if (!track) return;
                          e.preventDefault();
                          void addTrackToPlaylist(pl.id, track);
                        }}
                        className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-all cursor-pointer ${
                          dropTargetId === pl.id
                            ? "bg-accent/15 ring-2 ring-accent text-white"
                            : active
                            ? "bg-white/[0.1] text-white"
                            : "text-zinc-300 hover:bg-white/[0.05]"
                        }`}
                      >
                        <CoverImage
                          localPath={pl.localCoverPath}
                          remoteUrl={pl.coverUrl}
                          alt={pl.name}
                          className="w-11 h-11 rounded-md shadow-sm"
                          iconSize={16}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-semibold truncate ${
                              active || isPlayingHere
                                ? "text-accent"
                                : "text-white"
                            }`}
                          >
                            {pl.name}
                          </div>
                          <div className="text-xs text-zinc-400 truncate capitalize mt-0.5">
                            {pl.sourceType} · {pl.tracks.length} songs
                          </div>
                        </div>
                        {isPlayingHere && (
                          <Volume2
                            size={15}
                            className="text-accent shrink-0 mr-1"
                          />
                        )}
                      </button>
                    );
                  })
              )}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
