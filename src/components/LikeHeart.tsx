import { Heart } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface LikeHeartProps {
  liked: boolean;
  size?: number;
  className?: string;
  fillClassName?: string;
}

/**
 * Heart icon with a crisp 280ms spring-pop animation strictly on false -> true transitions
 * (never pops on initial mount or virtualized list scroll).
 */
export function LikeHeart({
  liked,
  size = 16,
  className = "",
  fillClassName = "fill-accent",
}: LikeHeartProps) {
  const prevRef = useRef(liked);
  const [popping, setPopping] = useState(false);

  useEffect(() => {
    const wasLiked = prevRef.current;
    prevRef.current = liked;
    if (liked && !wasLiked) {
      setPopping(true);
      const t = window.setTimeout(() => setPopping(false), 300);
      return () => window.clearTimeout(t);
    }
    if (!liked) {
      setPopping(false);
    }
  }, [liked]);

  return (
    <Heart
      size={size}
      className={`${liked ? fillClassName : ""} ${
        popping ? "animate-heart-pop" : ""
      } ${className}`.trim()}
    />
  );
}
