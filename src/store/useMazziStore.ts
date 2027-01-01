import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { recordRecentContext } from "../utils/recentContexts";
import type {
  ActiveView,
  ArtistProfile,
  CacheStats,
  DownloaderStatus,
  DownloadProgress,
  ForYouFeed,
  HomeFeed,
  LibraryState,
  MetadataSource,
  PlaylistMetadata,
  RepeatMode,
  SearchResults,
  ServerHealth,
  ServerTrackInfo,
  ServerUploadResult,
  SpotifyConfig,
  TasteEventType,
  TrackMetadata,
} from "../types/music";

const PREFETCH_STORAGE_KEY = "mazzi:prefetch-count";

function readInitialPrefetchCount(): 0 | 1 | 2 | 3 {
  try {
    const raw = localStorage.getItem(PREFETCH_STORAGE_KEY);
    if (raw === "0" || raw === "1" || raw === "2" || raw === "3") {
      return Number(raw) as 0 | 1 | 2 | 3;
    }
  } catch {
    // ignore storage errors
  }
  return 2; // default: 2 upcoming tracks
}

function shuffleFisherYates<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface MazziStore {
  // Navigation
  activeView: ActiveView;
  activePlaylistId: string | null;
  activeArtistId: string | null;
  activeArtistName: string | null;
  activeUserId: string | null;
  openUserProfile: (userId: string) => void;
  activeRadio: {
    artistId?: string | null;
    artistName: string;
    pictureUrl?: string | null;
    tracks: TrackMetadata[];
    loading: boolean;
  } | null;
  openRadioMix: (seed: {
    artistId?: string | null;
    artistName: string;
    pictureUrl?: string | null;
  }) => Promise<void>;
  refreshActiveRadio: () => Promise<void>;
  addTracksToPlaylistDedup: (
    playlistId: string,
    tracks: TrackMetadata[]
  ) => Promise<void>;
  navHistory: {
    view: ActiveView;
    playlistId: string | null;
    artistId?: string | null;
    artistName?: string | null;
  }[];
  navIndex: number;
  setActiveView: (view: ActiveView, playlistId?: string | null) => void;
  goBack: () => void;
  goForward: () => void;

  // Artist Profile (Deezer)
  artistProfile: ArtistProfile | null;
  isLoadingArtist: boolean;
  artistError: string | null;
  openArtist: (opts: { id?: string | null; name: string }) => Promise<void>;

  // Config & Connection
  config: SpotifyConfig;
  isConnected: boolean;
  connectionError: string | null;
  loadConfig: () => Promise<void>;
  saveConfig: (cfg: SpotifyConfig, toastMessage?: string) => Promise<void>;
  testConnection: (cfg?: SpotifyConfig) => Promise<boolean>;

  // Library
  library: LibraryState;
  isLoaded: boolean;
  loadLibrary: () => Promise<void>;
  persistLibrary: (next: LibraryState, skipAutoSync?: boolean) => Promise<void>;

  // Search
  searchQuery: string;
  searchSource: MetadataSource;
  searchResults: SearchResults;
  isSearching: boolean;
  searchError: string | null;
  setSearchQuery: (q: string) => void;
  setSearchSource: (source: MetadataSource) => void;
  runSearch: (q?: string, sourceOverride?: MetadataSource) => Promise<void>;

  // Import
  importPreview: PlaylistMetadata | null;
  isImporting: boolean;
  importError: string | null;
  lastImportUrl: string | null;
  cachingProgress: string | null;
  fetchImportPreview: (urlOrId: string) => Promise<void>;
  openPlaylistPreview: (playlist: PlaylistMetadata) => void;
  saveImportedPlaylist: (playlist: PlaylistMetadata, cacheCovers?: boolean) => Promise<void>;
  clearImportPreview: () => void;

  // Library Mutations
  toggleLikeTrack: (track: TrackMetadata) => Promise<void>;
  removePlaylist: (playlistId: string) => Promise<void>;
  clearLocalAudioForTrack: (trackId: string, playlistId?: string | null) => Promise<void>;
  createCustomPlaylist: (name: string, options?: { navigate?: boolean; initialTrack?: TrackMetadata }) => Promise<string | null>;
  addTrackToPlaylist: (playlistId: string, track: TrackMetadata) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => Promise<void>;
  renamePlaylist: (playlistId: string, name: string) => Promise<void>;
  togglePlaylistVisibility: (playlistId: string) => Promise<void>;
  autoDownloadIds: string[];
  togglePlaylistAutoDownload: (playlistId: string) => void;

  // Home Feed
  homeFeed: HomeFeed;
  isLoadingHome: boolean;
  loadHomeFeed: () => Promise<void>;

  // Cache
  cacheStats: CacheStats;
  refreshCacheStats: () => Promise<void>;
  clearCache: () => Promise<void>;

  // Offline Downloader (yt-dlp + FFmpeg)
  downloaderStatus: DownloaderStatus | null;
  downloads: Record<string, DownloadProgress>;
  downloadTrackMeta: Record<string, TrackMetadata>;
  isBatchDownloading: boolean;
  downloadManagerOpen: boolean;
  setDownloadManagerOpen: (open: boolean) => void;
  toggleDownloadManager: () => void;
  checkDownloaderStatus: () => Promise<void>;
  initDownloadListener: () => Promise<() => void>;
  downloadTrack: (track: TrackMetadata, autoSaveToLiked?: boolean) => Promise<string | null>;
  downloadPlaylistMissing: (playlist: PlaylistMetadata) => Promise<void>;
  retryFailedDownloads: () => Promise<void>;
  clearFinishedDownloads: () => void;
  cancelBatchDownload: () => void;

  // Mazzi Server Sync (Hybrid Mode)
  serverHealth: ServerHealth | null;
  serverConnected: boolean;
  serverError: string | null;
  isSyncingServer: boolean;
  serverTracks: Record<string, ServerTrackInfo>;
  tempLocalAudio: Record<string, string>;
  preparingStreamId: string | null;
  testServerConnection: (url?: string, apiKey?: string) => Promise<boolean>;
  refreshServerTracks: (force?: boolean) => Promise<void>;
  syncLibraryWithServer: () => Promise<void>;
  uploadTrackToServer: (track: TrackMetadata, filePath: string) => Promise<ServerUploadResult | null>;
  prepareTrackForVpsStream: (
    track: TrackMetadata,
    opts?: { silent?: boolean }
  ) => Promise<void>;

  // Taste Engine & Radio (VPS SQLite)
  recentTracks: TrackMetadata[];
  forYouFeed: ForYouFeed;
  autoplayEnabled: boolean;
  isLoadingRadio: boolean;
  recordTasteEvent: (track: TrackMetadata, event: TasteEventType) => void;
  loadTasteFeeds: () => Promise<void>;
  toggleAutoplay: () => void;
  triggerAutoplayRadio: (seedTrack: TrackMetadata) => Promise<void>;
  fillQueueFromRadio: (seedTrack: TrackMetadata) => Promise<void>;

  // Player
  currentTrack: TrackMetadata | null;
  queue: TrackMetadata[];
  originalQueue: TrackMetadata[];
  prefetchCount: 0 | 1 | 2 | 3;
  setPrefetchCount: (count: 0 | 1 | 2 | 3) => void;
  queueOpen: boolean;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  playTrack: (track: TrackMetadata, queue?: TrackMetadata[]) => void;
  setQueueOpen: (open: boolean) => void;
  toggleQueue: () => void;
  removeFromQueue: (trackId: string) => void;
  clearQueue: () => void;
  reorderUpNext: (fromIndex: number, toIndex: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlayPause: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (vol: number) => void;
  playNext: () => void;
  playPrevious: () => void;
  playNextInQueue: (track: TrackMetadata) => void;
  addToQueue: (track: TrackMetadata) => void;
  contextMenu: {
    x: number;
    y: number;
    track: TrackMetadata;
    queue?: TrackMetadata[];
    playlistId?: string | null;
  } | null;
  openTrackContextMenu: (
    e: React.MouseEvent,
    track: TrackMetadata,
    opts?: { queue?: TrackMetadata[]; playlistId?: string | null }
  ) => void;
  closeContextMenu: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const emptySearch: SearchResults = {
  tracks: [],
  artists: [],
  albums: [],
  playlists: [],
};

const PLAYER_STATE_KEY = "mazzi.playerState";

interface PersistedPlayerState {
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  autoplayEnabled: boolean;
  lastTrack: TrackMetadata | null;
}

function loadPlayerState(): PersistedPlayerState {
  const defaults: PersistedPlayerState = {
    volume: 0.8,
    shuffle: false,
    repeat: "off",
    autoplayEnabled: true,
    lastTrack: null,
  };
  try {
    const raw = localStorage.getItem(PLAYER_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedPlayerState>;
    const volume =
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : defaults.volume;
    const shuffle =
      typeof parsed.shuffle === "boolean" ? parsed.shuffle : defaults.shuffle;
    const repeat: RepeatMode =
      parsed.repeat === "all" || parsed.repeat === "one" || parsed.repeat === "off"
        ? parsed.repeat
        : defaults.repeat;
    const autoplayEnabled =
      typeof parsed.autoplayEnabled === "boolean"
        ? parsed.autoplayEnabled
        : defaults.autoplayEnabled;
    const lastTrack =
      parsed.lastTrack && typeof parsed.lastTrack.id === "string"
        ? parsed.lastTrack
        : null;
    return { volume, shuffle, repeat, autoplayEnabled, lastTrack };
  } catch {
    return defaults;
  }
}

function savePlayerState(next: PersistedPlayerState) {
  try {
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const initialPlayer = loadPlayerState();

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let persistLibraryChain: Promise<void> = Promise.resolve();
let persistLibrarySeq = 0;
let volumeSaveTimer: ReturnType<typeof setTimeout> | null = null;
let radioRefreshSeq = 0;
let artistRequestSeq = 0;
let searchRequestSeq = 0;
let batchDownloadCancelled = false;

const PENDING_TEMP_DELETES_KEY = "mazzi.pendingTempDeletes";

function loadPendingTempDeletes(): Map<string, string> {
  try {
    const raw = localStorage.getItem(PENDING_TEMP_DELETES_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, string>;
    return new Map(
      Object.entries(parsed).filter(
        ([k, v]) => typeof k === "string" && typeof v === "string" && v.trim()
      )
    );
  } catch {
    return new Map();
  }
}

function savePendingTempDeletes(map: Map<string, string>) {
  try {
    const obj: Record<string, string> = {};
    map.forEach((v, k) => {
      obj[k] = v;
    });
    localStorage.setItem(PENDING_TEMP_DELETES_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage errors
  }
}

const pendingTempDeletes = loadPendingTempDeletes();
const inFlightStreamPreps = new Set<string>();
const SERVER_TRACKS_REFRESH_COOLDOWN_MS = 10_000;
let serverTracksRefreshInFlight: Promise<void> | null = null;
let lastServerTracksRefreshAt = 0;

export const useMazziStore = create<MazziStore>((set, get) => ({
  activeView: "home",
  activePlaylistId: null,
  activeArtistId: null,
  activeArtistName: null,
  activeUserId: null,
  openUserProfile: (userId) => {
    set({ activeUserId: userId });
    get().setActiveView("profile");
  },
  activeRadio: null,
  openRadioMix: async (seed) => {
    recordRecentContext({
      id: `radio:${seed.artistName.trim().toLowerCase()}`,
      kind: "radio",
      title: `${seed.artistName} Radio`,
      coverUrl: seed.pictureUrl ?? null,
      artistName: seed.artistName,
      artistId: seed.artistId ?? undefined,
    });
    const reqId = ++radioRefreshSeq;
    set({
      activeRadio: {
        artistId: seed.artistId ?? null,
        artistName: seed.artistName,
        pictureUrl: seed.pictureUrl ?? null,
        tracks: [],
        loading: true,
      },
    });
    get().setActiveView("radio");
    try {
      const tracks = await invoke<TrackMetadata[]>("server_fetch_radio", {
        artistId: seed.artistId || null,
        artistName: seed.artistName,
        exclude: [],
        limit: 20,
      });
      if (reqId !== radioRefreshSeq) return;
      set((s) =>
        s.activeRadio && s.activeRadio.artistName === seed.artistName
          ? { activeRadio: { ...s.activeRadio, tracks, loading: false } }
          : {}
      );
    } catch (e) {
      if (reqId !== radioRefreshSeq) return;
      set((s) =>
        s.activeRadio && s.activeRadio.artistName === seed.artistName
          ? { activeRadio: { ...s.activeRadio, loading: false } }
          : {}
      );
      get().showToast(String(e));
    }
  },
  refreshActiveRadio: async () => {
    const cur = get().activeRadio;
    if (!cur) return;
    const reqId = ++radioRefreshSeq;
    set({ activeRadio: { ...cur, loading: true } });
    try {
      const exclude = cur.tracks.map((t) => t.id);
      const tracks = await invoke<TrackMetadata[]>("server_fetch_radio", {
        artistId: cur.artistId || null,
        artistName: cur.artistName,
        exclude,
        limit: 20,
      });
      if (reqId !== radioRefreshSeq) return;
      const latest = get().activeRadio;
      if (!latest || latest.artistName !== cur.artistName) return;
      set({
        activeRadio: {
          ...latest,
          tracks: tracks.length > 0 ? tracks : latest.tracks,
          loading: false,
        },
      });
      get().showToast(
        tracks.length > 0
          ? `Refreshed ${cur.artistName} Radio (${tracks.length} tracks)`
          : "No fresh tracks found right now"
      );
    } catch (e) {
      if (reqId !== radioRefreshSeq) return;
      const latest = get().activeRadio;
      if (latest && latest.artistName === cur.artistName) {
        set({ activeRadio: { ...latest, loading: false } });
      }
      get().showToast(String(e));
    }
  },
  addTracksToPlaylistDedup: async (playlistId, tracks) => {
    const current = get().library;
    const target = current.playlists.find((p) => p.id === playlistId);
    if (!target || tracks.length === 0) return;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const seenIds = new Set(target.tracks.map((t) => t.id));
    const seenKeys = new Set(
      target.tracks.map((t) => `${norm(t.artist)}::${norm(t.title)}`)
    );
    const toAdd: TrackMetadata[] = [];
    let skipped = 0;
    for (const t of tracks) {
      const key = `${norm(t.artist)}::${norm(t.title)}`;
      if (seenIds.has(t.id) || seenKeys.has(key)) {
        skipped += 1;
        continue;
      }
      seenIds.add(t.id);
      seenKeys.add(key);
      toAdd.push({ ...t });
    }
    if (toAdd.length === 0) {
      get().showToast(`All ${tracks.length} songs are already in "${target.name}"`);
      return;
    }
    const nextPlaylists = current.playlists.map((p) =>
      p.id === playlistId
        ? {
            ...p,
            coverUrl: p.coverUrl ?? toAdd[0].coverUrl ?? null,
            tracks: [...p.tracks, ...toAdd],
          }
        : p
    );
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
    get().showToast(
      skipped > 0
        ? `Added ${toAdd.length} new songs to "${target.name}" (${skipped} duplicates skipped)`
        : `Added ${toAdd.length} songs to "${target.name}"`
    );
    if (get().autoDownloadIds.includes(playlistId)) {
      const missing = toAdd.filter((t) => !t.localAudioPath);
      if (missing.length > 0) {
        let cursor = 0;
        const workerCount = Math.min(3, missing.length);
        const workers = Array.from({ length: workerCount }, async () => {
          while (cursor < missing.length) {
            const track = missing[cursor++];
            if (track) await get().downloadTrack(track, false);
          }
        });
        void Promise.all(workers);
      }
    }
  },
  navHistory: [{ view: "home", playlistId: null, artistId: null, artistName: null }],
  navIndex: 0,
  setActiveView: (view, playlistId = null) =>
    set((state) => {
      if (state.activeView === view && state.activePlaylistId === playlistId) {
        return state;
      }
      if (view === "liked") {
        recordRecentContext({
          id: "liked",
          kind: "liked",
          title: "Liked Songs",
          coverUrl: null,
        });
      } else if (view === "playlist" && playlistId) {
        const pl = state.library.playlists.find((p) => p.id === playlistId);
        if (pl) {
          recordRecentContext({
            id: `pl:${pl.id}`,
            kind: "playlist",
            title: pl.name,
            coverUrl: pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
            localCoverPath: pl.localCoverPath ?? null,
            playlistId: pl.id,
          });
        }
      }
      const nextHistory = [
        ...state.navHistory.slice(0, state.navIndex + 1),
        { view, playlistId, artistId: null, artistName: null },
      ].slice(-40);
      return {
        activeView: view,
        activePlaylistId: playlistId,
        activeArtistId: null,
        activeArtistName: null,
        navHistory: nextHistory,
        navIndex: nextHistory.length - 1,
      };
    }),
  goBack: () => {
    const state = get();
    if (state.navIndex <= 0) return;
    const nextIndex = state.navIndex - 1;
    const entry = state.navHistory[nextIndex];
    set({
      activeView: entry.view,
      activePlaylistId: entry.playlistId,
      activeArtistId: entry.artistId ?? null,
      activeArtistName: entry.artistName ?? null,
      navIndex: nextIndex,
    });
    if (entry.view === "artist" && (entry.artistId || entry.artistName)) {
      void get().openArtist({
        id: entry.artistId ?? null,
        name: entry.artistName ?? "",
      });
    }
  },
  goForward: () => {
    const state = get();
    if (state.navIndex >= state.navHistory.length - 1) return;
    const nextIndex = state.navIndex + 1;
    const entry = state.navHistory[nextIndex];
    set({
      activeView: entry.view,
      activePlaylistId: entry.playlistId,
      activeArtistId: entry.artistId ?? null,
      activeArtistName: entry.artistName ?? null,
      navIndex: nextIndex,
    });
    if (entry.view === "artist" && (entry.artistId || entry.artistName)) {
      void get().openArtist({
        id: entry.artistId ?? null,
        name: entry.artistName ?? "",
      });
    }
  },

  artistProfile: null,
  isLoadingArtist: false,
  artistError: null,
  openArtist: async ({ id, name }) => {
    const cleanName = name.trim();
    if (!id && !cleanName) return;
    const reqId = ++artistRequestSeq;
    set((state) => {
      const sameEntry =
        state.activeView === "artist" &&
        state.activeArtistId === (id ?? null) &&
        state.activeArtistName === cleanName;
      const nextHistory = sameEntry
        ? state.navHistory
        : [
            ...state.navHistory.slice(0, state.navIndex + 1),
            {
              view: "artist" as ActiveView,
              playlistId: null,
              artistId: id ?? null,
              artistName: cleanName,
            },
          ].slice(-40);
      return {
        activeView: "artist",
        activePlaylistId: null,
        activeArtistId: id ?? null,
        activeArtistName: cleanName,
        navHistory: nextHistory,
        navIndex: sameEntry ? state.navIndex : nextHistory.length - 1,
        isLoadingArtist: true,
        artistError: null,
        artistProfile:
          state.artistProfile &&
          ((id && state.artistProfile.id === id) ||
            state.artistProfile.name.toLowerCase() === cleanName.toLowerCase())
            ? state.artistProfile
            : null,
      };
    });
    try {
      const profile = await invoke<ArtistProfile>("fetch_artist_profile", {
        artistId: id ?? null,
        artistName: cleanName || null,
      });
      if (reqId !== artistRequestSeq) return;
      set({
        artistProfile: profile,
        activeArtistId: profile.id,
        activeArtistName: profile.name,
        isLoadingArtist: false,
      });
    } catch (e) {
      if (reqId !== artistRequestSeq) return;
      set({ artistError: String(e), isLoadingArtist: false });
    }
  },

  config: {
    clientId: "",
    clientSecret: "",
    metadataSource: "deezer",
    downloadDir: "",
    serverUrl: "",
    serverApiKey: "",
    autoUploadToServer: false,
    deleteLocalAfterUpload: true,
  },
  isConnected: false,
  connectionError: null,

  loadConfig: async () => {
    try {
      const cfg = await invoke<SpotifyConfig>("load_spotify_config");
      const source = cfg.metadataSource || "deezer";
      set({
        config: { ...cfg, metadataSource: source },
        searchSource: source,
      });
      if (cfg.clientId && cfg.clientSecret) {
        await get().testConnection(cfg);
      }
      if (cfg.serverUrl?.trim()) {
        void get().testServerConnection(cfg.serverUrl, cfg.serverApiKey);
      }
    } catch (e) {
      set({ connectionError: String(e) });
    }
  },

  saveConfig: async (cfg, toastMessage = "Settings saved") => {
    try {
      await invoke("save_spotify_config", { config: cfg });
      set({ config: cfg, connectionError: null });
      if (toastMessage) {
        get().showToast(toastMessage);
      }
    } catch (e) {
      const msg = String(e);
      set({ connectionError: msg });
      get().showToast(`Failed to save settings: ${msg}`);
    }
  },

  testConnection: async (cfg) => {
    try {
      const target = cfg ?? get().config;
      await invoke("test_spotify_connection", { config: target });
      set({ isConnected: true, connectionError: null });
      return true;
    } catch (e) {
      set({ isConnected: false, connectionError: String(e) });
      return false;
    }
  },

  library: { playlists: [], savedTracks: [] },
  isLoaded: false,

  loadLibrary: async () => {
    try {
      const lib = await invoke<LibraryState>("load_library");
      set({ library: lib, isLoaded: true });

      // Flush any orphaned temp streaming files left behind if the app closed mid-song
      if (pendingTempDeletes.size > 0) {
        const permanentlyLinked = new Set<string>();
        lib.savedTracks.forEach((t) => {
          if (t.localAudioPath) permanentlyLinked.add(t.localAudioPath);
        });
        lib.playlists.forEach((pl) =>
          pl.tracks.forEach((t) => {
            if (t.localAudioPath) permanentlyLinked.add(t.localAudioPath);
          })
        );
        for (const [id, path] of Array.from(pendingTempDeletes.entries())) {
          pendingTempDeletes.delete(id);
          if (!permanentlyLinked.has(path)) {
            void invoke("delete_local_file", { path }).catch(() => {});
          }
        }
        savePendingTempDeletes(pendingTempDeletes);
      }

      // Silently verify that linked local audio/cover files still exist on disk
      const pathsSet = new Set<string>();
      const collect = (t: TrackMetadata) => {
        if (t.localAudioPath?.trim()) pathsSet.add(t.localAudioPath);
        if (t.localCoverPath?.trim()) pathsSet.add(t.localCoverPath);
      };
      lib.savedTracks.forEach(collect);
      lib.playlists.forEach((pl) => {
        if (pl.localCoverPath?.trim()) pathsSet.add(pl.localCoverPath);
        pl.tracks.forEach(collect);
      });
      const initCur = get().currentTrack;
      if (initCur) collect(initCur);
      get().queue.forEach(collect);
      get().originalQueue.forEach(collect);

      const paths = Array.from(pathsSet);
      if (paths.length > 0) {
        try {
          const missing = await invoke<string[]>("verify_local_paths", { paths });
          if (missing.length > 0) {
            const missingSet = new Set(missing);
            const cleanTrack = (t: TrackMetadata): TrackMetadata => ({
              ...t,
              localAudioPath:
                t.localAudioPath && missingSet.has(t.localAudioPath)
                  ? null
                  : t.localAudioPath,
              localCoverPath:
                t.localCoverPath && missingSet.has(t.localCoverPath)
                  ? null
                  : t.localCoverPath,
            });
            const cleaned: LibraryState = {
              savedTracks: lib.savedTracks.map(cleanTrack),
              playlists: lib.playlists.map((pl) => ({
                ...pl,
                localCoverPath:
                  pl.localCoverPath && missingSet.has(pl.localCoverPath)
                    ? null
                    : pl.localCoverPath,
                tracks: pl.tracks.map(cleanTrack),
              })),
            };
            await get().persistLibrary(cleaned, true);
            const cur = get().currentTrack;
            const nextCur = cur ? cleanTrack(cur) : null;
            const curChanged =
              Boolean(cur && nextCur) &&
              (nextCur!.localAudioPath !== cur!.localAudioPath ||
                nextCur!.localCoverPath !== cur!.localCoverPath);
            const nextQueue = get().queue.map(cleanTrack);
            const nextOriginalQueue = get().originalQueue.map(cleanTrack);
            set({
              ...(curChanged ? { currentTrack: nextCur } : {}),
              queue: nextQueue,
              originalQueue: nextOriginalQueue,
            });
            if (curChanged) {
              savePlayerState({
                volume: get().volume,
                shuffle: get().shuffle,
                repeat: get().repeat,
                autoplayEnabled: get().autoplayEnabled,
                lastTrack: nextCur,
              });
            }
          }
        } catch {
          // Non-fatal startup check
        }
      }
    } catch {
      set({ library: { playlists: [], savedTracks: [] }, isLoaded: true });
    }
  },

  persistLibrary: async (next, skipAutoSync = false) => {
    const prev = get().library;
    const seq = ++persistLibrarySeq;

    if (skipAutoSync && autoSyncTimer) {
      clearTimeout(autoSyncTimer);
      autoSyncTimer = null;
    }

    set({ library: next });

    const runSave = async () => {
      // Coalesce: if a newer snapshot was already queued, skip writing this stale one.
      if (seq < persistLibrarySeq) return;
      try {
        await invoke("save_library", { library: next });
      } catch (e) {
        if (seq === persistLibrarySeq) {
          set({ library: prev });
        }
        get().showToast(`Failed to save library: ${String(e)}`);
        return;
      }

      if (skipAutoSync || seq !== persistLibrarySeq) return;
      const { config, serverConnected } = get();
      if (!config.serverUrl?.trim() || !serverConnected) return;

      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(() => {
        autoSyncTimer = null;
        const latest = get();
        if (!latest.config.serverUrl?.trim() || !latest.serverConnected) return;
        void invoke("server_push_library", { library: latest.library }).catch(
          () => {
            // Silent background sync: user can always trigger manual Sync in Settings
          }
        );
      }, 2000);
    };

    persistLibraryChain = persistLibraryChain.then(runSave, runSave);
    await persistLibraryChain;
  },

  searchQuery: "",
  searchSource: "deezer",
  searchResults: emptySearch,
  isSearching: false,
  searchError: null,
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchSource: (source) => {
    set({ searchSource: source });
    if (get().searchQuery.trim()) {
      void get().runSearch(get().searchQuery, source);
    }
  },

  runSearch: async (q, sourceOverride) => {
    const query = (q ?? get().searchQuery).trim();
    const source = sourceOverride ?? get().searchSource;
    const reqId = ++searchRequestSeq;
    if (!query) {
      set({ searchResults: emptySearch, searchError: null, isSearching: false });
      return;
    }
    set({ isSearching: true, searchError: null, searchQuery: query });
    try {
      const results = await invoke<SearchResults>("spotify_search", {
        query,
        source,
      });
      if (reqId !== searchRequestSeq) return;
      set({ searchResults: results, isSearching: false });
    } catch (e) {
      if (reqId !== searchRequestSeq) return;
      set({ searchError: String(e), isSearching: false });
    }
  },

  importPreview: null,
  isImporting: false,
  importError: null,
  lastImportUrl: null,
  cachingProgress: null,

  fetchImportPreview: async (urlOrId) => {
    set({
      isImporting: true,
      importError: null,
      importPreview: null,
      lastImportUrl: urlOrId,
    });
    try {
      const pl = await invoke<PlaylistMetadata>("spotify_import_from_url", {
        input: urlOrId,
      });
      set({ importPreview: pl, isImporting: false });
    } catch (e) {
      set({ importError: String(e), isImporting: false });
    }
  },

  saveImportedPlaylist: async (playlist, cacheCovers = true) => {
    const cloned: PlaylistMetadata = {
      ...playlist,
      tracks: playlist.tracks.map((t) => ({ ...t })),
    };

    if (cacheCovers) {
      set({ cachingProgress: "Caching playlist cover..." });
      if (cloned.coverUrl) {
        try {
          cloned.localCoverPath = await invoke<string>("cache_cover", {
            id: cloned.id,
            url: cloned.coverUrl,
          });
        } catch {
          // Keep remote cover URL as fallback
        }
      }

      const maxCache = Math.min(cloned.tracks.length, 40);
      for (let i = 0; i < maxCache; i++) {
        const track = cloned.tracks[i];
        if (track.coverUrl && !track.localCoverPath) {
          set({
            cachingProgress: `Caching covers (${i + 1}/${maxCache})...`,
          });
          try {
            track.localCoverPath = await invoke<string>("cache_cover", {
              id: `tr_${track.id}`,
              url: track.coverUrl,
            });
          } catch {
            // Non-fatal
          }
        }
      }
      set({ cachingProgress: null });
    }

    const current = get().library;
    const filtered = current.playlists.filter((p) => p.id !== cloned.id);
    const next: LibraryState = {
      ...current,
      playlists: [cloned, ...filtered],
    };
    await get().persistLibrary(next);
    await get().refreshCacheStats();
    set({
      importPreview: null,
      activeView: "playlist",
      activePlaylistId: cloned.id,
    });
    get().showToast(`Imported "${cloned.name}" (${cloned.tracks.length} tracks)`);
  },

  openPlaylistPreview: (playlist) => {
    if (playlist.id.startsWith("community_")) {
      recordRecentContext({
        id: playlist.id,
        kind: "community",
        title: playlist.name,
        coverUrl: playlist.coverUrl ?? playlist.tracks[0]?.coverUrl ?? null,
      });
    }
    set({
      importPreview: playlist,
      importError: null,
      isImporting: false,
      lastImportUrl: null,
    });
    get().setActiveView("collection");
  },

  clearImportPreview: () =>
    set({ importPreview: null, importError: null, lastImportUrl: null }),

  toggleLikeTrack: async (track) => {
    const current = get().library;
    const exists = current.savedTracks.find((t) => t.id === track.id);
    let nextSaved: TrackMetadata[];
    if (exists) {
      nextSaved = current.savedTracks.filter((t) => t.id !== track.id);
    } else {
      const copy: TrackMetadata = { ...track, isLiked: true };
      nextSaved = [copy, ...current.savedTracks];
    }

    const nextPlaylists = current.playlists.map((pl) => ({
      ...pl,
      tracks: pl.tracks.map((t) =>
        t.id === track.id ? { ...t, isLiked: !exists } : t
      ),
    }));

    await get().persistLibrary({
      playlists: nextPlaylists,
      savedTracks: nextSaved,
    });

    set((state) =>
      state.currentTrack?.id === track.id
        ? { currentTrack: { ...state.currentTrack, isLiked: !exists } }
        : state
    );
    get().recordTasteEvent(track, exists ? "unlike" : "like");
    get().showToast(exists ? "Removed from Liked Songs" : "Added to Liked Songs");
    if (!exists && !track.localAudioPath && get().autoDownloadIds.includes("liked")) {
      void get().downloadTrack(track, false);
    }
  },

  removePlaylist: async (playlistId) => {
    const current = get().library;
    const next: LibraryState = {
      ...current,
      playlists: current.playlists.filter((p) => p.id !== playlistId),
    };
    await get().persistLibrary(next);
    if (get().activePlaylistId === playlistId) {
      set({ activeView: "home", activePlaylistId: null });
    }
    get().showToast("Playlist removed");
  },

  clearLocalAudioForTrack: async (trackId) => {
    const current = get().library;
    const nextPlaylists = current.playlists.map((pl) => ({
      ...pl,
      tracks: pl.tracks.map((t) =>
        t.id === trackId ? { ...t, localAudioPath: null } : t
      ),
    }));
    const nextSaved = current.savedTracks.map((t) =>
      t.id === trackId ? { ...t, localAudioPath: null } : t
    );

    await get().persistLibrary({
      playlists: nextPlaylists,
      savedTracks: nextSaved,
    });

    const active = get().currentTrack;
    if (active?.id === trackId) {
      set({ currentTrack: { ...active, localAudioPath: null }, isPlaying: false });
    }
    get().showToast("Local audio unlinked");
  },

  createCustomPlaylist: async (name, options) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const pl: PlaylistMetadata = {
      id: `custom_${Date.now()}`,
      name: trimmed,
      description: "Custom local playlist",
      owner: "You",
      coverUrl: options?.initialTrack?.coverUrl ?? null,
      localCoverPath: options?.initialTrack?.localCoverPath ?? null,
      spotifyUrl: null,
      sourceType: "custom",
      tracks: options?.initialTrack ? [{ ...options.initialTrack }] : [],
      importedAt: Date.now(),
    };
    const current = get().library;
    await get().persistLibrary({
      ...current,
      playlists: [pl, ...current.playlists],
    });
    if (options?.navigate !== false) {
      set({ activeView: "playlist", activePlaylistId: pl.id });
    }
    get().showToast(
      options?.initialTrack
        ? `Created "${trimmed}" & added "${options.initialTrack.title}"`
        : `Created "${trimmed}"`
    );
    return pl.id;
  },

  addTrackToPlaylist: async (playlistId, track) => {
    const current = get().library;
    const target = current.playlists.find((p) => p.id === playlistId);
    if (!target) return;
    if (target.tracks.some((t) => t.id === track.id)) {
      get().showToast(`Already in "${target.name}"`);
      return;
    }
    const nextPlaylists = current.playlists.map((p) => {
      if (p.id !== playlistId) return p;
      const nextTracks = [...p.tracks, { ...track }];
      return {
        ...p,
        coverUrl: p.coverUrl ?? track.coverUrl ?? null,
        localCoverPath: p.localCoverPath ?? track.localCoverPath ?? null,
        tracks: nextTracks,
      };
    });
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
    get().recordTasteEvent(track, "playlist_add");
    get().showToast(`Added "${track.title}" to "${target.name}"`);
    if (!track.localAudioPath && get().autoDownloadIds.includes(playlistId)) {
      void get().downloadTrack(track, false);
    }
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const current = get().library;
    const target = current.playlists.find((p) => p.id === playlistId);
    if (!target) return;
    const nextPlaylists = current.playlists.map((p) =>
      p.id === playlistId
        ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) }
        : p
    );
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
    get().showToast(`Removed from "${target.name}"`);
  },

  reorderPlaylistTracks: async (playlistId, fromIndex, toIndex) => {
    if (fromIndex === toIndex) return;
    const current = get().library;
    const target = current.playlists.find((p) => p.id === playlistId);
    if (!target) return;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= target.tracks.length ||
      toIndex >= target.tracks.length
    ) {
      return;
    }
    const nextTracks = [...target.tracks];
    const [moved] = nextTracks.splice(fromIndex, 1);
    nextTracks.splice(toIndex, 0, moved);
    const nextPlaylists = current.playlists.map((p) =>
      p.id === playlistId ? { ...p, tracks: nextTracks } : p
    );
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
  },

  renamePlaylist: async (playlistId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const current = get().library;
    const nextPlaylists = current.playlists.map((p) =>
      p.id === playlistId ? { ...p, name: trimmed } : p
    );
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
    get().showToast(`Renamed playlist to "${trimmed}"`);
  },

  togglePlaylistVisibility: async (playlistId) => {
    const current = get().library;
    let nextState = true;
    const nextPlaylists = current.playlists.map((p) => {
      if (p.id !== playlistId) return p;
      const currentlyPublic = p.isPublic !== false;
      nextState = !currentlyPublic;
      return { ...p, isPublic: nextState };
    });
    await get().persistLibrary({ ...current, playlists: nextPlaylists });
    get().showToast(
      nextState
        ? "Playlist is now Public (visible to Friends & Family)"
        : "Playlist is now Private (only visible to you)"
    );
  },

  autoDownloadIds: (() => {
    try {
      const raw = localStorage.getItem("mazzi:auto-download-playlists");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  })(),

  togglePlaylistAutoDownload: (playlistId) => {
    const cur = get().autoDownloadIds;
    const isOn = cur.includes(playlistId);
    const next = isOn ? cur.filter((id) => id !== playlistId) : [...cur, playlistId];
    set({ autoDownloadIds: next });
    try {
      localStorage.setItem("mazzi:auto-download-playlists", JSON.stringify(next));
    } catch {
      // ignore
    }
    get().showToast(
      isOn
        ? "Auto-download disabled for this playlist"
        : "Auto-download enabled — new tracks download automatically!"
    );
  },

  homeFeed: {
    trendingTracks: [],
    moroccoTracks: [],
    topPlaylists: [],
    topAlbums: [],
  },
  isLoadingHome: false,
  loadHomeFeed: async () => {
    set({ isLoadingHome: true });
    try {
      const feed = await invoke<HomeFeed>("fetch_home_feed");
      set({ homeFeed: feed, isLoadingHome: false });
    } catch {
      set({ isLoadingHome: false });
    }
  },

  cacheStats: { coverCount: 0, totalBytes: 0 },
  refreshCacheStats: async () => {
    try {
      const stats = await invoke<CacheStats>("get_cache_stats");
      set({ cacheStats: stats });
    } catch {
      // Ignore
    }
  },
  clearCache: async () => {
    try {
      await invoke("clear_cover_cache");
      const current = get().library;
      const next: LibraryState = {
        playlists: current.playlists.map((pl) => ({
          ...pl,
          localCoverPath: null,
          tracks: pl.tracks.map((t) => ({ ...t, localCoverPath: null })),
        })),
        savedTracks: current.savedTracks.map((t) => ({
          ...t,
          localCoverPath: null,
        })),
      };
      await get().persistLibrary(next);
      await get().refreshCacheStats();
      get().showToast("Cover cache cleared");
    } catch (e) {
      get().showToast(`Failed to clear cache: ${String(e)}`);
    }
  },

  downloaderStatus: null,
  downloads: {},
  downloadTrackMeta: {},
  isBatchDownloading: false,
  downloadManagerOpen: false,

  setDownloadManagerOpen: (open) => set({ downloadManagerOpen: open }),
  toggleDownloadManager: () =>
    set((state) => ({ downloadManagerOpen: !state.downloadManagerOpen })),

  checkDownloaderStatus: async () => {
    try {
      const status = await invoke<DownloaderStatus>("check_downloader_status");
      set({ downloaderStatus: status });
    } catch {
      // Ignore probe errors
    }
  },

  initDownloadListener: async () => {
    const unlisten: UnlistenFn = await listen<DownloadProgress>(
      "download-progress",
      (event) => {
        const p = event.payload;
        set((state) => ({
          downloads: {
            ...state.downloads,
            [p.trackId]: p,
          },
        }));
      }
    );
    return () => {
      unlisten();
    };
  },

  downloadTrack: async (track, autoSaveToLiked = false) => {
    const existing = get().downloads[track.id];
    if (
      existing &&
      (existing.status === "searching" ||
        existing.status === "downloading" ||
        existing.status === "processing")
    ) {
      return null;
    }

    set((state) => ({
      downloadTrackMeta: {
        ...state.downloadTrackMeta,
        [track.id]: track,
      },
      downloads: {
        ...state.downloads,
        [track.id]: {
          trackId: track.id,
          status: "searching",
          percent: 0,
          message: "Starting download...",
          filePath: null,
        },
      },
    }));

    try {
      const cfg = get().config;
      const onVps = get().serverTracks[track.id];
      let filePath: string;
      let downloadedFromVps = false;

      if (onVps && cfg.serverUrl?.trim()) {
        try {
          filePath = await invoke<string>("server_download_track", {
            track,
            streamUrl: onVps.streamUrl,
            ext: onVps.ext || null,
          });
          downloadedFromVps = true;
        } catch {
          // Graceful fallback to local yt-dlp if VPS file isn't reachable
          filePath = await invoke<string>("download_track", { track });
        }
      } else {
        filePath = await invoke<string>("download_track", { track });
      }

      const current = get().library;
      let nextSaved = current.savedTracks.map((t) =>
        t.id === track.id ? { ...t, localAudioPath: filePath } : t
      );
      if (autoSaveToLiked && !nextSaved.some((t) => t.id === track.id)) {
        nextSaved = [{ ...track, localAudioPath: filePath, isLiked: true }, ...nextSaved];
      }
      const nextPlaylists = current.playlists.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) =>
          t.id === track.id ? { ...t, localAudioPath: filePath } : t
        ),
      }));

      await get().persistLibrary({
        playlists: nextPlaylists,
        savedTracks: nextSaved,
      });

      const active = get().currentTrack;
      if (active?.id === track.id) {
        set({ currentTrack: { ...active, localAudioPath: filePath } });
      }

      if (downloadedFromVps) {
        get().showToast(`Saved "${track.title}" offline from VPS`);
      } else if (cfg.autoUploadToServer && cfg.serverUrl?.trim()) {
        get().showToast(`Downloaded "${track.title}" — uploading to server...`);
        const uploaded = await get().uploadTrackToServer(track, filePath);
        if (uploaded) {
          get().showToast(`Downloaded & uploaded "${track.title}" to server`);
        }
      } else {
        get().showToast(`Downloaded "${track.title}"`);
      }
      return filePath;
    } catch (e) {
      const msg = String(e);
      set((state) => ({
        downloads: {
          ...state.downloads,
          [track.id]: {
            trackId: track.id,
            status: "error",
            percent: 0,
            message: msg,
            filePath: null,
          },
        },
      }));
      get().showToast(`Download failed: ${msg}`);
      return null;
    }
  },

  downloadPlaylistMissing: async (playlist) => {
    if (get().isBatchDownloading) return;
    // Automatically enable auto-download for this playlist on this device
    if (!get().autoDownloadIds.includes(playlist.id)) {
      const next = [...get().autoDownloadIds, playlist.id];
      set({ autoDownloadIds: next });
      try {
        localStorage.setItem("mazzi:auto-download-playlists", JSON.stringify(next));
      } catch {
        // ignore
      }
    }
    const missing = playlist.tracks.filter((t) => !t.localAudioPath);
    if (missing.length === 0) {
      get().showToast("All tracks already have local audio");
      return;
    }
    batchDownloadCancelled = false;
    set({ isBatchDownloading: true, downloadManagerOpen: true });

    let nextIdx = 0;
    let succeeded = 0;
    const workerCount = Math.min(3, missing.length);

    const worker = async () => {
      while (true) {
        if (batchDownloadCancelled) return;
        const i = nextIdx;
        nextIdx += 1;
        if (i >= missing.length) return;
        const res = await get().downloadTrack(missing[i], false);
        if (res) succeeded += 1;
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const wasCancelled = batchDownloadCancelled;
    batchDownloadCancelled = false;
    set({ isBatchDownloading: false });
    get().showToast(
      wasCancelled
        ? `Cancelled batch download (${succeeded}/${missing.length} completed)`
        : `Downloaded ${succeeded}/${missing.length} tracks`
    );
  },

  retryFailedDownloads: async () => {
    if (get().isBatchDownloading) return;
    const { downloads, downloadTrackMeta } = get();
    const failedTracks = Object.values(downloads)
      .filter((d) => d.status === "error")
      .map((d) => downloadTrackMeta[d.trackId])
      .filter((t): t is TrackMetadata => Boolean(t));
    if (failedTracks.length === 0) return;

    batchDownloadCancelled = false;
    set({ isBatchDownloading: true });

    let nextIdx = 0;
    let succeeded = 0;
    const workerCount = Math.min(3, failedTracks.length);
    const worker = async () => {
      while (true) {
        if (batchDownloadCancelled) return;
        const i = nextIdx;
        nextIdx += 1;
        if (i >= failedTracks.length) return;
        const res = await get().downloadTrack(failedTracks[i], false);
        if (res) succeeded += 1;
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    batchDownloadCancelled = false;
    set({ isBatchDownloading: false });
    get().showToast(`Retried: ${succeeded}/${failedTracks.length} succeeded`);
  },

  clearFinishedDownloads: () =>
    set((state) => {
      const nextDownloads: Record<string, DownloadProgress> = {};
      const nextMeta: Record<string, TrackMetadata> = {};
      for (const [id, progress] of Object.entries(state.downloads)) {
        if (progress.status !== "done") {
          nextDownloads[id] = progress;
          if (state.downloadTrackMeta[id]) {
            nextMeta[id] = state.downloadTrackMeta[id];
          }
        }
      }
      return { downloads: nextDownloads, downloadTrackMeta: nextMeta };
    }),

  cancelBatchDownload: () => {
    if (!get().isBatchDownloading) return;
    batchDownloadCancelled = true;
    get().showToast("Stopping after active downloads...");
  },

  serverHealth: null,
  serverConnected: false,
  serverError: null,
  isSyncingServer: false,
  serverTracks: {},
  tempLocalAudio: {},
  preparingStreamId: null,

  refreshServerTracks: async (force = false) => {
    const cfg = get().config;
    if (!cfg.serverUrl?.trim()) return;
    if (serverTracksRefreshInFlight) {
      return serverTracksRefreshInFlight;
    }
    if (
      !force &&
      Date.now() - lastServerTracksRefreshAt < SERVER_TRACKS_REFRESH_COOLDOWN_MS
    ) {
      return;
    }
    serverTracksRefreshInFlight = (async () => {
      try {
        const list = await invoke<ServerTrackInfo[]>("server_list_tracks");
        const map: Record<string, ServerTrackInfo> = {};
        for (const item of list) {
          map[item.id] = item;
          if (Array.isArray(item.aliases)) {
            for (const alias of item.aliases) {
              if (alias && !map[alias]) {
                map[alias] = item;
              }
            }
          }
        }
        lastServerTracksRefreshAt = Date.now();
        set({ serverTracks: map });
      } catch {
        // Ignore silent refresh errors
      } finally {
        serverTracksRefreshInFlight = null;
      }
    })();
    return serverTracksRefreshInFlight;
  },

  testServerConnection: async (url, apiKey) => {
    try {
      const cfg = get().config;
      const health = await invoke<ServerHealth>("server_test_connection", {
        serverUrl: (url ?? cfg.serverUrl ?? "").trim(),
        serverApiKey: (apiKey ?? cfg.serverApiKey ?? "").trim(),
      });
      set({ serverHealth: health, serverConnected: true, serverError: null });
      void get().refreshServerTracks(true);
      void get().loadTasteFeeds();
      return true;
    } catch (e) {
      set({
        serverHealth: null,
        serverConnected: false,
        serverError: String(e),
      });
      return false;
    }
  },

  syncLibraryWithServer: async () => {
    if (get().isSyncingServer) return;
    const cfg = get().config;
    if (!cfg.serverUrl?.trim()) {
      get().showToast("Set a Server URL in Settings first");
      return;
    }
    set({ isSyncingServer: true, serverError: null });
    try {
      const remote = await invoke<LibraryState>("server_pull_library");
      const local = get().library;

      // Index local file paths so remote sync never wipes local links/covers.
      const localAudio = new Map<string, string>();
      const localCovers = new Map<string, string>();
      const recordLocal = (t: TrackMetadata) => {
        if (t.localAudioPath) localAudio.set(t.id, t.localAudioPath);
        if (t.localCoverPath) localCovers.set(t.id, t.localCoverPath);
      };
      local.savedTracks.forEach(recordLocal);
      local.playlists.forEach((p) => p.tracks.forEach(recordLocal));

      const applyLocal = (t: TrackMetadata): TrackMetadata => ({
        ...t,
        localAudioPath: localAudio.get(t.id) ?? t.localAudioPath ?? null,
        localCoverPath: localCovers.get(t.id) ?? t.localCoverPath ?? null,
      });

      const savedMap = new Map<string, TrackMetadata>();
      for (const t of remote.savedTracks ?? []) savedMap.set(t.id, applyLocal(t));
      for (const t of local.savedTracks) savedMap.set(t.id, applyLocal(t));

      const playlistMap = new Map<string, PlaylistMetadata>();
      for (const p of remote.playlists ?? []) {
        playlistMap.set(p.id, { ...p, tracks: (p.tracks ?? []).map(applyLocal) });
      }
      for (const p of local.playlists) {
        const existing = playlistMap.get(p.id);
        if (!existing) {
          playlistMap.set(p.id, p);
        } else {
          // Prefer whichever playlist copy has more tracks or newer import time.
          const mergedTracks =
            p.tracks.length >= existing.tracks.length
              ? p.tracks.map(applyLocal)
              : existing.tracks.map(applyLocal);
          playlistMap.set(p.id, {
            ...(p.importedAt >= existing.importedAt ? p : existing),
            tracks: mergedTracks,
          });
        }
      }

      const merged: LibraryState = {
        playlists: Array.from(playlistMap.values()),
        savedTracks: Array.from(savedMap.values()),
      };

      await get().persistLibrary(merged, true);
      await invoke("server_push_library", { library: merged });
      set({ isSyncingServer: false, serverConnected: true });
      get().showToast(
        `Synced ${merged.playlists.length} playlists & ${merged.savedTracks.length} liked tracks`
      );
    } catch (e) {
      const msg = String(e);
      set({ isSyncingServer: false, serverError: msg });
      get().showToast(`Sync failed: ${msg}`);
    }
  },

  uploadTrackToServer: async (track, filePath) => {
    try {
      const activeQuality = get().serverHealth?.audioQuality || "high";
      const bitrateMap: Record<string, number> = {
        low: 96,
        medium: 128,
        high: 160,
        max: 320,
      };
      const activeBitrate = bitrateMap[activeQuality] ?? 160;
      const res = await invoke<ServerUploadResult>("server_upload_track", {
        track,
        filePath,
        audioQuality: activeQuality,
        bitrateKbps: activeBitrate,
      });
      set((state) => ({
        serverTracks: {
          ...state.serverTracks,
          [res.id]: {
            id: res.id,
            title: res.title,
            artist: res.artist,
            album: track.album,
            ext: res.ext,
            audioQuality: res.audioQuality || activeQuality,
            bitrateKbps: res.bitrateKbps || activeBitrate,
            fileName: res.fileName,
            sizeBytes: res.sizeBytes,
            streamUrl: res.streamUrl,
          },
        },
      }));
      return res;
    } catch (e) {
      get().showToast(`Server upload failed: ${String(e)}`);
      return null;
    }
  },

  prepareTrackForVpsStream: async (track, opts) => {
    const cfg = get().config;
    if (!cfg.serverUrl?.trim()) return;
    const silent = Boolean(opts?.silent);
    if (inFlightStreamPreps.has(track.id)) {
      if (!silent) {
        set({ preparingStreamId: track.id });
      }
      return;
    }

    inFlightStreamPreps.add(track.id);
    if (!silent || !get().preparingStreamId) {
      set({ preparingStreamId: track.id });
    }
    if (!silent) {
      get().showToast(`Preparing "${track.title}"...`);
    }

    try {
      // 0. Fast pre-flight check against Mazzi Server (ID, aliases, ISRC, artist+title)
      //    so tracks recently uploaded by friends stream immediately with 0 download.
      try {
        const resolved = await invoke<ServerTrackInfo | null>(
          "server_resolve_track",
          {
            id: track.id,
            artist: track.artist,
            title: track.title,
          }
        );
        if (resolved && resolved.streamUrl) {
          set((state) => ({
            preparingStreamId:
              state.preparingStreamId === track.id
                ? null
                : state.preparingStreamId,
            serverTracks: {
              ...state.serverTracks,
              [resolved.id]: resolved,
              [track.id]: resolved,
            },
            isPlaying:
              state.currentTrack?.id === track.id ? true : state.isPlaying,
          }));
          return;
        }
      } catch {
        // Offline or older server — continue to local yt-dlp fallback.
      }

      // 1. Download on PC home IP via yt-dlp + ffmpeg
      const filePath = await invoke<string>("download_track", { track });
      const activeQuality = get().serverHealth?.audioQuality || "high";
      const bitrateMap: Record<string, number> = {
        low: 96,
        medium: 128,
        high: 160,
        max: 320,
      };

      // 2. PLAY LOCAL IMMEDIATELY — don't block playback on the VPS upload!
      set((state) => ({
        preparingStreamId:
          state.preparingStreamId === track.id ? null : state.preparingStreamId,
        tempLocalAudio: {
          ...state.tempLocalAudio,
          [track.id]: filePath,
        },
        isPlaying: state.currentTrack?.id === track.id ? true : state.isPlaying,
      }));
      if (get().currentTrack?.id === track.id) {
        get().showToast(`Playing "${track.title}" — uploading to VPS in background`);
      }

      // 3. Upload to VPS in the background and defer local deletion until playback moves on
      void (async () => {
        try {
          const uploaded = await invoke<ServerUploadResult>("server_upload_track", {
            track,
            filePath,
            audioQuality: activeQuality,
            bitrateKbps: bitrateMap[activeQuality] ?? 160,
          });

          const info: ServerTrackInfo = {
            id: uploaded.id,
            title: uploaded.title,
            artist: uploaded.artist,
            album: track.album,
            ext: uploaded.ext,
            audioQuality: uploaded.audioQuality || activeQuality,
            bitrateKbps: uploaded.bitrateKbps || bitrateMap[activeQuality] || 160,
            fileName: uploaded.fileName,
            sizeBytes: uploaded.sizeBytes,
            streamUrl: uploaded.streamUrl,
          };

          set((state) => ({
            serverTracks: {
              ...state.serverTracks,
              [track.id]: info,
              [uploaded.id]: info,
            },
          }));

          // 4. Clean up temp local copy ONLY when it's no longer the active playing track
          if (get().config.deleteLocalAfterUpload !== false) {
            if (get().currentTrack?.id === track.id) {
              pendingTempDeletes.set(track.id, filePath);
              savePendingTempDeletes(pendingTempDeletes);
            } else {
              try {
                await invoke("delete_local_file", { path: filePath });
              } catch {
                // Non-fatal: VPS copy is already safely uploaded
              }
              set((state) => {
                const nextTemp = { ...state.tempLocalAudio };
                delete nextTemp[track.id];
                return { tempLocalAudio: nextTemp };
              });
            }
          }
        } catch {
          // Upload failed: keep temp file playable for now, but schedule cleanup
          // once playback moves on so it does not leak disk space permanently.
          if (get().config.deleteLocalAfterUpload !== false) {
            pendingTempDeletes.set(track.id, filePath);
            savePendingTempDeletes(pendingTempDeletes);
          }
        }
      })();
    } catch (e) {
      set((state) => ({
        preparingStreamId:
          state.preparingStreamId === track.id ? null : state.preparingStreamId,
      }));
      if (!silent || get().currentTrack?.id === track.id) {
        get().showToast(`Stream prep failed: ${String(e)}`);
      }
    } finally {
      inFlightStreamPreps.delete(track.id);
    }
  },

  recentTracks: [],
  forYouFeed: { seedArtists: [], tracks: [], generatedAt: 0 },
  autoplayEnabled: initialPlayer.autoplayEnabled,
  isLoadingRadio: false,

  recordTasteEvent: (track, event) => {
    const { config, serverConnected } = get();
    if (!config.serverUrl?.trim() || !serverConnected) return;
    void invoke("server_record_taste_event", { track, event })
      .then(() => {
        if (event === "play") {
          set((state) => {
            const next = [
              track,
              ...state.recentTracks.filter((t) => t.id !== track.id),
            ].slice(0, 20);
            return { recentTracks: next };
          });
        }
      })
      .catch(() => {
        // Silent background telemetry
      });
  },

  loadTasteFeeds: async () => {
    const { config } = get();
    if (!config.serverUrl?.trim()) return;
    try {
      const [recent, forYou] = await Promise.all([
        invoke<TrackMetadata[]>("server_fetch_recent", { limit: 20 }).catch(
          () => []
        ),
        invoke<ForYouFeed>("server_fetch_for_you", { limit: 20 }).catch(() => ({
          seedArtists: [],
          tracks: [],
          generatedAt: 0,
        })),
      ]);
      set({ recentTracks: recent, forYouFeed: forYou });
    } catch {
      // Non-fatal
    }
  },

  toggleAutoplay: () => {
    const autoplayEnabled = !get().autoplayEnabled;
    set({ autoplayEnabled });
    savePlayerState({
      volume: get().volume,
      shuffle: get().shuffle,
      repeat: get().repeat,
      autoplayEnabled,
      lastTrack: get().currentTrack,
    });
    get().showToast(autoplayEnabled ? "Radio Autoplay ON" : "Radio Autoplay OFF");
  },

  triggerAutoplayRadio: async (seedTrack) => {
    const { config, serverConnected, isLoadingRadio, queue } = get();
    if (!config.serverUrl?.trim() || !serverConnected || isLoadingRadio) return;
    set({ isLoadingRadio: true });
    try {
      const exclude = queue.map((t) => t.id).slice(-40);
      const radioTracks = await invoke<TrackMetadata[]>("server_fetch_radio", {
        artistId: seedTrack.artistId ?? null,
        artistName: seedTrack.artist,
        exclude,
        limit: 10,
      });
      if (get().currentTrack?.id !== seedTrack.id) {
        set({ isLoadingRadio: false });
        return;
      }
      if (radioTracks.length > 0) {
        const currentQueue = get().queue;
        const existingIds = new Set(currentQueue.map((t) => t.id));
        const fresh = radioTracks.filter((t) => !existingIds.has(t.id));
        const nextQueue = [...currentQueue, ...(fresh.length > 0 ? fresh : radioTracks)];
        const startTrack = fresh.length > 0 ? fresh[0] : radioTracks[0];
        set({ isLoadingRadio: false });
        get().playTrack(startTrack, nextQueue);
        get().showToast(`Radio · Playing similar to ${seedTrack.artist}`);
      } else {
        set({ isLoadingRadio: false, isPlaying: false });
      }
    } catch {
      if (get().currentTrack?.id !== seedTrack.id) {
        set({ isLoadingRadio: false });
        return;
      }
      set({ isLoadingRadio: false, isPlaying: false });
    }
  },

  fillQueueFromRadio: async (seedTrack) => {
    const { config, serverConnected, autoplayEnabled, queue } = get();
    if (!autoplayEnabled || !config.serverUrl?.trim() || !serverConnected) return;
    try {
      const exclude = queue.map((t) => t.id).slice(-40);
      const radioTracks = await invoke<TrackMetadata[]>("server_fetch_radio", {
        artistId: seedTrack.artistId ?? null,
        artistName: seedTrack.artist,
        exclude,
        limit: 10,
      });
      // Guard against the user switching songs while fetching.
      if (get().currentTrack?.id !== seedTrack.id) return;
      if (radioTracks.length === 0) return;
      const curQueue = get().queue;
      const existingIds = new Set(curQueue.map((t) => t.id));
      const fresh = radioTracks.filter((t) => !existingIds.has(t.id));
      if (fresh.length === 0) return;
      set((state) => ({
        queue: [...state.queue, ...fresh],
        originalQueue:
          state.shuffle && state.originalQueue.length > 0
            ? [...state.originalQueue, ...fresh]
            : state.originalQueue,
      }));
    } catch {
      // Silent best-effort queue fill
    }
  },

  currentTrack: initialPlayer.lastTrack,
  queue: initialPlayer.lastTrack ? [initialPlayer.lastTrack] : [],
  originalQueue: [],
  queueOpen: true,
  isPlaying: false,
  shuffle: initialPlayer.shuffle,
  repeat: initialPlayer.repeat,
  volume: initialPlayer.volume,
  prefetchCount: readInitialPrefetchCount(),
  setPrefetchCount: (count) => {
    set({ prefetchCount: count });
    try {
      localStorage.setItem(PREFETCH_STORAGE_KEY, String(count));
    } catch {
      // ignore storage errors
    }
    get().showToast(
      count === 0
        ? "Pre-fetch disabled (data saver)"
        : `Pre-fetch set to next ${count} ${count === 1 ? "track" : "tracks"}`
    );
  },

  setQueueOpen: (open) => set({ queueOpen: open }),
  toggleQueue: () => set((state) => ({ queueOpen: !state.queueOpen })),
  removeFromQueue: (trackId) =>
    set((state) => ({
      queue: state.queue.filter((t) => t.id !== trackId),
      originalQueue:
        state.originalQueue.length > 0
          ? state.originalQueue.filter((t) => t.id !== trackId)
          : state.originalQueue,
    })),

  clearQueue: () => {
    const cur = get().currentTrack;
    set({
      queue: cur ? [cur] : [],
      originalQueue: [],
    });
    get().showToast("Queue cleared");
  },

  reorderUpNext: (fromIndex, toIndex) =>
    set((state) => {
      if (fromIndex === toIndex) return state;
      const currentIdx = state.currentTrack
        ? state.queue.findIndex((t) => t.id === state.currentTrack?.id)
        : -1;
      const splitAt = currentIdx >= 0 ? currentIdx + 1 : 0;
      const prefix = state.queue.slice(0, splitAt);
      const upNext =
        currentIdx >= 0
          ? state.queue.slice(splitAt)
          : state.queue.filter((t) => t.id !== state.currentTrack?.id);
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= upNext.length ||
        toIndex >= upNext.length
      ) {
        return state;
      }
      const nextUp = [...upNext];
      const [moved] = nextUp.splice(fromIndex, 1);
      nextUp.splice(toIndex, 0, moved);
      return { queue: [...prefix, ...nextUp] };
    }),

  playTrack: (track, queue) => {
    // Clean up previously played temp files ONLY once they are safely on VPS
    // or no longer in the active queue (keeps Previous-track playback working if upload failed).
    const activeQueueIds = new Set((queue ?? get().queue).map((t) => t.id));
    let changed = false;
    for (const [id, path] of Array.from(pendingTempDeletes.entries())) {
      const onServerNow = Boolean(get().serverTracks[id]);
      if (id !== track.id && (onServerNow || !activeQueueIds.has(id))) {
        pendingTempDeletes.delete(id);
        changed = true;
        void invoke("delete_local_file", { path }).catch(() => {});
        set((state) => {
          const nextTemp = { ...state.tempLocalAudio };
          delete nextTemp[id];
          return { tempLocalAudio: nextTemp };
        });
      }
    }
    if (changed) {
      savePendingTempDeletes(pendingTempDeletes);
    }

    const onVps = Boolean(get().serverTracks[track.id]);
    const hasLocal = Boolean(
      track.localAudioPath || get().tempLocalAudio[track.id]
    );
    const hasServer = Boolean(get().config.serverUrl?.trim());

    const state = get();
    const isSameQueueRef = !queue || queue === state.queue;
    let nextQueue = state.queue;
    let nextOriginalQueue = state.originalQueue;

    if (!isSameQueueRef && queue) {
      if (state.shuffle && queue.length > 1) {
        nextOriginalQueue = queue;
        nextQueue = [
          track,
          ...shuffleFisherYates(queue.filter((t) => t.id !== track.id)),
        ];
      } else {
        nextOriginalQueue = [];
        nextQueue = queue;
      }
    }

    set({
      currentTrack: track,
      queue: nextQueue,
      originalQueue: nextOriginalQueue,
      isPlaying: hasLocal || onVps,
    });
    savePlayerState({
      volume: get().volume,
      shuffle: get().shuffle,
      repeat: get().repeat,
      autoplayEnabled: get().autoplayEnabled,
      lastTrack: track,
    });
    get().recordTasteEvent(track, "play");

    if (!hasLocal && !onVps) {
      if (hasServer) {
        void get().prepareTrackForVpsStream(track);
      } else {
        get().showToast("Metadata only — click Download or link a local file");
      }
    }
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),

  togglePlayPause: () => {
    const track = get().currentTrack;
    if (!track) return;
    const onVps = Boolean(get().serverTracks[track.id]);
    const hasLocal = Boolean(
      track.localAudioPath || get().tempLocalAudio[track.id]
    );
    if (!hasLocal && !onVps) {
      if (get().config.serverUrl?.trim()) {
        void get().prepareTrackForVpsStream(track);
      } else {
        get().showToast("Attach a local audio file first to play offline");
      }
      return;
    }
    set({ isPlaying: !get().isPlaying });
  },

  toggleShuffle: () => {
    const state = get();
    const shuffle = !state.shuffle;
    let nextQueue = state.queue;
    let nextOriginalQueue = state.originalQueue;

    if (shuffle) {
      // Turning Shuffle ON: back up original order, keep currentTrack first, Fisher-Yates shuffle the rest
      if (state.queue.length > 1) {
        nextOriginalQueue = state.queue;
        if (state.currentTrack) {
          const rest = state.queue.filter(
            (t) => t.id !== state.currentTrack?.id
          );
          nextQueue = [state.currentTrack, ...shuffleFisherYates(rest)];
        } else {
          nextQueue = shuffleFisherYates(state.queue);
        }
      }
    } else {
      // Turning Shuffle OFF: restore original order without interrupting the playing track
      if (state.originalQueue.length > 0) {
        nextQueue = state.originalQueue;
      }
      nextOriginalQueue = [];
    }

    set({
      shuffle,
      queue: nextQueue,
      originalQueue: nextOriginalQueue,
    });
    savePlayerState({
      volume: state.volume,
      shuffle,
      repeat: state.repeat,
      autoplayEnabled: state.autoplayEnabled,
      lastTrack: state.currentTrack,
    });
    if (state.queue.length > 1) {
      state.showToast(
        shuffle ? "Shuffle on — queue shuffled" : "Shuffle off — original order restored"
      );
    }
  },

  cycleRepeat: () => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const idx = order.indexOf(get().repeat);
    const repeat = order[(idx + 1) % order.length];
    set({ repeat });
    savePlayerState({
      volume: get().volume,
      shuffle: get().shuffle,
      repeat,
      autoplayEnabled: get().autoplayEnabled,
      lastTrack: get().currentTrack,
    });
  },

  setVolume: (vol) => {
    const volume = Math.max(0, Math.min(1, vol));
    set({ volume });
    if (volumeSaveTimer) clearTimeout(volumeSaveTimer);
    volumeSaveTimer = setTimeout(() => {
      volumeSaveTimer = null;
      const s = get();
      savePlayerState({
        volume: s.volume,
        shuffle: s.shuffle,
        repeat: s.repeat,
        autoplayEnabled: s.autoplayEnabled,
        lastTrack: s.currentTrack,
      });
    }, 250);
  },

  playNext: () => {
    const {
      queue,
      currentTrack,
      repeat,
      serverTracks,
      tempLocalAudio,
      config,
      autoplayEnabled,
      serverConnected,
    } = get();
    if (!queue.length || !currentTrack) return;
    const hasServer = Boolean(config.serverUrl?.trim());
    const playable = hasServer
      ? queue
      : queue.filter(
          (t) =>
            Boolean(t.localAudioPath) ||
            Boolean(tempLocalAudio[t.id]) ||
            Boolean(serverTracks[t.id])
        );
    const list = playable.length > 0 ? playable : queue;
    const idx = list.findIndex((t) => t.id === currentTrack.id);

    const restartCurrent = () => {
      const canPlay =
        Boolean(currentTrack.localAudioPath) ||
        Boolean(tempLocalAudio[currentTrack.id]) ||
        Boolean(serverTracks[currentTrack.id]);
      if (canPlay) {
        set({ isPlaying: true });
        window.dispatchEvent(new Event("mazzi:restart-track"));
      } else if (hasServer) {
        void get().prepareTrackForVpsStream(currentTrack);
      }
    };

    if (idx !== -1 && idx < list.length - 1) {
      get().playTrack(list[idx + 1], queue);
    } else if (repeat === "all") {
      if (list.length === 1) {
        restartCurrent();
      } else {
        get().playTrack(list[0], queue);
      }
    } else if (idx === -1 && list.length > 0) {
      get().playTrack(list[0], queue);
    } else if (autoplayEnabled && hasServer && serverConnected) {
      void get().triggerAutoplayRadio(currentTrack);
    } else {
      set({ isPlaying: false });
    }
  },

  playPrevious: () => {
    const {
      queue,
      currentTrack,
      repeat,
      serverTracks,
      tempLocalAudio,
      config,
    } = get();
    if (!queue.length || !currentTrack) return;
    const hasServer = Boolean(config.serverUrl?.trim());
    const playable = hasServer
      ? queue
      : queue.filter(
          (t) =>
            Boolean(t.localAudioPath) ||
            Boolean(tempLocalAudio[t.id]) ||
            Boolean(serverTracks[t.id])
        );
    const list = playable.length > 0 ? playable : queue;
    const idx = list.findIndex((t) => t.id === currentTrack.id);

    if (idx > 0) {
      get().playTrack(list[idx - 1], queue);
    } else if (repeat === "all" && list.length > 1) {
      get().playTrack(list[list.length - 1], queue);
    } else {
      const canPlay =
        Boolean(currentTrack.localAudioPath) ||
        Boolean(tempLocalAudio[currentTrack.id]) ||
        Boolean(serverTracks[currentTrack.id]);
      if (canPlay) {
        set({ isPlaying: true });
        window.dispatchEvent(new Event("mazzi:restart-track"));
      } else if (hasServer) {
        void get().prepareTrackForVpsStream(currentTrack);
      }
    }
  },

  toast: null,
  contextMenu: null,

  playNextInQueue: (track) => {
    const { queue, originalQueue, shuffle, currentTrack } = get();
    if (!currentTrack) {
      get().playTrack(track, [track]);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const filtered = queue.filter(
      (t, i) => !(t.id === track.id && i !== idx)
    );
    const newIdx = filtered.findIndex((t) => t.id === currentTrack.id);
    const nextQueue = [...filtered];
    nextQueue.splice(newIdx + 1, 0, track);
    const nextOriginalQueue =
      shuffle && originalQueue.length > 0 && !originalQueue.some((t) => t.id === track.id)
        ? [...originalQueue, track]
        : originalQueue;
    set({ queue: nextQueue, originalQueue: nextOriginalQueue });
    get().showToast(`"${track.title}" will play next`);
  },

  addToQueue: (track) => {
    const { queue, originalQueue, shuffle, currentTrack } = get();
    if (!currentTrack) {
      get().playTrack(track, [track]);
      return;
    }
    if (queue.some((t) => t.id === track.id)) {
      get().showToast(`"${track.title}" is already in queue`);
      return;
    }
    const nextOriginalQueue =
      shuffle && originalQueue.length > 0 && !originalQueue.some((t) => t.id === track.id)
        ? [...originalQueue, track]
        : originalQueue;
    set({ queue: [...queue, track], originalQueue: nextOriginalQueue });
    get().showToast(`Added "${track.title}" to queue`);
  },

  openTrackContextMenu: (e, track, opts) => {
    e.preventDefault();
    e.stopPropagation();
    set({
      contextMenu: {
        x: e.clientX,
        y: e.clientY,
        track,
        queue: opts?.queue,
        playlistId: opts?.playlistId ?? null,
      },
    });
  },

  closeContextMenu: () => set({ contextMenu: null }),
  showToast: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 3200);
  },
}));
