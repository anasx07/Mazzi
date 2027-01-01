import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Loader2,
  Minus,
  Search,
  Settings,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useEngineStore } from "../store/useEngineStore";
import { useMazziStore } from "../store/useMazziStore";
import type { UserProfileSummary } from "../types/music";
import { Avatar } from "./Avatar";
import { MazziLogo } from "./MazziLogo";
import { NotificationBell } from "./NotificationBell";
import { useShallow } from "zustand/react/shallow";

export function TopBar() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userEditedRef = useRef(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [myProfile, setMyProfile] = useState<UserProfileSummary | null>(null);

  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    void win.isMaximized().then(setIsMaximized).catch(() => {});
    void win
      .onResized(() => {
        void win.isMaximized().then(setIsMaximized).catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);
  const {
    activeView,
    navHistory,
    navIndex,
    goBack,
    goForward,
    setActiveView,
    openUserProfile,
    activeUserId,
    searchQuery,
    setSearchQuery,
    runSearch,
    serverConnected,
    config,
    downloads,
    downloadManagerOpen,
    toggleDownloadManager,
  } = useMazziStore(
    useShallow((s) => ({
      activeView: s.activeView,
      navHistory: s.navHistory,
      navIndex: s.navIndex,
      goBack: s.goBack,
      goForward: s.goForward,
      setActiveView: s.setActiveView,
      openUserProfile: s.openUserProfile,
      activeUserId: s.activeUserId,
      searchQuery: s.searchQuery,
      setSearchQuery: s.setSearchQuery,
      runSearch: s.runSearch,
      serverConnected: s.serverConnected,
      config: s.config,
      downloads: s.downloads,
      downloadManagerOpen: s.downloadManagerOpen,
      toggleDownloadManager: s.toggleDownloadManager,
    }))
  );

  useEffect(() => {
    if (!config.serverUrl?.trim()) {
      setMyProfile(null);
      return;
    }
    const fetchProfile = () => {
      void invoke<UserProfileSummary>("server_get_my_profile")
        .then((p) => setMyProfile(p))
        .catch(() => {});
    };
    fetchProfile();
    const onProfileUpdated = (e: Event) => {
      const updated = (e as CustomEvent<UserProfileSummary>).detail;
      if (updated) {
        setMyProfile(updated);
      } else {
        fetchProfile();
      }
    };
    window.addEventListener("mazzi:profile-updated", onProfileUpdated);
    return () =>
      window.removeEventListener("mazzi:profile-updated", onProfileUpdated);
  }, [config.serverUrl, config.serverApiKey]);

  const {
    targets: engineTargets,
    progress: engineProgress,
    dialogOpen: engineDialogOpen,
    isInstalling: engineInstalling,
    restore: restoreEngineDialog,
  } = useEngineStore(
    useShallow((s) => ({
      targets: s.targets,
      progress: s.progress,
      dialogOpen: s.dialogOpen,
      isInstalling: s.isInstalling,
      restore: s.restore,
    }))
  );
  const engineDoneCount = engineTargets.filter(
    (t) => engineProgress[t].status === "done"
  ).length;
  const engineHasError = engineTargets.some(
    (t) => engineProgress[t].status === "error"
  );
  const enginePercent =
    engineTargets.length > 0
      ? Math.round(
          engineTargets.reduce(
            (sum, t) => sum + (engineProgress[t].percent || 0),
            0
          ) / engineTargets.length
        )
      : 0;
  const showEnginePill =
    !engineDialogOpen &&
    engineTargets.length > 0 &&
    (engineInstalling || engineHasError);

  const dlEntries = Object.values(downloads);
  const activeDlCount = dlEntries.filter(
    (d) =>
      d.status === "searching" ||
      d.status === "downloading" ||
      d.status === "processing"
  ).length;
  const failedDlCount = dlEntries.filter((d) => d.status === "error").length;

  const canBack = navIndex > 0;
  const canForward = navIndex < navHistory.length - 1;
  const hasServerConfigured = Boolean(config.serverUrl?.trim());

  useEffect(() => {
    const onFocusSearch = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("mazzi:focus-search", onFocusSearch);
    return () => window.removeEventListener("mazzi:focus-search", onFocusSearch);
  }, []);

  useEffect(() => {
    if (!userEditedRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      void runSearch("");
      return;
    }

    debounceRef.current = setTimeout(() => {
      if (useMazziStore.getState().activeView !== "search") {
        setActiveView("search");
      }
      void runSearch(trimmed);
    }, 350);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery, runSearch, setActiveView]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    userEditedRef.current = false;
    if (activeView !== "search") {
      setActiveView("search");
    }
    void runSearch(searchQuery);
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button, input, form")) return;
        void getCurrentWindow().toggleMaximize();
      }}
      className="h-12 shrink-0 pl-3 pr-1 flex items-center justify-between gap-4 bg-canvas select-none"
    >
      {/* Left: Brand + Navigation History */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={() => setActiveView("home")}
          title="Mazzi Home"
          className="flex items-center gap-2 pr-1 text-left cursor-pointer group"
        >
          <MazziLogo
            size={28}
            withBadge={false}
            className="group-hover:scale-105 transition-transform"
          />
          <span className="text-[15px] font-extrabold tracking-tight text-white">
            Mazzi
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            onClick={goBack}
            disabled={!canBack}
            title="Go back"
            className="w-8 h-8 rounded-full bg-card/80 text-white flex items-center justify-center hover:bg-card-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={goForward}
            disabled={!canForward}
            title="Go forward"
            className="w-8 h-8 rounded-full bg-card/80 text-white flex items-center justify-center hover:bg-card-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Center: Global Search */}
      <form onSubmit={handleSubmit} className="flex-1 max-w-md">
        <div className="relative group">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 group-focus-within:text-white transition-colors"
          />
          <input
            ref={inputRef}
            value={searchQuery}
            onChange={(e) => {
              userEditedRef.current = true;
              setSearchQuery(e.target.value);
            }}
            onFocus={() => {
              if (activeView !== "search" && searchQuery.trim()) {
                setActiveView("search");
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (searchQuery) {
                  if (debounceRef.current) clearTimeout(debounceRef.current);
                  userEditedRef.current = false;
                  setSearchQuery("");
                } else {
                  inputRef.current?.blur();
                }
              }
            }}
            placeholder="What do you want to play?"
            className="w-full bg-[#211D18] hover:bg-[#2A251E] focus:bg-[#2A251E] rounded-full pl-10 pr-16 py-2 text-sm text-white placeholder:text-zinc-400 outline-none ring-1 ring-transparent focus:ring-accent/40 transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                if (debounceRef.current) clearTimeout(debounceRef.current);
                userEditedRef.current = false;
                setSearchQuery("");
                void runSearch("");
                inputRef.current?.focus();
              }}
              title="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          ) : (
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-medium text-zinc-500 bg-black/50 px-1.5 py-0.5 rounded">
              Ctrl K
            </span>
          )}
        </div>
      </form>

      {/* Right: Engine Setup Pill + VPS Status + Quick Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {showEnginePill && (
          <button
            onClick={restoreEngineDialog}
            title="Show audio engine setup progress"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              engineHasError
                ? "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                : "bg-accent/15 text-accent hover:bg-accent/25"
            }`}
          >
            {engineInstalling && <Loader2 size={12} className="animate-spin" />}
            <span className="tabular-nums">
              {engineHasError
                ? "Setup failed"
                : `Engines ${engineDoneCount}/${engineTargets.length} · ${enginePercent}%`}
            </span>
          </button>
        )}

        {hasServerConfigured && (
          <button
            onClick={() => setActiveView("settings")}
            title={
              serverConnected
                ? "Connected to Mazzi Server"
                : "Server offline — click to check settings"
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              serverConnected
                ? "bg-accent/12 text-accent hover:bg-accent/20"
                : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            {serverConnected ? <Cloud size={13} /> : <CloudOff size={13} />}
            <span className="hidden sm:inline">
              {serverConnected ? "Online" : "Offline"}
            </span>
          </button>
        )}

        <NotificationBell />

        {myProfile && (
          <button
            onClick={() => openUserProfile(myProfile.id)}
            title={`${myProfile.displayName} — My Profile`}
            className={`rounded-full overflow-hidden ring-2 transition-all cursor-pointer ${
              activeView === "profile" && activeUserId === myProfile.id
                ? "ring-accent"
                : "ring-white/15 hover:ring-accent/70"
            }`}
          >
            <Avatar
              name={myProfile.displayName}
              serverUrl={config.serverUrl}
              avatarUrl={myProfile.avatarUrl}
              size="sm"
              ringClassName=""
            />
          </button>
        )}

        <button
          data-download-toggle
          onClick={toggleDownloadManager}
          title="Download Manager"
          className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            downloadManagerOpen
              ? "bg-white text-black"
              : "bg-card/80 text-zinc-300 hover:text-white hover:bg-card-hover"
          }`}
        >
          <Download size={15} />
          {activeDlCount > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-accent text-black text-[9px] font-bold flex items-center justify-center tabular-nums">
              {activeDlCount}
            </span>
          ) : failedDlCount > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
              {failedDlCount}
            </span>
          ) : null}
        </button>

        <button
          onClick={() => setActiveView("settings")}
          title="Settings"
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            activeView === "settings"
              ? "bg-white text-black"
              : "bg-card/80 text-zinc-300 hover:text-white hover:bg-card-hover"
          }`}
        >
          <Settings size={15} />
        </button>

        {/* Custom Dark Window Controls (frameless Tauri window) */}
        <div className="flex items-center ml-2 pl-2 border-l border-white/[0.08]">
          <button
            onClick={() => void getCurrentWindow().minimize()}
            title="Minimize"
            aria-label="Minimize window"
            className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Minus size={15} />
          </button>
          <button
            onClick={() => void getCurrentWindow().toggleMaximize()}
            title={isMaximized ? "Restore" : "Maximize"}
            aria-label={isMaximized ? "Restore window" : "Maximize window"}
            className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isMaximized ? <Copy size={12} /> : <Square size={12} />}
          </button>
          <button
            onClick={() => void getCurrentWindow().close()}
            title="Close"
            aria-label="Close window"
            className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-red-500/85 transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
