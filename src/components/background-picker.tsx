"use client";

import { XIcon } from "./icons";
import { useState } from "react";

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

export function BackgroundPicker({
  currentImage,
  currentOpacity,
  currentBlur = 0,
  onChange,
  onCancel,
  onClose,
}: {
  currentImage: string | null;
  currentOpacity: number;
  currentBlur?: number;
  onChange: (image: string | null, opacity: number, blur: number) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(currentImage ?? "");
  const [opacity, setOpacity] = useState(currentOpacity);
  const [blur, setBlur] = useState(currentBlur);

  const hasChanges =
    url !== (currentImage ?? "") ||
    opacity !== currentOpacity ||
    blur !== currentBlur;

  function handleSelect(newUrl: string) {
    setUrl(newUrl);
    onChange(newUrl, opacity, blur);
  }

  function handleOpacityChange(val: number) {
    setOpacity(val);
    onChange(url || null, val, blur);
  }

  function handleUrlChange(val: string) {
    setUrl(val);
    onChange(val || null, opacity, blur);
  }

  function handleBlurChange(val: number) {
    setBlur(val);
    onChange(url || null, opacity, val);
  }

  function handleCancel() {
    setUrl(currentImage ?? "");
    setOpacity(currentOpacity);
    setBlur(currentBlur);
    onChange(currentImage ?? null, currentOpacity, currentBlur);
    onCancel();
  }

  return (
    <div className="space-y-4">
      {/* URL input */}
      <div>
        <input
          type="text"
          value={url}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder="Paste image URL..."
          className="w-full rounded-lg px-3 py-2 text-[12px] bg-white/5 border border-white/10 text-white/90 placeholder:text-white/30 outline-none focus:border-white/20 transition-colors"
        />
      </div>

      {/* Darkness / Lightness slider (signed) — center is neutral */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] text-white/40">Darkness / Lightness</span>
          <span className="text-[11px] text-white/40">
            {opacity === 0 ? "0" : opacity > 0 ? `+${opacity}` : opacity}%
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={opacity}
          onChange={(e) => handleOpacityChange(Number(e.target.value))}
          className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(to right, #fff 0%, rgba(255,255,255,0.25) 48%, #3b82f6 52%, #3b82f6 100%)`,
          }}
        />
        <div className="flex justify-between text-[9px] text-white/35 mt-0.5">
          <span>Lighten</span>
          <span className="text-white/20">0</span>
          <span>Darken</span>
        </div>
      </div>

      {/* Background Blur slider */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] text-white/40">Background Blur</span>
          <span className="text-[11px] text-white/40">{blur}px</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          step={1}
          value={blur}
          onChange={(e) => handleBlurChange(Number(e.target.value))}
          className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(to right, #3b82f6 ${(blur / 40) * 100}%, rgba(255,255,255,0.1) ${(blur / 40) * 100}%)`,
          }}
        />
      </div>

      {/* Presets */}
      <div className="grid grid-cols-4 gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            onClick={() => handleSelect(preset.url)}
            className="relative rounded-xl overflow-hidden group transition-all"
            style={{
              height: 70,
              border: url === preset.url ? "2px solid var(--sb-accent)" : "2px solid transparent",
            }}
          >
            <div
              className="absolute inset-0 bg-cover bg-center group-hover:scale-110 transition-transform duration-300"
              style={{ backgroundImage: `url(${preset.url.replace("w=1920", "w=400")})` }}
            />
            <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />
            <span className="absolute bottom-1.5 left-2 text-[10px] text-white/80 font-medium">
              {preset.label}
            </span>
          </button>
        ))}
      </div>

      {/* Cancel */}
      {hasChanges && (
        <button
          onClick={handleCancel}
          className="w-full py-2 rounded-lg text-[11px] font-medium transition-colors"
          style={{
            background: "rgba(255,255,255,0.06)",
            color: "var(--sb-text-secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          Cancel Background Changes
        </button>
      )}
    </div>
  );
}

export function BackgroundPickerModal({
  currentImage,
  currentOpacity,
  onChange,
  onCancel,
  onClose,
}: {
  currentImage: string | null;
  currentOpacity: number;
  onChange: (image: string | null, opacity: number) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl p-6 animate-scale-in" style={{ background: "var(--sb-bg-surface)", border: "1px solid var(--sb-border)" }}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-[16px] font-semibold text-white/90">Background</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white/70 transition-colors p-1">
            <XIcon className="w-5 h-5" />
          </button>
        </div>
        <BackgroundPicker
          currentImage={currentImage}
          currentOpacity={currentOpacity}
          onChange={onChange}
          onCancel={onCancel}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
