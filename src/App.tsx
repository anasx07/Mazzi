import { ChevronLeft, ChevronRight } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { DownloadManager } from "./components/DownloadManager";
import { EngineSetupDialog } from "./components/EngineSetupDialog";
import { FullScreenPlayer } from "./components/FullScreenPlayer";
import { PlayerBar } from "./components/PlayerBar";
import { QueueDrawer } from "./components/QueueDrawer";
import { FixAudioModal } from "./components/FixAudioModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { UpdateBanner } from "./components/UpdateBanner";
import { useEngineStore } from "./store/useEngineStore";
import { useMazziStore } from "./store/useMazziStore";
import { useUpdaterStore } from "./store/useUpdaterStore";
import { ArtistView } from "./views/ArtistView";
import { CollectionView } from "./views/CollectionView";
import { CommunityView } from "./views/CommunityView";
import { HomeView } from "./views/HomeView";
import { ImportView } from "./views/ImportView";
import { PlaylistView } from "./views/PlaylistView";
import { RadioView } from "./views/RadioView";
import { SearchView } from "./views/SearchView";
import { SettingsView } from "./views/SettingsView";
import { StatsView } from "./views/StatsView";
import { UserProfileView } from "./views/UserProfileView";
import { useShallow } from "zustand/react/shallow";

export function App() {
  const {
    activeView,
    activePlaylistId,
    activeArtistId,
    loadConfig,
    loadLibrary,
    loadHomeFeed,
    refreshCacheStats,
    checkDownloaderStatus,
    initDownloadListener,
    togglePlayPause,
    playNext,
    playPrevious,
    setVolume,
    queueOpen,
    toggleQueue,
    toast,
  } = useMazziStore(
    useShallow((s) => ({
      activeView: s.activeView,
      activePlaylistId: s.activePlaylistId,
      activeArtistId: s.activeArtistId,
      loadConfig: s.loadConfig,
      loadLibrary: s.loadLibrary,
      loadHomeFeed: s.loadHomeFeed,
      refreshCacheStats: s.refreshCacheStats,
      checkDownloaderStatus: s.checkDownloaderStatus,
      initDownloadListener: s.initDownloadListener,
      togglePlayPause: s.togglePlayPause,
      playNext: s.playNext,
      playPrevious: s.playPrevious,
      setVolume: s.setVolume,
      queueOpen: s.queueOpen,
      toggleQueue: s.toggleQueue,
      toast: s.toast,
    }))
  );
  const { loadCurrentVersion, checkForUpdates } = useUpdaterStore(
    useShallow((s) => ({
      loadCurrentVersion: s.loadCurrentVersion,
      checkForUpdates: s.checkForUpdates,
    }))
  );
  const { initListener: initEngineListener, autoInstallIfMissing } = useEngineStore(
    useShallow((s) => ({
      initListener: s.initListener,
      autoInstallIfMissing: s.autoInstallIfMissing,
    }))
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    const onOpenShortcuts = () => setShortcutsOpen(true);
    window.addEventListener("mazzi:open-shortcuts", onOpenShortcuts);
    return () =>
      window.removeEventListener("mazzi:open-shortcuts", onOpenShortcuts);
  }, []);

  useEffect(() => {
    void loadLibrary();
    void loadConfig();
    void loadHomeFeed();
    void refreshCacheStats();
    void loadCurrentVersion();
    void checkForUpdates(false);

    let active = true;
    let cleanup: (() => void) | undefined;
    let cleanupEngine: (() => void) | undefined;

    void initEngineListener().then((fn) => {
      if (!active) {
        fn();
      } else {
        cleanupEngine = fn;
        void checkDownloaderStatus().then(() => {
          if (active) {
            autoInstallIfMissing(useMazziStore.getState().downloaderStatus);
          }
        });
      }
    });

    void initDownloadListener().then((fn) => {
      if (!active) {
        fn();
      } else {
        cleanup = fn;
      }
    });
    return () => {
      active = false;
      cleanup?.();
      cleanupEngine?.();
    };
  }, [
    loadLibrary,
    loadConfig,
    loadHomeFeed,
    refreshCacheStats,
    checkDownloaderStatus,
    initDownloadListener,
    initEngineListener,
    autoInstallIfMissing,
    loadCurrentVersion,
    checkForUpdates,
  ]);

  // Keep serverTracks index fresh in the background (every 60s & on tab focus)
  // so tracks recently uploaded by friends show as cached and stream directly.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        void useMazziStore.getState().refreshServerTracks();
      }
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const presenceTrack = useMazziStore((s) => s.currentTrack);
  const presencePlaying = useMazziStore((s) => s.isPlaying);
  const presenceHasServer = useMazziStore((s) =>
    Boolean(s.config.serverUrl?.trim())
  );
  const wasPresenceLiveRef = useRef(false);

  // Keep live listening presence accurate on Mazzi Server:
  // heartbeat every 30s while playing, clear immediately on pause/close.
  useEffect(() => {
    if (!presenceHasServer) {
      wasPresenceLiveRef.current = false;
      return;
    }
    const sendPresence = (
      presenceState: "playing" | "paused" | "stopped",
      track: typeof presenceTrack
    ) => {
      void invoke("server_update_presence", {
        presenceState,
        trackId: track?.id || "",
        title: track?.title || "",
        artist: track?.artist || "",
      }).catch(() => {});
    };

    if (presencePlaying && presenceTrack) {
      wasPresenceLiveRef.current = true;
      sendPresence("playing", presenceTrack);
      const timer = window.setInterval(() => {
        sendPresence("playing", presenceTrack);
      }, 30_000);
      const onUnload = () => sendPresence("stopped", presenceTrack);
      window.addEventListener("beforeunload", onUnload);
      return () => {
        window.clearInterval(timer);
        window.removeEventListener("beforeunload", onUnload);
      };
    }

    if (wasPresenceLiveRef.current) {
      wasPresenceLiveRef.current = false;
      sendPresence("paused", presenceTrack);
    }
  }, [presenceHasServer, presencePlaying, presenceTrack]);

  // Global keyboard shortcuts: Space, Ctrl+K, M, ArrowLeft/Right (seek ±5s), ArrowUp/Down (vol ±5%), Shift+N/P
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        window.dispatchEvent(new Event("mazzi:focus-search"));
        return;
      }

      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        useMazziStore.getState().goBack();
        return;
      }
      if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        useMazziStore.getState().goForward();
        return;
      }
      if (inInput) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === "m") {
        window.dispatchEvent(new Event("mazzi:toggle-mute"));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mazzi:seek-delta", { detail: -5 }));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mazzi:seek-delta", { detail: 5 }));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setVolume(Math.min(1, useMazziStore.getState().volume + 0.05));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setVolume(Math.max(0, useMazziStore.getState().volume - 0.05));
      } else if (e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        playNext();
      } else if (e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        playPrevious();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlayPause, playNext, playPrevious, setVolume]);

  // Support mouse side buttons (Back = button 3, Forward = button 4) using Mazzi's nav stack
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        useMazziStore.getState().goBack();
      } else if (e.button === 4) {
        e.preventDefault();
        useMazziStore.getState().goForward();
      }
    };
    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("auxclick", onAuxClick);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("auxclick", onAuxClick);
    };
  }, []);

  // Disable browser default right-click menu (keep it inside text inputs for Copy/Paste)
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (!inEditable) {
        e.preventDefault();
      }
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  const renderView = () => {
    switch (activeView) {
      case "search":
        return <SearchView />;
      case "import":
        return <ImportView />;
      case "stats":
        return <StatsView />;
      case "people":
        return <CommunityView />;
      case "profile":
        return <UserProfileView />;
      case "radio":
        return <RadioView />;
      case "collection":
        return <CollectionView />;
      case "playlist":
        return <PlaylistView mode="playlist" />;
      case "artist":
        return <ArtistView />;
      case "liked":
        return <PlaylistView mode="liked" />;
      case "settings":
        return <SettingsView />;
      case "home":
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-canvas text-white overflow-hidden">
      <DownloadManager />
      <EngineSetupDialog />
      <FullScreenPlayer />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <FixAudioModal />
      <TrackContextMenu />
      <TopBar />
      <UpdateBanner />
      <div className="relative flex flex-1 min-h-0 gap-2 px-2 pb-0 overflow-hidden">
        <Sidebar />
        <main className="flex-1 min-w-0 rounded-xl bg-panel ring-1 ring-white/[0.04] flex flex-col overflow-hidden">
          <div id="mazzi-main-scroll" className="flex-1 overflow-y-auto @container">
            <div
              key={
                activeView === "playlist"
                  ? `playlist:${activePlaylistId ?? ""}`
                  : activeView === "artist"
                  ? `artist:${activeArtistId ?? ""}`
                  : activeView
              }
              className="animate-view-enter min-h-full"
            >
              {renderView()}
            </div>
          </div>
        </main>
        <QueueDrawer />
        <button
          type="button"
          onClick={toggleQueue}
          title={queueOpen ? "Hide Now Playing view" : "Show Now Playing view"}
          aria-label={queueOpen ? "Hide Now Playing view" : "Show Now Playing view"}
          className={`group/peek fixed right-0 top-1/2 -translate-y-1/2 z-30 h-16 w-4 hover:w-6 rounded-l-lg flex items-center justify-center transition-all duration-150 cursor-pointer ${
            queueOpen
              ? "bg-transparent hover:bg-card/95 text-transparent hover:text-white"
              : "bg-card/85 hover:bg-card-hover ring-1 ring-white/10 text-zinc-400 hover:text-accent"
          }`}
        >
          {queueOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </div>
      <PlayerBar />

      {toast && (
        <button
          type="button"
          role="status"
          onClick={() => useMazziStore.setState({ toast: null })}
          title="Click to dismiss"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[110] px-4 py-2 rounded-full bg-card-hover hover:bg-[#322C25] text-xs font-medium text-white shadow-2xl ring-1 ring-white/15 cursor-pointer transition-colors"
        >
          {toast}
        </button>
      )}
    </div>
  );
}

export default App;
