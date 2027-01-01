export type RecentContextKind = "liked" | "playlist" | "radio" | "community";

export interface RecentContext {
  id: string;
  kind: RecentContextKind;
  title: string;
  coverUrl: string | null;
  localCoverPath?: string | null;
  playlistId?: string;
  artistName?: string;
  artistId?: string;
  lastPlayedAt: number;
}

const STORAGE_KEY = "mazzi:recent-contexts-v1";
const MAX_ITEMS = 12;

export function getRecentContexts(): RecentContext[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is RecentContext => Boolean(x && typeof x.id === "string" && typeof x.title === "string"))
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentContext(item: Omit<RecentContext, "lastPlayedAt">): void {
  try {
    const nextEntry: RecentContext = { ...item, lastPlayedAt: Date.now() };
    const existing = getRecentContexts().filter((x) => x.id !== item.id);
    const merged = [nextEntry, ...existing].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new Event("mazzi:recent-contexts-changed"));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
