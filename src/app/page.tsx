"use client";

import { useState, useEffect } from "react";
import { PlusIcon } from "@/components/icons";
import { CollectionCard } from "@/components/collection-card";
import type { DisplaySettings } from "@/types";

type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  displaySettings: DisplaySettings;
  layoutPosition: { x: number; y: number; w: number; h: number } | null;
};

type Settings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
};

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

export default function Home() {
  const [collections, setCollections] = useState<SmartCollection[]>([]);
  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 40 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/collections").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]).then(([colData, settingsData]) => {
      setCollections(colData.collections ?? []);
      setSettings({
        backgroundImage: settingsData.backgroundImage,
        backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 40,
      });
      setLoading(false);
    });
  }, []);

  const bgImage = settings.backgroundImage || DEFAULT_BG;
  const overlayOpacity = (settings.backgroundOverlayOpacity ?? 40) / 100;

  return (
    <div className="relative w-full min-h-screen overflow-hidden">
      {/* Background image */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${bgImage})` }}
      />

      {/* Dark overlay */}
      <div
        className="fixed inset-0"
        style={{ background: `rgba(0, 0, 0, ${overlayOpacity})` }}
      />

      {/* Content */}
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Top bar — minimal, just branding */}
        <header className="flex items-center justify-between px-8 py-5">
          <span
            className="text-[22px] font-normal text-white/80 tracking-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Starboard
          </span>
          <div className="flex items-center gap-3">
            <a
              href="/search"
              className="glass-button rounded-full w-10 h-10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
              title="Add collection"
            >
              <PlusIcon className="w-5 h-5" />
            </a>
          </div>
        </header>

        {/* Collection grid */}
        <main className="flex-1 px-8 pb-8">
          {loading ? (
            <div className="flex items-center justify-center h-[60vh]">
              <span className="text-[14px] text-white/30">Loading...</span>
            </div>
          ) : collections.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[60vh] animate-fade-in">
              <a
                href="/search"
                className="glass-button rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
              >
                <PlusIcon className="w-8 h-8 text-white/50" />
              </a>
              <p className="text-[14px] text-white/40 font-medium">
                Create your first collection
              </p>
              <p className="text-[12px] text-white/25 mt-1">
                Search your links and save as a collection
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 stagger">
              {collections.map((col) => (
                <CollectionCard
                  key={col.id}
                  collection={{
                    id: col.id,
                    name: col.name,
                    displaySettings: typeof col.displaySettings === "string"
                      ? JSON.parse(col.displaySettings as unknown as string)
                      : col.displaySettings,
                  }}
                  onEdit={(id) => {
                    window.location.href = `/search?edit=${id}`;
                  }}
                />
              ))}

              {/* Add collection card */}
              <a
                href="/search"
                className="glass rounded-2xl flex flex-col items-center justify-center min-h-[160px] hover:bg-white/8 transition-all group"
              >
                <PlusIcon className="w-6 h-6 text-white/25 group-hover:text-white/50 transition-colors" />
                <span className="text-[11px] text-white/20 mt-2 group-hover:text-white/40 transition-colors">
                  New collection
                </span>
              </a>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
