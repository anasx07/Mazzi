import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "../components/Avatar";
import { CollabSection } from "../components/CollabSection";
import { CoverImage } from "../components/CoverImage";
import { LikeHeart } from "../components/LikeHeart";
import { SaharaSelect } from "../components/SaharaSelect";
import { PeopleViewSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import type {
  CommunityFeedResponse,
  CommunityPlaylist,
  UserProfileSummary,
} from "../types/music";
import { useShallow } from "zustand/react/shallow";

type CommunityTab = "friends" | "community";
type PlaylistSort = "likes" | "recent" | "tracks" | "title";

export function CommunityView() {
  const {
    config,
    library,
    serverTracks,
    setActiveView,
    openUserProfile,
    playTrack,
    saveImportedPlaylist,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      config: s.config,
      library: s.library,
      serverTracks: s.serverTracks,
      setActiveView: s.setActiveView,
      openUserProfile: s.openUserProfile,
      playTrack: s.playTrack,
      saveImportedPlaylist: s.saveImportedPlaylist,
      showToast: s.showToast,
    }))
  );

  const [tab, setTab] = useState<CommunityTab>("friends");
  const [searchQuery, setSearchQuery] = useState("");
  const [playlistSort, setPlaylistSort] = useState<PlaylistSort>("likes");
  const [users, setUsers] = useState<UserProfileSummary[]>([]);
  const [playlists, setPlaylists] = useState<CommunityPlaylist[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setError("Connect to a Mazzi Server in Settings first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [listResp, feedResp] = await Promise.all([
        invoke<{ users: UserProfileSummary[] }>("server_list_users"),
        invoke<CommunityFeedResponse>("server_fetch_community_feed").catch(
          () => null
        ),
      ]);
      setUsers(listResp.users || []);
      setPlaylists(feedResp?.publicPlaylists || []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [config.serverUrl]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleFollow = async (u: UserProfileSummary) => {
    try {
      const updated = await invoke<UserProfileSummary>(
        "server_set_follow_user",
        {
          userId: u.id,
          follow: !u.isFollowing,
        }
      );
      setUsers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      showToast(
        updated.isMutual
          ? `Mutual friends with ${updated.displayName}!`
          : updated.isFollowing
          ? `Following ${updated.displayName}`
          : `Unfollowed ${updated.displayName}`
      );
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleToggleLikePlaylist = async (pl: CommunityPlaylist) => {
    // Optimistic update
    const nextLiked = !pl.isLiked;
    const nextCount = Math.max(0, (pl.likesCount ?? 0) + (nextLiked ? 1 : -1));
    setPlaylists((prev) =>
      prev.map((x) =>
        x.ownerId === pl.ownerId && x.id === pl.id
          ? { ...x, isLiked: nextLiked, likesCount: nextCount }
          : x
      )
    );
    try {
      const res = await invoke<{
        ownerId: string;
        playlistId: string;
        liked: boolean;
        likesCount: number;
      }>("server_toggle_playlist_like", {
        ownerId: pl.ownerId,
        playlistId: pl.id,
      });
      setPlaylists((prev) =>
        prev.map((x) =>
          x.ownerId === res.ownerId && x.id === res.playlistId
            ? { ...x, isLiked: res.liked, likesCount: res.likesCount }
            : x
        )
      );
    } catch (e) {
      // Revert on failure
      setPlaylists((prev) =>
        prev.map((x) =>
          x.ownerId === pl.ownerId && x.id === pl.id
            ? { ...x, isLiked: pl.isLiked, likesCount: pl.likesCount }
            : x
        )
      );
      showToast(String(e));
    }
  };

  const handleListenAlong = async (u: UserProfileSummary) => {
    if (!u.liveNow?.title) return;
    const targetTitle = u.liveNow.title.trim().toLowerCase();
    const targetArtist = (u.liveNow.artist || "").trim().toLowerCase();

    // 1. Instant 0ms match against tracks already cached on Mazzi Server
    const stored = Object.values(serverTracks).find(
      (t) =>
        t.title.trim().toLowerCase() === targetTitle &&
        (!targetArtist ||
          t.artist.trim().toLowerCase().includes(targetArtist) ||
          targetArtist.includes(t.artist.trim().toLowerCase()))
    );
    if (stored) {
      playTrack({
        id: stored.id,
        title: stored.title,
        artist: stored.artist,
        artistId: null,
        album: stored.album || "",
        durationMs: 0,
        coverUrl: null,
        localCoverPath: null,
        localAudioPath: null,
        releaseDate: null,
        spotifyUrl: null,
        isLiked: library.savedTracks.some((s) => s.id === stored.id),
        addedAt: Date.now(),
      });
      showToast(`Listening along with ${u.displayName}`);
      return;
    }

    // 2. Fallback: search Deezer by "artist title" and play top hit
    try {
      const res = await invoke<{ tracks: import("../types/music").TrackMetadata[] }>(
        "spotify_search",
        {
          query: `${u.liveNow.artist} ${u.liveNow.title}`.trim(),
          source: "deezer",
        }
      );
      if (res.tracks?.length > 0) {
        playTrack(res.tracks[0], res.tracks);
        showToast(`Listening along with ${u.displayName}`);
      } else {
        showToast(`Could not find "${u.liveNow.title}"`);
      }
    } catch (e) {
      showToast(`Listen along failed: ${String(e)}`);
    }
  };

  const handleSavePlaylist = async (pl: CommunityPlaylist) => {
    const alreadySaved = library.playlists.some((p) => p.id === pl.id);
    if (alreadySaved) {
      showToast(`"${pl.name}" is already in your Library`);
      return;
    }
    await saveImportedPlaylist(
      {
        id: pl.id,
        name: pl.name,
        description: pl.description,
        owner: pl.ownerName,
        coverUrl: pl.coverUrl,
        localCoverPath: null,
        sourceType: "playlist",
        spotifyUrl: null,
        tracks: pl.tracks || [],
        importedAt: Date.now(),
      },
      false
    );
    showToast(`Saved "${pl.name}" from ${pl.ownerName}`);
  };

  const q = searchQuery.trim().toLowerCase();
  const others = useMemo(() => users.filter((u) => !u.isMe), [users]);
  const friends = useMemo(
    () => others.filter((u) => u.isMutual || u.isFollowing),
    [others]
  );
  const friendIds = useMemo(
    () => new Set(friends.map((u) => u.id)),
    [friends]
  );
  const liveFriends = useMemo(
    () => friends.filter((u) => Boolean(u.liveNow)),
    [friends]
  );

  const visibleMembers = useMemo(() => {
    const pool = tab === "friends" ? friends : others;
    if (!q) return pool;
    return pool.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        (u.bio || "").toLowerCase().includes(q)
    );
  }, [tab, friends, others, q]);

  const visiblePlaylists = useMemo(() => {
    const pool =
      tab === "friends"
        ? playlists.filter((p) => friendIds.has(p.ownerId))
        : playlists;
    const filtered = q
      ? pool.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.ownerName.toLowerCase().includes(q)
        )
      : pool;
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (playlistSort === "likes") {
        const diff = (b.likesCount ?? 0) - (a.likesCount ?? 0);
        if (diff !== 0) return diff;
        return (b.trackCount ?? 0) - (a.trackCount ?? 0);
      }
      if (playlistSort === "recent") {
        return (b.importedAt ?? 0) - (a.importedAt ?? 0);
      }
      if (playlistSort === "tracks") {
        return (b.trackCount ?? 0) - (a.trackCount ?? 0);
      }
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [tab, playlists, friendIds, q, playlistSort]);

  const renderMemberCard = (u: UserProfileSummary) => (
    <div
      key={u.id}
      role="button"
      tabIndex={0}
      onClick={() => openUserProfile(u.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openUserProfile(u.id);
        }
      }}
      className="rounded-2xl bg-card hover:bg-card-hover ring-1 ring-white/[0.06] p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
    >
      <div className="flex items-start gap-3">
        <Avatar
          name={u.displayName}
          serverUrl={config.serverUrl}
          avatarUrl={u.avatarUrl}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-bold text-white truncate">
              {u.displayName}
            </span>
            {u.isMutual && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-accent/20 text-accent text-[9px] font-bold uppercase">
                <Check size={9} /> Mutual
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 truncate mt-0.5">
            {u.bio || "Mazzi listener"}
          </p>
        </div>
      </div>

      {u.liveNow && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-accent/10 text-[11px] text-accent">
          <div className="flex items-center gap-1.5 min-w-0">
            <Radio size={12} className="shrink-0" />
            <span className="truncate">
              {u.liveNow.title} · {u.liveNow.artist}
            </span>
          </div>
          <button
            type="button"
            title={`Listen along with ${u.displayName}`}
            onClick={(e) => {
              e.stopPropagation();
              void handleListenAlong(u);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent text-black font-bold text-[10px] hover:bg-accent-hover cursor-pointer shrink-0"
          >
            <Play size={9} className="fill-black" /> Listen
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-zinc-500">
          {u.publicPlaylistsCount} playlists · ↑ {u.tracksUploaded} songs
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            void handleToggleFollow(u);
          }}
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
            u.isFollowing
              ? "bg-white/10 hover:bg-white/20 text-white"
              : "bg-accent hover:bg-accent-hover text-black"
          }`}
        >
          {u.isFollowing ? (
            <>
              <UserCheck size={13} /> Following
            </>
          ) : (
            <>
              <UserPlus size={13} /> Follow
            </>
          )}
        </button>
      </div>
    </div>
  );

  const renderPlaylistCard = (pl: CommunityPlaylist) => {
    const saved = library.playlists.some((p) => p.id === pl.id);
    const isOfficial = pl.sourceType === "official" || pl.ownerId === "admin";
    return (
      <div
        key={`${pl.ownerId}::${pl.id}`}
        className={`group rounded-2xl bg-card hover:bg-card-hover p-3.5 flex flex-col gap-3 transition-colors ${
          isOfficial ? "ring-1 ring-accent/25" : "ring-1 ring-white/[0.06]"
        }`}
      >
        <div className="relative">
          <CoverImage
            remoteUrl={pl.coverUrl}
            alt={pl.name}
            className="w-full aspect-square rounded-xl shadow-lg"
            iconSize={28}
          />
          {isOfficial && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-extrabold uppercase tracking-wide shadow">
              Mazzi
            </span>
          )}
          {pl.tracks?.length > 0 && (
            <button
              type="button"
              onClick={() => playTrack(pl.tracks[0], pl.tracks)}
              title={`Play ${pl.name}`}
              className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer"
            >
              <Play size={16} className="fill-black ml-0.5" />
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-sm font-bold text-white truncate">{pl.name}</div>
          <button
            onClick={() => openUserProfile(pl.ownerId)}
            className="text-[11px] text-zinc-400 hover:text-white hover:underline truncate block cursor-pointer"
          >
            by {isOfficial ? "Mazzi" : pl.isMine ? "You" : pl.ownerName} ·{" "}
            {pl.trackCount} {pl.trackCount === 1 ? "song" : "songs"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
          <button
            type="button"
            onClick={() => void handleToggleLikePlaylist(pl)}
            title={pl.isLiked ? "Unlike playlist" : "Like playlist"}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              pl.isLiked
                ? "bg-rose-500/15 text-rose-400"
                : "bg-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.1]"
            }`}
          >
            <LikeHeart
              liked={Boolean(pl.isLiked)}
              size={12}
              fillClassName="fill-rose-400 text-rose-400"
            />
            <span className="tabular-nums">{pl.likesCount ?? 0}</span>
          </button>

          {!pl.isMine && (
            <button
              type="button"
              onClick={() => void handleSavePlaylist(pl)}
              disabled={saved}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                saved
                  ? "bg-accent/15 text-accent"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
              }`}
            >
              {saved ? (
                <>
                  <Check size={11} /> Saved
                </>
              ) : (
                <>
                  <Plus size={11} /> Save
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-accent/15 ring-1 ring-accent/30 flex items-center justify-center text-accent">
            <Users size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Community
            </h1>
            <p className="text-xs text-zinc-400">
              Explore friends, discover public playlists &amp; share music together
            </p>
          </div>
        </div>

        <button
          onClick={() => void loadAll()}
          disabled={loading}
          title="Refresh community"
          className="w-9 h-9 rounded-full bg-card hover:bg-card-hover ring-1 ring-white/[0.06] flex items-center justify-center text-zinc-300 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Tabs + Search + Playlist Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-card ring-1 ring-white/[0.06]">
          <button
            type="button"
            onClick={() => setTab("friends")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === "friends"
                ? "bg-accent text-black shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Friends ({friends.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("community")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === "community"
                ? "bg-accent text-black shadow-sm"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Community ({others.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search people or playlists..."
              className="w-full bg-[#211D18] rounded-full pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <SaharaSelect<PlaylistSort>
            value={playlistSort}
            onChange={setPlaylistSort}
            variant="pill"
            align="right"
            ariaLabel="Sort playlists"
            options={[
              { value: "likes", label: "Most Liked" },
              { value: "recent", label: "Recently Added" },
              { value: "tracks", label: "Most Songs" },
              { value: "title", label: "Title (A–Z)" },
            ]}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 ring-1 ring-red-500/30 p-4 text-sm text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            onClick={() => setActiveView("settings")}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            Open Settings
          </button>
        </div>
      )}

      {loading && users.length === 0 && <PeopleViewSkeleton />}

      {(!loading || users.length > 0) && (
        <>
          {/* Live Friends Strip (Friends tab) */}
          {tab === "friends" && liveFriends.length > 0 && (
            <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-accent">
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75 animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                </span>
                <Radio size={13} />
                <span>Now Listening ({liveFriends.length})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {liveFriends.map((f) => (
                  <div
                    key={f.id}
                    className="inline-flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-accent/10 text-xs text-white"
                  >
                    <button
                      onClick={() => openUserProfile(f.id)}
                      className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                    >
                      <span className="font-bold">{f.displayName}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="text-zinc-300 truncate max-w-[180px]">
                        {f.liveNow?.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={`Listen along with ${f.displayName}`}
                      onClick={() => void handleListenAlong(f)}
                      className="w-6 h-6 rounded-full bg-accent hover:bg-accent-hover text-black flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Play size={10} className="fill-black ml-0.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* People Section */}
          <section className="space-y-3">
            <h2 className="text-base font-extrabold text-white">
              {tab === "friends"
                ? `Friends (${visibleMembers.length})`
                : `Members (${visibleMembers.length})`}
            </h2>
            {visibleMembers.length === 0 ? (
              <div className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-8 text-center text-sm text-zinc-500 flex flex-col items-center gap-3">
                <span>
                  {q
                    ? tab === "friends"
                      ? "No matching friends found."
                      : "No matching members found."
                    : tab === "friends"
                    ? "No friends yet — switch to the Community tab to follow people!"
                    : "No community members found."}
                </span>
                {q ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    Clear search
                  </button>
                ) : tab === "friends" ? (
                  <button
                    type="button"
                    onClick={() => setTab("community")}
                    className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-xs font-bold text-black transition-colors cursor-pointer"
                  >
                    Browse Community
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleMembers.map(renderMemberCard)}
              </div>
            )}
          </section>

          {/* Playlists Section (Sorted by Most Liked by default) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-white">
                {tab === "friends"
                  ? `Friends Playlists (${visiblePlaylists.length})`
                  : `Community Playlists (${visiblePlaylists.length})`}
              </h2>
            </div>
            {visiblePlaylists.length === 0 ? (
              <div className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-8 text-center text-sm text-zinc-500 flex flex-col items-center gap-3">
                <span>
                  {q
                    ? "No matching playlists found."
                    : tab === "friends"
                    ? "Your friends haven't shared any public playlists yet."
                    : "No public playlists found."}
                </span>
                {q && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {visiblePlaylists.map(renderPlaylistCard)}
              </div>
            )}
          </section>

          {/* Collaborative Playlists (Friends tab) */}
          {tab === "friends" && <CollabSection users={users} />}
        </>
      )}
    </div>
  );
}
