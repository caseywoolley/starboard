"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  ReactGridLayout,
  useContainerWidth,
  type Layout,
  type LayoutItem,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import {
  SearchIcon, XIcon, ImageIcon, GridIcon, ListIcon, ExternalLinkIcon, EyeIcon, SettingsIcon,
} from "@/components/icons";
import { CollectionCard } from "@/components/collection-card";
import { SettingsPanel } from "@/components/settings-panel";
import type { DisplaySettings, FilterRules, LayoutPosition, Link, LinkSource } from "@/types";

import "react-grid-layout/css/styles.css";

type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  filterRules?: FilterRules;
  displaySettings: DisplaySettings;
  layoutPosition: LayoutPosition | null;
};

type Settings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  theme?: "glass-dark" | "glass-light";
  glassOpacity?: number;
  glassBlur?: number;
};

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

const GRID_MARGIN = 16;
const COL_UNIT = 64;
const REFERENCE_COLS = 24;
const ROW_HEIGHT = 80;

const defaultDisplay: DisplaySettings = {
  viewMode: "list",
  showFavicon: true,
  showTitle: true,
  showDescription: false,
  showRating: false,
  showDates: false,
  showVisitCount: false,
  showSource: false,
  faviconSize: "sm",
};

const defaultFilters: FilterRules = {
  textQuery: "",
  tags: [],
  sources: [],
  sort: { field: "date_captured", direction: "desc" },
};

const sortOptions = [
  { value: "date_captured", label: "Date Added" },
  { value: "last_visited", label: "Last Visited" },
  { value: "visit_count", label: "Visit Count" },
  { value: "title", label: "Title" },
];

const sourceOptions: { value: LinkSource; label: string }[] = [
  { value: "manual", label: "Manual" },
  { value: "extension", label: "Extension" },
  { value: "api", label: "API" },
  { value: "import_twitter", label: "Twitter" },
  { value: "import_reddit", label: "Reddit" },
];

const LIST_FAV_SIZES = { sm: 20, md: 28, lg: 36 } as const;
const CARD_FAV_SIZES = { sm: 18, md: 24, lg: 32 } as const;

function getFaviconUrl(url: string, size: number = 32): string {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=${size}`;
  } catch {
    return "";
  }
}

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
  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  const [loading, setLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [pendingGlass, setPendingGlass] = useState<{ theme: "glass-dark" | "glass-light"; opacity: number; blur: number; shadow: number }>({ theme: "glass-dark", opacity: 75, blur: 20, shadow: 30 });
  const [pendingBg, setPendingBg] = useState<{ backgroundImage: string | null; backgroundOverlayOpacity: number }>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  const [originalSettings, setOriginalSettings] = useState<{ glass: typeof pendingGlass; bg: typeof pendingBg } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width, containerRef } = useContainerWidth();
  const gridWidthRef = useRef(width);
  if (width > 0) gridWidthRef.current = width;
  const gridWidth = width > 0 ? width : gridWidthRef.current;

  const [searchMode, setSearchMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchFilters, setSearchFilters] = useState<FilterRules>(defaultFilters);
  const [searchDisplay, setSearchDisplay] = useState<DisplaySettings>(defaultDisplay);
  const [searchResults, setSearchResults] = useState<Link[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [showSave, setShowSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const gridCols = gridWidth > 0
    ? Math.max(4, Math.floor((gridWidth - GRID_MARGIN) / COL_UNIT))
    : REFERENCE_COLS;
  const gridColsRef = useRef(gridCols);
  gridColsRef.current = gridCols;

  useEffect(() => {
    Promise.all([
      fetch("/api/collections").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]).then(([colData, settingsData]) => {
      const themeStr = settingsData.theme ?? "glass-dark";
      const themeVal = (themeStr === "glass-light" ? "glass-light" : "glass-dark") as "glass-dark" | "glass-light";
      setCollections(colData.collections ?? []);
      setSettings({
        backgroundImage: settingsData.backgroundImage,
        backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 55,
        theme: themeStr,
        glassOpacity: settingsData.glassOpacity ?? 75,
        glassBlur: settingsData.glassBlur ?? 20,
      });
      setPendingGlass({ theme: themeVal, opacity: settingsData.glassOpacity ?? 75, blur: settingsData.glassBlur ?? 20, shadow: settingsData.glassShadow ?? 30 });
      setPendingBg({ backgroundImage: settingsData.backgroundImage, backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 55 });
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    fetch("/api/facets")
      .then((r) => r.json())
      .then((data) => {
        const tags = (data.facets ?? [])
          .filter((f: { type: string }) => f.type === "tag")
          .map((f: { name: string }) => f.name);
        setAvailableTags(tags);
      });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (editId) {
      setEditingId(editId);
      setEditLoading(true);
      fetch(`/api/collections/${editId}`)
        .then((r) => r.json())
        .then((col) => {
          if (col.error) return;
          const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
          const ds = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
          setSearchFilters({ ...defaultFilters, ...fr });
          setSearchDisplay({ ...defaultDisplay, ...ds });
          setCollectionName(col.name ?? "");
          setSearchMode(true);
          setEditLoading(false);
        });
    }
  }, []);

  useEffect(() => {
    if (!searchMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitSearch();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [searchMode]);

  const runSearch = useCallback(async () => {
    if (!searchMode) return;
    setSearchLoading(true);
    const res = await fetch("/api/collections/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filterRules: searchFilters }),
    });
    const data = await res.json();
    setSearchResults(data.links ?? []);
    setSearchLoading(false);
    setHasSearched(true);
  }, [searchFilters, searchMode]);

  useEffect(() => {
    if (!searchMode) return;
    const debounce = setTimeout(runSearch, 200);
    return () => clearTimeout(debounce);
  }, [runSearch, searchMode]);

  async function handleSave() {
    if (!collectionName.trim()) return;
    setSaving(true);

    if (editingId) {
      await fetch(`/api/collections/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: collectionName,
          filterRules: searchFilters,
          displaySettings: searchDisplay,
        }),
      });
    } else {
      await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: collectionName,
          filterRules: searchFilters,
          displaySettings: searchDisplay,
        }),
      });
    }
    setSaving(false);
    exitSearch();
  }

  function exitSearch() {
    setSearchMode(false);
    setEditingId(null);
    setSearchFilters(defaultFilters);
    setSearchDisplay(defaultDisplay);
    setSearchResults([]);
    setCollectionName("");
    setShowSave(false);
    setHasSearched(false);
    setEditLoading(false);
    if (window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  }

  function toggleTag(tag: string) {
    setSearchFilters((f) => ({
      ...f,
      tags: f.tags?.includes(tag)
        ? f.tags.filter((t) => t !== tag)
        : [...(f.tags ?? []), tag],
    }));
  }

  function toggleSource(src: LinkSource) {
    setSearchFilters((f) => ({
      ...f,
      sources: f.sources?.includes(src)
        ? f.sources.filter((s) => s !== src)
        : [...(f.sources ?? []), src],
    }));
  }

  function toggleDisplay(key: keyof Omit<DisplaySettings, "viewMode" | "faviconSize">) {
    setSearchDisplay((d) => ({ ...d, [key]: !d[key] }));
  }

  const collectionLayouts: LayoutItem[] = useMemo(() => collections.map((col, i) => {
    if (col.layoutPosition) {
      const scale = gridCols / REFERENCE_COLS;
      return {
        i: col.id,
        x: Math.round(col.layoutPosition.x * scale),
        y: col.layoutPosition.y,
        w: Math.max(1, Math.round(col.layoutPosition.w * scale)),
        h: col.layoutPosition.h,
        minW: 1,
        minH: 2,
      };
    }
    return {
      i: col.id,
      x: (i * 3) % gridCols,
      y: Math.floor((i * 3) / gridCols) * 3,
      w: Math.min(3, gridCols),
      h: 3,
      minW: 1,
      minH: 2,
    };
  }), [collections, gridCols]);

  const saveLayout = useCallback(
    (layout: Layout) => {
      const scale = gridColsRef.current / REFERENCE_COLS;
      const updates = layout.map((l) => ({
        id: l.i,
        layoutPosition: { x: Math.round(l.x / scale), y: l.y, w: Math.max(1, Math.round(l.w / scale)), h: l.h },
      }));

      setCollections((prev) =>
        prev.map((col) => {
          const updated = updates.find((u) => u.id === col.id);
          return updated ? { ...col, layoutPosition: updated.layoutPosition } : col;
        })
      );

      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        if (updates.length > 0) {
          fetch("/api/collections/layout", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ layouts: updates }),
          });
        }
      }, 300);
    },
    []
  );

  const bgReady = !loading;
  const bgImage = bgReady ? (pendingBg.backgroundImage || settings.backgroundImage || DEFAULT_BG) : null;
  const overlayOpacity = (pendingBg.backgroundOverlayOpacity ?? 40) / 100;
  const glassOpacity = (pendingGlass.opacity ?? 75) / 100;
  const glassBlur = pendingGlass.blur ?? 20;
  const glassShadow = (pendingGlass.shadow ?? 30) / 100;
  const isGlassLight = pendingGlass.theme === "glass-light";
  const glassBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.9})`
    : `rgba(11, 14, 20, ${glassOpacity})`;
  const glassBorder = isGlassLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, glassOpacity * 0.15)})`
    : `rgba(255, 255, 255, ${Math.min(0.12, glassOpacity * 0.16)})`;
  const glassInset = isGlassLight
    ? `inset 0 1px 0 rgba(255, 255, 255, ${glassOpacity * 0.5})`
    : `inset 0 1px 0 rgba(255, 255, 255, ${glassOpacity * 0.06})`;
  const glassText = isGlassLight ? "#1a1a2e" : "#e2e8f0";
  const glassTextSecondary = isGlassLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.6)";
  const glassTextMuted = isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.4)";
  const glassContentBg = isGlassLight ? `rgba(0,0,0,${glassOpacity * 0.04})` : `rgba(255,255,255,${glassOpacity * 0.04})`;
  const glassShadowStyle = isGlassLight
    ? `0 4px 16px rgba(0, 0, 0, ${glassShadow * 0.2}), ${glassInset}`
    : `0 4px 16px rgba(0, 0, 0, ${glassShadow}), ${glassInset}`;
  const glassBtnBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.7})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.7})`;
  const glassBtnText = isGlassLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.5)";
  const glassBtnBorder = isGlassLight
    ? `rgba(0, 0, 0, ${Math.min(0.1, glassOpacity * 0.12)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, glassOpacity * 0.14)})`;
  const cardBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.7})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.7})`;
  const cardHoverBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.85})`
    : `rgba(11, 14, 20, ${glassOpacity + 0.05})`;

  return (
    <div className="relative w-full min-h-screen" style={{ background: "var(--sb-bg-deep)" }}>
      {/* Background image */}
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
        {/* Header */}
        <header className="flex items-center gap-4 px-8 py-4 mx-6 mt-4" style={{ textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>
          {/* Left: Starboard name */}
          <button
            onClick={() => searchMode ? exitSearch() : window.location.href = "/"}
            className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
            style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
          >
            Starboard
          </button>

          {/* Centered search bar */}
          <div className="flex-1 flex justify-center">
              <div className="flex items-center gap-3 rounded-xl px-4 py-3 glass w-full max-w-md" style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder, boxShadow: glassShadowStyle }}>
              <SearchIcon className="w-4 h-4 text-white/50 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchMode ? (searchFilters.textQuery ?? "") : ""}
                onChange={(e) => {
                  if (!searchMode) setSearchMode(true);
                  setSearchFilters((f) => ({ ...f, textQuery: e.target.value }));
                }}
                onFocus={() => {
                  if (!searchMode) setSearchMode(true);
                }}
                placeholder="Search links..."
                className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-white/40"
                style={{ color: glassText }}
              />
              {searchMode && searchFilters.textQuery && (
                <button
                  onClick={() => setSearchFilters((f) => ({ ...f, textQuery: "" }))}
                  className="text-white/40 hover:text-white/70 transition-colors"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: settings button */}
          <button
            onClick={() => {
              if (!showSettings) {
                setOriginalSettings({ glass: { ...pendingGlass }, bg: { ...pendingBg } });
              }
              setShowSettings(!showSettings);
            }}
            className="rounded-full w-10 h-10 flex items-center justify-center transition-colors"
            style={{
              background: glassBtnBg,
              color: glassBtnText,
              borderColor: glassBtnBorder,
              borderWidth: "1px",
              boxShadow: glassShadowStyle,
              backdropFilter: `blur(${glassBlur}px)`,
              WebkitBackdropFilter: `blur(${glassBlur}px)`,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = isGlassLight ? `rgba(255,255,255,${glassOpacity})` : `rgba(11,14,20,${glassOpacity})`; e.currentTarget.style.color = isGlassLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = glassBtnBg; e.currentTarget.style.color = glassBtnText; }}
            title="Settings"
          >
            <SettingsIcon className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* Search mode */}
        {searchMode ? (
          <div className="flex gap-6 px-6 pb-6 flex-1 mt-4">
            {/* Sidebar */}
            <aside
              className="glass w-72 shrink-0 rounded-2xl p-5 space-y-5 self-start sticky top-6"
              style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder, boxShadow: glassShadowStyle }}
            >
              {/* Back to Dashboard */}
              <button
                onClick={exitSearch}
                className="w-full text-left px-3 py-2 rounded-lg text-[13px] text-white/50 hover:text-white/80 hover:bg-white/5 transition-colors"
              >
                &larr; Dashboard
              </button>

              {/* Tags */}
              {availableTags.length > 0 && (
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Tags</span>
                  <div className="flex flex-wrap gap-1.5">
                    {availableTags.map((tag) => (
                      <button
                        key={tag}
                        onClick={() => toggleTag(tag)}
                        className={`toggle-chip ${(searchFilters.tags ?? []).includes(tag) ? "toggle-chip-on" : "toggle-chip-off"}`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Sources */}
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Source</span>
                <div className="flex flex-wrap gap-1.5">
                  {sourceOptions.map((src) => (
                    <button
                      key={src.value}
                      onClick={() => toggleSource(src.value)}
                      className={`toggle-chip ${(searchFilters.sources ?? []).includes(src.value) ? "toggle-chip-on" : "toggle-chip-off"}`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort */}
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Sort</span>
                <div className="flex items-center gap-2">
                  <select
                    value={searchFilters.sort?.field ?? "date_captured"}
                    onChange={(e) =>
                      setSearchFilters((f) => ({
                        ...f,
                        sort: { field: e.target.value as NonNullable<FilterRules["sort"]>["field"], direction: f.sort?.direction ?? "desc" },
                      }))
                    }
                    className="glass-input rounded-lg px-3 py-1.5 text-[12px] flex-1"
                  >
                    {sortOptions.map((opt) => (
                      <option key={opt.value} value={opt.value} style={{ background: "#111620" }}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() =>
                      setSearchFilters((f) => ({
                        ...f,
                        sort: {
                          field: f.sort?.field ?? "date_captured",
                          direction: f.sort?.direction === "asc" ? "desc" : "asc",
                        },
                      }))
                    }
                    className="glass-button bg-white/10 backdrop-blur-sm rounded-lg px-3 py-1.5 text-[12px] text-white/60"
                  >
                    {searchFilters.sort?.direction === "asc" ? "↑" : "↓"}
                  </button>
                </div>
              </div>

              {/* Display toggles */}
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Display</span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["showFavicon", "Favicon"],
                      ["showTitle", "Title"],
                      ["showDescription", "Desc"],
                      ["showRating", "Rating"],
                      ["showDates", "Dates"],
                      ["showVisitCount", "Visits"],
                      ["showSource", "Source"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => toggleDisplay(key)}
                      className={`toggle-chip ${searchDisplay[key] ? "toggle-chip-on" : "toggle-chip-off"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Favicon size */}
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Icon Size</span>
                <div className="flex gap-1.5">
                  {(["sm", "md", "lg"] as const).map((size) => (
                    <button
                      key={size}
                      onClick={() => setSearchDisplay((d) => ({ ...d, faviconSize: size }))}
                      className={`toggle-chip ${(searchDisplay.faviconSize ?? "sm") === size ? "toggle-chip-on" : "toggle-chip-off"}`}
                    >
                      {size === "sm" ? "S" : size === "md" ? "M" : "L"}
                    </button>
                  ))}
                </div>
              </div>

              {/* View mode */}
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">View</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setSearchDisplay((d) => ({ ...d, viewMode: "list" }))}
                    className="p-1.5 rounded-lg transition-colors"
                    style={{
                      background: searchDisplay.viewMode === "list" ? "var(--sb-bg-active)" : "transparent",
                      color: searchDisplay.viewMode === "list" ? "var(--sb-text-primary)" : "var(--sb-text-tertiary)",
                    }}
                  >
                    <ListIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setSearchDisplay((d) => ({ ...d, viewMode: "cards" }))}
                    className="p-1.5 rounded-lg transition-colors"
                    style={{
                      background: searchDisplay.viewMode === "cards" ? "var(--sb-bg-active)" : "transparent",
                      color: searchDisplay.viewMode === "cards" ? "var(--sb-text-primary)" : "var(--sb-text-tertiary)",
                    }}
                  >
                    <GridIcon className="w-4 h-4" />
                  </button>
                  <span className="text-[12px] text-white/30 ml-2">
                    {searchLoading ? "..." : `${searchResults.length} links`}
                  </span>
                </div>
              </div>
            </aside>

            {/* Main content */}
              <div className="flex-1 min-w-0">
              <div className="glass rounded-2xl overflow-hidden" style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder }}>
                {(searchLoading || editLoading) ? (
                  <div className="flex flex-col items-center justify-center py-20">
                    <span className="text-[14px] text-white/30">Loading...</span>
                  </div>
                ) : hasSearched && searchResults.length > 0 ? (
                  searchDisplay.viewMode === "list" ? (
                    <div className="divide-y" style={{ borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)" }}>
                      {searchResults.map((link) => (
                        <div key={link.id} className="flex items-center gap-3 px-5 py-3.5 transition-colors group" onMouseEnter={(e) => { e.currentTarget.style.background = isGlassLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)"; }} onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                          {searchDisplay.showFavicon && (
                            <img
                              src={getFaviconUrl(link.url, LIST_FAV_SIZES[searchDisplay.faviconSize ?? "sm"])}
                              alt=""
                              style={{ width: LIST_FAV_SIZES[searchDisplay.faviconSize ?? "sm"], height: LIST_FAV_SIZES[searchDisplay.faviconSize ?? "sm"] }}
                              className="rounded-sm shrink-0"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            {searchDisplay.showTitle && (
                              <span className="text-[13px] font-medium truncate block" style={{ color: glassText }}>
                                {link.title}
                              </span>
                            )}
                            {searchDisplay.showDescription && link.description && (
                              <span className="text-[11px] truncate block" style={{ color: glassTextSecondary }}>
                                {link.description}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-4 shrink-0">
                            {searchDisplay.showSource && (
                              <span className="text-[10px] uppercase font-medium" style={{ color: glassTextMuted }}>
                                {link.source.replace("import_", "")}
                              </span>
                            )}
                            {searchDisplay.showVisitCount && (
                              <span className="flex items-center gap-1 text-[11px]" style={{ color: glassTextSecondary }}>
                                <EyeIcon className="w-3 h-3" />
                                {link.visitCount}
                              </span>
                            )}
                            {searchDisplay.showDates && (
                              <span className="text-[11px]" style={{ color: glassTextMuted }}>
                                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                              </span>
                            )}
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="transition-colors"
                              style={{ color: "transparent" }}
                              onMouseEnter={(e) => { e.currentTarget.style.color = isGlassLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.6)"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.color = "transparent"; }}
                            >
                              <ExternalLinkIcon className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3 p-5">
                      {searchResults.map((link) => (
                        <a
                          key={link.id}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-4 rounded-xl border transition-all group shrink-0"
                          style={{
                            background: cardBg,
                            borderColor: glassBorder,
                            boxShadow: glassShadowStyle,
                            backdropFilter: `blur(${glassBlur}px)`,
                            WebkitBackdropFilter: `blur(${glassBlur}px)`,
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = cardHoverBg; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = cardBg; }}
                        >
                          <div className="flex items-center gap-2 mb-2">
                            {searchDisplay.showFavicon && (
                              <img
                                src={getFaviconUrl(link.url, CARD_FAV_SIZES[searchDisplay.faviconSize ?? "sm"])}
                                alt=""
                                style={{ width: CARD_FAV_SIZES[searchDisplay.faviconSize ?? "sm"], height: CARD_FAV_SIZES[searchDisplay.faviconSize ?? "sm"] }}
                                className="rounded-sm"
                                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                              />
                            )}
                            {searchDisplay.showTitle && (
                              <span className="text-[13px] font-medium truncate transition-colors" style={{ color: glassText }}>
                                {link.title}
                              </span>
                            )}
                          </div>
                          {searchDisplay.showDescription && link.description && (
                            <p className="text-[11px] line-clamp-2 mb-2" style={{ color: glassTextSecondary }}>{link.description}</p>
                          )}
                          <div className="flex items-center gap-3 mt-auto">
                            {searchDisplay.showVisitCount && link.visitCount > 0 && (
                              <span className="text-[10px]" style={{ color: glassTextMuted }}>{link.visitCount} visits</span>
                            )}
                            {searchDisplay.showDates && (
                              <span className="text-[10px]" style={{ color: glassTextMuted }}>
                                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                              </span>
                            )}
                            {searchDisplay.showSource && (
                              <span className="text-[10px] uppercase" style={{ color: glassTextMuted }}>
                                {link.source.replace("import_", "")}
                              </span>
                            )}
                          </div>
                        </a>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center py-20">
                    <span className="text-[28px] mb-2">&#9875;</span>
                    <p className="text-[13px] text-white/40">
                      {searchFilters.textQuery ? "No matches found" : "All your links will appear here"}
                    </p>
                  </div>
                )}
              </div>
              <div className="sticky bottom-0 pt-4 pb-6">
                {showSave ? (
                  <div className="glass flex items-center gap-3 p-4 rounded-xl" style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder }}>
                    <input
                      type="text"
                      value={collectionName}
                      onChange={(e) => setCollectionName(e.target.value)}
                      placeholder="Collection name..."
                      className="flex-1 glass-input rounded-lg px-3 py-2.5 text-[13px]"
                      autoFocus
                      onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
                    />
                    <button
                      onClick={() => setShowSave(false)}
                      className="px-4 py-2.5 text-[13px] text-white/50 hover:text-white/80 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSave}
                      disabled={saving || !collectionName.trim()}
                      className="px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-all"
                      style={{
                        background: collectionName.trim() ? "var(--sb-accent)" : "var(--sb-bg-active)",
                        color: collectionName.trim() ? "#fff" : "var(--sb-text-tertiary)",
                        opacity: saving ? 0.6 : 1,
                      }}
                    >
                      {saving ? "Saving..." : editingId ? "Update Collection" : "Save Collection"}
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      onClick={() => {
                        setShowSave(true);
                        if (editingId && !collectionName) {
                          fetch(`/api/collections/${editingId}`)
                            .then((r) => r.json())
                            .then((col) => setCollectionName(col.name ?? ""));
                        }
                      }}
                      className="px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-all"
                      style={{ background: "var(--sb-accent)", color: "#fff" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-accent-muted)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "var(--sb-accent)"; }}
                    >
                      {editingId ? "Update Collection" : "Save as Collection"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Collection grid */
          <main className="flex-1 px-8 pt-4 pb-8" ref={containerRef}>
            {loading ? (
              <div className="flex items-center justify-center h-[60vh]">
                <span className="text-[14px] text-white/30">Loading...</span>
              </div>
            ) : collections.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-[60vh]">
                <button
                  onClick={() => {
                    setSearchMode(true);
                    setTimeout(() => searchInputRef.current?.focus(), 100);
                  }}
                  className="glass-button bg-[#0b0e14]/70 backdrop-blur-xl rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
                >
                  <SearchIcon className="w-8 h-8 text-white/50" />
                </button>
                <p className="text-[14px] text-white/40 font-medium">
                  Create your first collection
                </p>
                <p className="text-[12px] text-white/25 mt-1">
                  Search your links and save as a collection
                </p>
              </div>
            ) : (
                <ReactGridLayout
                  className="collection-grid"
                  width={gridWidth || 1200}
                  gridConfig={{
                    cols: gridCols,
                    rowHeight: ROW_HEIGHT,
                    margin: [GRID_MARGIN, GRID_MARGIN],
                    containerPadding: [0, 0],
                  }}
                  dragConfig={{ handle: ".collection-drag-handle" }}
                  resizeConfig={{ handles: ["se"] }}
                  layout={collectionLayouts}
                  onDragStop={(layout) => saveLayout(layout)}
                  onResizeStop={(layout) => saveLayout(layout)}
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
                      glassTheme={pendingGlass.theme === "glass-light" ? "light" : "dark"}
                      glassOpacity={pendingGlass.opacity}
                      glassBlur={pendingGlass.blur}
                      glassShadow={pendingGlass.shadow}
                      onEdit={(id) => {
                        setEditingId(id);
                        setEditLoading(true);
                        fetch(`/api/collections/${id}`)
                          .then((r) => r.json())
                          .then((col) => {
                            if (col.error) return;
                            const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
                            const ds = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
                            setSearchFilters({ ...defaultFilters, ...fr });
                            setSearchDisplay({ ...defaultDisplay, ...ds });
                            setCollectionName(col.name ?? "");
                            setSearchMode(true);
                            setEditLoading(false);
                          });
                      }}
                    />
                  </div>
                ))}
              </ReactGridLayout>
            )}
          </main>
        )}
      </div>

      {/* Settings panel */}
      <SettingsPanel
        open={showSettings}
        onClose={(save) => {
          if (save) {
            fetch("/api/settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                theme: pendingGlass.theme,
                glassOpacity: pendingGlass.opacity,
                glassBlur: pendingGlass.blur,
                glassShadow: pendingGlass.shadow,
                backgroundImage: pendingBg.backgroundImage,
                backgroundOverlayOpacity: pendingBg.backgroundOverlayOpacity,
              }),
            });
            setSettings((prev) => ({
              ...prev,
              theme: pendingGlass.theme,
              glassOpacity: pendingGlass.opacity,
              glassBlur: pendingGlass.blur,
              backgroundImage: pendingBg.backgroundImage,
              backgroundOverlayOpacity: pendingBg.backgroundOverlayOpacity,
            }));
          }
          setShowSettings(false);
          setOriginalSettings(null);
        }}
        onOpen={() => setOriginalSettings({ glass: { ...pendingGlass }, bg: { ...pendingBg } })}
        glass={pendingGlass}
        onChangeGlass={(partial) => setPendingGlass((p) => ({ ...p, ...partial }))}
        original={originalSettings}
        bg={pendingBg}
        onChangeBg={(partial) => setPendingBg((p) => ({ ...p, ...partial }))}
      />
    </div>
  );
}
