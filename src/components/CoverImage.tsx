import { Music2 } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveImageSrc } from "../utils/format";

interface CoverImageProps {
  localPath?: string | null;
  remoteUrl?: string | null;
  alt: string;
  className?: string;
  iconSize?: number;
}

export function CoverImage({
  localPath,
  remoteUrl,
  alt,
  className = "w-12 h-12 rounded-md",
  iconSize = 20,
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
      onError={() => {
        if (localSrc && src === localSrc) {
          setLocalFailed(true);
        } else {
          setRemoteFailed(true);
        }
      }}
      className={`${className} object-cover bg-card-hover shrink-0`}
    />
  );
}
