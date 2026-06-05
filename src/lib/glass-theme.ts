// src/lib/glass-theme.ts
export type GlassThemeInput = {
  isLight: boolean;
  opacity: number;      // 0-1
  blur: number;
  shadow: number;       // 0-1
};

export type GlassTheme = {
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  cardContentBg: string;
  cardHoverBg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  btnBg: string;
  btnBorder: string;
  btnText: string;
  glassBg: string;
  glassBorder: string;
  glassShadowStyle: string;
  // Aliases for consumers that expect the old field names (keeps diff small)
  bg: string;
  border: string;
  shadow: string;
  // Additional derived values needed by consumers (populated from inputs + plan formulas)
  contentBg: string;
  blur: number;
  isLight: boolean;
  opacity: number;
  shadowValue: number; // renamed to avoid collision with alias `shadow`

  // Item-level colors (used inside cards/lists for preview items) — fully centralized for consistency
  titleColor: string;
  descColor: string;
  metaColor: string;
  dividerColor: string;
  hoverBg: string;
  cardItemBg: string;
  cardItemBorder: string;
  cardItemHoverBg: string;

  // Panel surface colors (for slide-out panels like settings and edit)
  panelBg: string;
  panelBorder: string;
  panelText: string;
  panelTextSecondary: string;
  panelTextMuted: string;
  panelInputBg: string;
  panelInputBorder: string;
};

const cache = new Map<string, GlassTheme>();

function key(i: GlassThemeInput): string {
  return `${i.isLight}|${i.opacity}|${i.blur}|${i.shadow}`;
}

export function getGlassTheme(input: GlassThemeInput): GlassTheme {
  const k = key(input);
  if (cache.has(k)) return cache.get(k)!;

  const { isLight, opacity, blur, shadow } = input;
  const o = opacity;
  const s = shadow;

  const theme: GlassTheme = {
    cardBg: isLight ? `rgba(255,255,255,${o * 0.9})` : `rgba(11,14,20,${o})`,
    cardBorder: isLight ? `rgba(0,0,0,${Math.min(0.15, o * 0.2)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    cardShadow: isLight
      ? `0 4px 16px rgba(0,0,0,${s * 0.3}), inset 0 1px 0 rgba(255,255,255,${o * 0.6})`
      : `0 4px 16px rgba(0,0,0,${s}), inset 0 1px 0 rgba(255,255,255,${o * 0.05})`,
    cardContentBg: isLight ? `rgba(0,0,0,${o * 0.04})` : `rgba(255,255,255,${o * 0.04})`,
    cardHoverBg: isLight ? `rgba(0,0,0,0.03)` : `rgba(255,255,255,0.05)`,
    text: isLight ? "#1a1a2e" : "#fff",
    textSecondary: isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
    textMuted: isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.3)",
    btnBg: isLight ? `rgba(255,255,255,${o * 0.5})` : `rgba(11,14,20,${o * 0.5})`,
    btnBorder: isLight ? `rgba(0,0,0,${Math.min(0.12, o * 0.12)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    btnText: isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
    glassBg: isLight ? `rgba(255,255,255,${o * 0.5})` : `rgba(11,14,20,${o * 0.5})`,
    glassBorder: isLight ? `rgba(0,0,0,${Math.min(0.12, o * 0.12)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    glassShadowStyle: isLight
      ? `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.3) 0px 24px 10px -17px`
      : `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.55) 0px 24px 10px -17px`,
    // passthrough + extra computed values used by current consumers
    contentBg: isLight ? `rgba(0,0,0,${o * 0.03})` : `rgba(255,255,255,${o * 0.03})`,
    blur,
    isLight,
    opacity: o,
    shadowValue: s,
    // aliases expected by omnibar + other components (match old glassStyle shape)
    bg: isLight ? `rgba(255,255,255,${o * 0.5})` : `rgba(11,14,20,${o * 0.5})`,
    border: isLight ? `rgba(0,0,0,${Math.min(0.12, o * 0.12)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    shadow: isLight
      ? `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.3) 0px 24px 10px -17px`
      : `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.55) 0px 24px 10px -17px`,

    // Item-level colors (used inside cards, lists, etc.) — now fully centralized
    titleColor: isLight ? "#1a1a2e" : "rgba(255,255,255,0.95)",
    descColor: isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)",
    metaColor: isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.3)",
    dividerColor: isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)",
    hoverBg: isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)",
    cardItemBg: isLight
      ? `rgba(255, 255, 255, ${o * 0.15})`
      : `rgba(255, 255, 255, ${o * 0.04})`,
    cardItemBorder: isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)",
    cardItemHoverBg: isLight
      ? `rgba(255, 255, 255, ${o * 0.27})`
      : `rgba(255, 255, 255, ${o * 0.16})`,

    // Panel surface colors
    panelBg: isLight ? "#f8f9fa" : "#111620",
    panelBorder: isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.08)",
    panelText: isLight ? "#1a1a2e" : "#e2e8f0",
    panelTextSecondary: isLight ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)",
    panelTextMuted: isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)",
    panelInputBg: isLight ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.04)",
    panelInputBorder: isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.08)",
  };
  cache.set(k, theme);
  return theme;
}

import { useMemo } from "react";

export function useGlassTheme(input: GlassThemeInput): GlassTheme {
  return useMemo(() => getGlassTheme(input), [input.isLight, input.opacity, input.blur, input.shadow]);
}
