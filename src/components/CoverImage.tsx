import { Music2 } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveImageSrc } from "../utils/format";

interface CoverImageProps {
  localPath?: string | null;
  remoteUrl?: string | null;
  alt: string;
  className?: string;
  iconSize?: number;
  /** Smooth 200ms crossfade when the cover URL changes (for large Now Playing covers). */
  crossfade?: boolean;
}

export function CoverImage({
  localPath,
  remoteUrl,
  alt,
  className = "w-12 h-12 rounded-md",
  iconSize = 20,
  crossfade = false,
}: CoverImageProps) {
  const [localFailed, setLocalFailed] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);

  useEffect(() => {
    setLocalFailed(false);
    setRemoteFailed(false);
  }, [localPath, remoteUrl]);

  const localSrc = !localFailed ? resolveImageSrc(localPath, null) : null;
  const remoteSrc = !remoteFailed && remoteUrl ? remoteUrl : null;
  const src = localSrc ?? remoteSrc;

  // True crossfade state: keep previous cover visible underneath while the new one fades in.
  const [displayedSrc, setDisplayedSrc] = useState<string | null>(src);
  const [incomingSrc, setIncomingSrc] = useState<string | null>(null);
  const [incomingLoaded, setIncomingLoaded] = useState(false);

  useEffect(() => {
    if (!crossfade) return;
    if (!src) {
      setDisplayedSrc(null);
      setIncomingSrc(null);
      setIncomingLoaded(false);
      return;
    }
    if (!displayedSrc || src === displayedSrc) {
      setDisplayedSrc(src);
      setIncomingSrc(null);
      setIncomingLoaded(false);
      return;
    }
    setIncomingSrc(src);
    setIncomingLoaded(false);
  }, [crossfade, src, displayedSrc]);

  useEffect(() => {
    if (!crossfade || !incomingSrc || !incomingLoaded) return;
    const t = window.setTimeout(() => {
      setDisplayedSrc(incomingSrc);
      setIncomingSrc(null);
      setIncomingLoaded(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [crossfade, incomingSrc, incomingLoaded]);

  const handleImgError = (failedSrc: string) => {
    if (localSrc && failedSrc === localSrc) {
      setLocalFailed(true);
    } else {
      setRemoteFailed(true);
    }
  };

  if (crossfade) {
    return (
      <div
        className={`${className} relative overflow-hidden bg-card-hover flex items-center justify-center text-zinc-500 shrink-0`}
      >
        {displayedSrc ? (
          <img
            src={displayedSrc}
            alt={alt}
            onError={() => handleImgError(displayedSrc)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <Music2 size={iconSize} />
        )}
        {incomingSrc && (
          <img
            key={incomingSrc}
            src={incomingSrc}
            alt={alt}
            onLoad={() => {
              requestAnimationFrame(() => setIncomingLoaded(true));
            }}
            onError={() => handleImgError(incomingSrc)}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ease-out motion-reduce:transition-none ${
              incomingLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`${className} bg-card-hover flex items-center justify-center text-zinc-500 shrink-0`}
      >
        <Music2 size={iconSize} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => handleImgError(src)}
      className={`${className} object-cover bg-card-hover shrink-0`}
    />
  );
}
