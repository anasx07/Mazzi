import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Camera,
  Check,
  Radio,
  RefreshCw,
  Save,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CollabSection } from "../components/CollabSection";
import { SaharaSelect } from "../components/SaharaSelect";
import { PeopleViewSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import type { ProfileVisibility, UserProfileSummary } from "../types/music";

function resolveAvatar(serverUrl: string | undefined, avatarUrl?: string): string | null {
  if (!avatarUrl || !serverUrl?.trim()) return null;
  if (avatarUrl.startsWith("http://") || avatarUrl.startsWith("https://")) {
    return avatarUrl;
  }
  return `${serverUrl.trim().replace(/\/+$/, "")}${avatarUrl}`;
}

function AvatarCircle({
  name,
  src,
  size = "md",
}: {
  name: string;
  src: string | null;
  size?: "md" | "lg";
}) {
  const dim = size === "lg" ? "w-16 h-16 text-xl" : "w-12 h-12 text-base";
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dim} rounded-full object-cover ring-1 ring-white/10 shrink-0`}
      />
    );
  }
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <div
      className={`${dim} rounded-full bg-[#F59E0B]/20 ring-1 ring-[#F59E0B]/30 text-[#F59E0B] font-extrabold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

export function PeopleView() {
  const { config, openUserProfile, setActiveView, showToast } = useMazziStore();
  const [me, setMe] = useState<UserProfileSummary | null>(null);
  const [users, setUsers] = useState<UserProfileSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draftName, setDraftName] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [draftShare, setDraftShare] = useState(true);
  const [draftFollVis, setDraftFollVis] = useState<ProfileVisibility>("public");
  const [draftFingVis, setDraftFingVis] = useState<ProfileVisibility>("public");
  const [draftArtVis, setDraftArtVis] = useState<ProfileVisibility>("public");
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setError("Connect to Mazzi Server in Settings to browse Friends & Family.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [myProf, listResp] = await Promise.all([
        invoke<UserProfileSummary>("server_get_my_profile"),
        invoke<{ users: UserProfileSummary[] }>("server_list_users"),
      ]);
      setMe(myProf);
      setDraftName(myProf.displayName);
      setDraftBio(myProf.bio);
      setDraftShare(myProf.shareStatus);
      setDraftFollVis(myProf.followersVisibility || "public");
      setDraftFingVis(myProf.followingVisibility || "public");
      setDraftArtVis(myProf.artistsVisibility || "public");
      setUsers(listResp.users || []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [config.serverUrl]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const updated = await invoke<UserProfileSummary>(
        "server_update_my_profile",
        {
          displayName: draftName.trim(),
          bio: draftBio.trim(),
          shareStatus: draftShare,
          followersVisibility: draftFollVis,
          followingVisibility: draftFingVis,
          artistsVisibility: draftArtVis,
        }
      );
      setMe(updated);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      window.dispatchEvent(
        new CustomEvent("mazzi:profile-updated", { detail: updated })
      );
      showToast("Profile updated");
    } catch (e) {
      showToast(`Save failed: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePickAvatar = async () => {
    const selected = await open({
      multiple: false,
      filters: [
        { name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] },
      ],
    });
    if (!selected || typeof selected !== "string") return;
    try {
      const updated = await invoke<UserProfileSummary>("server_upload_avatar", {
        filePath: selected,
      });
      setMe(updated);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      window.dispatchEvent(
        new CustomEvent("mazzi:profile-updated", { detail: updated })
      );
      showToast("Avatar updated");
    } catch (e) {
      showToast(`Avatar upload failed: ${String(e)}`);
    }
  };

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

  const others = users.filter((u) => !u.isMe);

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-6 pb-16">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F59E0B]/15 ring-1 ring-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B]">
            <Users size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Friends &amp; Family
            </h1>
            <p className="text-xs text-zinc-400">
              Customize your profile, follow friends &amp; explore their public playlists
            </p>
          </div>
        </div>
        <button
          onClick={() => void loadAll()}
          disabled={loading}
          className="w-9 h-9 rounded-full bg-[#1B1815] hover:bg-[#26221D] ring-1 ring-white/[0.06] flex items-center justify-center text-zinc-300 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
        </button>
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

      {loading && !me && <PeopleViewSkeleton />}

      {/* Your Profile Editor */}
      {me && (
        <section className="rounded-2xl bg-gradient-to-br from-[#F59E0B]/15 via-[#1B1815] to-[#141414] ring-1 ring-white/[0.08] p-5 flex flex-col md:flex-row items-start md:items-center gap-5">
          <div className="relative group shrink-0">
            <AvatarCircle
              name={me.displayName}
              src={resolveAvatar(config.serverUrl, me.avatarUrl)}
              size="lg"
            />
            <button
              onClick={() => void handlePickAvatar()}
              title="Change avatar (JPG/PNG/WebP, max 2 MB)"
              className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
            >
              <Camera size={18} />
            </button>
          </div>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
            <div>
              <label className="text-[11px] font-semibold text-zinc-400">
                Display Name
              </label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={40}
                className="mt-1 w-full bg-[#211D18] rounded-lg px-3 py-2 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-[#F59E0B]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-400">
                Bio / Description
              </label>
              <input
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                maxLength={180}
                placeholder="What are you listening to?"
                className="mt-1 w-full bg-[#211D18] rounded-lg px-3 py-2 text-sm text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-[#F59E0B]"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={draftShare}
                onChange={(e) => setDraftShare(e.target.checked)}
                className="accent-[#F59E0B]"
              />
              <span>Share my live listening status with Mutual Friends</span>
            </label>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {(
                [
                  { label: "Followers", val: draftFollVis, set: setDraftFollVis },
                  { label: "Following", val: draftFingVis, set: setDraftFingVis },
                  { label: "Followed Artists", val: draftArtVis, set: setDraftArtVis },
                ] as const
              ).map((item) => (
                <div key={item.label}>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {item.label} Privacy
                  </label>
                  <SaharaSelect<ProfileVisibility>
                    value={item.val}
                    onChange={item.set}
                    fullWidth
                    ariaLabel={`${item.label} Privacy`}
                    className="mt-1"
                    options={[
                      { value: "public", label: "Public" },
                      { value: "friends", label: "Mutual Friends" },
                      { value: "private", label: "Private" },
                    ]}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
            <button
              onClick={() => void handleSaveProfile()}
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#F59E0B] hover:bg-[#FBBF24] text-black text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Save size={14} />
              <span>{saving ? "Saving..." : "Save Profile"}</span>
            </button>
            <div className="text-[11px] text-zinc-400">
              {me.followersCount} followers · {me.followingCount} following
            </div>
          </div>
        </section>
      )}

      {/* Community Directory */}
      {(!loading || users.length > 0) && (
      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-white">
          Members ({others.length})
        </h2>
        {others.length === 0 ? (
          <div className="rounded-2xl bg-[#1B1815] ring-1 ring-white/[0.05] p-10 text-center text-sm text-zinc-500">
            No other Friends &amp; Family members yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {others.map((u) => (
              <div
                key={u.id}
                onClick={() => openUserProfile(u.id)}
                className="rounded-2xl bg-[#1B1815] hover:bg-[#222222] ring-1 ring-white/[0.06] p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <AvatarCircle
                    name={u.displayName}
                    src={resolveAvatar(config.serverUrl, u.avatarUrl)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-white truncate">
                        {u.displayName}
                      </span>
                      {u.isMutual && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#F59E0B]/20 text-[#F59E0B] text-[10px] font-bold">
                          <Check size={10} /> Mutual
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">
                      {u.bio || "Mazzi listener"}
                    </p>
                  </div>
                </div>

                {u.liveNow && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 px-2.5 py-1.5 rounded-lg truncate">
                    <Radio size={12} className="shrink-0" />
                    <span className="truncate">
                      Listening to <strong>{u.liveNow.title}</strong>
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.05]">
                  <span className="text-[11px] text-zinc-400">
                    {u.publicPlaylistsCount} playlists · ↑ {u.tracksUploaded} songs
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleFollow(u);
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                      u.isFollowing
                        ? "bg-white/10 hover:bg-white/20 text-white"
                        : "bg-[#F59E0B] hover:bg-[#FBBF24] text-black"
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
            ))}
          </div>
        )}
      </section>
      )}

      <CollabSection users={users} />
    </div>
  );
}
