import {
  Disc3,
  Heart,
  Home,
  Link2,
  Plus,
  Search,
  Settings,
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
    isConnected,
    createCustomPlaylist,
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
    view: "home" | "search" | "import" | "settings",
    label: string,
    Icon: typeof Home
  ) => {
    const active = activeView === view;
    return (
      <button
        key={view}
        onClick={() => setActiveView(view)}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
          active
            ? "bg-zinc-800/90 text-white"
            : "text-zinc-400 hover:text-white hover:bg-zinc-900"
        }`}
      >
        <Icon size={19} className={active ? "text-[#1DB954]" : ""} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <aside className="w-64 shrink-0 bg-[#050505] border-r border-zinc-800/80 flex flex-col h-full p-3 gap-3">
      {/* Brand */}
      <div className="flex items-center justify-between px-2 pt-1 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1DB954] flex items-center justify-center shadow-lg shadow-[#1DB954]/20">
            <Disc3 size={18} className="text-black" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight leading-none">
              Mazzi
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#1DB954]" />
              {isConnected ? "Deezer · iTunes · Spotify" : "Deezer · iTunes Free"}
            </div>
          </div>
        </div>
      </div>

      {/* Main Nav */}
      <nav className="flex flex-col gap-1">
        {navItem("home", "Home", Home)}
        {navItem("search", "Search Music", Search)}
        {navItem("import", "Import URL", Link2)}
        {navItem("settings", "Settings", Settings)}
      </nav>

      {/* Library Header */}
      <div className="mt-2 pt-3 border-t border-zinc-800/80 flex items-center justify-between px-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Your Library
        </span>
        <button
          onClick={() => setCreating((v) => !v)}
          title="New playlist"
          className="text-zinc-400 hover:text-white p-1 rounded-md hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <Plus size={16} />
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
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#1DB954]"
          />
          <button
            onClick={() => void handleCreate()}
            className="px-2.5 py-1.5 rounded-md bg-[#1DB954] text-black text-xs font-semibold cursor-pointer"
          >
            Add
          </button>
        </div>
      )}

      {/* Liked Songs */}
      <button
        onClick={() => setActiveView("liked")}
        className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors cursor-pointer ${
          activeView === "liked"
            ? "bg-zinc-800/90 text-white"
            : "text-zinc-300 hover:bg-zinc-900"
        }`}
      >
        <div className="w-10 h-10 rounded-md bg-gradient-to-br from-indigo-600 to-emerald-400 flex items-center justify-center shrink-0">
          <Heart size={16} className="text-white fill-white" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">Liked Songs</div>
          <div className="text-xs text-zinc-500">
            {library.savedTracks.length} tracks
          </div>
        </div>
      </button>

      {/* Playlists List */}
      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
        {library.playlists.length === 0 ? (
          <div className="px-2 py-6 text-xs text-zinc-500 leading-relaxed">
            No imported playlists yet. Paste a Spotify playlist or album link in{" "}
            <button
              onClick={() => setActiveView("import")}
              className="text-[#1DB954] hover:underline cursor-pointer"
            >
              Import URL
            </button>
            .
          </div>
        ) : (
          library.playlists.map((pl) => {
            const active =
              activeView === "playlist" && activePlaylistId === pl.id;
            return (
              <button
                key={pl.id}
                onClick={() => setActiveView("playlist", pl.id)}
                className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-zinc-800/90 text-white"
                    : "text-zinc-300 hover:bg-zinc-900"
                }`}
              >
                <CoverImage
                  localPath={pl.localCoverPath}
                  remoteUrl={pl.coverUrl}
                  alt={pl.name}
                  className="w-10 h-10 rounded-md"
                  iconSize={16}
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{pl.name}</div>
                  <div className="text-xs text-zinc-500 truncate capitalize">
                    {pl.sourceType} · {pl.tracks.length} tracks
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
