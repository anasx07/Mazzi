import { Heart, Play } from "lucide-react";
import type { ReactNode } from "react";
import type { TrackMetadata } from "../types/music";
import { formatDurationMs } from "../utils/format";
import { setTrackDragData } from "../utils/trackDrag";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ArtistLinks } from "./ArtistLinks";
import { CoverImage } from "./CoverImage";

export interface TrackRowProps {
  track: TrackMetadata;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  showAlbum?: boolean;
  statusSlot?: ReactNode;
  extraActions?: ReactNode;
  onPlay: () => void;
  onToggleLike: () => void;
  onOpenArtist: (opts: { id?: string | null; name: string }) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

export function TrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isLiked,
  showAlbum = true,
  statusSlot,
  extraActions,
  onPlay,
  onToggleLike,
  onOpenArtist,
  onContextMenu,
}: TrackRowProps) {
  const gridCols = showAlbum
    ? "grid-cols-[32px_minmax(0,1fr)_minmax(0,180px)_auto_48px]"
    : "grid-cols-[36px_minmax(0,1fr)_auto_48px]";

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "copy";
        setTrackDragData(e, track);
      }}
      onContextMenu={onContextMenu}
      className={`group grid ${gridCols} items-center gap-3 px-3 py-2 rounded-lg transition-colors cursor-grab active:cursor-grabbing ${
        isCurrent ? "bg-white/[0.09]" : "hover:bg-white/[0.06]"
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        aria-label={`Play ${track.title}`}
        title={`Play ${track.title}`}
        className="w-6 h-6 flex items-center justify-center text-xs text-zinc-400 group-hover:text-white cursor-pointer"
      >
        {isCurrent && isPlaying ? (
          <span className="group-hover:hidden flex items-end gap-[2px] h-3">
            <span className="eq-bar" />
            <span className="eq-bar" />
            <span className="eq-bar" />
          </span>
        ) : (
          <span
            className={`group-hover:hidden tabular-nums ${
              isCurrent ? "text-accent font-bold" : ""
            }`}
          >
            {index + 1}
          </span>
        )}
        <Play size={13} className="hidden group-hover:inline-block fill-current" />
      </button>

      <div className="flex items-center gap-3 min-w-0 text-left">
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Play ${track.title}`}
          className="shrink-0 cursor-pointer rounded"
        >
          <CoverImage
            localPath={track.localCoverPath}
            remoteUrl={track.coverUrl}
            alt={track.title}
            className="w-10 h-10 rounded"
          />
        </button>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onPlay}
            className={`block max-w-full text-left text-sm font-semibold truncate cursor-pointer hover:underline ${
              isCurrent ? "text-accent" : "text-white"
            }`}
          >
            {track.title}
          </button>
          <ArtistLinks
            artist={track.artist}
            artistId={track.artistId}
            trackId={track.id}
            onOpenArtist={onOpenArtist}
            className="block text-xs text-zinc-400"
          />
        </div>
      </div>

      {showAlbum && (
        <div className="hidden md:block text-xs text-zinc-400 truncate">
          {track.album}
        </div>
      )}

      <div className="flex items-center gap-1 shrink-0">
        {statusSlot}
        {extraActions}
        <AddToPlaylistMenu
          track={track}
          iconSize={14}
          className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
        />
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
          title={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
          className={`p-1.5 cursor-pointer transition-opacity ${
            isLiked
              ? "opacity-100 text-accent"
              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 text-zinc-400 hover:text-white"
          }`}
        >
          <Heart size={14} className={isLiked ? "fill-accent" : ""} />
        </button>
      </div>

      <span className="text-xs text-zinc-500 text-right tabular-nums">
        {track.durationMs > 0 ? formatDurationMs(track.durationMs) : "—"}
      </span>
    </div>
  );
}
