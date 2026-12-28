import { create } from "zustand";
import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "installing"
  | "error";

interface UpdaterStore {
  currentVersion: string;
  status: UpdateStatus;
  availableVersion: string | null;
  releaseNotes: string | null;
  releaseDate: string | null;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number;
  error: string | null;
  bannerDismissed: boolean;
  updateHandle: Update | null;
  loadCurrentVersion: () => Promise<void>;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  dismissBanner: () => void;
}

export const useUpdaterStore = create<UpdaterStore>((set, get) => ({
  currentVersion: "0.0.1",
  status: "idle",
  availableVersion: null,
  releaseNotes: null,
  releaseDate: null,
  downloadedBytes: 0,
  totalBytes: 0,
  progressPercent: 0,
  error: null,
  bannerDismissed: false,
  updateHandle: null,

  loadCurrentVersion: async () => {
    try {
      const ver = await getVersion();
      set({ currentVersion: ver });
    } catch {
      // Ignore in browser dev preview
    }
  },

  checkForUpdates: async (manual = false) => {
    const current = get().status;
    if (
      current === "checking" ||
      current === "downloading" ||
      current === "installing"
    ) {
      return;
    }

    set({
      status: "checking",
      error: null,
      ...(manual ? { bannerDismissed: false } : {}),
    });

    try {
      const update = await check();
      if (update) {
        set({
          status: "available",
          availableVersion: update.version,
          releaseNotes: update.body ?? null,
          releaseDate: update.date ?? null,
          updateHandle: update,
          bannerDismissed: false,
          error: null,
        });
      } else {
        set({
          status: "up-to-date",
          availableVersion: null,
          releaseNotes: null,
          releaseDate: null,
          updateHandle: null,
          error: null,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Silent startup check should not alarm users if offline or no signed latest.json exists yet.
      if (!manual) {
        set({ status: "idle", error: null });
      } else {
        set({ status: "error", error: msg });
      }
    }
  },

  downloadAndInstall: async () => {
    const { status, updateHandle: update } = get();
    if (!update || status === "downloading" || status === "installing") return;

    set({
      status: "downloading",
      downloadedBytes: 0,
      totalBytes: 0,
      progressPercent: 0,
      error: null,
    });

    try {
      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          set({ totalBytes: total, downloadedBytes: 0, progressPercent: 0 });
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          const pct = total > 0 ? Math.min(100, (downloaded / total) * 100) : 0;
          set({ downloadedBytes: downloaded, progressPercent: pct });
        } else if (event.event === "Finished") {
          set({ status: "installing", progressPercent: 100 });
        }
      });

      set({ status: "installing", progressPercent: 100 });
      await relaunch();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      set({ status: "error", error: msg });
    }
  },

  dismissBanner: () => set({ bannerDismissed: true }),
}));
