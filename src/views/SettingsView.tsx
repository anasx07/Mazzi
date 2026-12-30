import {
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Keyboard,
  KeyRound,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { useEngineStore } from "../store/useEngineStore";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { useMazziStore } from "../store/useMazziStore";
import { useUpdaterStore } from "../store/useUpdaterStore";
import type { MetadataSource } from "../types/music";
import { formatBytes } from "../utils/format";
import {
  applyTheme,
  getStoredTheme,
  THEME_PRESETS,
  type ThemeAccent,
} from "../utils/theme";
import { useShallow } from "zustand/react/shallow";

type SettingsTab = "all" | "general" | "server" | "downloader" | "updates";

export function SettingsView() {
  const {
    config,
    isConnected,
    connectionError,
    saveConfig,
    testConnection,
    cacheStats,
    refreshCacheStats,
    clearCache,
    downloaderStatus,
    checkDownloaderStatus,
    serverHealth,
    serverConnected,
    prefetchCount,
    setPrefetchCount,
    serverError,
    isSyncingServer,
    testServerConnection,
    syncLibraryWithServer,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      config: s.config,
      isConnected: s.isConnected,
      connectionError: s.connectionError,
      saveConfig: s.saveConfig,
      testConnection: s.testConnection,
      cacheStats: s.cacheStats,
      refreshCacheStats: s.refreshCacheStats,
      clearCache: s.clearCache,
      downloaderStatus: s.downloaderStatus,
      checkDownloaderStatus: s.checkDownloaderStatus,
      serverHealth: s.serverHealth,
      serverConnected: s.serverConnected,
      prefetchCount: s.prefetchCount,
      setPrefetchCount: s.setPrefetchCount,
      serverError: s.serverError,
      isSyncingServer: s.isSyncingServer,
      testServerConnection: s.testServerConnection,
      syncLibraryWithServer: s.syncLibraryWithServer,
      showToast: s.showToast,
    }))
  );
  const {
    currentVersion,
    status: updateStatus,
    availableVersion,
    error: updateError,
    progressPercent,
    checkForUpdates,
    downloadAndInstall,
  } = useUpdaterStore(
    useShallow((s) => ({
      currentVersion: s.currentVersion,
      status: s.status,
      availableVersion: s.availableVersion,
      error: s.error,
      progressPercent: s.progressPercent,
      checkForUpdates: s.checkForUpdates,
      downloadAndInstall: s.downloadAndInstall,
    }))
  );
  const {
    startInstall: startEngineInstall,
    updateYtdlp,
    updateFfmpeg,
    isInstalling: engineInstalling,
    isUpdatingYtdlp,
    isUpdatingFfmpeg,
  } = useEngineStore(
    useShallow((s) => ({
      startInstall: s.startInstall,
      updateYtdlp: s.updateYtdlp,
      updateFfmpeg: s.updateFfmpeg,
      isInstalling: s.isInstalling,
      isUpdatingYtdlp: s.isUpdatingYtdlp,
      isUpdatingFfmpeg: s.isUpdatingFfmpeg,
    }))
  );

  const [activeTab, setActiveTab] = useState<SettingsTab>("all");
  const [themeAccent, setThemeAccent] = useState<ThemeAccent>(getStoredTheme);
  const [showAdvancedSpotify, setShowAdvancedSpotify] = useState(false);
  const [clientId, setClientId] = useState(config.clientId);
  const [clientSecret, setClientSecret] = useState(config.clientSecret);
  const [metadataSource, setMetadataSource] = useState<MetadataSource>(
    config.metadataSource || "deezer"
  );
  const [downloadDir, setDownloadDir] = useState(config.downloadDir || "");
  const [serverUrl, setServerUrl] = useState(config.serverUrl || "");
  const [serverApiKey, setServerApiKey] = useState(config.serverApiKey || "");
  const [inviteInput, setInviteInput] = useState("");
  const [applyingInvite, setApplyingInvite] = useState(false);
  const [autoUploadToServer, setAutoUploadToServer] = useState(
    Boolean(config.autoUploadToServer)
  );
  const [deleteLocalAfterUpload, setDeleteLocalAfterUpload] = useState(
    config.deleteLocalAfterUpload !== false
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingDownloadDir, setSavingDownloadDir] = useState(false);
  const [checkingDeps, setCheckingDeps] = useState(false);
  const [savingServer, setSavingServer] = useState(false);
  const [testingServer, setTestingServer] = useState(false);

  useEffect(() => {
    setClientId(config.clientId);
    setClientSecret(config.clientSecret);
    setMetadataSource(config.metadataSource || "deezer");
    setDownloadDir(config.downloadDir || "");
    setServerUrl(config.serverUrl || "");
    setServerApiKey(config.serverApiKey || "");
    setAutoUploadToServer(Boolean(config.autoUploadToServer));
    setDeleteLocalAfterUpload(config.deleteLocalAfterUpload !== false);
  }, [
    config.clientId,
    config.clientSecret,
    config.metadataSource,
    config.downloadDir,
    config.serverUrl,
    config.serverApiKey,
    config.autoUploadToServer,
    config.deleteLocalAfterUpload,
  ]);

  useEffect(() => {
    void refreshCacheStats();
    void checkDownloaderStatus();
  }, [refreshCacheStats, checkDownloaderStatus]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const next = {
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        metadataSource,
        downloadDir: downloadDir.trim(),
        serverUrl: serverUrl.trim(),
        serverApiKey: serverApiKey.trim(),
        autoUploadToServer,
        deleteLocalAfterUpload,
      };
      await saveConfig(next);
      await checkDownloaderStatus();
      if (next.clientId && next.clientSecret) {
        setTesting(true);
        await testConnection(next);
      }
    } catch (e) {
      showToast(`Failed to save: ${String(e)}`);
    } finally {
      setSaving(false);
      setTesting(false);
    }
  };

  const handleSaveServer = async () => {
    setSavingServer(true);
    try {
      const next = {
        ...config,
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        metadataSource,
        downloadDir: downloadDir.trim(),
        serverUrl: serverUrl.trim(),
        serverApiKey: serverApiKey.trim(),
        autoUploadToServer,
        deleteLocalAfterUpload,
      };
      await saveConfig(next);
      if (next.serverUrl) {
        setTestingServer(true);
        const ok = await testServerConnection(next.serverUrl, next.serverApiKey);
        showToast(
          ok
            ? "Mazzi Server saved & connected!"
            : "Saved, but server connection failed"
        );
      } else {
        showToast("Server settings saved");
      }
    } catch (e) {
      showToast(`Failed to save server settings: ${String(e)}`);
    } finally {
      setSavingServer(false);
      setTestingServer(false);
    }
  };

  const handleTestServer = async () => {
    setTestingServer(true);
    const ok = await testServerConnection(serverUrl.trim(), serverApiKey.trim());
    setTestingServer(false);
    showToast(ok ? "Connected to Mazzi Server!" : "Server connection failed");
  };

  const handleApplyInvite = async () => {
    const raw = inviteInput.trim();
    if (!raw.startsWith("mazzi:")) {
      showToast("Invite code must start with mazzi:");
      return;
    }
    setApplyingInvite(true);
    try {
      const b64 = raw.slice(6).replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const decoded = decodeURIComponent(escape(atob(padded)));
      const parsed = JSON.parse(decoded) as { u?: string; t?: string; n?: string };
      const url = (parsed.u || "").trim().replace(/\/+$/, "");
      const token = (parsed.t || "").trim();
      if (!url || !token) {
        showToast("Invalid invite code");
        return;
      }
      setServerUrl(url);
      setServerApiKey(token);
      setInviteInput("");
      const next = {
        ...config,
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        metadataSource,
        downloadDir: downloadDir.trim(),
        serverUrl: url,
        serverApiKey: token,
        autoUploadToServer,
        deleteLocalAfterUpload,
      };
      await saveConfig(next, "");
      const ok = await testServerConnection(url, token);
      if (ok) {
        await syncLibraryWithServer();
        showToast(
          parsed.n
            ? `Connected as "${parsed.n}" & synced!`
            : "Invite applied & synced!"
        );
      } else {
        showToast("Invite saved, but connection failed");
      }
    } catch {
      showToast("Could not decode invite code");
    } finally {
      setApplyingInvite(false);
    }
  };

  const handleSyncServer = async () => {
    if (
      serverUrl.trim() !== (config.serverUrl || "") ||
      serverApiKey.trim() !== (config.serverApiKey || "") ||
      autoUploadToServer !== Boolean(config.autoUploadToServer)
    ) {
      await saveConfig({
        ...config,
        serverUrl: serverUrl.trim(),
        serverApiKey: serverApiKey.trim(),
        autoUploadToServer,
      });
    }
    await syncLibraryWithServer();
  };

  const handleBrowseDownloadDir = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Choose folder for downloaded MP3 files",
        defaultPath:
          downloadDir.trim() ||
          downloaderStatus?.activeDownloadDir ||
          undefined,
      });
      if (typeof selected === "string" && selected.trim()) {
        setDownloadDir(selected);
        setSavingDownloadDir(true);
        await saveConfig({
          ...config,
          metadataSource,
          downloadDir: selected.trim(),
        });
        await checkDownloaderStatus();
        showToast("Download folder updated");
      }
    } catch (e) {
      showToast(`Failed to update folder: ${String(e)}`);
    } finally {
      setSavingDownloadDir(false);
    }
  };

  const handleSaveDownloadDir = async () => {
    const trimmed = downloadDir.trim();
    if (trimmed === (config.downloadDir || "").trim()) return;
    setSavingDownloadDir(true);
    try {
      await saveConfig({
        ...config,
        metadataSource,
        downloadDir: trimmed,
      });
      await checkDownloaderStatus();
      showToast("Download folder updated");
    } catch (e) {
      showToast(`Failed to update folder: ${String(e)}`);
    } finally {
      setSavingDownloadDir(false);
    }
  };

  const handleResetDownloadDir = async () => {
    setSavingDownloadDir(true);
    try {
      setDownloadDir("");
      await saveConfig({
        ...config,
        metadataSource,
        downloadDir: "",
      });
      await checkDownloaderStatus();
      showToast("Download folder reset to default");
    } catch (e) {
      showToast(`Failed to reset folder: ${String(e)}`);
    } finally {
      setSavingDownloadDir(false);
    }
  };

  const handleRecheckDeps = async () => {
    setCheckingDeps(true);
    await checkDownloaderStatus();
    setCheckingDeps(false);
  };

  const handleTest = async () => {
    setTesting(true);
    const ok = await testConnection({
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim(),
      metadataSource,
      downloadDir: downloadDir.trim(),
    });
    setTesting(false);
    showToast(ok ? "Spotify API connection successful!" : "Connection failed");
  };

  const showSection = (tab: Exclude<SettingsTab, "all">) =>
    activeTab === "all" || activeTab === tab;

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "all", label: "All" },
    { id: "server", label: "Server Sync" },
    { id: "downloader", label: "Downloader" },
    { id: "updates", label: "Updates & Cache" },
    { id: "general", label: "General" },
  ];

  return (
    <div className="px-6 py-6 md:px-8 space-y-6 max-w-3xl mx-auto">
      {/* Header + Filter Pills */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Settings
          </h1>
          <p className="text-sm text-zinc-400">
            Credentials are stored locally on your device and used only by the
            desktop backend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-black"
                    : "bg-card-hover text-zinc-300 hover:bg-[#2E2822] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Appearance: Accent Theme Picker */}
      {showSection("general") && (
        <section className="rounded-2xl bg-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <Palette size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Accent Theme</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pick the highlight color used across buttons, badges, sliders &amp; equalizer bars.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {THEME_PRESETS.map((preset) => {
              const active = themeAccent === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setThemeAccent(preset.id);
                    applyTheme(preset.id);
                    showToast(`Theme switched to ${preset.name}`);
                  }}
                  className={`p-3.5 rounded-xl bg-[#211D18] hover:bg-[#2A251E] text-left transition-all cursor-pointer ring-1 flex items-center gap-3 ${
                    active
                      ? "ring-2 ring-accent bg-accent/10"
                      : "ring-white/[0.06]"
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-full bg-gradient-to-br ${preset.swatch} shrink-0 shadow-md ring-2 ring-black/40`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">
                      {preset.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {preset.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Playback: Configurable Pre-fetch / Prepare Next */}
      {showSection("general") && (
        <section className="rounded-2xl bg-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                <Sparkles size={20} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Pre-fetch Next Tracks
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Sequentially prepare upcoming songs in the background after 5s of playback for instant 0ms skipping.
                </p>
              </div>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#211D18] ring-1 ring-white/[0.06] shrink-0">
              {(
                [
                  { value: 0, label: "Off" },
                  { value: 1, label: "1" },
                  { value: 2, label: "2" },
                  { value: 3, label: "3" },
                ] as const
              ).map((opt) => {
                const active = prefetchCount === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPrefetchCount(opt.value)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? "bg-accent text-black shadow-sm"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">
            {prefetchCount === 0
              ? "Data saver mode — zero background downloads."
              : prefetchCount === 1
              ? "Balanced — prepares the next 1 track in queue."
              : prefetchCount === 2
              ? "Default — prepares the next 2 tracks sequentially (great for albums & shuffle)."
              : "Aggressive — prepares the next 3 tracks sequentially for ultra-fast skipping."}
          </p>
        </section>
      )}

      {/* Advanced: Optional Spotify Web API (collapsed by default) */}
      {showSection("general") && (
        <section className="rounded-2xl bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedSpotify((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/[0.06] text-zinc-300 flex items-center justify-center shrink-0">
                <KeyRound size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  Advanced (Spotify URL Import)
                  {isConnected && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent/15 text-accent">
                      Connected
                    </span>
                  )}
                </h2>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  Optional API keys for importing Spotify links (Mazzi uses
                  Deezer by default — no key needed).
                </p>
              </div>
            </div>
            <ChevronDown
              size={18}
              className={`text-zinc-400 shrink-0 transition-transform ${
                showAdvancedSpotify || activeTab === "general"
                  ? "rotate-180"
                  : ""
              }`}
            />
          </button>

          {(showAdvancedSpotify || activeTab === "general") && (
            <div className="px-6 pb-6 pt-2 space-y-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  Client Credentials flow for Spotify playlists &amp; albums.
                </span>
                <button
                  onClick={() =>
                    void openUrl("https://developer.spotify.com/dashboard")
                  }
                  className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  Dashboard <ExternalLink size={12} />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Client ID
                  </label>
                  <input
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Enter Spotify Client ID"
                    className="w-full bg-card-hover hover:bg-[#2E2822] focus:bg-[#2E2822] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Client Secret
                  </label>
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder="Enter Spotify Client Secret"
                    className="w-full bg-card-hover hover:bg-[#2E2822] focus:bg-[#2E2822] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-colors"
                  />
                </div>
              </div>

              {isConnected && (
                <div className="flex items-center gap-2 text-xs text-accent bg-accent/10 rounded-xl px-3.5 py-2.5">
                  <CheckCircle2 size={15} /> Connected to Official Spotify Web
                  API
                </div>
              )}

              {connectionError && (
                <div className="text-xs text-red-300 bg-red-500/10 rounded-xl px-3.5 py-2.5 break-words">
                  {connectionError}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent text-black text-sm font-bold hover:bg-accent-hover hover:scale-[1.02] transition-all disabled:opacity-60 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  Save &amp; Connect
                </button>
                <button
                  onClick={() => void handleTest()}
                  disabled={testing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-card-hover hover:bg-[#362F28] text-sm font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {testing && <Loader2 size={15} className="animate-spin" />}
                  Test Connection
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mazzi Server Sync (Hybrid Mode) */}
      {showSection("server") && (
        <section className="rounded-2xl bg-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
              <Server size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Mazzi Server Sync
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Sync playlists across devices and stream audio from your private
                Mazzi Server.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {/* 1-Click Invite Code */}
            <div className="rounded-xl bg-[#211D18] p-3.5 space-y-2">
              <label className="block text-xs font-semibold text-white">
                Quick Connect with Invite Code
              </label>
              <div className="flex gap-2">
                <input
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleApplyInvite();
                  }}
                  placeholder="Paste mazzi:... invite code"
                  className="flex-1 min-w-0 bg-card rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-accent"
                />
                <button
                  onClick={() => void handleApplyInvite()}
                  disabled={applyingInvite || !inviteInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-black text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
                >
                  {applyingInvite && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  Connect
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Server URL
              </label>
              <input
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://mazzi-music.duckdns.org"
                className="w-full bg-card-hover hover:bg-[#2E2822] focus:bg-[#2E2822] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Client Token / API Key
              </label>
              <input
                type="password"
                value={serverApiKey}
                onChange={(e) => setServerApiKey(e.target.value)}
                placeholder="mz_... or server API key"
                className="w-full bg-card-hover hover:bg-[#2E2822] focus:bg-[#2E2822] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-colors"
              />
            </div>

            <div className="rounded-xl bg-[#211D18] divide-y divide-white/[0.06] overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <CloudUpload size={17} className="text-accent shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      Auto-upload after download
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Automatically push newly downloaded audio to your Mazzi
                      Server
                    </div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={autoUploadToServer}
                  onChange={setAutoUploadToServer}
                  label="Auto-upload after download"
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <Trash2 size={17} className="text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      Delete local copy after streaming upload
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Keep Play-mode tracks on Mazzi Server only; explicit Downloads
                      always stay offline
                    </div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={deleteLocalAfterUpload}
                  onChange={setDeleteLocalAfterUpload}
                  label="Delete local copy after streaming upload"
                />
              </div>
            </div>
          </div>

          {serverConnected && serverHealth && (
            <div className="flex items-center justify-between gap-2 text-xs text-accent bg-accent/10 rounded-xl px-3.5 py-2.5">
              <span className="inline-flex items-center gap-2 font-medium">
                <CheckCircle2 size={15} /> Connected · v{serverHealth.version}
              </span>
              <span className="text-[11px] opacity-90">
                {serverHealth.trackCount} tracks ·{" "}
                {formatBytes(serverHealth.storageBytes)}
              </span>
            </div>
          )}

          {serverError && (
            <div className="text-xs text-red-300 bg-red-500/10 rounded-xl px-3.5 py-2.5 break-words">
              {serverError}
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              onClick={() => void handleSaveServer()}
              disabled={savingServer}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent text-black text-sm font-bold hover:bg-accent-hover hover:scale-[1.02] transition-all disabled:opacity-60 cursor-pointer"
            >
              {savingServer ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              Save Server
            </button>
            <button
              onClick={() => void handleTestServer()}
              disabled={testingServer || !serverUrl.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-card-hover hover:bg-[#362F28] text-sm font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
            >
              {testingServer && <Loader2 size={15} className="animate-spin" />}
              Test Connection
            </button>
            <button
              onClick={() => void handleSyncServer()}
              disabled={isSyncingServer || !serverUrl.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-card-hover hover:bg-[#362F28] text-sm font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
            >
              {isSyncingServer ? (
                <Loader2 size={15} className="animate-spin text-accent" />
              ) : (
                <RefreshCw size={15} className="text-accent" />
              )}
              Sync Library
            </button>
          </div>
        </section>
      )}

      {/* Offline Audio Downloader */}
      {showSection("downloader") && (
        <section className="rounded-2xl bg-card p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <Download size={20} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Offline Audio Downloader
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Powered by yt-dlp &amp; FFmpeg with embedded metadata and
                  cover art.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(!downloaderStatus?.ytDlpAvailable ||
                !downloaderStatus?.ffmpegAvailable) && (
                <button
                  onClick={() => {
                    const missing: ("yt-dlp" | "ffmpeg")[] = [];
                    if (!downloaderStatus?.ytDlpAvailable) missing.push("yt-dlp");
                    if (!downloaderStatus?.ffmpegAvailable) missing.push("ffmpeg");
                    void startEngineInstall(missing);
                  }}
                  disabled={engineInstalling}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-black bg-accent hover:bg-accent-hover px-3.5 py-1.5 rounded-full cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <Download size={12} />
                  Install Engines
                </button>
              )}
              {downloaderStatus?.ytDlpCommand?.includes("Managed") && (
                <button
                  onClick={() => void updateYtdlp()}
                  disabled={isUpdatingYtdlp}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white bg-card-hover hover:bg-[#362F28] px-3.5 py-1.5 rounded-full cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isUpdatingYtdlp ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <RefreshCw size={12} />
                  )}
                  Update yt-dlp
                </button>
              )}
              {downloaderStatus?.ffmpegVersion?.includes("built-in") && (
                <button
                  onClick={() => void updateFfmpeg()}
                  disabled={isUpdatingFfmpeg || engineInstalling}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white bg-card-hover hover:bg-[#362F28] px-3.5 py-1.5 rounded-full cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isUpdatingFfmpeg ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <RefreshCw size={12} />
                  )}
                  Update FFmpeg
                </button>
              )}
              <button
                onClick={() => void handleRecheckDeps()}
                disabled={checkingDeps}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white bg-card-hover hover:bg-[#362F28] px-3.5 py-1.5 rounded-full cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
              >
                <RefreshCw
                  size={12}
                  className={checkingDeps ? "animate-spin" : ""}
                />
                Recheck
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#211D18] px-4 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">yt-dlp</div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {downloaderStatus?.ytDlpAvailable
                    ? `${downloaderStatus.ytDlpCommand} · ${downloaderStatus.ytDlpVersion}`
                    : "Not found (py -m pip install yt-dlp)"}
                </div>
              </div>
              {downloaderStatus?.ytDlpAvailable ? (
                <CheckCircle2 size={16} className="text-accent shrink-0" />
              ) : (
                <XCircle size={16} className="text-red-400 shrink-0" />
              )}
            </div>

            <div className="rounded-xl bg-[#211D18] px-4 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">FFmpeg</div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {downloaderStatus?.ffmpegAvailable
                    ? downloaderStatus.ffmpegVersion || "Available"
                    : "Not found on PATH"}
                </div>
              </div>
              {downloaderStatus?.ffmpegAvailable ? (
                <CheckCircle2 size={16} className="text-accent shrink-0" />
              ) : (
                <XCircle size={16} className="text-red-400 shrink-0" />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">
              Download Folder
            </label>
            <div className="flex gap-2">
              <input
                value={downloadDir}
                onChange={(e) => setDownloadDir(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSaveDownloadDir();
                }}
                placeholder={
                  downloaderStatus?.defaultDownloadDir || "~/Music/Mazzi"
                }
                className="flex-1 bg-card-hover hover:bg-[#2E2822] focus:bg-[#2E2822] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-colors"
              />
              {downloadDir.trim() !== (config.downloadDir || "").trim() && (
                <button
                  type="button"
                  onClick={() => void handleSaveDownloadDir()}
                  disabled={savingDownloadDir}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-xs font-bold text-black cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
                >
                  Save
                </button>
              )}
              <button
                onClick={() => void handleBrowseDownloadDir()}
                disabled={savingDownloadDir}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-card-hover hover:bg-[#362F28] text-xs font-semibold text-white cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
              >
                <FolderOpen size={14} /> Browse
              </button>
              {downloadDir.trim() && (
                <button
                  onClick={() => void handleResetDownloadDir()}
                  disabled={savingDownloadDir}
                  title="Reset to default folder"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-card-hover hover:bg-[#362F28] text-xs text-zinc-300 cursor-pointer shrink-0 disabled:opacity-60 transition-colors"
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 truncate">
              Active:{" "}
              <span className="text-zinc-300">
                {downloaderStatus?.activeDownloadDir ||
                  downloadDir ||
                  "~/Music/Mazzi"}
              </span>
            </p>
          </div>
        </section>
      )}

      {/* App Updates + Offline Cover Cache */}
      {showSection("updates") && (
        <>
          <section className="rounded-2xl bg-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">App Updates</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Current version:{" "}
                    <span className="text-zinc-200 font-semibold">
                      v{currentVersion}
                    </span>
                    {" · "}Signed updates via GitHub Releases.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {updateStatus === "available" && availableVersion && (
                  <button
                    onClick={() => void downloadAndInstall()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-black text-xs font-bold hover:bg-accent-hover cursor-pointer"
                  >
                    <Download size={13} /> Install v{availableVersion}
                  </button>
                )}
                <button
                  onClick={() => void checkForUpdates(true)}
                  disabled={
                    updateStatus === "checking" ||
                    updateStatus === "downloading" ||
                    updateStatus === "installing"
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-card-hover hover:bg-[#362F28] text-xs font-semibold text-white cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {updateStatus === "checking" ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                  Check for Updates
                </button>
              </div>
            </div>

            {updateStatus === "up-to-date" && (
              <div className="text-xs text-accent bg-accent/10 rounded-xl px-3.5 py-2.5">
                You are running the latest version (v{currentVersion}).
              </div>
            )}

            {updateStatus === "downloading" && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-zinc-300">
                  <span>Downloading v{availableVersion}...</span>
                  <span className="tabular-nums">
                    {Math.round(progressPercent)}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#2E2822] overflow-hidden">
                  <div
                    className="h-full bg-accent transition-all duration-150"
                    style={{
                      width: `${Math.max(4, Math.round(progressPercent))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {updateStatus === "installing" && (
              <div className="inline-flex items-center gap-2 text-xs text-accent">
                <Loader2 size={13} className="animate-spin" /> Installing update
                &amp; relaunching...
              </div>
            )}

            {updateStatus === "error" && updateError && (
              <div className="text-xs text-red-300 bg-red-500/10 rounded-xl px-3.5 py-2.5 break-words">
                Update check failed: {updateError}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-card p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                <HardDrive size={20} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Offline Cover Art Cache
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {cacheStats.coverCount} cached images ·{" "}
                  {formatBytes(cacheStats.totalBytes)}
                </p>
              </div>
            </div>
            <button
              onClick={() => void clearCache()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-card-hover hover:bg-red-500/20 hover:text-red-300 text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
            >
              <Trash2 size={14} /> Clear Cache
            </button>
          </section>

          <section className="rounded-2xl bg-card p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <Keyboard size={20} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Keyboard Shortcuts
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  View all playback, volume &amp; navigation shortcuts (press{" "}
                  <kbd className="text-accent font-semibold">?</kbd>)
                </p>
              </div>
            </div>
            <button
              onClick={() =>
                window.dispatchEvent(new Event("mazzi:open-shortcuts"))
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-card-hover hover:bg-accent hover:text-black text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
            >
              <Keyboard size={14} /> View Shortcuts
            </button>
          </section>
        </>
      )}
    </div>
  );
}
