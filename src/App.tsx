import { useEffect } from "react";
import { PlayerBar } from "./components/PlayerBar";
import { Sidebar } from "./components/Sidebar";
import { UpdateBanner } from "./components/UpdateBanner";
import { useMazziStore } from "./store/useMazziStore";
import { useUpdaterStore } from "./store/useUpdaterStore";
import { HomeView } from "./views/HomeView";
import { ImportView } from "./views/ImportView";
import { PlaylistView } from "./views/PlaylistView";
import { SearchView } from "./views/SearchView";
import { SettingsView } from "./views/SettingsView";

export function App() {
  const {
    activeView,
    loadConfig,
    loadLibrary,
    loadHomeFeed,
    refreshCacheStats,
    checkDownloaderStatus,
    initDownloadListener,
    toast,
  } = useMazziStore();
  const { loadCurrentVersion, checkForUpdates } = useUpdaterStore();

  useEffect(() => {
    void loadLibrary();
    void loadConfig();
    void loadHomeFeed();
    void refreshCacheStats();
    void checkDownloaderStatus();
    void loadCurrentVersion();
    void checkForUpdates(false);

    let active = true;
    let cleanup: (() => void) | undefined;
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
    };
  }, [
    loadLibrary,
    loadConfig,
    loadHomeFeed,
    refreshCacheStats,
    checkDownloaderStatus,
    initDownloadListener,
    loadCurrentVersion,
    checkForUpdates,
  ]);

  const renderView = () => {
    switch (activeView) {
      case "search":
        return <SearchView />;
      case "import":
        return <ImportView />;
      case "playlist":
        return <PlaylistView mode="playlist" />;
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
    <div className="h-screen w-screen flex flex-col bg-[#0a0a0a] text-white overflow-hidden">
      <UpdateBanner />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-y-auto bg-gradient-to-b from-[#151515] via-[#0d0d0d] to-[#0a0a0a]">
          {renderView()}
        </main>
      </div>
      <PlayerBar />

      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-800 border border-zinc-700 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
