import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Globe,
  ListMusic,
  Lock,
  Play,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import type { CollabPlaylistDTO, UserProfileSummary } from "../types/music";
import { formatDurationMs } from "../utils/format";
import { Avatar, resolveAvatarUrl } from "./Avatar";
import { CoverImage } from "./CoverImage";
import { SaharaSelect } from "./SaharaSelect";
import { useShallow } from "zustand/react/shallow";

function MiniAvatar({
  name,
  src,
}: {
  name: string;
  src: string | null;
}) {
  return (
    <Avatar
      name={name}
      serverUrl={src ? "http://_" : undefined}
      avatarUrl={src}
      size="xs"
      title={name}
      ringClassName="ring-2 ring-card"
    />
  );
}

export function CollabSection({ users }: { users: UserProfileSummary[] }) {
  const { config, currentTrack, playTrack, showToast } = useMazziStore(
    useShallow((s) => ({
      config: s.config,
      currentTrack: s.currentTrack,
      playTrack: s.playTrack,
      showToast: s.showToast,
    }))
  );
  const [playlists, setPlaylists] = useState<CollabPlaylistDTO[]>([]);
  const [active, setActive] = useState<CollabPlaylistDTO | null>(null);
  const [newName, setNewName] = useState("");
  const [newPublic, setNewPublic] = useState(false);
  const [creating, setCreating] = useState(false);
  const [inviteUserId, setInviteUserId] = useState("");
  const [listError, setListError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [active?.id]);

  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(false), 4000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  const loadList = useCallback(async () => {
    if (!config.serverUrl?.trim()) return;
    setListError(null);
    try {
      const res = await invoke<{ playlists: CollabPlaylistDTO[] }>(
        "server_list_collab"
      );
      setPlaylists(res.playlists || []);
    } catch (e) {
      setListError(String(e));
    }
  }, [config.serverUrl]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openPlaylist = async (id: string) => {
    try {
      const dto = await invoke<CollabPlaylistDTO>("server_get_collab", { id });
      setActive(dto);
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const dto = await invoke<CollabPlaylistDTO>("server_create_collab", {
        name: newName.trim(),
        description: "",
        isPublic: newPublic,
      });
      setNewName("");
      setPlaylists((prev) => [dto, ...prev]);
      setActive(dto);
      showToast(`Created "${dto.name}"`);
    } catch (err) {
      showToast(String(err));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (!active) return;
    try {
      const dto = await invoke<CollabPlaylistDTO>("server_update_collab", {
        id: active.id,
        isPublic: !active.isPublic,
        name: null,
      });
      setActive(dto);
      setPlaylists((prev) => prev.map((p) => (p.id === dto.id ? dto : p)));
      showToast(
        dto.isPublic ? "Collab playlist is now Public" : "Collab playlist is now Private"
      );
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleDelete = async () => {
    if (!active) return;
    try {
      await invoke("server_delete_collab", { id: active.id });
      setPlaylists((prev) => prev.filter((p) => p.id !== active.id));
      setActive(null);
      showToast("Collaborative playlist deleted");
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleInvite = async () => {
    if (!active || !inviteUserId) return;
    try {
      const dto = await invoke<CollabPlaylistDTO>(
        "server_invite_collab_member",
        {
          playlistId: active.id,
          userId: inviteUserId,
        }
      );
      setActive(dto);
      setPlaylists((prev) => prev.map((p) => (p.id === dto.id ? dto : p)));
      setInviteUserId("");
      showToast("Collaborator added!");
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleAddCurrentTrack = async () => {
    if (!active || !currentTrack) return;
    try {
      const dto = await invoke<CollabPlaylistDTO>("server_add_collab_track", {
        playlistId: active.id,
        track: currentTrack,
      });
      setActive(dto);
      setPlaylists((prev) => prev.map((p) => (p.id === dto.id ? dto : p)));
      showToast(`Added "${currentTrack.title}"`);
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleRemoveTrack = async (trackId: string) => {
    if (!active) return;
    try {
      const dto = await invoke<CollabPlaylistDTO>("server_remove_collab_track", {
        playlistId: active.id,
        trackId,
      });
      setActive(dto);
      setPlaylists((prev) => prev.map((p) => (p.id === dto.id ? dto : p)));
    } catch (e) {
      showToast(String(e));
    }
  };

  const mutualCandidates = active
    ? users.filter(
        (u) =>
          !u.isMe &&
          u.isMutual &&
          !active.members.some((m) => m.id === u.id)
      )
    : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <ListMusic size={18} className="text-accent" />
            <span>Collaborative Playlists</span>
          </h2>
          <p className="text-xs text-zinc-400">
            Build shared playlists with Mutual Friends (Private or Public)
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New collab playlist..."
            maxLength={64}
            className="bg-[#211D18] rounded-full px-3.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
          />
          <button
            type="button"
            onClick={() => setNewPublic((v) => !v)}
            title="Toggle visibility"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
              newPublic
                ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30"
                : "bg-white/[0.06] text-zinc-300 ring-1 ring-white/10"
            }`}
          >
            {newPublic ? <Globe size={12} /> : <Lock size={12} />}
            <span>{newPublic ? "Public" : "Private"}</span>
          </button>
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Plus size={14} /> Create
          </button>
        </form>
      </div>

      {listError && (
        <div className="rounded-xl bg-red-500/10 ring-1 ring-red-400/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-200">
          <span className="truncate">Could not load collab playlists: {listError}</span>
          <button
            type="button"
            onClick={() => void loadList()}
            className="px-3 py-1 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-100 font-semibold shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {active ? (
        <div className="rounded-2xl bg-card ring-1 ring-white/[0.08] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <button
                onClick={() => setActive(null)}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft size={13} /> All Collab Playlists
              </button>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl font-extrabold text-white">
                  {active.name}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    active.isPublic
                      ? "bg-sky-500/15 text-sky-300"
                      : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {active.isPublic ? <Globe size={10} /> : <Lock size={10} />}
                  {active.isPublic ? "Public" : "Private"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {active.members.map((m) => (
                    <MiniAvatar
                      key={m.id}
                      name={m.displayName}
                      src={resolveAvatarUrl(config.serverUrl, m.avatarUrl)}
                    />
                  ))}
                </div>
                <span className="text-xs text-zinc-400">
                  {active.members.map((m) => m.displayName).join(", ")} ·{" "}
                  {active.trackCount} songs
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {active.canEdit && currentTrack && (
                <button
                  onClick={() => void handleAddCurrentTrack()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} /> Add Playing Track
                </button>
              )}
              {active.isOwner && (
                <>
                  <button
                    onClick={() => void handleToggleVisibility()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    {active.isPublic ? <Lock size={13} /> : <Globe size={13} />}
                    {active.isPublic ? "Make Private" : "Make Public"}
                  </button>
                  <button
                    onClick={() => {
                      if (!confirmDelete) {
                        setConfirmDelete(true);
                        return;
                      }
                      setConfirmDelete(false);
                      void handleDelete();
                    }}
                    className={`inline-flex items-center gap-1 rounded-full cursor-pointer transition-colors ${
                      confirmDelete
                        ? "px-3 py-1.5 bg-red-500/30 text-red-100 ring-1 ring-red-400/50 text-xs font-semibold"
                        : "p-2 bg-red-500/15 hover:bg-red-500/25 text-red-300"
                    }`}
                    title={confirmDelete ? "Click again to confirm deletion" : "Delete playlist"}
                  >
                    <Trash2 size={14} />
                    {confirmDelete && <span>Confirm?</span>}
                  </button>
                </>
              )}
            </div>
          </div>

          {active.isOwner && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
              <SaharaSelect
                value={inviteUserId}
                onChange={setInviteUserId}
                ariaLabel="Invite a Mutual Friend"
                placeholder={
                  mutualCandidates.length
                    ? "Invite a Mutual Friend..."
                    : "Follow each other first to invite friends"
                }
                disabled={mutualCandidates.length === 0}
                className="min-w-[220px] max-w-full"
                options={[
                  {
                    value: "",
                    label: mutualCandidates.length
                      ? "Invite a Mutual Friend..."
                      : "Follow each other first to invite friends",
                  },
                  ...mutualCandidates.map((u) => ({
                    value: u.id,
                    label: u.displayName,
                  })),
                ]}
              />
              <button
                onClick={() => void handleInvite()}
                disabled={!inviteUserId}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
              >
                <UserPlus size={13} /> Invite
              </button>
            </div>
          )}

          {/* Tracks with Added By avatars */}
          {!active.tracks?.length ? (
            <div className="text-sm text-zinc-500 py-8 text-center">
              No tracks yet. Play a song and click &ldquo;Add Playing Track&rdquo;!
            </div>
          ) : (
            <div className="divide-y divide-white/[0.04]">
              {active.tracks.map((entry, idx) => {
                const queue = (active.tracks || []).map((t) => t.track);
                return (
                  <div
                    key={`${entry.track.id}-${idx}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => playTrack(entry.track, queue)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        playTrack(entry.track, queue);
                      }
                    }}
                    className="group flex items-center gap-3 py-2.5 px-2 rounded-lg hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 cursor-pointer"
                  >
                    <span className="w-5 text-center text-xs text-zinc-500 group-hover:hidden">
                      {idx + 1}
                    </span>
                    <span className="w-5 hidden group-hover:flex justify-center text-accent">
                      <Play size={13} fill="currentColor" />
                    </span>
                    <CoverImage
                      remoteUrl={entry.track.coverUrl}
                      localPath={null}
                      alt={entry.track.title}
                      className="w-10 h-10 rounded-md shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {entry.track.title}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {entry.track.artist}
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-zinc-400 shrink-0">
                      <MiniAvatar
                        name={entry.addedByName}
                        src={resolveAvatarUrl(
                          config.serverUrl,
                          entry.addedByAvatar
                        )}
                      />
                      <span className="truncate max-w-[110px]">
                        {entry.addedByName}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-zinc-500 w-10 text-right">
                      {formatDurationMs(entry.track.durationMs)}
                    </span>
                    {active.canEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveTrack(entry.track.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-red-300 cursor-pointer"
                        title="Remove from playlist"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : playlists.length === 0 ? (
        <div className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-8 text-center text-sm text-zinc-500">
          No collaborative playlists yet. Create one above and invite a Mutual Friend!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              onClick={() => void openPlaylist(pl.id)}
              className="rounded-2xl bg-card hover:bg-[#222222] ring-1 ring-white/[0.06] p-4 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
            >
              <CoverImage
                remoteUrl={pl.coverUrl ?? null}
                localPath={null}
                alt={pl.name}
                className="w-14 h-14 rounded-lg shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-white truncate">
                    {pl.name}
                  </span>
                  {pl.isPublic ? (
                    <Globe size={12} className="text-sky-300 shrink-0" />
                  ) : (
                    <Lock size={12} className="text-zinc-400 shrink-0" />
                  )}
                </div>
                <div className="text-xs text-zinc-400">
                  {pl.trackCount} songs · {pl.members.length} collaborators
                </div>
                <div className="flex -space-x-1.5 pt-0.5">
                  {pl.members.slice(0, 5).map((m) => (
                    <MiniAvatar
                      key={m.id}
                      name={m.displayName}
                      src={resolveAvatarUrl(config.serverUrl, m.avatarUrl)}
                    />
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
