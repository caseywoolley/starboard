"use client";

import type { GlassTheme } from "@/lib/glass-theme";

const PRESETS = [
  { label: "Ocean Dusk", url: "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80" },
  { label: "Mountain Fog", url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=1920&q=80" },
  { label: "Night Sky", url: "https://images.unsplash.com/photo-1475274047050-1d0c55b7bfeb?w=1920&q=80" },
  { label: "Forest Path", url: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=1920&q=80" },
  { label: "Aerial Coast", url: "https://images.unsplash.com/photo-1505118380757-91f5f5632de0?w=1920&q=80" },
  { label: "City Lights", url: "https://images.unsplash.com/photo-1519501025264-65ba15a82390?w=1920&q=80" },
  { label: "Desert Dunes", url: "https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=1920&q=80" },
  { label: "Northern Lights", url: "https://images.unsplash.com/photo-1483347756197-71ef80e95f73?w=1920&q=80" },
  { label: "Misty Lake", url: "https://images.unsplash.com/photo-1439066615861-d1af74d74000?w=1920&q=80" },
  { label: "Volcanic", url: "https://images.unsplash.com/photo-1462332420958-a05d1e002413?w=1920&q=80" },
  { label: "Deep Blue", url: "https://images.unsplash.com/photo-1484291150605-0860ed671425?w=1920&q=80" },
  { label: "Autumn", url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=1920&q=80" },
];

const TINT_SWATCHES = ["#3b82f6", "#8b5cf6", "#ec4899", "#ef4444", "#f59e0b", "#10b981", "#14b8a6", "#64748b"];
export const DEFAULT_TINT = "#3b82f6";

/** Values this close to 0 snap to 0 so "no darken/lighten" is easy to hit by dragging. */
export const OVERLAY_SNAP = 3;
export function snapOverlay(v: number): number {
  return Math.abs(v) <= OVERLAY_SNAP ? 0 : v;
}

export const isSwatch = (color: string | null | undefined) => !!color && TINT_SWATCHES.includes(color.toLowerCase());

export type BackgroundValue = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur: number;
  backgroundTintColor: string | null;
  backgroundTintStrength: number;
};

/** Slider track colors that stay visible on both light and dark panels. */
export function sliderTrack(theme: GlassTheme) {
  return theme.isLight ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.18)";
}

export function filledTrack(theme: GlassTheme, fraction: number) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return `linear-gradient(to right, #3b82f6 ${pct}%, ${sliderTrack(theme)} ${pct}%)`;
}

export function BackgroundPicker({
  value,
  original,
  glassTheme: t,
  onChange,
  onCancel,
}: {
  value: BackgroundValue;
  original: BackgroundValue;
  glassTheme: GlassTheme;
  onChange: (patch: Partial<BackgroundValue>) => void;
  onCancel: () => void;
}) {
  const url = value.backgroundImage ?? "";
  const opacity = value.backgroundOverlayOpacity;
  const blur = value.backgroundBlur;
  const tint = value.backgroundTintColor ?? DEFAULT_TINT;
  const strength = value.backgroundTintStrength;
  const customTint = !!value.backgroundTintColor && !isSwatch(value.backgroundTintColor);

  const hasChanges = (Object.keys(value) as Array<keyof BackgroundValue>).some((k) => value[k] !== original[k]);

  const label = "text-[11px] font-medium";
  const labelStyle = { color: t.panelTextSecondary };
  const hintStyle = { color: t.panelTextMuted };
  const darkenEnd = t.isLight ? "#1e293b" : "#0b0e14";

  return (
    <div className="space-y-4">
      <input
        type="text"
        value={url}
        onChange={(e) => onChange({ backgroundImage: e.target.value || null })}
        placeholder="Paste image URL..."
        className="w-full rounded-lg px-3 py-2 text-[12px] border outline-none transition-colors focus:border-blue-500"
        style={{ background: t.panelInputBg, borderColor: t.panelInputBorder, color: t.panelText }}
      />

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={label} style={labelStyle}>Darkness / Lightness</span>
          <span className="text-[11px] tabular-nums" style={labelStyle}>
            {opacity === 0 ? "0" : opacity > 0 ? `+${opacity}` : opacity}%
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={opacity}
          aria-label="Darkness / Lightness"
          onChange={(e) => onChange({ backgroundOverlayOpacity: snapOverlay(Number(e.target.value)) })}
          className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(to right, #ffffff 0%, ${sliderTrack(t)} 50%, ${darkenEnd} 100%)`,
            boxShadow: `inset 0 0 0 1px ${t.panelInputBorder}`,
          }}
        />
        <div className="relative flex justify-between text-[10px] mt-1" style={hintStyle}>
          <span>Lighten</span>
          <button
            type="button"
            data-testid="overlay-zero"
            title="Reset to 0 (no darken or lighten)"
            aria-label="Reset darkness / lightness to 0"
            onClick={() => onChange({ backgroundOverlayOpacity: 0 })}
            className="absolute left-1/2 -translate-x-1/2 -top-0.5 px-1.5 rounded cursor-pointer transition-colors hover:bg-[var(--zero-hover)]"
            style={{ ["--zero-hover" as string]: t.panelInputBg, color: opacity === 0 ? t.panelText : t.panelTextMuted, fontWeight: opacity === 0 ? 600 : 400 }}
          >
            0
          </button>
          <span>Darken</span>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={label} style={labelStyle}>Background Blur</span>
          <span className="text-[11px] tabular-nums" style={labelStyle}>{blur}px</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          step={1}
          value={blur}
          aria-label="Background blur"
          onChange={(e) => onChange({ backgroundBlur: Number(e.target.value) })}
          className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
          style={{ background: filledTrack(t, blur / 40) }}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={label} style={labelStyle}>Color Tint</span>
          <span className="text-[11px] tabular-nums" style={labelStyle}>{strength}%</span>
        </div>
        <div className="flex items-center gap-1.5 mb-2.5">
          {TINT_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Tint ${c}`}
              onClick={() => onChange({ backgroundTintColor: c, ...(strength === 0 ? { backgroundTintStrength: 35 } : {}) })}
              className="w-5 h-5 rounded-full cursor-pointer transition-transform hover:scale-110"
              style={{
                background: c,
                boxShadow: tint === c ? `0 0 0 2px ${t.panelBg}, 0 0 0 3.5px ${c}` : `0 0 0 1px ${t.panelInputBorder}`,
              }}
            />
          ))}
          <label
            className="relative w-5 h-5 rounded-full overflow-hidden cursor-pointer shrink-0 transition-transform hover:scale-110 ml-0.5"
            style={{
              background: customTint ? tint : "conic-gradient(from 0deg, #ef4444, #f59e0b, #eab308, #10b981, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)",
              boxShadow: customTint ? `0 0 0 2px ${t.panelBg}, 0 0 0 3.5px ${tint}` : `0 0 0 1px ${t.panelInputBorder}`,
            }}
            title="Custom color"
          >
            {!customTint && (
              <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[12px] font-bold leading-none text-white" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>+</span>
            )}
            <input
              data-testid="bg-tint-color"
              type="color"
              value={tint}
              aria-label="Custom tint color"
              onChange={(e) => onChange({ backgroundTintColor: e.target.value, ...(strength === 0 ? { backgroundTintStrength: 35 } : {}) })}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={strength}
          aria-label="Tint strength"
          data-testid="bg-tint-strength"
          onChange={(e) => onChange({ backgroundTintStrength: Number(e.target.value), backgroundTintColor: value.backgroundTintColor ?? DEFAULT_TINT })}
          className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
          style={{ background: `linear-gradient(to right, ${tint} ${strength}%, ${sliderTrack(t)} ${strength}%)` }}
        />
      </div>

      <div className="grid grid-cols-4 gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            onClick={() => onChange({ backgroundImage: preset.url })}
            className="relative rounded-xl overflow-hidden group transition-all"
            style={{
              height: 70,
              border: url === preset.url ? "2px solid #3b82f6" : `2px solid ${t.panelInputBorder}`,
            }}
          >
            <div
              className="absolute inset-0 bg-cover bg-center group-hover:scale-110 transition-transform duration-300"
              style={{ backgroundImage: `url(${preset.url.replace("w=1920", "w=400")})` }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <span className="absolute bottom-1.5 left-2 right-1 text-[10px] text-white font-medium leading-tight text-left" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.8)" }}>
              {preset.label}
            </span>
          </button>
        ))}
      </div>

      {hasChanges && (
        <button
          onClick={onCancel}
          className="w-full py-2 rounded-lg text-[11px] font-medium transition-colors"
          style={{ background: t.panelInputBg, color: t.panelTextSecondary, border: `1px solid ${t.panelInputBorder}` }}
        >
          Cancel Background Changes
        </button>
      )}
    </div>
  );
}
