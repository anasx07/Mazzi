import { invoke } from "@tauri-apps/api/core";
import { Bell, CheckCheck, Disc3, ListMusic, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMazziStore } from "../store/useMazziStore";
import { useShallow } from "zustand/react/shallow";

interface NotifItem {
  id: number;
  actorId: string;
  actorName: string;
  actorAvatar?: string;
  type: "follow" | "follow_back" | "collab_invite" | string;
  refId?: string;
  message: string;
  isRead: boolean;
  createdAt: number;
}

function relativeTime(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  return `${d}d ago`;
}

export function NotificationBell() {
  const { config, openUserProfile, openArtist, setActiveView, showToast } = useMazziStore(
    useShallow((s) => ({
      config: s.config,
      openUserProfile: s.openUserProfile,
      openArtist: s.openArtist,
      setActiveView: s.setActiveView,
      showToast: s.showToast,
    }))
  );
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotifItem[]>([]);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const loadNotifs = useCallback(async () => {
    if (!config.serverUrl?.trim()) return;
    try {
      const res = await invoke<{ unreadCount: number; items: NotifItem[] }>(
        "server_get_notifications"
      );
      setUnread(res.unreadCount || 0);
      setItems(res.items || []);
    } catch {
      // silent if offline or older server
    }
  }, [config.serverUrl]);

  useEffect(() => {
    void loadNotifs();
    const timer = setInterval(() => void loadNotifs(), 25_000);
    return () => clearInterval(timer);
  }, [loadNotifs]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markAllRead = async () => {
    try {
      await invoke("server_mark_notifications_read", { id: null });
      setUnread(0);
      setItems((prev) => prev.map((it) => ({ ...it, isRead: true })));
    } catch (e) {
      showToast(`Failed to mark notifications read: ${String(e)}`);
    }
  };

  const handleFollowBack = async (actorId: string, actorName: string) => {
    try {
      await invoke("server_set_follow_user", { userId: actorId, follow: true });
      showToast(`You're now Mutual Friends with ${actorName}!`);
      await loadNotifs();
    } catch (e) {
      showToast(String(e));
    }
  };

  if (!config.serverUrl?.trim()) return null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifs();
        }}
        title="Notifications"
        className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          open
            ? "bg-white/15 text-white"
            : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
        }`}
      >
        <Bell size={15} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-extrabold flex items-center justify-center shadow">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 w-80 max-h-96 flex flex-col rounded-2xl bg-card ring-1 ring-white/10 shadow-2xl overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
            <span className="text-xs font-extrabold text-white">
              Notifications
            </span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:text-accent-hover cursor-pointer"
              >
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>

          <div className="overflow-y-auto divide-y divide-white/[0.04]">
            {items.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-zinc-500">
                No notifications yet.
              </div>
            ) : (
              items.map((it) => {
                const Icon =
                  it.type === "follow_back"
                    ? Users
                    : it.type === "collab_invite"
                    ? ListMusic
                    : it.type === "new_release"
                    ? Disc3
                    : UserPlus;
                return (
                  <div
                    key={it.id}
                    onClick={() => {
                      setOpen(false);
                      if (it.type === "collab_invite") {
                        setActiveView("people");
                      } else if (it.type === "new_release") {
                        void openArtist({
                          id: it.refId || null,
                          name: it.actorName,
                        });
                      } else {
                        openUserProfile(it.actorId);
                      }
                    }}
                    className={`flex items-start gap-3 px-4 py-3 hover:bg-white/[0.05] transition-colors cursor-pointer ${
                      !it.isRead ? "bg-accent/[0.07]" : ""
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0 mt-0.5">
                      <Icon size={14} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-zinc-200 leading-snug">
                        {it.message}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[10px] text-zinc-500">
                          {relativeTime(it.createdAt)}
                        </span>
                        {it.type === "follow" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleFollowBack(it.actorId, it.actorName);
                            }}
                            className="px-2 py-0.5 rounded-full bg-accent hover:bg-accent-hover text-black text-[10px] font-bold cursor-pointer"
                          >
                            Follow Back
                          </button>
                        )}
                      </div>
                    </div>
                    {!it.isRead && (
                      <span className="w-2 h-2 rounded-full bg-accent shrink-0 mt-2" />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
