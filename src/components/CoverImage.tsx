import { Music2 } from "lucide-react";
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
  const src = resolveImageSrc(localPath, remoteUrl);

  if (!src) {
    return (
      <div
        className={`${className} bg-zinc-800 flex items-center justify-center text-zinc-500 shrink-0`}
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
      className={`${className} object-cover bg-zinc-800 shrink-0`}
    />
  );
}
