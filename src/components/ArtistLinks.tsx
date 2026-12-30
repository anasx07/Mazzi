import { invoke } from "@tauri-apps/api/core";
import { Fragment, useEffect, useMemo, useState } from "react";

export interface ArtistCredit {
  id: string | null;
  name: string;
}

const MAX_CONTRIBUTOR_CACHE = 300;
const CONTRIBUTOR_CACHE_KEY = "mazzi:track-contributors-v1";
const contributorCache = new Map<string, ArtistCredit[]>();
const pendingRequests = new Map<string, Promise<ArtistCredit[]>>();
const MAX_CONCURRENT_ENRICH = 4;
let activeEnrich = 0;
const enrichQueue: (() => void)[] = [];
let persistTimer: ReturnType<typeof setTimeout> | null = null;

// Hydrate cached featuring artists from localStorage so revisiting albums makes 0 Deezer calls.
try {
  const raw = localStorage.getItem(CONTRIBUTOR_CACHE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw) as [string, ArtistCredit[]][];
    if (Array.isArray(parsed)) {
      for (const entry of parsed.slice(-MAX_CONTRIBUTOR_CACHE)) {
        if (Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1])) {
          contributorCache.set(entry[0], entry[1]);
        }
      }
    }
  }
} catch {
  // ignore corrupted/unavailable storage
}

function schedulePersistContributorCache() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(contributorCache.entries()).slice(-MAX_CONTRIBUTOR_CACHE);
      localStorage.setItem(CONTRIBUTOR_CACHE_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota/storage errors
    }
  }, 500);
}

function setContributorCache(key: string, value: ArtistCredit[]) {
  if (contributorCache.has(key)) contributorCache.delete(key);
  contributorCache.set(key, value);
  if (contributorCache.size > MAX_CONTRIBUTOR_CACHE) {
    const oldest = contributorCache.keys().next().value;
    if (oldest !== undefined) contributorCache.delete(oldest);
  }
  schedulePersistContributorCache();
}

function runWithEnrichLimit<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeEnrich += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeEnrich -= 1;
          const next = enrichQueue.shift();
          if (next) next();
        });
    };
    if (activeEnrich < MAX_CONCURRENT_ENRICH) {
      start();
    } else {
      enrichQueue.push(start);
    }
  });
}

function fetchTrackContributors(trackId: string): Promise<ArtistCredit[]> {
  const cached = contributorCache.get(trackId);
  if (cached) return Promise.resolve(cached);
  const existing = pendingRequests.get(trackId);
  if (existing) return existing;

  const promise = runWithEnrichLimit(() =>
    invoke<{ id: string; name: string }[]>("deezer_get_track_artists", {
      trackId,
    })
  )
    .then((items) => {
      const normalized = items.map((i) => ({ id: i.id || null, name: i.name }));
      setContributorCache(trackId, normalized);
      return normalized;
    })
    .catch(() => {
      setContributorCache(trackId, []);
      return [] as ArtistCredit[];
    })
    .finally(() => {
      pendingRequests.delete(trackId);
    });

  pendingRequests.set(trackId, promise);
  return promise;
}

export function splitArtistNames(
  artist: string,
  primaryArtistId?: string | null
): ArtistCredit[] {
  const raw = artist.trim();
  if (!raw) return [];

  const parts = raw
    .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\s+x\s+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const unique: ArtistCredit[] = [];
  const seen = new Set<string>();
  for (const name of parts) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({
      id: unique.length === 0 ? primaryArtistId ?? null : null,
      name,
    });
  }
  return unique.length > 0
    ? unique
    : [{ id: primaryArtistId ?? null, name: raw }];
}

interface ArtistLinksProps {
  artist: string;
  artistId?: string | null;
  trackId?: string;
  enrich?: boolean;
  onOpenArtist: (opts: { id?: string | null; name: string }) => void | Promise<void>;
  className?: string;
  linkClassName?: string;
}

export function ArtistLinks({
  artist,
  artistId,
  trackId,
  enrich = false,
  onOpenArtist,
  className = "",
  linkClassName = "hover:text-white hover:underline cursor-pointer transition-colors",
}: ArtistLinksProps) {
  const baseCredits = useMemo(
    () => splitArtistNames(artist, artistId),
    [artist, artistId]
  );

  const [enriched, setEnriched] = useState<ArtistCredit[] | null>(() => {
    if (!enrich || !trackId || !trackId.startsWith("dz_")) return null;
    const cached = contributorCache.get(trackId);
    return cached && cached.length > 0 ? cached : null;
  });

  useEffect(() => {
    if (!enrich || !trackId || !trackId.startsWith("dz_")) {
      setEnriched(null);
      return;
    }
    const cached = contributorCache.get(trackId);
    if (cached && cached.length > 0) {
      setEnriched(cached);
      return;
    }
    let active = true;
    void fetchTrackContributors(trackId).then((items) => {
      if (active && items.length > 0) {
        setEnriched(items);
      }
    });
    return () => {
      active = false;
    };
  }, [enrich, trackId]);

  const credits =
    enriched && enriched.length >= baseCredits.length ? enriched : baseCredits;

  return (
    <span className={`truncate ${className}`}>
      {credits.map((c, idx) => (
        <Fragment key={`${c.name}-${idx}`}>
          {idx > 0 && <span className="text-zinc-500">, </span>}
          <span
            role="link"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              void onOpenArtist({ id: c.id, name: c.name });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                void onOpenArtist({ id: c.id, name: c.name });
              }
            }}
            className={linkClassName}
          >
            {c.name}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
