import { useEffect, useState } from "react";

interface ToastBannerProps {
  message: string | null;
  onDismiss: () => void;
}

/**
 * Floating pill toast with spring slide-up entry and smooth fade-out exit
 * (keeps last message mounted briefly during exit so it never vanishes abruptly).
 */
export function ToastBanner({ message, onDismiss }: ToastBannerProps) {
  const [displayed, setDisplayed] = useState<string | null>(message);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (message) {
      setDisplayed(message);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    setVisible(false);
    const t = window.setTimeout(() => setDisplayed(null), 180);
    return () => window.clearTimeout(t);
  }, [message]);

  if (!displayed) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-[110]"
    >
      <button
        type="button"
        role="status"
        onClick={onDismiss}
        title="Click to dismiss"
        className={`pointer-events-auto px-4 py-2 rounded-full bg-card-hover hover:bg-[#322C25] text-xs font-medium text-white shadow-2xl shadow-black/60 ring-1 ring-white/15 cursor-pointer transition-[transform,opacity,background-color] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 motion-reduce:transition-none motion-reduce:translate-y-0 motion-reduce:scale-100 ${
          visible
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 translate-y-3 scale-[0.96]"
        }`}
      >
        {displayed}
      </button>
    </div>
  );
}
