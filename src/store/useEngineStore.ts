import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { create } from "zustand";
import type { DownloaderStatus } from "../types/music";
import { useMazziStore } from "./useMazziStore";

export type EngineName = "yt-dlp" | "ffmpeg";

export interface EngineInstallProgress {
  engine: EngineName;
  status: "pending" | "downloading" | "extracting" | "done" | "error";
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
}

interface EngineStore {
  targets: EngineName[];
  progress: Record<EngineName, EngineInstallProgress>;
  dialogOpen: boolean;
  isInstalling: boolean;
  isUpdatingYtdlp: boolean;
  isUpdatingFfmpeg: boolean;
  hasAutoStarted: boolean;
  initListener: () => Promise<() => void>;
  startInstall: (engines: EngineName[]) => Promise<void>;
  autoInstallIfMissing: (status: DownloaderStatus | null) => void;
  minimize: () => void;
  restore: () => void;
  dismiss: () => void;
  updateYtdlp: () => Promise<void>;
  updateFfmpeg: () => Promise<void>;
}

const initialProgress = (): Record<EngineName, EngineInstallProgress> => ({
  "yt-dlp": {
    engine: "yt-dlp",
    status: "pending",
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    message: "Waiting...",
  },
  ffmpeg: {
    engine: "ffmpeg",
    status: "pending",
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    message: "Waiting...",
  },
});

export const useEngineStore = create<EngineStore>((set, get) => ({
  targets: [],
  progress: initialProgress(),
  dialogOpen: false,
  isInstalling: false,
  isUpdatingYtdlp: false,
  isUpdatingFfmpeg: false,
  hasAutoStarted: false,

  initListener: async () => {
    const unlisten: UnlistenFn = await listen<EngineInstallProgress>(
      "engine-install-progress",
      (event) => {
        const p = event.payload;
        set((state) => ({
          progress: {
            ...state.progress,
            [p.engine]: p,
          },
        }));
      }
    );
    return () => {
      unlisten();
    };
  },

  startInstall: async (engines) => {
    if (get().isInstalling || engines.length === 0) return;

    const nextProgress = initialProgress();
    for (const eng of engines) {
      nextProgress[eng] = {
        ...nextProgress[eng],
        status: "pending",
        message: "Queued...",
      };
    }

    set({
      targets: engines,
      progress: nextProgress,
      dialogOpen: true,
      isInstalling: true,
    });

    try {
      await invoke<DownloaderStatus>("install_missing_engines", { engines });
      await useMazziStore.getState().checkDownloaderStatus();
      set({ isInstalling: false });
      useMazziStore.getState().showToast("Audio engines installed & ready!");
      // Auto-dismiss smoothly after completion if user still has the dialog open
      setTimeout(() => {
        const st = get();
        const allDone = st.targets.every(
          (e) => st.progress[e].status === "done"
        );
        if (!st.isInstalling && allDone) {
          set({ dialogOpen: false });
        }
      }, 1800);
    } catch (e) {
      set({ isInstalling: false });
      useMazziStore.getState().showToast(`Engine setup failed: ${String(e)}`);
    }
  },

  autoInstallIfMissing: (status) => {
    if (!status || get().hasAutoStarted || get().isInstalling) return;
    const missing: EngineName[] = [];
    if (!status.ytDlpAvailable) missing.push("yt-dlp");
    if (!status.ffmpegAvailable) missing.push("ffmpeg");
    if (missing.length > 0) {
      set({ hasAutoStarted: true });
      void get().startInstall(missing);
    }
  },

  minimize: () => set({ dialogOpen: false }),
  restore: () => set({ dialogOpen: true }),
  dismiss: () => set({ dialogOpen: false, targets: [] }),

  updateYtdlp: async () => {
    if (get().isUpdatingYtdlp) return;
    set({ isUpdatingYtdlp: true });
    try {
      const msg = await invoke<string>("update_ytdlp_engine");
      await useMazziStore.getState().checkDownloaderStatus();
      useMazziStore.getState().showToast(msg || "yt-dlp updated!");
    } catch (e) {
      useMazziStore.getState().showToast(`Update failed: ${String(e)}`);
    } finally {
      set({ isUpdatingYtdlp: false });
    }
  },

  updateFfmpeg: async () => {
    if (get().isUpdatingFfmpeg || get().isInstalling) return;
    set({ isUpdatingFfmpeg: true });
    try {
      await get().startInstall(["ffmpeg"]);
    } finally {
      set({ isUpdatingFfmpeg: false });
    }
  },
}));
