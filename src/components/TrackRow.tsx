import { Play } from "lucide-react";
import type { ReactNode } from "react";
import type { TrackMetadata } from "../types/music";
import { useMazziStore } from "../store/useMazziStore";
import { formatDurationMs } from "../utils/format";
import { setTrackDragData } from "../utils/trackDrag";
import { AddToPlaylistMenu } from "./AddToPlaylistMenu";
import { ArtistLinks } from "./ArtistLinks";
import { CoverImage } from "./CoverImage";
import { ExplicitBadge } from "./ExplicitBadge";
import { LikeHeart } from "./LikeHeart";
import {
  getTrackPrepMeta,
  TrackProgressBar,
  TrackProgressRing,
} from "./TrackProgress";

export interface TrackRowProps {
  track: TrackMetadata;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  showAlbum?: boolean;
  statusSlot?: ReactNode;
  extraActions?: ReactNode;
  trailingActions?: ReactNode;
  leadingSlot?: ReactNode;
  gridClassName?: string;
  className?: string;
  onPlay: () => void;
  onToggleLike: () => void;
  onOpenArtist: (opts: { id?: string | null; name: string }) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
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
  trailingActions,
  leadingSlot,
  gridClassName,
  className = "",
  onPlay,
  onToggleLike,
  onOpenArtist,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: TrackRowProps) {
  const dl = useMazziStore((s) => s.downloads[track.id]);
  const isPreparing = useMazziStore((s) => s.preparingStreamId === track.id);
  const prep = getTrackPrepMeta(dl, isPreparing);

  const gridCols =
    gridClassName ??
    (showAlbum
      ? "grid-cols-[32px_minmax(0,1fr)_minmax(0,180px)_auto_48px] gap-3 px-3"
      : "grid-cols-[36px_minmax(0,1fr)_auto_48px] gap-3 px-3");

  return (
    <div
      draggable
      onDragStart={(e) => {
        if (onDragStart) {
          onDragStart(e);
        } else {
          e.dataTransfer.effectAllowed = "copy";
          setTrackDragData(e, track);
        }
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onContextMenu={onContextMenu}
      className={`relative overflow-hidden group grid ${gridCols} items-center py-2 rounded-lg transition-colors cursor-grab active:cursor-grabbing ${
        prep.active
          ? "bg-white/[0.06]"
          : isCurrent
          ? "bg-white/[0.09]"
          : "hover:bg-white/[0.06]"
      } ${className}`.trim()}
    >
      {leadingSlot}
      {/* Subtle full-row background progress wash (smooth fill or soft shimmer) */}
      {prep.active && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-300 ease-out ${
            prep.indeterminate ? "w-full mazzi-shimmer opacity-70" : ""
          }`}
          style={
            prep.indeterminate
              ? undefined
              : {
                  width: `${Math.max(4, Math.min(100, prep.percent))}%`,
                  background:
                    "linear-gradient(90deg, rgba(var(--accent-rgb), 0.04) 0%, rgba(var(--accent-rgb), 0.14) 100%)",
                }
          }
        />
      )}

      <button
        type="button"
        onClick={onPlay}
        aria-label={prep.active ? prep.stageLabel : `Play ${track.title}`}
        title={prep.active ? prep.stageLabel : `Play ${track.title}`}
        className="relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-xs text-zinc-400 group-hover:text-white cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
      >
        {prep.active ? (
          <TrackProgressRing
            size={18}
            strokeWidth={2.2}
            percent={prep.percent}
            indeterminate={prep.indeterminate}
          />
        ) : isCurrent && isPlaying ? (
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
        {!prep.active && (
          <Play
            size={13}
            className="hidden group-hover:inline-block fill-current"
          />
        )}
      </button>

      <div className="relative z-10 flex items-center gap-3 min-w-0 text-left">
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Play ${track.title}`}
          className="relative shrink-0 cursor-pointer rounded overflow-hidden focus:outline-none"
        >
          <CoverImage
            localPath={track.localCoverPath}
            remoteUrl={track.coverUrl}
            alt={track.title}
            className={`w-10 h-10 rounded transition-opacity ${
              prep.active ? "opacity-60" : ""
            }`}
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
          <div className="flex items-center gap-1.5 min-w-0">
            {track.explicit && <ExplicitBadge />}
            <ArtistLinks
              artist={track.artist}
              artistId={track.artistId}
              trackId={track.id}
              enrich
              onOpenArtist={onOpenArtist}
              className="block min-w-0 text-xs text-zinc-400"
            />
          </div>
        </div>
      </div>

      {showAlbum && (
        <div className="relative z-10 hidden md:block text-xs text-zinc-400 truncate">
          {track.album}
        </div>
      )}

      <div className="relative z-10 flex items-center justify-end gap-1 shrink-0">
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
          <LikeHeart liked={isLiked} size={14} />
        </button>
        {trailingActions}
      </div>

      <span
        className={`relative z-10 text-xs text-right tabular-nums ${
          prep.active ? "text-accent font-semibold" : "text-zinc-500"
        }`}
        title={prep.active ? prep.stageLabel : undefined}
      >
        {prep.active
          ? prep.indeterminate
            ? "…"
            : `${prep.percent}%`
          : track.durationMs > 0
          ? formatDurationMs(track.durationMs)
          : "—"}
      </span>
      {prep.active && (
        <TrackProgressBar
          percent={prep.percent}
          indeterminate={prep.indeterminate}
          className="absolute bottom-0 left-0 right-0 rounded-none h-[2.5px] bg-white/[0.06]"
        />
      )}
    </div>
  );
}
