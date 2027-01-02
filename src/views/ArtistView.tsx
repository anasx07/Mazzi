import { invoke } from "@tauri-apps/api/core";
import {
  BadgeCheck,
  Bell,
  BellRing,
  Cloud,
  Download,
  Loader2,
  Play,
  Shuffle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AddToPlaylistMenu } from "../components/AddToPlaylistMenu";
import { CoverImage } from "../components/CoverImage";
import { LikeHeart } from "../components/LikeHeart";
import { ArtistViewSkeleton } from "../components/Skeletons";
import { useMazziStore } from "../store/useMazziStore";
import { useDominantColor } from "../utils/dominantColor";
import { formatDurationMs } from "../utils/format";
import { setTrackDragData } from "../utils/trackDrag";
import { useShallow } from "zustand/react/shallow";

function formatFans(fans: number): string {
  if (fans >= 1_000_000) return `${(fans / 1_000_000).toFixed(1)}M`;
  if (fans >= 1_000) return `${Math.round(fans / 1_000)}K`;
  return String(fans);
}

export function ArtistView() {
  const {
    artistProfile,
    activeArtistId,
    activeArtistName,
    isLoadingArtist,
    artistError,
    openArtist,
    goBack,
    openTrackContextMenu,
    playTrack,
    currentTrack,
    isPlaying,
    library,
    toggleLikeTrack,
    serverTracks,
    downloads,
    downloadTrack,
    fetchImportPreview,
    setActiveView,
    config,
    showToast,
  } = useMazziStore(
    useShallow((s) => ({
      artistProfile: s.artistProfile,
      activeArtistId: s.activeArtistId,
      activeArtistName: s.activeArtistName,
      isLoadingArtist: s.isLoadingArtist,
      artistError: s.artistError,
      openArtist: s.openArtist,
      goBack: s.goBack,
      openTrackContextMenu: s.openTrackContextMenu,
      playTrack: s.playTrack,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      library: s.library,
      toggleLikeTrack: s.toggleLikeTrack,
      serverTracks: s.serverTracks,
      downloads: s.downloads,
      downloadTrack: s.downloadTrack,
      fetchImportPreview: s.fetchImportPreview,
      setActiveView: s.setActiveView,
      config: s.config,
      showToast: s.showToast,
    }))
  );

  const [followingArtist, setFollowingArtist] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!artistProfile?.id || !config.serverUrl?.trim()) {
      setFollowingArtist(false);
      return;
    }
    void invoke<{ artists: { artistId: string }[] }>(
      "server_list_followed_artists"
    )
      .then((res) => {
        if (!active) return;
        const found = (res.artists || []).some(
          (a) => a.artistId === artistProfile.id
        );
        setFollowingArtist(found);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [artistProfile?.id, config.serverUrl]);

  const handleToggleFollowArtist = async () => {
    if (!artistProfile || !config.serverUrl?.trim() || followBusy) return;
    setFollowBusy(true);
    const next = !followingArtist;
    try {
      await invoke("server_set_follow_artist", {
        artistId: artistProfile.id,
        name: artistProfile.name,
        pictureUrl: artistProfile.pictureUrl,
        follow: next,
      });
      setFollowingArtist(next);
      window.dispatchEvent(new Event("mazzi:artist-follow-changed"));
      showToast(
        next
          ? `Following ${artistProfile.name} — you'll be notified on new releases!`
          : `Unfollowed ${artistProfile.name}`
      );
    } catch (e) {
      showToast(String(e));
    } finally {
      setFollowBusy(false);
    }
  };

  const ambientRgb = useDominantColor(artistProfile?.pictureUrl ?? null);

  if (isLoadingArtist && !artistProfile) {
    return <ArtistViewSkeleton />;
  }

  if (artistError && !artistProfile) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="text-base font-bold text-white">Artist not found</div>
        <div className="text-xs text-red-300 bg-red-500/10 rounded-xl px-4 py-3">
          {artistError}
        </div>
        <div className="flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer"
          >
            Go Back
          </button>
          <button
            type="button"
            onClick={() =>
              void openArtist({
                id: activeArtistId,
                name: activeArtistName || "",
              })
            }
            className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-xs font-bold text-black cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!artistProfile) return null;

  const handlePlayTop = () => {
    if (artistProfile.topTracks.length === 0) return;
    playTrack(artistProfile.topTracks[0], artistProfile.topTracks);
  };

  const handleShuffleTop = () => {
    if (artistProfile.topTracks.length === 0) return;
    const idx = Math.floor(Math.random() * artistProfile.topTracks.length);
    playTrack(artistProfile.topTracks[idx], artistProfile.topTracks);
  };

  const handleImportAlbum = async (albumId: string) => {
    setActiveView("collection");
    await fetchImportPreview(`deezer:album:${albumId}`);
  };

  return (
    <div
      className="min-h-full pb-12"
      style={{
        background: `linear-gradient(180deg, rgba(${ambientRgb}, 0.34) 0%, #141210 360px, #141210 100%)`,
      }}
    >
      {/* Hero Banner */}
      <div className="px-6 pt-6 pb-6 flex flex-col sm:flex-row items-start sm:items-end gap-6">
        <CoverImage
          remoteUrl={artistProfile.pictureUrl}
          alt={artistProfile.name}
          className="w-44 h-44 rounded-full shadow-2xl shadow-black/60 ring-2 ring-white/10"
          iconSize={56}
        />
        <div className="space-y-2 min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
            <BadgeCheck size={16} className="fill-sky-400 text-black" />
            <span>Artist</span>
          </div>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white truncate">
            {artistProfile.name}
          </h1>
          <div className="text-xs sm:text-sm text-zinc-200/85 flex flex-wrap items-center gap-2">
            {artistProfile.fans > 0 && (
              <span>{formatFans(artistProfile.fans)} fans</span>
            )}
            {artistProfile.fans > 0 && artistProfile.albumsCount > 0 && (
              <span>·</span>
            )}
            {artistProfile.albumsCount > 0 && (
              <span>{artistProfile.albumsCount} releases</span>
            )}
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="px-6 py-4 flex items-center gap-3">
        <button
          onClick={handlePlayTop}
          disabled={artistProfile.topTracks.length === 0}
          title={`Play ${artistProfile.name}`}
          className="w-14 h-14 rounded-full bg-accent hover:bg-accent-hover hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl shadow-black/40 transition-all cursor-pointer disabled:opacity-40"
        >
          <Play size={24} className="fill-black ml-0.5" />
        </button>
        <button
          onClick={handleShuffleTop}
          disabled={artistProfile.topTracks.length === 0}
          title="Shuffle top songs"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-40"
        >
          <Shuffle size={14} /> Shuffle
        </button>
        {config.serverUrl?.trim() && (
          <button
            onClick={() => void handleToggleFollowArtist()}
            disabled={followBusy}
            title={
              followingArtist
                ? "Following — you'll get Release Radar notifications"
                : "Follow artist for new release alerts"
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
              followingArtist
                ? "bg-accent/20 hover:bg-accent/30 text-accent ring-1 ring-accent/40"
                : "bg-white/[0.08] hover:bg-white/[0.14] text-white ring-1 ring-white/15"
            }`}
          >
            {followingArtist ? (
              <>
                <BellRing size={14} /> Following
              </>
            ) : (
              <>
                <Bell size={14} /> Follow
              </>
            )}
          </button>
        )}
      </div>

      <div className="px-6 space-y-10">
        {/* Popular Tracks */}
        {artistProfile.topTracks.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xl font-bold tracking-tight text-white">
              Popular
            </h2>
            <div className="space-y-0.5">
              {artistProfile.topTracks.slice(0, 10).map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const liked = library.savedTracks.some(
                  (t) => t.id === track.id
                );
                const onVps = Boolean(serverTracks[track.id]);
                const savedLocal = library.savedTracks.find(
                  (t) => t.id === track.id
                )?.localAudioPath;
                const dl = downloads[track.id];
                const busy =
                  dl &&
                  (dl.status === "searching" ||
                    dl.status === "downloading" ||
                    dl.status === "processing");

                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "copy";
                      setTrackDragData(e, track);
                    }}
                    onContextMenu={(e) =>
                      openTrackContextMenu(e, track, {
                        queue: artistProfile.topTracks,
                      })
                    }
                    className={`group flex items-center gap-4 px-4 py-2 rounded-lg transition-colors cursor-grab active:cursor-grabbing ${
                      isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
                    }`}
                  >
                    <button
                      onClick={() => playTrack(track, artistProfile.topTracks)}
                      className="w-6 text-center text-xs text-zinc-400 group-hover:text-white cursor-pointer shrink-0 tabular-nums"
                    >
                      {isCurrent && isPlaying ? (
                        <span className="inline-flex items-end gap-[2px] h-3 group-hover:hidden">
                          <span className="eq-bar" />
                          <span className="eq-bar" />
                          <span className="eq-bar" />
                        </span>
                      ) : (
                        <span
                          className={`group-hover:hidden ${
                            isCurrent ? "text-accent font-bold" : ""
                          }`}
                        >
                          {idx + 1}
                        </span>
                      )}
                      <Play
                        size={13}
                        className="hidden group-hover:inline-block fill-current"
                      />
                    </button>

                    <button
                      onClick={() => playTrack(track, artistProfile.topTracks)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <CoverImage
                        remoteUrl={track.coverUrl}
                        alt={track.title}
                        className="w-10 h-10 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isCurrent ? "text-accent" : "text-white"
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          {track.album}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {onVps && !savedLocal && (
                        <span
                          title="Available on Mazzi Server"
                          className="inline-flex items-center justify-center p-1 rounded-full bg-sky-500/15 text-sky-400"
                        >
                          <Cloud size={11} />
                        </span>
                      )}
                      {savedLocal ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/15 text-accent font-medium">
                          Local
                        </span>
                      ) : (
                        <button
                          disabled={Boolean(busy)}
                          onClick={() => void downloadTrack(track, true)}
                          title="Download & save to Liked Songs"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] hover:bg-accent hover:text-black text-[11px] font-medium text-zinc-300 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer disabled:opacity-70"
                        >
                          {busy ? (
                            <Loader2 size={11} className="animate-spin" />
                          ) : (
                            <Download size={12} />
                          )}
                        </button>
                      )}
                      <AddToPlaylistMenu
                        track={track}
                        iconSize={15}
                        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                      />
                      <button
                        onClick={() => void toggleLikeTrack(track)}
                        title={liked ? "Unlike" : "Save to Liked Songs"}
                        className={`p-1.5 transition-opacity cursor-pointer ${
                          liked
                            ? "text-accent opacity-100"
                            : "text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                        }`}
                      >
                        <LikeHeart liked={liked} size={15} />
                      </button>
                      {track.durationMs > 0 && (
                        <span className="text-xs text-zinc-400 tabular-nums w-10 text-right">
                          {formatDurationMs(track.durationMs)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Discography */}
        {artistProfile.albums.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold tracking-tight text-white">
              Discography
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {artistProfile.albums.slice(0, 10).map((album) => (
                <button
                  key={album.id}
                  onClick={() => void handleImportAlbum(album.id)}
                  className="group text-left p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] flex flex-col gap-3 transition-colors cursor-pointer"
                >
                  <div className="relative">
                    <CoverImage
                      remoteUrl={album.coverUrl}
                      alt={album.name}
                      className="w-full aspect-square rounded-lg shadow-xl shadow-black/40"
                      iconSize={28}
                    />
                    <span className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent text-black flex items-center justify-center shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 group-active:scale-90 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:translate-y-0">
                      <Play size={16} className="fill-black ml-0.5" />
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {album.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                      {album.releaseDate ? album.releaseDate.slice(0, 4) : "Album"}
                      {album.totalTracks > 0 ? ` · ${album.totalTracks} songs` : ""}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Fans also like */}
        {artistProfile.relatedArtists.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold tracking-tight text-white">
              Fans also like
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {artistProfile.relatedArtists.slice(0, 6).map((rel) => (
                <button
                  key={rel.id}
                  onClick={() => void openArtist({ id: rel.id, name: rel.name })}
                  className="group text-center p-3.5 rounded-xl bg-card hover:bg-card-hover ring-1 ring-white/[0.03] flex flex-col items-center gap-3 transition-colors cursor-pointer"
                >
                  <CoverImage
                    remoteUrl={rel.pictureUrl}
                    alt={rel.name}
                    className="w-full aspect-square rounded-full shadow-xl shadow-black/40 group-hover:scale-[1.03] transition-transform"
                    iconSize={28}
                  />
                  <div className="min-w-0 w-full">
                    <div className="text-sm font-bold text-white truncate">
                      {rel.name}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">Artist</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
