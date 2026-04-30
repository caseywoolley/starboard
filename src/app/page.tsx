"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Responsive,
  useContainerWidth,
  type Layout,
  type LayoutItem,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import { PlusIcon, ImageIcon } from "@/components/icons";
import { CollectionCard } from "@/components/collection-card";
import { BackgroundPicker } from "@/components/background-picker";
import type { DisplaySettings, LayoutPosition } from "@/types";

import "react-grid-layout/css/styles.css";

type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  displaySettings: DisplaySettings;
  layoutPosition: LayoutPosition | null;
};

type Settings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
};

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

const COLS: Record<string, number> = { lg: 6, md: 4, sm: 3, xs: 2, xxs: 1 };
const BREAKPOINTS: Record<string, number> = { lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 };
const ROW_HEIGHT = 80;

function defaultLayoutItem(id: string, index: number): LayoutItem {
  return {
    i: id,
    x: (index * 2) % 6,
    y: Math.floor((index * 2) / 6) * 2,
    w: 2,
    h: 3,
    minW: 1,
    minH: 2,
  };
}

export default function Home() {
  const [collections, setCollections] = useState<SmartCollection[]>([]);
  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 40 });
  const [loading, setLoading] = useState(true);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width, containerRef, mounted } = useContainerWidth();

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

  const collectionLayouts: LayoutItem[] = collections.map((col, i) => {
    if (col.layoutPosition) {
      return {
        i: col.id,
        ...col.layoutPosition,
        minW: 1,
        minH: 2,
      };
    }
    return defaultLayoutItem(col.id, i);
  });

  const persistLayouts = useCallback(
    (layout: Layout) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const updates = layout
          .map((l) => ({
            id: l.i,
            layoutPosition: { x: l.x, y: l.y, w: l.w, h: l.h },
          }));

        if (updates.length > 0) {
          fetch("/api/collections/layout", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ layouts: updates }),
          });
        }

        setCollections((prev) =>
          prev.map((col) => {
            const updated = updates.find((u) => u.id === col.id);
            return updated ? { ...col, layoutPosition: updated.layoutPosition } : col;
          })
        );
      }, 500);
    },
    []
  );

  const bgReady = !loading;
  const bgImage = bgReady ? (settings.backgroundImage || DEFAULT_BG) : null;
  const overlayOpacity = (settings.backgroundOverlayOpacity ?? 40) / 100;

  return (
    <div className="relative w-full min-h-screen" style={{ background: "var(--sb-bg-deep)" }}>
      {/* Background image — fades in after settings load */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-700 ease-out"
        style={{
          backgroundImage: bgImage ? `url(${bgImage})` : "none",
          opacity: bgImage ? 1 : 0,
        }}
      />
      {/* Dark overlay */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{ background: `rgba(0, 0, 0, ${overlayOpacity})` }}
      />

      {/* Content */}
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Top bar */}
        <header className="glass bg-white/5 backdrop-blur-sm flex items-center justify-between px-8 py-4 mx-6 mt-4 rounded-2xl">
          <span
            className="text-[22px] font-normal text-white/80 tracking-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Starboard
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowBgPicker(true)}
              className="glass-button bg-white/10 backdrop-blur-sm rounded-full w-10 h-10 flex items-center justify-center text-white/50 hover:text-white/80 transition-colors"
              title="Change background"
            >
              <ImageIcon className="w-4.5 h-4.5" />
            </button>
            <a
              href="/search"
              className="glass-button bg-white/10 backdrop-blur-sm rounded-full w-10 h-10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
              title="New collection"
            >
              <PlusIcon className="w-5 h-5" />
            </a>
          </div>
        </header>

        {/* Collection grid */}
        <main className="flex-1 px-8 pt-4 pb-8" ref={containerRef}>
          {loading ? (
            <div className="flex items-center justify-center h-[60vh]">
              <span className="text-[14px] text-white/30">Loading...</span>
            </div>
          ) : collections.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[60vh] animate-fade-in">
              <a
                href="/search"
                className="glass-button bg-white/10 backdrop-blur-sm rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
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
          ) : mounted ? (
            <Responsive
              className="collection-grid"
              width={width}
              layouts={{ lg: collectionLayouts }}
              breakpoints={BREAKPOINTS}
              cols={COLS}
              rowHeight={ROW_HEIGHT}
              margin={[16, 16] as const}
              containerPadding={[0, 0] as const}
              onLayoutChange={(layout) => persistLayouts(layout)}
              dragConfig={{ handle: ".collection-drag-handle" }}
              resizeConfig={{ handles: ["se"] }}
              positionStrategy={absoluteStrategy}
            >
              {collections.map((col) => (
                <div key={col.id} className="collection-grid-item">
                  <CollectionCard
                    collection={{
                      id: col.id,
                      name: col.name,
                      displaySettings:
                        typeof col.displaySettings === "string"
                          ? JSON.parse(col.displaySettings as unknown as string)
                          : col.displaySettings,
                    }}
                    onEdit={(id) => {
                      window.location.href = `/search?edit=${id}`;
                    }}
                  />
                </div>
              ))}
            </Responsive>
          ) : null}
        </main>
      </div>

      {/* Background picker modal */}
      {showBgPicker && (
        <BackgroundPicker
          currentImage={settings.backgroundImage}
          currentOpacity={settings.backgroundOverlayOpacity}
          onSave={(image, opacity) => {
            setSettings({ backgroundImage: image, backgroundOverlayOpacity: opacity });
            setShowBgPicker(false);
          }}
          onClose={() => setShowBgPicker(false)}
        />
      )}
    </div>
  );
}
