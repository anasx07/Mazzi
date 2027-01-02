export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResult {
  synced: LyricLine[];
  plain: string | null;
  instrumental: boolean;
}

const MAX_LYRICS_CACHE = 150;
const cache = new Map<string, LyricsResult>();

const LYRICS_OFFSET_KEY = "mazzi:lyrics-offset-v1";
const MAX_OFFSET_ENTRIES = 200;
const LYRICS_OFFSET_EVENT = "mazzi:lyrics-offset-changed";

function readOffsetMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LYRICS_OFFSET_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function getLyricsOffset(trackId?: string | null): number {
  if (!trackId) return 0;
  const val = readOffsetMap()[trackId];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

export function setLyricsOffset(trackId: string, offsetSec: number): number {
  const clamped = Math.max(-30, Math.min(30, Math.round(offsetSec * 10) / 10));
  const clean = Math.abs(clamped) < 0.05 ? 0 : clamped;
  const map = readOffsetMap();
  delete map[trackId];
  if (clean !== 0) {
    map[trackId] = clean;
    const keys = Object.keys(map);
    if (keys.length > MAX_OFFSET_ENTRIES) {
      for (const k of keys.slice(0, keys.length - MAX_OFFSET_ENTRIES)) {
        delete map[k];
      }
    }
  }
  try {
    localStorage.setItem(LYRICS_OFFSET_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(
    new CustomEvent(LYRICS_OFFSET_EVENT, {
      detail: { trackId, offsetSec: clean },
    })
  );
  return clean;
}

export function formatLyricsOffset(offsetSec: number): string {
  if (Math.abs(offsetSec) < 0.05) return "0.0s";
  const sign = offsetSec > 0 ? "+" : "";
  return `${sign}${offsetSec.toFixed(1)}s`;
}

export const LYRICS_OFFSET_CHANGE_EVENT = LYRICS_OFFSET_EVENT;

export type LyricsAlign = "center" | "left";

const LYRICS_ALIGN_KEY = "mazzi:lyrics-align-v1";
export const LYRICS_ALIGN_CHANGE_EVENT = "mazzi:lyrics-align-changed";

export function getLyricsAlign(): LyricsAlign {
  try {
    const raw = localStorage.getItem(LYRICS_ALIGN_KEY);
    if (raw === "left" || raw === "center") return raw;
  } catch {
    // ignore storage errors
  }
  return "center";
}

export function setLyricsAlign(align: LyricsAlign): LyricsAlign {
  try {
    localStorage.setItem(LYRICS_ALIGN_KEY, align);
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(
    new CustomEvent(LYRICS_ALIGN_CHANGE_EVENT, { detail: align })
  );
  return align;
}

function setLyricsCache(key: string, value: LyricsResult) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_LYRICS_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

function buildLyricsSignal(external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(8000);
  if (external && typeof AbortSignal.any === "function") {
    return AbortSignal.any([external, timeout]);
  }
  return external ?? timeout;
}

const LRC_TAG_RE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(LRC_TAG_RE)];
    if (matches.length === 0) continue;
    const text = rawLine.replace(LRC_TAG_RE, "").trim();
    if (!text) continue;
    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracRaw = m[3] || "0";
      const frac = Number(fracRaw.padEnd(3, "0")) / 1000;
      const timeSec = mins * 60 + secs + frac;
      if (Number.isFinite(timeSec)) {
        lines.push({ timeSec, text });
      }
    }
  }
  lines.sort((a, b) => a.timeSec - b.timeSec);
  return lines;
}

function normalizeArtist(artist: string): string {
  return artist.split(/[,&×]/)[0].replace(/\b(feat|ft)\..*$/i, "").trim();
}

interface LrcLibResponse {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

function toResult(data: LrcLibResponse | null | undefined): LyricsResult | null {
  if (!data) return null;
  if (data.instrumental) {
    return { synced: [], plain: null, instrumental: true };
  }
  const synced = data.syncedLyrics ? parseLrc(data.syncedLyrics) : [];
  const plain = data.plainLyrics?.trim() || null;
  if (synced.length === 0 && !plain) return null;
  return { synced, plain, instrumental: false };
}

export async function fetchLyrics(params: {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  signal?: AbortSignal;
}): Promise<LyricsResult | null> {
  const cached = cache.get(params.id);
  if (cached) {
    setLyricsCache(params.id, cached);
    return cached;
  }

  const signal = buildLyricsSignal(params.signal);

  const cleanArtist = normalizeArtist(params.artist);
  const cleanTitle = params.title.trim();
  const durationSec =
    params.durationMs && params.durationMs > 0
      ? Math.round(params.durationMs / 1000)
      : 0;

  // 1. Exact lookup via /api/get
  try {
    const qs = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist,
    });
    if (params.album && params.album !== "Single" && params.album !== "Top Morocco") {
      qs.set("album_name", params.album);
    }
    if (durationSec > 0) {
      qs.set("duration", String(durationSec));
    }
    const resp = await fetch(`https://lrclib.net/api/get?${qs.toString()}`, {
      signal,
    });
    if (resp.ok) {
      const json = (await resp.json()) as LrcLibResponse;
      const result = toResult(json);
      if (result) {
        setLyricsCache(params.id, result);
        return result;
      }
    }
  } catch {
    // Fallback to search endpoint
  }

  // 2. Fuzzy search fallback via /api/search
  try {
    const qs = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist,
    });
    const resp = await fetch(`https://lrclib.net/api/search?${qs.toString()}`, {
      signal,
    });
    if (resp.ok) {
      const list = (await resp.json()) as LrcLibResponse[];
      if (Array.isArray(list) && list.length > 0) {
        const syncedFirst = list.find((item) => item.syncedLyrics);
        const result = toResult(syncedFirst ?? list[0]);
        if (result) {
          setLyricsCache(params.id, result);
          return result;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  return null;
}
