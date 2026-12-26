import { useId } from "react";

interface MazziLogoProps {
  size?: number;
  className?: string;
  withBadge?: boolean;
}

/**
 * Custom geometric Fennec Fox brand mark for Mazzi ("Sahara Studio").
 * Oversized desert-fox ears subtly form an "M" silhouette with inner soundwave bars.
 */
export function MazziLogo({
  size = 32,
  className = "",
  withBadge = true,
}: MazziLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `mazzi-gold-${uid}`;
  const earGradId = `mazzi-ear-${uid}`;

  const foxPaths = (
    <>
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id={earGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFBEB" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.35" />
        </linearGradient>
      </defs>

      {/* Left & Right Oversized Fennec Ears (forming subtle M silhouette) */}
      <path
        d="M12 10 L26.5 23 L17.5 34 L10.5 25.5 C9.2 19.5 9.8 13.5 12 10 Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M52 10 L37.5 23 L46.5 34 L53.5 25.5 C54.8 19.5 54.2 13.5 52 10 Z"
        fill={`url(#${gradId})`}
      />

      {/* Inner Ear Dark Cutouts + Subtle Soundwave Bars */}
      <path
        d="M14.2 14.5 L23.2 23.2 L18.2 29.4 L13.6 24 C12.9 20.2 13.2 16.8 14.2 14.5 Z"
        fill="#0A0908"
      />
      <path
        d="M49.8 14.5 L40.8 23.2 L45.8 29.4 L50.4 24 C51.1 20.2 50.8 16.8 49.8 14.5 Z"
        fill="#0A0908"
      />
      {/* Left Ear Soundwave */}
      <rect x="16.2" y="19" width="1.6" height="6.5" rx="0.8" fill={`url(#${earGradId})`} transform="rotate(-24 17 22)" />
      <rect x="18.8" y="21.5" width="1.6" height="4.2" rx="0.8" fill={`url(#${earGradId})`} transform="rotate(-24 19.5 23.5)" />
      {/* Right Ear Soundwave */}
      <rect x="46.2" y="19" width="1.6" height="6.5" rx="0.8" fill={`url(#${earGradId})`} transform="rotate(24 47 22)" />
      <rect x="43.6" y="21.5" width="1.6" height="4.2" rx="0.8" fill={`url(#${earGradId})`} transform="rotate(24 44.5 23.5)" />

      {/* Head & Cheekbones */}
      <path
        d="M17.5 31.5 L26 23.5 C29.5 22 34.5 22 38 23.5 L46.5 31.5 L49.5 38.5 L42 42 L32 54 L22 42 L14.5 38.5 Z"
        fill={`url(#${gradId})`}
      />

      {/* Geometric Cheek Shading */}
      <path d="M17.5 31.5 L26 39 L22 42 L14.5 38.5 Z" fill="#0A0908" opacity="0.22" />
      <path d="M46.5 31.5 L38 39 L42 42 L49.5 38.5 Z" fill="#0A0908" opacity="0.22" />

      {/* Sleek Fennec Eyes */}
      <path d="M22.5 35.5 L28.2 37.8 L24.2 39.2 Z" fill="#0A0908" />
      <path d="M41.5 35.5 L35.8 37.8 L39.8 39.2 Z" fill="#0A0908" />

      {/* Snout Bridge Highlight */}
      <path d="M32 25 L35.2 39.5 L32 45 L28.8 39.5 Z" fill="#FFFBEB" opacity="0.28" />

      {/* Nose */}
      <path d="M29.2 46.5 L34.8 46.5 L32 50.2 Z" fill="#0A0908" />
    </>
  );

  if (!withBadge) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
      >
        {foxPaths}
      </svg>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-xl bg-[#0A0908] ring-1 ring-amber-400/30 shadow-lg shadow-amber-500/20 flex items-center justify-center shrink-0 overflow-hidden ${className}`}
    >
      <svg
        width={Math.round(size * 0.88)}
        height={Math.round(size * 0.88)}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {foxPaths}
      </svg>
    </div>
  );
}
