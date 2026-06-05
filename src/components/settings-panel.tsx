"use client";

import { useState } from "react";
import { ImageIcon, XIcon, SunIcon, MoonIcon } from "@/components/icons";
import { BackgroundPicker } from "@/components/background-picker";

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
      bg.backgroundOverlayOpacity !== original.bg.backgroundOverlayOpacity
    : false;

  function handleReset() {
    if (original) {
      onChangeGlass({ theme: original.glass.theme, opacity: original.glass.opacity, blur: original.glass.blur, shadow: original.glass.shadow });
      onChangeBg({ backgroundImage: original.bg.backgroundImage, backgroundOverlayOpacity: original.bg.backgroundOverlayOpacity });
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
        className="fixed top-0 right-0 h-full z-40 w-80 flex flex-col transition-transform duration-300 ease-out"
        style={{
          transform: open ? "translateX(0)" : "translateX(100%)",
          background: "var(--sb-bg-surface)",
          borderLeft: "1px solid var(--sb-border)",
          boxShadow: "-8px 0 32px rgba(0,0,0,0.2)",
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2 className="text-[14px] font-semibold text-white">Appearance</h2>
          <button
            onClick={() => onClose(true)}
            className="p-1.5 rounded-lg text-white/40 hover:text-white/70 hover:bg-white/5 transition-colors"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Background Section */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold mb-3">Background</h3>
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
            />
          </div>

          {/* Theme */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold mb-3">Theme</h3>
            <div className="flex gap-2">
              <button
                onClick={() => onChangeGlass({ theme: "glass-dark" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: glass.theme === "glass-dark" ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.04)",
                  borderColor: glass.theme === "glass-dark" ? "rgba(59,130,246,0.3)" : "rgba(255,255,255,0.06)",
                  color: glass.theme === "glass-dark" ? "#93bbfd" : "var(--sb-text-tertiary)",
                }}
              >
                <MoonIcon className="w-4 h-4" />
                <span className="text-[12px] font-medium">Dark</span>
              </button>
              <button
                onClick={() => onChangeGlass({ theme: "glass-light" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: glass.theme === "glass-light" ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.04)",
                  borderColor: glass.theme === "glass-light" ? "rgba(59,130,246,0.3)" : "rgba(255,255,255,0.06)",
                  color: glass.theme === "glass-light" ? "#93bbfd" : "var(--sb-text-tertiary)",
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
              <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold">Opacity</h3>
              <span className="text-[11px] text-white/40">{glass.opacity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              value={glass.opacity}
              onChange={(e) => onChangeGlass({ opacity: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${((glass.opacity - 20) / 75) * 100}%, rgba(255,255,255,0.1) ${((glass.opacity - 20) / 75) * 100}%)`,
              }}
            />
          </div>

          {/* Blur */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold">Blur</h3>
              <span className="text-[11px] text-white/40">{glass.blur}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={glass.blur}
              onChange={(e) => onChangeGlass({ blur: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${(glass.blur / 40) * 100}%, rgba(255,255,255,0.1) ${(glass.blur / 40) * 100}%)`,
              }}
            />
          </div>

          {/* Shadow */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold">Shadow</h3>
              <span className="text-[11px] text-white/40">{glass.shadow}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={glass.shadow}
              onChange={(e) => onChangeGlass({ shadow: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${(glass.shadow / 100) * 100}%, rgba(255,255,255,0.1) ${(glass.shadow / 100) * 100}%)`,
              }}
            />
          </div>

          {/* Cancel changes */}
          {hasChanges && (
            <button
              onClick={handleReset}
              className="w-full py-2.5 rounded-xl text-[12px] font-medium transition-colors"
              style={{
                background: "rgba(255,255,255,0.06)",
                color: "var(--sb-text-secondary)",
                border: "1px solid rgba(255,255,255,0.08)",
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
}: {
  currentImage: string | null;
  currentOpacity: number;
  currentBlur?: number;
  onChange: (image: string | null, opacity: number, blur: number) => void;
  onOpenPicker: () => void;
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
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/8 transition-colors"
      >
        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-white/10">
          {currentImage ? (
            <img src={currentImage} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <ImageIcon className="w-4 h-4 text-white/30" />
            </div>
          )}
        </div>
        <div className="flex-1 text-left">
          <span className="text-[12px] text-white/70 block">Change Background</span>
          <span className="text-[10px] text-white/30">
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
