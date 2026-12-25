import { Cloud, HardDrive, ListMusic, X } from "lucide-react";
import { useMazziStore } from "../store/useMazziStore";
import { formatDurationMs } from "../utils/format";
import { CoverImage } from "./CoverImage";

export function QueueDrawer() {
  const {
    queueOpen,
    setQueueOpen,
    currentTrack,
    queue,
    playTrack,
    removeFromQueue,
    serverTracks,
  } = useMazziStore();

  if (!queueOpen) return null;

  const currentIdx = currentTrack
    ? queue.findIndex((t) => t.id === currentTrack.id)
    : -1;
  const upNext =
    currentIdx >= 0
      ? queue.slice(currentIdx + 1)
      : queue.filter((t) => t.id !== currentTrack?.id);

  return (
    <aside className="w-[300px] shrink-0 rounded-xl bg-[#121212] flex flex-col overflow-hidden">
      <div className="h-16 shrink-0 px-4 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <ListMusic size={17} className="text-[#1DB954]" />
          <h2 className="text-sm font-bold text-white">Queue</h2>
        </div>
        <button
          onClick={() => setQueueOpen(false)}
          title="Close queue"
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        {/* Now Playing */}
        <section className="space-y-2">
          <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Now Playing
          </div>
          {currentTrack ? (
            <div className="flex items-center gap-3 p-2 rounded-lg bg-white/[0.07]">
              <CoverImage
                localPath={currentTrack.localCoverPath}
                remoteUrl={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="w-11 h-11 rounded-md"
                iconSize={16}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#1DB954] truncate">
                  {currentTrack.title}
                </div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {currentTrack.artist}
                </div>
              </div>
            </div>
          ) : (
            <div className="px-2 py-3 text-xs text-zinc-500">
              Nothing playing
            </div>
          )}
        </section>

        {/* Next Up */}
        <section className="space-y-2">
          <div className="px-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <span>Next Up</span>
            <span className="tabular-nums font-medium">{upNext.length}</span>
          </div>

          {upNext.length === 0 ? (
            <div className="px-2 py-6 text-center text-xs text-zinc-500">
              End of queue. Play a playlist or album to fill your queue.
            </div>
          ) : (
            <div className="space-y-0.5">
              {upNext.map((track, idx) => {
                const isLocal = Boolean(track.localAudioPath);
                const onVps = !isLocal && Boolean(serverTracks[track.id]);
                return (
                  <div
                    key={`${track.id}-${idx}`}
                    className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
                  >
                    <button
                      onClick={() => playTrack(track, queue)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <CoverImage
                        localPath={track.localCoverPath}
                        remoteUrl={track.coverUrl}
                        alt={track.title}
                        className="w-9 h-9 rounded"
                        iconSize={14}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">
                          {track.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate flex items-center gap-1">
                          {isLocal && (
                            <HardDrive
                              size={10}
                              className="text-[#1DB954] shrink-0"
                            />
                          )}
                          {onVps && (
                            <Cloud
                              size={10}
                              className="text-sky-400 shrink-0"
                            />
                          )}
                          <span className="truncate">{track.artist}</span>
                        </div>
                      </div>
                    </button>

                    <span className="text-[10px] text-zinc-500 tabular-nums group-hover:hidden shrink-0">
                      {formatDurationMs(track.durationMs)}
                    </span>
                    <button
                      onClick={() => removeFromQueue(track.id)}
                      title="Remove from queue"
                      className="hidden group-hover:flex p-1 text-zinc-500 hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
