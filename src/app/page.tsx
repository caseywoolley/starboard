"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Responsive,
  useContainerWidth,
  type Layout,
  type LayoutItem,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import {
  SearchIcon, XIcon, ImageIcon, GridIcon, ListIcon, ExternalLinkIcon, EyeIcon,
} from "@/components/icons";
import { CollectionCard } from "@/components/collection-card";
import { BackgroundPicker } from "@/components/background-picker";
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
};

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

const COLS: Record<string, number> = { lg: 6, md: 4, sm: 3, xs: 2, xxs: 1 };
const BREAKPOINTS: Record<string, number> = { lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 };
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
  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 40 });
  const [loading, setLoading] = useState(true);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width, containerRef } = useContainerWidth();
  const gridWidthRef = useRef(width);
  if (width > 0) gridWidthRef.current = width;
  const gridWidth = width > 0 ? width : gridWidthRef.current;

  const [searchMode, setSearchMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [gridKey, setGridKey] = useState(0);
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

  function getCurrentBreakpoint(w: number): string {
    if (w >= BREAKPOINTS.lg) return "lg";
    if (w >= BREAKPOINTS.md) return "md";
    if (w >= BREAKPOINTS.sm) return "sm";
    if (w >= BREAKPOINTS.xs) return "xs";
    return "xxs";
  }

  const currentBp = getCurrentBreakpoint(gridWidth);
  const prevBpRef = useRef<string | null>(null);
  if (prevBpRef.current) {
    const bpOrder = ["xxs", "xs", "sm", "md", "lg"];
    const prevIdx = bpOrder.indexOf(prevBpRef.current);
    const curIdx = bpOrder.indexOf(currentBp);
    if (curIdx > prevIdx) {
      setGridKey((k) => k + 1);
    }
  }
  prevBpRef.current = currentBp;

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
    setGridKey((k) => k + 1);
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

  function layoutForBp(bpCols: number) {
    return collections.map((col, i) => {
      if (col.layoutPosition) {
        const scale = bpCols / 6;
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
        x: (i * 2) % bpCols,
        y: Math.floor((i * 2) / bpCols) * 2,
        w: Math.min(2, bpCols),
        h: 3,
        minW: 1,
        minH: 2,
      };
    });
  }

  const allLayouts: Record<string, LayoutItem[]> = {
    lg: layoutForBp(COLS.lg),
    md: layoutForBp(COLS.md),
    sm: layoutForBp(COLS.sm),
    xs: layoutForBp(COLS.xs),
    xxs: layoutForBp(COLS.xxs),
  };

  const collectionLayouts: LayoutItem[] = allLayouts.lg;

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
        <header className="flex items-center gap-4 px-8 py-4 mx-6 mt-4">
          {/* Left: Starboard name */}
          <button
            onClick={() => searchMode ? exitSearch() : window.location.href = "/"}
            className="text-[22px] font-normal text-white/80 tracking-tight hover:text-white transition-colors cursor-pointer"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Starboard
          </button>

          {/* Centered search bar */}
          <div className="flex-1 flex justify-center">
            <div className="flex items-center gap-3 rounded-xl px-4 py-3 glass bg-white/5 backdrop-blur-sm w-full max-w-md">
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
                className="flex-1 bg-transparent text-[13px] outline-none text-white/90 placeholder:text-white/40"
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

          {/* Right: bg button */}
          <button
            onClick={() => setShowBgPicker(true)}
            className="glass-button bg-white/10 backdrop-blur-sm rounded-full w-10 h-10 flex items-center justify-center text-white/50 hover:text-white/80 transition-colors"
            title="Change background"
          >
            <ImageIcon className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* Search mode */}
        {searchMode ? (
          <div className="flex gap-6 px-6 pb-6 flex-1 mt-4">
            {/* Sidebar */}
            <aside className="glass bg-white/10 backdrop-blur-sm w-72 shrink-0 rounded-2xl p-5 space-y-5 self-start sticky top-6">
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
              <div className="glass bg-white/10 backdrop-blur-sm rounded-2xl overflow-hidden">
                {(searchLoading || editLoading) ? (
                  <div className="flex flex-col items-center justify-center py-20">
                    <span className="text-[14px] text-white/30">Loading...</span>
                  </div>
                ) : hasSearched && searchResults.length > 0 ? (
                  searchDisplay.viewMode === "list" ? (
                    <div className="divide-y divide-white/10">
                      {searchResults.map((link) => (
                        <div key={link.id} className="flex items-center gap-3 px-5 py-3.5 hover:bg-white/5 transition-colors group">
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
                              <span className="text-[13px] text-white/95 font-medium truncate block">
                                {link.title}
                              </span>
                            )}
                            {searchDisplay.showDescription && link.description && (
                              <span className="text-[11px] text-white/60 truncate block">
                                {link.description}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-4 shrink-0">
                            {searchDisplay.showSource && (
                              <span className="text-[10px] uppercase text-white/45 font-medium">
                                {link.source.replace("import_", "")}
                              </span>
                            )}
                            {searchDisplay.showVisitCount && (
                              <span className="flex items-center gap-1 text-[11px] text-white/55">
                                <EyeIcon className="w-3 h-3" />
                                {link.visitCount}
                              </span>
                            )}
                            {searchDisplay.showDates && (
                              <span className="text-[11px] text-white/50">
                                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                              </span>
                            )}
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-white/0 group-hover:text-white/60 transition-colors"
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
                          className="p-4 rounded-xl bg-white/8 border border-white/12 hover:bg-white/12 transition-all group shrink-0"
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
                              <span className="text-[13px] font-medium text-white/95 truncate group-hover:text-white transition-colors">
                                {link.title}
                              </span>
                            )}
                          </div>
                          {searchDisplay.showDescription && link.description && (
                            <p className="text-[11px] text-white/60 line-clamp-2 mb-2">{link.description}</p>
                          )}
                          <div className="flex items-center gap-3 mt-auto">
                            {searchDisplay.showVisitCount && link.visitCount > 0 && (
                              <span className="text-[10px] text-white/55">{link.visitCount} visits</span>
                            )}
                            {searchDisplay.showDates && (
                              <span className="text-[10px] text-white/50">
                                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                              </span>
                            )}
                            {searchDisplay.showSource && (
                              <span className="text-[10px] uppercase text-white/40">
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
                  <div className="glass bg-white/10 backdrop-blur-sm flex items-center gap-3 p-4 rounded-xl">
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
                  className="glass-button bg-white/10 backdrop-blur-sm rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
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
              <Responsive
                key={gridKey}
                className="collection-grid"
                width={gridWidth || 1200}
                layouts={allLayouts}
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
              </Responsive>
            )}
          </main>
        )}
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
