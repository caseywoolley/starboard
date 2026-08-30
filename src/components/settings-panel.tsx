"use client";

import { useState } from "react";
import { ImageIcon, XIcon, SunIcon, MoonIcon } from "@/components/icons";
import { BackgroundPicker } from "@/components/background-picker";
import type { GlassTheme } from "@/lib/glass-theme";

type GlassSettings = {
  theme: "glass-dark" | "glass-light";
  opacity: number;
  blur: number;
  shadow: number;
};

type BgSettings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur?: number;
};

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
}: SettingsPanelProps) {
  const hasChanges = original
    ? glass.theme !== original.glass.theme ||
      glass.opacity !== original.glass.opacity ||
      glass.blur !== original.glass.blur ||
      glass.shadow !== original.glass.shadow ||
      bg.backgroundImage !== original.bg.backgroundImage ||
      bg.backgroundOverlayOpacity !== original.bg.backgroundOverlayOpacity ||
      (bg.backgroundBlur ?? 0) !== (original.bg.backgroundBlur ?? 0)
    : false;

  function handleReset() {
    if (original) {
      onChangeGlass({ theme: original.glass.theme, opacity: original.glass.opacity, blur: original.glass.blur, shadow: original.glass.shadow });
      onChangeBg({ backgroundImage: original.bg.backgroundImage, backgroundOverlayOpacity: original.bg.backgroundOverlayOpacity, backgroundBlur: original.bg.backgroundBlur ?? 0 });
    }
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
        className="fixed top-0 right-0 h-full z-40 w-80 max-w-full flex flex-col transition-transform duration-300 ease-out"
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
          {/* Background Section */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-3" style={{ color: glassTheme.panelTextSecondary }}>Background</h3>
            <BackgroundPickerInline
              currentImage={bg.backgroundImage}
              currentOpacity={bg.backgroundOverlayOpacity}
              currentBlur={(bg as any).backgroundBlur ?? 0}
              onChange={(image, opacity, blur) => 
                onChangeBg({ 
                  backgroundImage: image, 
                  backgroundOverlayOpacity: opacity, 
                  backgroundBlur: blur 
                } as any)
              }
              onOpenPicker={() => {}}
              glassTheme={glassTheme}
            />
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
                  color: glass.theme === "glass-dark" ? "#93bbfd" : glassTheme.panelTextMuted,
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
                  color: glass.theme === "glass-light" ? "#93bbfd" : glassTheme.panelTextMuted,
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
              <span className="text-[11px]" style={{ color: glassTheme.panelTextMuted }}>{glass.opacity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              value={glass.opacity}
              onChange={(e) => onChangeGlass({ opacity: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${((glass.opacity - 20) / 75) * 100}%, ${glassTheme.panelInputBg} ${((glass.opacity - 20) / 75) * 100}%)`,
              }}
            />
          </div>

          {/* Blur */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }}>Blur</h3>
              <span className="text-[11px]" style={{ color: glassTheme.panelTextMuted }}>{glass.blur}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={glass.blur}
              onChange={(e) => onChangeGlass({ blur: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${(glass.blur / 40) * 100}%, ${glassTheme.panelInputBg} ${(glass.blur / 40) * 100}%)`,
              }}
            />
          </div>

          {/* Shadow */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: glassTheme.panelTextSecondary }}>Shadow</h3>
              <span className="text-[11px]" style={{ color: glassTheme.panelTextMuted }}>{glass.shadow}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={glass.shadow}
              onChange={(e) => onChangeGlass({ shadow: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${(glass.shadow / 100) * 100}%, ${glassTheme.panelInputBg} ${(glass.shadow / 100) * 100}%)`,
              }}
            />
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
        </div>
      </div>
    </>
  );
}

function BackgroundPickerInline({
  currentImage,
  currentOpacity,
  currentBlur = 0,
  onChange,
  onOpenPicker,
  glassTheme,
}: {
  currentImage: string | null;
  currentOpacity: number;
  currentBlur?: number;
  onChange: (image: string | null, opacity: number, blur: number) => void;
  onOpenPicker: () => void;
  glassTheme: GlassTheme;
}) {
  const [localPickerOpen, setLocalPickerOpen] = useState(false);
  const originalRef = useState({ image: currentImage, opacity: currentOpacity, blur: currentBlur });

  return (
    <>
      <button
        onClick={() => {
          originalRef[1]({ image: currentImage, opacity: currentOpacity, blur: currentBlur });
          setLocalPickerOpen(true);
        }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors"
        style={{
          borderColor: glassTheme.panelInputBorder,
          background: glassTheme.panelInputBg,
        }}
      >
        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0" style={{ background: glassTheme.panelInputBg }}>
          {currentImage ? (
            <img src={currentImage} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center" style={{ color: glassTheme.panelTextMuted }}>
              <ImageIcon className="w-4 h-4" />
            </div>
          )}
        </div>
        <div className="flex-1 text-left">
          <span className="text-[12px] block" style={{ color: glassTheme.panelText }}>Change Background</span>
          <span className="text-[10px]" style={{ color: glassTheme.panelTextMuted }}>
            {currentOpacity === 0 ? "No tint" : currentOpacity > 0 ? `+${currentOpacity}% darken` : `${currentOpacity}% lighten`}
            {currentBlur > 0 ? ` · ${currentBlur}px blur` : ""}
          </span>
        </div>
      </button>
      {localPickerOpen && (
        <BackgroundPicker
          currentImage={currentImage}
          currentOpacity={currentOpacity}
          currentBlur={currentBlur}
          onChange={(image, opacity, blur) => onChange(image, opacity, blur)}
          onCancel={() => {
            onChange(originalRef[0].image, originalRef[0].opacity, originalRef[0].blur);
            setLocalPickerOpen(false);
          }}
          onClose={() => setLocalPickerOpen(false)}
        />
      )}
    </>
  );
}
