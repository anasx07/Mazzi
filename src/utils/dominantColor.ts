import { useEffect, useState } from "react";

const DEFAULT_RGB = "29, 185, 84"; // Mazzi emerald fallback
const MAX_COLOR_CACHE = 150;
const colorCache = new Map<string, string>();

function setColorCache(key: string, value: string) {
  if (colorCache.has(key)) colorCache.delete(key);
  colorCache.set(key, value);
  if (colorCache.size > MAX_COLOR_CACHE) {
    const oldest = colorCache.keys().next().value;
    if (oldest !== undefined) colorCache.delete(oldest);
  }
}

/**
 * Extracts a muted dominant RGB string ("r, g, b") from a cover image URL.
 * Gracefully falls back to Mazzi emerald if CORS or image decoding fails.
 */
export function useDominantColor(imageUrl?: string | null): string {
  const [rgb, setRgb] = useState<string>(
    imageUrl && colorCache.has(imageUrl)
      ? colorCache.get(imageUrl)!
      : DEFAULT_RGB
  );

  useEffect(() => {
    if (!imageUrl) {
      setRgb(DEFAULT_RGB);
      return;
    }
    const cached = colorCache.get(imageUrl);
    if (cached) {
      setRgb(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          // Ignore near-black and near-white pixels for richer ambient tint
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          if (lum < 25 || lum > 235) continue;

          const sat = max === min ? 0 : (max - min) / (255 - Math.abs(2 * lum - 255));
          const weight = 0.25 + sat * 1.75;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightSum += weight;
        }

        if (weightSum > 0) {
          const r = Math.round(rSum / weightSum);
          const g = Math.round(gSum / weightSum);
          const b = Math.round(bSum / weightSum);
          const result = `${r}, ${g}, ${b}`;
          setColorCache(imageUrl, result);
          setRgb(result);
        } else {
          setColorCache(imageUrl, DEFAULT_RGB);
          setRgb(DEFAULT_RGB);
        }
      } catch {
        // Canvas tainted by CORS — keep emerald fallback
        setColorCache(imageUrl, DEFAULT_RGB);
        setRgb(DEFAULT_RGB);
      }
    };

    img.onerror = () => {
      if (!cancelled) setRgb(DEFAULT_RGB);
    };

    img.src = imageUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      img.src = "";
    };
  }, [imageUrl]);

  return rgb;
}
