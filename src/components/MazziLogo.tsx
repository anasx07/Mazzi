import { useId } from "react";

interface MazziLogoProps {
  size?: number;
  className?: string;
  withBadge?: boolean;
}

/**
 * Custom geometric Equalizer-Fennec brand mark for Mazzi ("Sahara Studio").
 * 9 symmetrical rounded equalizer bars whose outer peaks & crown echo a fennec silhouette.
 */
export function MazziLogo({
  size = 32,
  className = "",
  withBadge = true,
}: MazziLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `mazzi-eq-${uid}`;

  const eqBars = (
    <>
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFD166" />
          <stop offset="48%" stopColor="#FF9500" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <g fill={`url(#${gradId})`}>
        <rect x="73" y="132" width="30" height="140" rx="15" />
        <rect x="115" y="92" width="30" height="218" rx="15" />
        <rect x="157" y="138" width="30" height="210" rx="15" />
        <rect x="199" y="210" width="30" height="172" rx="15" />
        <rect x="241" y="198" width="30" height="218" rx="15" />
        <rect x="283" y="210" width="30" height="172" rx="15" />
        <rect x="325" y="138" width="30" height="210" rx="15" />
        <rect x="367" y="92" width="30" height="218" rx="15" />
        <rect x="409" y="132" width="30" height="140" rx="15" />
      </g>
    </>
  );

  if (!withBadge) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
      >
        {eqBars}
      </svg>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-xl bg-[#141210] ring-1 ring-white/[0.08] shadow-lg shadow-accent/20 flex items-center justify-center shrink-0 overflow-hidden ${className}`}
    >
      <svg
        width={Math.round(size * 0.92)}
        height={Math.round(size * 0.92)}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {eqBars}
      </svg>
    </div>
  );
}
