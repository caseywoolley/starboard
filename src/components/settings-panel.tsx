"use client";

import { useState } from "react";
import { ImageIcon, XIcon, SunIcon, MoonIcon, ExternalLinkIcon, ImportIcon } from "@/components/icons";
import { BackgroundPicker, filledTrack, type BackgroundValue } from "@/components/background-picker";
import type { GlassTheme } from "@/lib/glass-theme";
import type { AppearanceScope } from "@/lib/dashboards";
import { useIsNewTabContext } from "@/lib/embed-context";
import { DENSITY_LEVELS, densityLabel, type Density } from "@/lib/grid-unit";

type GlassSettings = {
  theme: "glass-dark" | "glass-light";
  opacity: number;
  blur: number;
  shadow: number;
};

type BgSettings = BackgroundValue;

type SettingsPanelProps = {
  open: boolean;
  onClose: (save: boolean) => void;
  onOpen: (original: { glass: GlassSettings; bg: BgSettings }) => void;
  glass: GlassSettings;
  glassTheme: GlassTheme;
  onChangeGlass: (g: Partial<GlassSettings>) => void;
  original: { glass: GlassSettings; bg: BgSettings } | null;
  bg: BgSettings;
  onChangeBg: (b: Partial<BgSettings>) => void;
  /** Edits apply to every dashboard or only the active one. */
  scope?: AppearanceScope;
  originalScope?: AppearanceScope;
  onScopeChange?: (scope: AppearanceScope) => void;
  dashboardName?: string;
  density?: Density;
  originalDensity?: Density;
  onChangeDensity?: (density: Density) => void;
};

export function SettingsPanel({
  open,
  onClose,
  onOpen,
  glass,
  glassTheme,
  onChangeGlass,
  original,
  bg,
  onChangeBg,
  scope = "global",
  originalScope = "global",
  onScopeChange,
  dashboardName = "this dashboard",
  density = 2,
  originalDensity = 2,
  onChangeDensity,
}: SettingsPanelProps) {
  const isNewTabContext = useIsNewTabContext();
  const hasChanges = original
    ? scope !== originalScope ||
      glass.theme !== original.glass.theme ||
      glass.opacity !== original.glass.opacity ||
      glass.blur !== original.glass.blur ||
      glass.shadow !== original.glass.shadow ||
      density !== originalDensity ||
      (Object.keys(bg) as Array<keyof BgSettings>).some((k) => bg[k] !== original.bg[k])
    : false;

  function handleReset() {
    if (original) {
      if (scope !== originalScope) onScopeChange?.(originalScope);
      onChangeGlass({ theme: original.glass.theme, opacity: original.glass.opacity, blur: original.glass.blur, shadow: original.glass.shadow });
      onChangeBg({ ...original.bg });
      onChangeDensity?.(originalDensity);
    }
  }

  // Opens the current board (same dashboard page) in a new browser tab.
  function handleOpenInNewTab() {
    if (typeof window === "undefined") return;
    window.open(window.location.href, "_blank", "noopener,noreferrer");
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30"
          onClick={() => onClose(true)}
        />
      )}
      <div
        className="fixed top-0 right-0 h-full z-40 w-80 max-w-full flex flex-col transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{
          transform: open ? "translateX(0)" : "translateX(100%)",
          background: glassTheme.panelBg,
          borderLeft: `1px solid ${glassTheme.panelBorder}`,
          boxShadow: `-8px 0 32px rgba(0,0,0,${glassTheme.shadowValue * 0.5})`,
        }}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${glassTheme.dividerColor}` }}>
          <h2 className="text-[14px] font-semibold" style={{ color: glassTheme.panelText }}>Appearance</h2>
          <button
            onClick={() => onClose(true)}
            className="p-1.5 rounded-lg transition-colors"
            style={{ color: glassTheme.panelTextMuted }}
            onMouseEnter={(e) => e.currentTarget.style.color = glassTheme.panelText}
            onMouseLeave={(e) => e.currentTarget.style.color = glassTheme.panelTextMuted}
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6 custom-scrollbar">
          {onScopeChange && (
            <div>
              <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-3" style={{ color: glassTheme.panelTextSecondary }}>Apply to</h3>
              <div role="radiogroup" aria-label="Apply appearance to" className="flex gap-1 p-1 rounded-xl" style={{ background: glassTheme.panelInputBg, border: `1px solid ${glassTheme.panelInputBorder}` }}>
                {([["global", "All dashboards"], ["dashboard", dashboardName]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={scope === value}
                    data-testid={`appearance-scope-${value}`}
                    onClick={() => onScopeChange(value)}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg text-[12px] font-medium truncate cursor-pointer transition-colors"
                    style={{
                      background: scope === value ? "rgba(59,130,246,0.18)" : "transparent",
                      color: scope === value ? (glassTheme.isLight ? "#1d4ed8" : "#93bbfd") : glassTheme.panelTextSecondary,
                    }}
                    title={value === "dashboard" ? `Only "${dashboardName}" uses these settings` : "Every dashboard without its own appearance"}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] mt-1.5" style={{ color: glassTheme.panelTextMuted }}>
                {scope === "dashboard"
                  ? `"${dashboardName}" has its own look. Choose All dashboards to go back to the shared one.`
                  : "Dashboards without their own look use these settings."}
              </p>
            </div>
          )}

          {/* Background Section */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-3" style={{ color: glassTheme.panelTextSecondary }}>Background</h3>
            <BackgroundPickerInline value={bg} onChange={onChangeBg} glassTheme={glassTheme} />
          </div>

          {/* Theme */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-3" style={{ color: glassTheme.panelTextSecondary }}>Theme</h3>
            <div className="flex gap-2">
              <button
                onClick={() => onChangeGlass({ theme: "glass-dark" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: glass.theme === "glass-dark" ? "rgba(59,130,246,0.15)" : glassTheme.panelInputBg,
                  borderColor: glass.theme === "glass-dark" ? "rgba(59,130,246,0.3)" : glassTheme.panelInputBorder,
                  color: glass.theme === "glass-dark" ? (glassTheme.isLight ? "#1d4ed8" : "#93bbfd") : glassTheme.panelTextSecondary,
                }}
              >
                <MoonIcon className="w-4 h-4" />
                <span className="text-[12px] font-medium">Dark</span>
              </button>
              <button
                onClick={() => onChangeGlass({ theme: "glass-light" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: glass.theme === "glass-light" ? "rgba(59,130,246,0.15)" : glassTheme.panelInputBg,
                  borderColor: glass.theme === "glass-light" ? "rgba(59,130,246,0.3)" : glassTheme.panelInputBorder,
                  color: glass.theme === "glass-light" ? (glassTheme.isLight ? "#1d4ed8" : "#93bbfd") : glassTheme.panelTextSecondary,
                }}
              >
                <SunIcon className="w-4 h-4" />
                <span className="text-[12px] font-medium">Light</span>
              </button>
            </div>
          </div>

          {/* Opacity */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }}>Opacity</h3>
              <span className="text-[11px] tabular-nums" style={{ color: glassTheme.panelTextSecondary }}>{glass.opacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={95}
              value={glass.opacity}
              onChange={(e) => onChangeGlass({ opacity: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: filledTrack(glassTheme, (glass.opacity / 95)),
              }}
            />
          </div>

          {/* Blur */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }} title="Frost behind cards, buttons and the search bar">Glass blur</h3>
              <span className="text-[11px] tabular-nums" style={{ color: glassTheme.panelTextSecondary }}>{glass.blur}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={glass.blur}
              aria-label="Glass blur"
              onChange={(e) => onChangeGlass({ blur: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: filledTrack(glassTheme, (glass.blur / 40)),
              }}
            />
            <p className="text-[10px] mt-1.5" style={{ color: glassTheme.panelTextMuted }}>
              Frosts the background behind cards and the search bar. To blur the whole image, use Background Blur above.
            </p>
          </div>

          {/* Shadow */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }}>Shadow</h3>
              <span className="text-[11px] tabular-nums" style={{ color: glassTheme.panelTextSecondary }}>{glass.shadow}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={glass.shadow}
              onChange={(e) => onChangeGlass({ shadow: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: filledTrack(glassTheme, (glass.shadow / 100)),
              }}
            />
          </div>

          {/* Density */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }}>Density</h3>
              <span className="text-[11px] tabular-nums" style={{ color: glassTheme.panelTextSecondary }}>{densityLabel(density)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={DENSITY_LEVELS.length - 1}
              step={1}
              value={density}
              data-testid="density-control"
              aria-label="Density"
              onChange={(e) => onChangeDensity?.(Number(e.target.value) as Density)}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: filledTrack(glassTheme, density / (DENSITY_LEVELS.length - 1)),
              }}
            />
            <div className="flex justify-between mt-1.5">
              <span className="text-[10px]" style={{ color: glassTheme.panelTextMuted }}>Loose</span>
              <span className="text-[10px]" style={{ color: glassTheme.panelTextMuted }}>Nearly touching</span>
            </div>
            <p className="text-[10px] mt-1.5" style={{ color: glassTheme.panelTextMuted }}>
              Scales gaps between cards and links. Type size stays the same.
            </p>
          </div>

          {/* Board section: open this board in another tab, or pull in bookmarks */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-3" style={{ color: glassTheme.panelTextSecondary }}>Board</h3>
            <div className="space-y-2">
              {isNewTabContext && (
                <button
                  type="button"
                  data-testid="open-in-new-tab"
                  onClick={handleOpenInNewTab}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer"
                  style={{
                    borderColor: glassTheme.panelInputBorder,
                    background: glassTheme.panelInputBg,
                    color: glassTheme.panelText,
                  }}
                >
                  <ExternalLinkIcon className="w-4 h-4 shrink-0" />
                  <span className="text-[12px] font-medium">Open in new tab</span>
                </button>
              )}
              <a
                href="/import"
                data-testid="import-bookmarks"
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  borderColor: glassTheme.panelInputBorder,
                  background: glassTheme.panelInputBg,
                  color: glassTheme.panelText,
                }}
              >
                <ImportIcon className="w-4 h-4 shrink-0" />
                <span className="text-[12px] font-medium">Import bookmarks</span>
              </a>
            </div>
          </div>

          {/* Cancel changes */}
          {hasChanges && (
            <button
              onClick={handleReset}
              className="w-full py-2.5 rounded-xl text-[12px] font-medium transition-colors"
              style={{
                background: glassTheme.panelInputBg,
                color: glassTheme.panelTextSecondary,
                border: `1px solid ${glassTheme.panelInputBorder}`,
              }}
            >
              Cancel All Changes
            </button>
          )}

          <a
            href="/extension/connect"
            data-testid="manage-extension"
            className="block w-full py-2.5 rounded-xl text-[12px] font-medium text-center"
            style={{ color: glassTheme.panelTextSecondary, border: `1px solid ${glassTheme.panelInputBorder}` }}
          >
            Browser extension · connected browsers
          </a>
        </div>
      </div>
    </>
  );
}

function BackgroundPickerInline({
  value,
  onChange,
  glassTheme,
}: {
  value: BgSettings;
  onChange: (patch: Partial<BgSettings>) => void;
  glassTheme: GlassTheme;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [original, setOriginal] = useState(value);
  const { backgroundImage, backgroundOverlayOpacity: overlay, backgroundBlur: blur, backgroundTintStrength: tint } = value;

  return (
    <>
      <button
        type="button"
        aria-expanded={pickerOpen}
        data-testid="toggle-background-picker"
        onClick={() => {
          if (!pickerOpen) setOriginal(value);
          setPickerOpen((o) => !o);
        }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer"
        style={{
          borderColor: glassTheme.panelInputBorder,
          background: glassTheme.panelInputBg,
        }}
      >
        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0" style={{ background: glassTheme.panelInputBg }}>
          {backgroundImage ? (
            <img src={backgroundImage} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center" style={{ color: glassTheme.panelTextSecondary }}>
              <ImageIcon className="w-4 h-4" />
            </div>
          )}
        </div>
        <div className="flex-1 text-left">
          <span className="text-[12px] block" style={{ color: glassTheme.panelText }}>{pickerOpen ? "Hide background options" : "Change Background"}</span>
          <span className="text-[10px]" style={{ color: glassTheme.panelTextSecondary }}>
            {overlay === 0 ? "No darken/lighten" : overlay > 0 ? `+${overlay}% darken` : `${overlay}% lighten`}
            {blur > 0 ? ` · ${blur}px blur` : ""}
            {tint > 0 ? ` · ${tint}% tint` : ""}
          </span>
        </div>
        <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0 transition-transform duration-200" style={{ color: glassTheme.panelTextSecondary, transform: pickerOpen ? "rotate(180deg)" : undefined }} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {pickerOpen && (
        <div className="mt-4 animate-fade-in" data-testid="background-picker">
          <BackgroundPicker
            value={value}
            original={original}
            glassTheme={glassTheme}
            onChange={onChange}
            onCancel={() => {
              onChange(original);
              setPickerOpen(false);
            }}
          />
        </div>
      )}
    </>
  );
}
