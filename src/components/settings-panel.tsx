"use client";

import { useState } from "react";
import type { DisplaySettings } from "@/types";
import { ImageIcon, XIcon, SunIcon, MoonIcon } from "@/components/icons";
import { BackgroundPicker } from "@/components/background-picker";

type Settings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
};

type SettingsPanelProps = {
  open: boolean;
  onClose: () => void;
  display: DisplaySettings;
  onChangeDisplay: (d: Partial<DisplaySettings>) => void;
  settings: Settings;
  onChangeSettings: (s: Partial<Settings>) => void;
  collections: { id: string; name: string; displaySettings: DisplaySettings }[];
  onUpdateAllCollections: (ds: { theme?: "dark" | "light"; opacity?: number }) => void;
};

export function SettingsPanel({
  open,
  onClose,
  display,
  onChangeDisplay,
  settings,
  onChangeSettings,
  collections,
  onUpdateAllCollections,
}: SettingsPanelProps) {
  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30"
          onClick={onClose}
        />
      )}
      <div
        className="fixed top-0 right-0 h-full z-40 w-80 flex flex-col transition-transform duration-300 ease-out"
        style={{
          transform: open ? "translateX(0)" : "translateX(100%)",
          background: "var(--sb-bg-surface)",
          borderLeft: "1px solid var(--sb-border)",
          boxShadow: "-8px 0 32px rgba(0,0,0,0.3)",
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2 className="text-[14px] font-semibold text-white">Settings</h2>
          <button
            onClick={onClose}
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
              currentImage={settings.backgroundImage}
              currentOpacity={settings.backgroundOverlayOpacity}
              onChange={(image, opacity) => onChangeSettings({ backgroundImage: image, backgroundOverlayOpacity: opacity })}
            />
          </div>

          {/* Card Theme */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold mb-3">Card Theme</h3>
            <div className="flex gap-2">
              <button
                onClick={() => onChangeDisplay({ theme: "dark" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: display.theme === "dark" ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.04)",
                  borderColor: display.theme === "dark" ? "rgba(59,130,246,0.3)" : "rgba(255,255,255,0.06)",
                  color: display.theme === "dark" ? "#93bbfd" : "var(--sb-text-tertiary)",
                }}
              >
                <MoonIcon className="w-4 h-4" />
                <span className="text-[12px] font-medium">Dark</span>
              </button>
              <button
                onClick={() => onChangeDisplay({ theme: "light" })}
                className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors"
                style={{
                  background: display.theme === "light" ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.04)",
                  borderColor: display.theme === "light" ? "rgba(59,130,246,0.3)" : "rgba(255,255,255,0.06)",
                  color: display.theme === "light" ? "#93bbfd" : "var(--sb-text-tertiary)",
                }}
              >
                <SunIcon className="w-4 h-4" />
                <span className="text-[12px] font-medium">Light</span>
              </button>
            </div>
          </div>

          {/* Card Opacity */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] uppercase tracking-wider text-white/30 font-semibold">Card Opacity</h3>
              <span className="text-[11px] text-white/40">{display.opacity ?? 75}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              value={display.opacity ?? 75}
              onChange={(e) => onChangeDisplay({ opacity: Number(e.target.value) })}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #3b82f6 ${((display.opacity ?? 75) - 20) / 75 * 100}%, rgba(255,255,255,0.1) ${((display.opacity ?? 75) - 20) / 75 * 100}%)`,
              }}
            />
          </div>

          {/* Apply to all */}
          <div>
            <button
              onClick={() => onUpdateAllCollections({ theme: display.theme, opacity: display.opacity })}
              className="w-full py-2.5 rounded-xl text-[12px] font-medium transition-colors"
              style={{
                background: "rgba(59,130,246,0.12)",
                color: "#93bbfd",
                border: "1px solid rgba(59,130,246,0.2)",
              }}
            >
              Apply Theme & Opacity to All Collections
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function BackgroundPickerInline({
  currentImage,
  currentOpacity,
  onChange,
}: {
  currentImage: string | null;
  currentOpacity: number;
  onChange: (image: string | null, opacity: number) => void;
}) {
  const [localPickerOpen, setLocalPickerOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setLocalPickerOpen(true)}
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
          <span className="text-[10px] text-white/30">{currentOpacity}% overlay</span>
        </div>
      </button>
      {localPickerOpen && (
        <BackgroundPicker
          currentImage={currentImage}
          currentOpacity={currentOpacity}
          onSave={(image, opacity) => {
            onChange(image, opacity);
            setLocalPickerOpen(false);
          }}
          onClose={() => setLocalPickerOpen(false)}
        />
      )}
    </>
  );
}
