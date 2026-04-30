"use client";

import { useState } from "react";
import { XIcon } from "./icons";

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
  onSave,
  onClose,
}: {
  currentImage: string | null;
  currentOpacity: number;
  onSave: (image: string | null, opacity: number) => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(currentImage ?? "");
  const [opacity, setOpacity] = useState(currentOpacity);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        backgroundImage: url || null,
        backgroundOverlayOpacity: opacity,
      }),
    });
    onSave(url || null, opacity);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl p-6 animate-scale-in"
        style={{ background: "var(--sb-bg-surface)", border: "1px solid var(--sb-border)" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-[16px] font-semibold text-white/90">Background</h2>
          <button
            onClick={onClose}
            className="text-white/40 hover:text-white/70 transition-colors p-1"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* URL input */}
        <div className="mb-5">
          <label className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">
            Image URL
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste any image URL..."
            className="glass-input w-full rounded-lg px-4 py-2.5 text-[13px]"
          />
        </div>

        {/* Preview */}
        {url && (
          <div className="mb-5 rounded-xl overflow-hidden relative" style={{ height: 160 }}>
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${url})` }}
            />
            <div
              className="absolute inset-0"
              style={{ background: `rgba(0, 0, 0, ${opacity / 100})` }}
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[13px] text-white/70 font-medium">Preview</span>
            </div>
          </div>
        )}

        {/* Opacity slider */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <label className="text-[11px] uppercase tracking-wider text-white/30 font-semibold">
              Overlay Darkness
            </label>
            <span className="text-[12px] text-white/40">{opacity}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={80}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            className="w-full accent-blue-500"
          />
        </div>

        {/* Presets */}
        <div className="mb-6">
          <label className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-3">
            Presets
          </label>
          <div className="grid grid-cols-4 gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => setUrl(preset.url)}
                className="relative rounded-xl overflow-hidden group transition-all"
                style={{
                  height: 80,
                  outline: url === preset.url ? "2px solid var(--sb-accent)" : "2px solid transparent",
                  outlineOffset: 1,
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
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2.5 text-[13px] text-white/50 hover:text-white/80 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-all"
            style={{
              background: "var(--sb-accent)",
              color: "#fff",
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? "Saving..." : "Apply"}
          </button>
        </div>
      </div>
    </div>
  );
}
