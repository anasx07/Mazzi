import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeft,
  Camera,
  Check,
  Globe,
  Lock,
  Pencil,
  Play,
  Plus,
  Radio,
  Save,
  Share2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Avatar, resolveAvatarUrl } from "../components/Avatar";
import { CoverImage } from "../components/CoverImage";
import { SaharaSelect } from "../components/SaharaSelect";
import { UserProfileViewSkeleton } from "../components/Skeletons";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { useMazziStore } from "../store/useMazziStore";
import type {
  CommunityPlaylist,
  CommunityTrack,
  ProfileVisibility,
  TrackMetadata,
  UserProfileDetail,
  UserProfileSummary,
} from "../types/music";
import { formatDurationMs } from "../utils/format";
import { useShallow } from "zustand/react/shallow";

export function UserProfileView() {
  const {
    activeUserId,
    config,
    library,
    setActiveView,
    openUserProfile,
    openArtist,
    playTrack,
    openPlaylistPreview,
    saveImportedPlaylist,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      activeUserId: s.activeUserId,
      config: s.config,
      library: s.library,
      setActiveView: s.setActiveView,
      openUserProfile: s.openUserProfile,
      openArtist: s.openArtist,
      playTrack: s.playTrack,
      openPlaylistPreview: s.openPlaylistPreview,
      saveImportedPlaylist: s.saveImportedPlaylist,
      showToast: s.showToast,
    }))
  );

  const [profile, setProfile] = useState<UserProfileDetail | null>(null);
  const [tab, setTab] = useState<"overview" | "followers" | "following" | "artists">("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [draftShare, setDraftShare] = useState(true);
  const [draftFollVis, setDraftFollVis] = useState<ProfileVisibility>("public");
  const [draftFingVis, setDraftFingVis] = useState<ProfileVisibility>("public");
  const [draftArtVis, setDraftArtVis] = useState<ProfileVisibility>("public");

  const loadProfile = useCallback(async () => {
    if (!activeUserId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await invoke<UserProfileDetail>("server_get_user_profile", {
        userId: activeUserId,
      });
      setProfile(data);
      setDraftName(data.displayName);
      setDraftBio(data.bio || "");
      setDraftShare(data.shareStatus);
      setDraftFollVis(data.followersVisibility || "public");
      setDraftFingVis(data.followingVisibility || "public");
      setDraftArtVis(data.artistsVisibility || "public");
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [activeUserId]);

  useEffect(() => {
    setTab("overview");
    setEditing(false);
    void loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async () => {
    if (!profile) return;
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
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: updated.displayName,
              bio: updated.bio,
              shareStatus: updated.shareStatus,
              followersVisibility: updated.followersVisibility,
              followingVisibility: updated.followingVisibility,
              artistsVisibility: updated.artistsVisibility,
            }
          : prev
      );
      window.dispatchEvent(
        new CustomEvent("mazzi:profile-updated", { detail: updated })
      );
      setEditing(false);
      showToast("Profile updated");
    } catch (e) {
      showToast(`Save failed: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePickAvatar = async () => {
    if (!profile?.isMe) return;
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
      setProfile((prev) =>
        prev ? { ...prev, avatarUrl: updated.avatarUrl } : prev
      );
      window.dispatchEvent(
        new CustomEvent("mazzi:profile-updated", { detail: updated })
      );
      showToast("Avatar updated");
    } catch (e) {
      showToast(`Avatar upload failed: ${String(e)}`);
    }
  };

  const handleToggleFollow = async () => {
    if (!profile) return;
    try {
      const updated = await invoke<UserProfileDetail>(
        "server_set_follow_user",
        {
          userId: profile.id,
          follow: !profile.isFollowing,
        }
      );
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              isFollowing: updated.isFollowing,
              isMutual: updated.isMutual,
              followersCount: updated.followersCount,
            }
          : prev
      );
      showToast(
        updated.isMutual
          ? `Mutual friends with ${profile.displayName}!`
          : updated.isFollowing
          ? `Following ${profile.displayName}`
          : `Unfollowed ${profile.displayName}`
      );
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleSavePlaylist = async (pl: CommunityPlaylist) => {
    await saveImportedPlaylist(
      {
        id: `comm_${pl.ownerId}_${pl.id}`,
        name: pl.name,
        description: pl.description || `Shared by ${pl.ownerName}`,
        owner: pl.ownerName,
        coverUrl: pl.coverUrl,
        localCoverPath: null,
        spotifyUrl: null,
        sourceType: "custom",
        isPublic: true,
        tracks: pl.tracks,
        importedAt: Date.now(),
      },
      false
    );
    showToast(`Saved "${pl.name}"`);
  };

  const toMeta = (t: CommunityTrack): TrackMetadata => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album || "Single",
    durationMs: t.durationMs || 0,
    coverUrl: t.coverUrl ?? null,
    localCoverPath: null,
    localAudioPath: null,
    releaseDate: null,
    spotifyUrl: null,
    isLiked: library.savedTracks.some((s) => s.id === t.id),
    addedAt: t.uploadedAt || Date.now(),
  });

  if (loading) {
    return <UserProfileViewSkeleton />;
  }

  if (error || !profile) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <button
          onClick={() => setActiveView("people")}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft size={14} /> Back to Friends &amp; Family
        </button>
        <div className="rounded-xl bg-red-500/10 ring-1 ring-red-500/30 p-4 flex items-center justify-between gap-3 text-sm text-red-300">
          <span>{error || "Profile not found."}</span>
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-6 pb-16">
      <button
        onClick={() => setActiveView("people")}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white w-fit cursor-pointer"
      >
        <ArrowLeft size={14} /> Back to Community
      </button>

      {/* Profile Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-accent/20 via-card to-panel ring-1 ring-white/[0.08] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="relative group shrink-0">
            <Avatar
              name={profile.displayName}
              serverUrl={config.serverUrl}
              avatarUrl={profile.avatarUrl}
              size="lg"
              ringClassName="ring-2 ring-white/10 shadow-2xl"
            />
            {profile.isMe && (
              <button
                onClick={() => void handlePickAvatar()}
                title="Change avatar (JPG/PNG/WebP, max 2 MB)"
                className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
              >
                <Camera size={20} />
              </button>
            )}
          </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/10 text-zinc-200">
              {profile.role}
            </span>
            {profile.isMutual && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent/20 text-accent text-[10px] font-bold uppercase">
                <Check size={11} /> Mutual Friend
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white truncate">
            {profile.displayName}
          </h1>
          <p className="text-sm text-zinc-300/80 max-w-2xl">
            {profile.bio || "Mazzi Friends & Family member"}
          </p>
          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 pt-1">
            <span>
              <strong className="text-white">{profile.followersCount}</strong>{" "}
              followers
            </span>
            <span>
              <strong className="text-white">{profile.followingCount}</strong>{" "}
              following
            </span>
            <span className="inline-flex items-center gap-1">
              <Upload size={12} className="text-accent" />{" "}
              {profile.tracksUploaded} songs shared
            </span>
            <span className="inline-flex items-center gap-1">
              <Share2 size={12} className="text-sky-400" /> Helped{" "}
              {profile.helpedPlays}×
            </span>
          </div>
          {profile.liveNow && (
            <div className="inline-flex items-center gap-1.5 text-xs text-accent bg-accent/10 px-3 py-1 rounded-full">
              <Radio size={13} />
              <span>
                Listening now: <strong>{profile.liveNow.title}</strong> by{" "}
                {profile.liveNow.artist}
              </span>
            </div>
          )}
        </div>

        {profile.isMe ? (
          <button
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors cursor-pointer shrink-0"
          >
            {editing ? (
              <>
                <X size={14} /> Cancel
              </>
            ) : (
              <>
                <Pencil size={14} /> Edit Profile
              </>
            )}
          </button>
        ) : (
          <button
            onClick={() => void handleToggleFollow()}
            className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              profile.isFollowing
                ? "bg-white/10 hover:bg-white/20 text-white"
                : "bg-accent hover:bg-accent-hover text-black"
            }`}
          >
            {profile.isFollowing ? (
              <>
                <UserCheck size={15} /> Following
              </>
            ) : (
              <>
                <UserPlus size={15} /> Follow
              </>
            )}
          </button>
        )}
        </div>

        {/* Inline Profile Editor (only for My Profile when editing) */}
        {profile.isMe && editing && (
          <div className="pt-5 border-t border-white/[0.08] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-zinc-400">
                  Display Name
                </label>
                <input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={40}
                  className="mt-1 w-full bg-[#211D18] rounded-lg px-3 py-2 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-accent"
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
                  className="mt-1 w-full bg-[#211D18] rounded-lg px-3 py-2 text-sm text-white placeholder:text-zinc-500 outline-none ring-1 ring-white/10 focus:ring-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex items-center gap-2.5 text-xs text-zinc-300">
                <ToggleSwitch
                  checked={draftShare}
                  onChange={setDraftShare}
                  label="Share my live listening status with Mutual Friends"
                />
                <span>Share my live listening status with Mutual Friends</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handlePickAvatar()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer"
                >
                  <Camera size={13} /> Change Avatar
                </button>
                <button
                  onClick={() => void handleSaveProfile()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save size={13} /> {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tabs: Overview | Followers | Following | Artists */}
      <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "followers", label: `Followers (${profile.followersCount})` },
            { id: "following", label: `Following (${profile.followingCount})` },
            {
              id: "artists",
              label: `Artists${
                profile.canViewArtists && profile.followedArtists
                  ? ` (${profile.followedArtists.length})`
                  : ""
              }`,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              tab === t.id
                ? "bg-accent text-black"
                : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "followers" && (
        <section className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-5">
          {!profile.canViewFollowers ? (
            <div className="py-10 text-center text-sm text-zinc-400 flex flex-col items-center gap-2">
              {profile.followersVisibility === "friends" ? (
                <>
                  <Users size={22} className="text-zinc-500" />
                  <span>Followers list is visible to Mutual Friends only.</span>
                </>
              ) : (
                <>
                  <Lock size={22} className="text-zinc-500" />
                  <span>Followers list is private.</span>
                </>
              )}
            </div>
          ) : !profile.followers?.length ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No followers yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {profile.followers.map((u) => {
                const av = resolveAvatarUrl(config.serverUrl, u.avatarUrl);
                return (
                  <button
                    key={u.id}
                    onClick={() => openUserProfile(u.id)}
                    className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-left cursor-pointer"
                  >
                    {av ? (
                      <img src={av} alt={u.displayName} className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center">
                        {u.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="text-sm font-bold text-white truncate">{u.displayName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "following" && (
        <section className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-5">
          {!profile.canViewFollowing ? (
            <div className="py-10 text-center text-sm text-zinc-400 flex flex-col items-center gap-2">
              {profile.followingVisibility === "friends" ? (
                <>
                  <Users size={22} className="text-zinc-500" />
                  <span>Following list is visible to Mutual Friends only.</span>
                </>
              ) : (
                <>
                  <Lock size={22} className="text-zinc-500" />
                  <span>Following list is private.</span>
                </>
              )}
            </div>
          ) : !profile.following?.length ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              Not following anyone yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {profile.following.map((u) => {
                const av = resolveAvatarUrl(config.serverUrl, u.avatarUrl);
                return (
                  <button
                    key={u.id}
                    onClick={() => openUserProfile(u.id)}
                    className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-left cursor-pointer"
                  >
                    {av ? (
                      <img src={av} alt={u.displayName} className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center">
                        {u.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="text-sm font-bold text-white truncate">{u.displayName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "artists" && (
        <section className="rounded-2xl bg-card ring-1 ring-white/[0.05] p-5">
          {!profile.canViewArtists ? (
            <div className="py-10 text-center text-sm text-zinc-400 flex flex-col items-center gap-2">
              {profile.artistsVisibility === "friends" ? (
                <>
                  <Users size={22} className="text-zinc-500" />
                  <span>Followed artists are visible to Mutual Friends only.</span>
                </>
              ) : (
                <>
                  <Lock size={22} className="text-zinc-500" />
                  <span>Followed artists list is private.</span>
                </>
              )}
            </div>
          ) : !profile.followedArtists?.length ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No followed artists yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {profile.followedArtists.map((a) => (
                <button
                  key={a.artistId}
                  onClick={() => void openArtist({ id: a.artistId, name: a.name })}
                  className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] flex flex-col items-center gap-2 cursor-pointer"
                >
                  <CoverImage
                    remoteUrl={a.pictureUrl ?? null}
                    localPath={null}
                    alt={a.name}
                    className="w-20 h-20 rounded-full object-cover"
                  />
                  <span className="text-xs font-bold text-white truncate w-full text-center">
                    {a.name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Public Playlists */}
      {tab === "overview" && (
      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-white">
          Public Playlists ({profile.publicPlaylists.length})
        </h2>
        {profile.publicPlaylists.length === 0 ? (
          <div className="rounded-2xl bg-card p-8 text-center text-sm text-zinc-500">
            No public playlists shared yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {profile.publicPlaylists.map((pl) => {
              const handleOpen = () => {
                openPlaylistPreview({
                  id: `community_${pl.ownerId}_${pl.id}`,
                  name: pl.name,
                  description: `Public playlist by ${pl.ownerName || profile.displayName}`,
                  owner: pl.ownerName || profile.displayName,
                  coverUrl: pl.coverUrl ?? pl.tracks[0]?.coverUrl ?? null,
                  localCoverPath: null,
                  spotifyUrl: null,
                  sourceType: "custom",
                  isPublic: true,
                  tracks: pl.tracks.map((t) => ({ ...t })),
                  importedAt: Date.now(),
                });
              };
              return (
              <div
                key={pl.id}
                role="button"
                tabIndex={0}
                onClick={handleOpen}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleOpen();
                  }
                }}
                className="group p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative">
                  <CoverImage
                    remoteUrl={pl.coverUrl}
                    localPath={null}
                    alt={pl.name}
                    className="w-full aspect-square rounded-lg"
                  />
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-sky-300">
                    <Globe size={10} /> Public
                  </span>
                  {!profile.isMe && (
                    <button
                      type="button"
                      title="Save to library"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSavePlaylist(pl);
                      }}
                      className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Plus size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={`Play ${pl.name}`}
                    aria-label={`Play ${pl.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (pl.tracks.length > 0) playTrack(pl.tracks[0], pl.tracks);
                    }}
                    className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-90 text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[transform,opacity,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0 cursor-pointer"
                  >
                    <Play size={18} className="fill-black ml-0.5" />
                  </button>
                </div>
                <div>
                  <div className="text-sm font-bold text-white truncate">
                    {pl.name}
                  </div>
                  <div className="text-xs text-zinc-400">
                    {pl.trackCount} songs
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Recently Added Uploads */}
      {tab === "overview" && (
      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-white">
          Recently Added to Mazzi ({profile.recentUploads.length})
        </h2>
        {profile.recentUploads.length === 0 ? (
          <div className="rounded-2xl bg-card p-8 text-center text-sm text-zinc-500">
            No tracks uploaded yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-card ring-1 ring-white/[0.05] divide-y divide-white/[0.04] p-2">
            {profile.recentUploads.map((ct, i) => {
              const queue = profile.recentUploads.map(toMeta);
              return (
                <div
                  key={ct.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => playTrack(queue[i], queue)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      playTrack(queue[i], queue);
                    }
                  }}
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 cursor-pointer"
                >
                  <CoverImage
                    remoteUrl={ct.coverUrl ?? null}
                    localPath={null}
                    alt={ct.title}
                    className="w-10 h-10 rounded-md shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">
                      {ct.title}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {ct.artist}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-zinc-500">
                    {formatDurationMs(ct.durationMs)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
