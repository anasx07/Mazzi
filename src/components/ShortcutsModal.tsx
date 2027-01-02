import { Keyboard, X } from "lucide-react";
import { useEffect } from "react";

interface ShortcutItem {
  keys: string[];
  label: string;
}

const SHORTCUT_GROUPS: { title: string; items: ShortcutItem[] }[] = [
  {
    title: "Playback",
    items: [
      { keys: ["Space"], label: "Play / Pause" },
      { keys: ["←"], label: "Seek backward 5 seconds" },
      { keys: ["→"], label: "Seek forward 5 seconds" },
      { keys: ["Shift", "N"], label: "Next track" },
      { keys: ["Shift", "P"], label: "Previous track" },
    ],
  },
  {
    title: "Volume",
    items: [
      { keys: ["↑"], label: "Increase volume (+5%)" },
      { keys: ["↓"], label: "Decrease volume (-5%)" },
      { keys: ["M"], label: "Mute / Unmute" },
    ],
  },
  {
    title: "Navigation",
    items: [
      { keys: ["Ctrl", "K"], label: "Focus search bar" },
      { keys: ["?"], label: "Open keyboard shortcuts" },
      { keys: ["Esc"], label: "Close modal / dialog" },
    ],
  },
];

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-backdrop-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-card ring-1 ring-white/[0.1] shadow-2xl shadow-black/70 overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
              <Keyboard size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-zinc-400">
                Press <kbd className="text-accent font-semibold">?</kbd>{" "}
                anytime to toggle
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Shortcut Groups */}
        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#211D18] ring-1 ring-white/[0.04]"
                  >
                    <span className="text-xs text-zinc-200">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-[10px] text-zinc-500">+</span>
                          )}
                          <kbd className="min-w-[26px] h-6 px-2 rounded-md bg-panel ring-1 ring-white/15 text-[11px] font-semibold text-accent inline-flex items-center justify-center shadow-inner">
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
