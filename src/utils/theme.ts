export type ThemeAccent = "gold" | "violet" | "emerald";

export interface ThemePreset {
  id: ThemeAccent;
  name: string;
  description: string;
  accent: string;
  hover: string;
  swatch: string;
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: "gold",
    name: "Sahara Gold",
    description: "Default warm desert amber",
    accent: "#F59E0B",
    hover: "#FBBF24",
    swatch: "from-[#F59E0B] via-[#EA580C] to-[#BE123C]",
  },
  {
    id: "violet",
    name: "Midnight Violet",
    description: "Electric studio purple",
    accent: "#8B5CF6",
    hover: "#A78BFA",
    swatch: "from-[#8B5CF6] via-[#6366F1] to-[#3B82F6]",
  },
  {
    id: "emerald",
    name: "Oasis Emerald",
    description: "Crisp classic green",
    accent: "#10B981",
    hover: "#34D399",
    swatch: "from-[#10B981] via-[#059669] to-[#0D9488]",
  },
];

const STORAGE_KEY = "mazzi:theme-accent";

export function getStoredTheme(): ThemeAccent {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "gold" || raw === "violet" || raw === "emerald") {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "gold";
}

export function applyTheme(theme: ThemeAccent): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}
