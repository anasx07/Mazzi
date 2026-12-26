import {
  BarChart3,
  Disc3,
  Heart,
  Home,
  Library,
  Link2,
  Plus,
  Search,
  Users,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { CoverImage } from "./CoverImage";

export function Sidebar() {
  const {
    activeView,
    activePlaylistId,
    setActiveView,
    library,
    createCustomPlaylist,
    currentTrack,
    isPlaying,
  } = useMazziStore();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const handleCreate = async () => {
    if (!newName.trim()) {
      setCreating(false);
      return;
    }
    await createCustomPlaylist(newName);
    setNewName("");
    setCreating(false);
  };

  const navItem = (
    view: "home" | "search" | "import" | "stats" | "people",
    label: string,
    Icon: typeof Home
  ) => {
    const active = activeView === view;
    return (
      <button
        key={view}
        onClick={() => setActiveView(view)}
        className={`relative w-full flex items-center gap-3.5 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
          active
            ? "text-white bg-white/[0.08]"
            : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
        }`}
      >
        {active && (
          <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#1DB954]" />
        )}
        <Icon size={20} className={active ? "text-[#1DB954]" : ""} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <aside className="w-[260px] shrink-0 flex flex-col gap-2 h-full">
      {/* Top Bento Card: Brand + Primary Nav */}
      <div className="rounded-xl bg-[#121212] ring-1 ring-white/[0.04] p-3 flex flex-col gap-2">
        <button
          onClick={() => setActiveView("home")}
          className="flex items-center gap-2.5 px-2 py-1 text-left cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-full bg-[#1DB954] flex items-center justify-center shadow-lg shadow-[#1DB954]/20 group-hover:scale-105 transition-transform">
            <Disc3 size={18} className="text-black" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white">
            Mazzi
          </span>
        </button>

        <nav className="flex flex-col gap-0.5 mt-1">
          {navItem("home", "Home", Home)}
          {navItem("search", "Search", Search)}
          {navItem("import", "Import URL", Link2)}
          {navItem("stats", "My Stats", BarChart3)}
          {navItem("people", "Friends", Users)}
        </nav>
      </div>

      {/* Bottom Bento Card: Library */}
      <div className="flex-1 min-h-0 rounded-xl bg-[#121212] ring-1 ring-white/[0.04] p-3 flex flex-col gap-2.5 overflow-hidden">
        <div className="flex items-center justify-between px-2 pt-0.5">
          <div className="flex items-center gap-2 text-zinc-400">
            <Library size={18} />
            <span className="text-sm font-bold text-zinc-300">
              Your Library
            </span>
          </div>
          <button
            onClick={() => setCreating((v) => !v)}
            title="Create playlist"
            className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Plus size={17} />
          </button>
        </div>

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
              className="flex-1 bg-[#202020] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-[#1DB954]"
            />
            <button
              onClick={() => void handleCreate()}
              className="px-3 py-1.5 rounded-lg bg-[#1DB954] text-black text-xs font-bold hover:bg-[#1ed760] cursor-pointer"
            >
              Add
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {/* Liked Songs */}
          <button
            onClick={() => setActiveView("liked")}
            className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              activeView === "liked"
                ? "bg-white/[0.1] text-white"
                : "text-zinc-300 hover:bg-white/[0.05]"
            }`}
          >
            <div className="w-11 h-11 rounded-md bg-gradient-to-br from-indigo-500 via-purple-500 to-emerald-400 flex items-center justify-center shrink-0 shadow-md">
              <Heart size={18} className="text-white fill-white" />
            </div>
            <div className="min-w-0">
              <div
                className={`text-sm font-semibold truncate ${
                  activeView === "liked" ? "text-[#1DB954]" : "text-white"
                }`}
              >
                Liked Songs
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">
                Playlist · {library.savedTracks.length} songs
              </div>
            </div>
          </button>

          {/* Playlists */}
          {library.playlists.length === 0 ? (
            <div className="mx-1 mt-3 p-4 rounded-xl bg-[#181818] space-y-2.5">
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
            library.playlists.map((pl) => {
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
                  className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                    active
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
                        active || isPlayingHere ? "text-[#1DB954]" : "text-white"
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
                      className="text-[#1DB954] shrink-0 mr-1"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
