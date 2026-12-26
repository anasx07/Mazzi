export function resolveAvatarUrl(
  serverUrl: string | undefined,
  avatarUrl?: string | null
): string | null {
  if (!avatarUrl || !serverUrl?.trim()) return null;
  if (avatarUrl.startsWith("http://") || avatarUrl.startsWith("https://")) {
    return avatarUrl;
  }
  return `${serverUrl.trim().replace(/\/+$/, "")}${avatarUrl}`;
}

type AvatarSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<AvatarSize, { box: string; text: string }> = {
  xs: { box: "w-6 h-6", text: "text-[10px]" },
  sm: { box: "w-8 h-8", text: "text-xs" },
  md: { box: "w-11 h-11", text: "text-base" },
  lg: { box: "w-24 h-24", text: "text-4xl" },
};

interface AvatarProps {
  name: string;
  serverUrl?: string;
  avatarUrl?: string | null;
  size?: AvatarSize;
  ringClassName?: string;
  title?: string;
  className?: string;
}

export function Avatar({
  name,
  serverUrl,
  avatarUrl,
  size = "md",
  ringClassName = "ring-1 ring-white/10",
  title,
  className = "",
}: AvatarProps) {
  const src = resolveAvatarUrl(serverUrl, avatarUrl);
  const { box, text } = SIZE_CLASSES[size];
  const initial = (name || "?").charAt(0).toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        title={title}
        className={`${box} rounded-full object-cover ${ringClassName} shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      title={title}
      className={`${box} rounded-full bg-accent/20 ${ringClassName} text-accent ${text} font-extrabold flex items-center justify-center shrink-0 ${className}`}
    >
      {initial}
    </div>
  );
}
