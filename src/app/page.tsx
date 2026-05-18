"use client";

import { memo, useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ReactGridLayout,
  useContainerWidth,
  type Layout,
  type LayoutItem,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import {
  SearchIcon, XIcon, GridIcon, ListIcon, EyeIcon, SettingsIcon, ArrowLeftIcon, InboxIcon, SaveIcon, ImportIcon, MasonryIcon,
} from "@/components/icons";
import { CollectionCard } from "@/components/collection-card";
import { SettingsPanel } from "@/components/settings-panel";
import type { DisplaySettings, FilterRules, LinkSource } from "@/types";
import { useStarboard } from "@/lib/starboard-context";
import { searchLinks as dbSearchLinks } from "@/lib/starboard-db";

import "react-grid-layout/css/styles.css";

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
  { value: "import_starmarks", label: "Starmarks" },
];

const LIST_FAV_SIZES = { sm: 20, md: 28, lg: 36 } as const;
const CARD_FAV_SIZES = { sm: 18, md: 24, lg: 32 } as const;
const ICON_FAV_SIZE = { sm: 32, md: 48, lg: 64 } as const;

function getFaviconUrl(url: string, size: number = 32): string {
  try {
    const domain = new URL(url).hostname;
    return `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=${size}`;
  } catch {
    return "";
  }
}

const DashboardResultsList = memo(function DashboardResultsList({
  results,
  total,
  loading,
  editLoading,
  hasSearched,
  textQuery,
  display,
  glassText,
  glassTextSecondary,
  glassTextMuted,
  cardBg,
  cardHoverBg,
  glassBorder,
  glassShadowStyle,
  glassBlur,
  isGlassLight,
}: {
  results: any[];
  total: number;
  loading: boolean;
  editLoading: boolean;
  hasSearched: boolean;
  textQuery: string;
  display: DisplaySettings;
  glassText: string;
  glassTextSecondary: string;
  glassTextMuted: string;
  cardBg: string;
  cardHoverBg: string;
  glassBorder: string;
  glassShadowStyle: string;
  glassBlur: number;
  isGlassLight: boolean;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const searchGAP = 8;
  const searchIconSize = ICON_FAV_SIZE[display.faviconSize ?? "sm"];
  const searchIsIconsOnly = display.showFavicon && !display.showTitle && !display.showDescription && !display.showVisitCount && !display.showDates && !display.showSource;
  const searchColWidth = display.viewMode === "list" ? 1
    : searchIsIconsOnly ? searchIconSize + 16
    : display.viewMode === "masonry" ? 240
    : 200;
  const searchColumns = display.viewMode === "list" ? 1 : Math.max(1, Math.floor((containerWidth + searchGAP) / (searchColWidth + searchGAP)));
  const searchRowHeight = display.viewMode === "list" ? 48
    : searchIsIconsOnly ? searchIconSize + 24
    : 100;

  const searchGetScrollElement = useCallback(() => contentRef.current, []);
  const searchEstimateSize = useCallback(() => searchRowHeight + searchGAP, [searchRowHeight, searchGAP]);

  const searchVirtualizer = useVirtualizer({
    count: results.length === 0 ? 0 : Math.ceil(results.length / searchColumns),
    getScrollElement: searchGetScrollElement,
    estimateSize: searchEstimateSize,
    overscan: 2,
  });

  const searchVirtualItems = searchVirtualizer.getVirtualItems();

  return (
    <div ref={contentRef} className="flex-1 min-w-0 custom-scrollbar" style={{ marginLeft: "304px", paddingLeft: "24px", paddingRight: "24px", paddingBottom: "24px", paddingTop: "48px", display: "flex", flexDirection: "column", overflowY: "auto" }}>
      <div style={{ background: "transparent", minHeight: "200px" }}>
        {(loading || editLoading) ? (
          <div className="flex flex-col items-center justify-center py-20" key="loading">
            <span className="text-[14px]" style={{ color: glassTextMuted }}>Loading...</span>
          </div>
        ) : hasSearched && results.length > 0 ? (
          <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
            {searchVirtualItems.map((virtualRow) => {
              const rowIndex = virtualRow.index;
              const start = rowIndex * searchColumns;
              const rowItems = results.slice(start, start + searchColumns);
              if (display.viewMode === "list") {
                const link = rowItems[0];
                return (
                  <div key={link.id}
                    data-index={rowIndex}
                    ref={searchVirtualizer.measureElement}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                    <a href={link.url} target="_blank" rel="noopener noreferrer"
                       className="flex items-center gap-3 px-5 py-3.5 rounded-xl border transition-all group"
                       style={{
                         background: cardBg,
                         borderColor: glassBorder,
                         boxShadow: glassShadowStyle,
                         backdropFilter: `blur(${glassBlur}px)`,
                         WebkitBackdropFilter: `blur(${glassBlur}px)`,
                         cursor: "pointer",
                         margin: "4px 0",
                       }}
                       onMouseEnter={(e) => { e.currentTarget.style.background = cardHoverBg; }}
                       onMouseLeave={(e) => { e.currentTarget.style.background = cardBg; }}>
                      {display.showFavicon && (
                        <img src={getFaviconUrl(link.url, LIST_FAV_SIZES[display.faviconSize ?? "sm"])} alt=""
                             style={{ width: LIST_FAV_SIZES[display.faviconSize ?? "sm"], height: LIST_FAV_SIZES[display.faviconSize ?? "sm"] }}
                             className="rounded-sm shrink-0"
                             onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      )}
                      <div className="flex-1 min-w-0">
                        {display.showTitle && <span className="text-[13px] font-medium truncate block" style={{ color: glassText }}>{link.title}</span>}
                        {display.showDescription && link.description && <span className="text-[11px] truncate block" style={{ color: glassTextSecondary }}>{link.description}</span>}
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        {display.showRating && <span className="text-[12px] text-yellow-400">{"\u2605".repeat((link as any).rating ?? 0)}{"\u2606".repeat(5 - ((link as any).rating ?? 0))}</span>}
                        {display.showSource && <span className="text-[10px] uppercase font-medium" style={{ color: glassTextMuted }}>{link.source?.replace("import_", "")}</span>}
                        {display.showVisitCount && <span className="flex items-center gap-1 text-[11px]" style={{ color: glassTextSecondary }}><EyeIcon className="w-3 h-3" />{link.visitCount}</span>}
                        {display.showDates && <span className="text-[11px]" style={{ color: glassTextMuted }}>{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
                      </div>
                    </a>
                  </div>
                );
              }

              if (searchIsIconsOnly) {
                return (
                  <div key={rowIndex} data-index={rowIndex} ref={searchVirtualizer.measureElement}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, display: "flex", gap: `${searchGAP}px`, padding: "8px" }}>
                    {rowItems.map(link => (
                      <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                         title={link.title}
                         className="flex items-center justify-center transition-all duration-150 hover:scale-110 rounded-lg">
                        <img src={getFaviconUrl(link.url, searchIconSize)} alt=""
                             style={{ width: searchIconSize, height: searchIconSize }} className="rounded-lg shrink-0"
                             onError={(e) => {
                               (e.target as HTMLImageElement).src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${searchIconSize} ${searchIconSize}'%3E%3Crect width='${searchIconSize}' height='${searchIconSize}' rx='6' fill='%23252e3f'/%3E%3Ctext x='50%25' y='55%25' text-anchor='middle' dominant-baseline='middle' fill='%238494a7' font-size='${Math.round(searchIconSize * 0.44)}'%3E%E2%9A%93%3C/text%3E%3C/svg%3E`;
                             }} />
                      </a>
                    ))}
                  </div>
                );
              }

              return (
                <div key={rowIndex} data-index={rowIndex} ref={searchVirtualizer.measureElement}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, display: "flex", gap: `${searchGAP}px`, padding: "0 12px 12px" }}>
                  {rowItems.map(link => (
                    <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                       className="flex-1 min-w-0 p-4 rounded-xl border transition-all group"
                       style={{
                         background: cardBg,
                         borderColor: glassBorder,
                         boxShadow: glassShadowStyle,
                         backdropFilter: `blur(${glassBlur}px)`,
                         WebkitBackdropFilter: `blur(${glassBlur}px)`,
                         display: "block",
                       }}
                       onMouseEnter={(e) => { e.currentTarget.style.background = cardHoverBg; }}
                       onMouseLeave={(e) => { e.currentTarget.style.background = cardBg; }}>
                      <div className="flex items-center gap-2 mb-2">
                        {display.showFavicon && (
                          <img src={getFaviconUrl(link.url, CARD_FAV_SIZES[display.faviconSize ?? "sm"])} alt=""
                               style={{ width: CARD_FAV_SIZES[display.faviconSize ?? "sm"], height: CARD_FAV_SIZES[display.faviconSize ?? "sm"] }}
                               className="rounded-sm"
                               onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                        )}
                        {display.showTitle && <span className="text-[13px] font-medium truncate" style={{ color: glassText }}>{link.title}</span>}
                      </div>
                      {display.showDescription && link.description && <p className="text-[11px] line-clamp-2 mb-2" style={{ color: glassTextSecondary }}>{link.description}</p>}
                      <div className="flex items-center gap-3 mt-auto">
                        {display.showRating && <span className="text-[12px] text-yellow-400">{"\u2605".repeat((link as any).rating ?? 0)}{"\u2606".repeat(5 - ((link as any).rating ?? 0))}</span>}
                        {display.showVisitCount && link.visitCount > 0 && <span className="text-[10px]" style={{ color: glassTextMuted }}>{link.visitCount} visits</span>}
                        {display.showDates && <span className="text-[10px]" style={{ color: glassTextMuted }}>{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
                        {display.showSource && <span className="text-[10px] uppercase" style={{ color: glassTextMuted }}>{link.source.replace("import_", "")}</span>}
                      </div>
                    </a>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20" key="no-results">
            <InboxIcon className="w-12 h-12 mb-3" style={{ color: isGlassLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.15)" }} />
            <p className="text-[14px] font-medium" style={{ color: glassTextMuted }}>
              {textQuery ? "No matches found" : "All your links will appear here"}
            </p>
            {!textQuery && (
              <p className="text-[12px] mt-1" style={{ color: isGlassLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                Start searching to find your links
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

const CollectionGrid = memo(function CollectionGrid({
  collections,
  onEdit,
  isGlassLight,
  glassOpacity,
  glassBlur,
  glassShadow,
  gridWidth,
  gridCols,
  collectionLayouts,
  saveLayoutDebounced,
}: {
  collections: any[];
  onEdit: (id: string, name: string) => void;
  isGlassLight: boolean;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
  gridWidth: number;
  gridCols: number;
  collectionLayouts: LayoutItem[];
  saveLayoutDebounced: (layout: Layout) => void;
}) {
  const cards = [];
  for (const col of collections) {
    const filterRules = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : (col.filterRules || null);
    const displaySettings = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
    let previewLinks: any[] = [];
    let totalCount = 0;
    try {
      if (filterRules) {
        const result = dbSearchLinks(filterRules, 100, 0);
        previewLinks = result.links;
        totalCount = result.total;
      }
    } catch (e) {}
    cards.push({
      key: col.id,
      collection: { id: col.id, name: col.name, filterRules, displaySettings },
      previewLinks,
      totalCount,
    });
  }

  return (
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
      onDragStop={(layout) => saveLayoutDebounced(layout)}
      onResizeStop={(layout) => saveLayoutDebounced(layout)}
      positionStrategy={absoluteStrategy}
    >
      {cards.map(({ key, collection, previewLinks, totalCount }) => (
        <div key={key} className="collection-grid-item">
          <CollectionCard
            collection={collection}
            links={previewLinks}
            totalCount={totalCount}
            onEdit={(id) => onEdit(id, collection.name)}
            glassTheme={isGlassLight ? "light" : "dark"}
            glassOpacity={glassOpacity * 100}
            glassBlur={glassBlur}
            glassShadow={glassShadow * 100}
          />
        </div>
      ))}
    </ReactGridLayout>
  );
});

export default function Home() {
  const {
    collections: queryCollections,
    settings: settingsData,
    facets,
    searchLinks,
    createCollection,
    updateCollection,
    deleteCollection,
    saveLayout: saveLayoutMutation,
    saveSettings,
    isReady,
  } = useStarboard();

  // Local copy of collections for optimistic layout updates (kept for grid drag-drop)
  const [collections, setCollections] = useState<any[]>(queryCollections);

  // Keep local collections in sync when context updates (after mutations)
  useEffect(() => {
    setCollections(queryCollections);
  }, [queryCollections]);

  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  // Initial loading gate: use context's isReady so we don't get stuck on a perpetual spinner
  const [loading, setLoading] = useState(true);

  // Clear loading as soon as the Starboard context has preloaded core data
  useEffect(() => {
    if (isReady) setLoading(false);
  }, [isReady]);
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
  const [collectionName, setCollectionName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [saving, setSaving] = useState(false);
  const editLoading = false;
  const hasSearched = searchMode;
  const [hasEditChanges, setHasEditChanges] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Search results via synchronous in-memory TanStack DB — instant
  const searchResultsData = useMemo(() => {
    if (!searchMode) return { links: [], total: 0 };
    return searchLinks(searchFilters, -1, 0);
  }, [searchMode, searchFilters, searchLinks]);
  const searchResults = searchResultsData.links;
  const searchTotal = searchResultsData.total;
  const searchLoading = false;

  const gridCols = gridWidth > 0
    ? Math.max(4, Math.floor((gridWidth - GRID_MARGIN) / COL_UNIT))
    : REFERENCE_COLS;
  const gridColsRef = useRef(gridCols);
  gridColsRef.current = gridCols;

  const availableTags = useMemo(() => {
    if (!facets) return [];
    return facets
      .filter((f: { type: string }) => f.type === "tag")
      .map((f: { name: string }) => f.name);
  }, [facets]);

  // Sync settings from context
  useEffect(() => {
    if (!settingsData) return;
    const themeStr = settingsData.theme ?? "glass-dark";
    const themeVal = (themeStr === "glass-light" ? "glass-light" : "glass-dark") as "glass-dark" | "glass-light";
    setSettings({
      backgroundImage: settingsData.backgroundImage,
      backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 55,
      theme: themeStr as "glass-dark" | "glass-light",
      glassOpacity: settingsData.glassOpacity ?? 75,
      glassBlur: settingsData.glassBlur ?? 20,
    });
    setPendingGlass({ theme: themeVal, opacity: settingsData.glassOpacity ?? 75, blur: settingsData.glassBlur ?? 20, shadow: (settingsData as any).glassShadow ?? 30 });
    setPendingBg({ backgroundImage: settingsData.backgroundImage, backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 55 });
    setLoading(false);
  }, [settingsData]);

  // Handle edit from URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (editId) {
      setEditingId(editId);
      setSearchMode(true);
    }
  }, []);

  // Load collection data synchronously from TanStack DB when editing
  useEffect(() => {
    if (!editingId) return;
    const col = collections.find((c: any) => c.id === editingId);
    if (!col) return;
    const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
    const ds = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
    setSearchFilters((prev) => ({ ...prev, ...fr }));
    setSearchDisplay((prev) => ({ ...prev, ...ds }));
    setCollectionName(col.name ?? "");
  }, [editingId, collections]);

  useEffect(() => {
    if (!searchMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitSearch();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [searchMode]);



  useEffect(() => {
    if (!editingId || editingName) return;
    const col = collections.find((c: any) => c.id === editingId);
    if (!col) return;
    const origFr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
    const origDs = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
    const origName = col.name ?? "";
    setHasEditChanges(
      JSON.stringify(searchFilters) !== JSON.stringify(origFr) ||
      JSON.stringify(searchDisplay) !== JSON.stringify(origDs) ||
      collectionName !== origName
    );
  }, [searchFilters, searchDisplay, collectionName, editingId, collections]);

  async function handleSave() {
    if (!editingId && !collectionName.trim()) return;
    setSaving(true);

    const payload = {
      name: collectionName,
      filterRules: searchFilters,
      displaySettings: searchDisplay,
    };

    try {
      if (editingId) {
        await updateCollection(editingId, payload);
      } else {
        await createCollection(payload);
      }
    } catch (e) {
      console.error("Save failed", e);
    }
    setSaving(false);
    setHasEditChanges(false);
    setSearchMode(false);
    setEditingId(null);
    setSearchFilters(defaultFilters);
    setSearchDisplay(defaultDisplay);
    setCollectionName("");
    if (window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  }

  function exitSearch() {
    if (editingId && hasEditChanges) {
      setShowUnsavedModal(true);
      return;
    }
    doExitSearch();
  }

  function doExitSearch() {
    setShowUnsavedModal(false);
    setSearchMode(false);
    setEditingId(null);
    setSearchFilters(defaultFilters);
    setSearchDisplay(defaultDisplay);
    setCollectionName("");
    setEditingName(false);
    setHasEditChanges(false);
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

  const collectionLayouts: LayoutItem[] = useMemo(() => collections.map((col: any, i: number) => {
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

  const saveLayoutDebounced = useCallback(
    (layout: Layout) => {
      const scale = gridColsRef.current / REFERENCE_COLS;
      const updates = layout.map((l) => ({
        id: l.i,
        layoutPosition: { x: Math.round(l.x / scale), y: l.y, w: Math.max(1, Math.round(l.w / scale)), h: l.h },
      }));

      setCollections((prev) =>
        prev.map((col: any) => {
          const updated = updates.find((u: any) => u.id === col.id);
          return updated ? { ...col, layoutPosition: updated.layoutPosition } : col;
        })
      );

      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        if (updates.length > 0) {
          saveLayoutMutation(updates);
        }
      }, 300);
    },
    [saveLayoutMutation]
  );

  const bgInitialized = !loading && isReady;
  const bgImage = bgInitialized ? (pendingBg.backgroundImage || settings.backgroundImage || DEFAULT_BG) : null;
  const overlayOpacity = (pendingBg.backgroundOverlayOpacity ?? 40) / 100;
  const glassOpacity = (pendingGlass.opacity ?? 75) / 100;
  const glassBlur = pendingGlass.blur ?? 20;
  const glassShadow = (pendingGlass.shadow ?? 30) / 100;
  const isGlassLight = pendingGlass.theme === "glass-light";
  const glassBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.5})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.5})`;
  const glassBorder = isGlassLight
    ? `rgba(0, 0, 0, ${Math.min(0.12, glassOpacity * 0.12)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, glassOpacity * 0.13)})`;
  const glassInset = isGlassLight
    ? `inset 0 1px 0 rgba(255, 255, 255, ${glassOpacity * 0.3})`
    : `inset 0 1px 0 rgba(255, 255, 255, ${glassOpacity * 0.04})`;
  const glassText = isGlassLight ? "#1a1a2e" : "#e2e8f0";
  const glassTextSecondary = isGlassLight ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.6)";
  const glassTextMuted = isGlassLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.4)";
  const glassContentBg = isGlassLight ? `rgba(0,0,0,${glassOpacity * 0.03})` : `rgba(255,255,255,${glassOpacity * 0.03})`;
  const glassShadowStyle = isGlassLight
    ? `0 4px 16px rgba(0, 0, 0, ${glassShadow * 0.15}), ${glassInset}`
    : `0 4px 16px rgba(0, 0, 0, ${glassShadow * 0.8}), ${glassInset}`;
  const glassBtnBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.5})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.5})`;
  const glassBtnText = isGlassLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.5)";
  const glassBtnBorder = isGlassLight
    ? `rgba(0, 0, 0, ${Math.min(0.08, glassOpacity * 0.1)})`
    : `rgba(255, 255, 255, ${Math.min(0.08, glassOpacity * 0.11)})`;
  const cardBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.5})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.5})`;
  const cardHoverBg = isGlassLight
    ? `rgba(255, 255, 255, ${glassOpacity * 0.7})`
    : `rgba(11, 14, 20, ${glassOpacity * 0.7})`;


  return (
    <div className="relative w-full h-screen overflow-hidden" style={{ background: "var(--sb-bg-deep)" }}>
      {/* Background image */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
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
      <div className="relative z-10 h-full flex flex-col">
        {/* Header — fixed, always visible */}
        <header className="fixed top-0 left-0 right-0 z-20 flex items-center gap-4 px-8 py-4 mx-6 mt-4" style={{ textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>
          {/* Left: Starboard name */}
          <button
            onClick={() => searchMode ? exitSearch() : window.location.href = "/"}
            className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
            style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
          >
            starboard
          </button>

          {/* Centered search bar */}
          <div className="flex-1 flex justify-center">
              <div className="flex items-center gap-3 rounded-xl px-4 py-3 glass w-full max-w-md" style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder, boxShadow: glassShadowStyle }}>
              <SearchIcon className="w-4 h-4 shrink-0" style={{ color: isGlassLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.6)" }} />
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
                className="flex-1 bg-transparent text-[13px] outline-none"
                style={{ color: glassText }}
              />
              {searchMode && searchFilters.textQuery && (
                <button
                  onClick={() => setSearchFilters((f) => ({ ...f, textQuery: "" }))}
                  className="transition-colors"
                  style={{ color: isGlassLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.4)" }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = isGlassLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = isGlassLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.4)"; }}
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: import and settings buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.location.href = "/import"}
              className="cursor-pointer rounded-full w-10 h-10 flex items-center justify-center transition-colors"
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
              title="Import"
            >
              <ImportIcon className="w-4.5 h-4.5" />
            </button>
            <button
              onClick={() => {
                if (!showSettings) {
                  setOriginalSettings({ glass: { ...pendingGlass }, bg: { ...pendingBg } });
                }
                setShowSettings(!showSettings);
              }}
            className="cursor-pointer rounded-full w-10 h-10 flex items-center justify-center transition-colors"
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
          </div>
        </header>

        {/* Spacer for fixed header */}
        <div className="shrink-0" style={{ height: "88px" }} />

        {/* Fade strip — perfectly aligned background with mask dissolve */}
        <div
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            top: "0px",
            height: "140px",
            zIndex: 14,
            backgroundImage: bgImage ? `url(${bgImage})` : "var(--sb-bg-deep)",
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundAttachment: "fixed",
            backgroundRepeat: "no-repeat",
            maskImage: "linear-gradient(to bottom, black 0%, black 30%, black 70%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 30%, black 70%, transparent 100%)",
          }}
        >
          <div
            className="absolute inset-0"
            style={{ background: `rgba(0, 0, 0, ${overlayOpacity})` }}
          />
        </div>

        {/* Search mode */}
        {searchMode ? (
          <>
            {/* Filter sidebar — fixed, never scrolls */}
            <aside
              className="filter-sidebar glass w-72 rounded-2xl overflow-hidden"
              style={{
                position: "fixed",
                top: "140px",
                left: "24px",
                zIndex: 15,
                background: glassBg,
                backdropFilter: `blur(${glassBlur}px)`,
                WebkitBackdropFilter: `blur(${glassBlur}px)`,
                borderColor: glassBorder,
                boxShadow: glassShadowStyle,
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)" }}>
                <button
                  onClick={exitSearch}
                  className="p-1.5 rounded-lg transition-colors"
                  style={{ color: isGlassLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.5)" }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = isGlassLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  title="Back to Dashboard"
                >
                  <ArrowLeftIcon className="w-4 h-4" />
                </button>
                <div className="flex-1 min-w-0 text-center">
                  {editingName ? (
                    <input
                      type="text"
                      value={collectionName}
                      onChange={(e) => setCollectionName(e.target.value)}
                      className="bg-transparent text-[13px] font-semibold outline-none text-center w-full"
                      style={{ color: glassText }}
                      autoFocus
                      onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
                    />
                  ) : editingId ? (
                    <h2 className="text-[13px] font-semibold truncate" style={{ color: glassText }} title={collectionName}>
                      {collectionName}
                    </h2>
                  ) : (
                    <h2 className="text-[13px] font-semibold" style={{ color: glassText }}>Custom Search</h2>
                  )}
                </div>
                <div className="w-7 shrink-0">
                  {editingId && !editingName ? (
                    <button
                      onClick={() => setEditingName(true)}
                      className="p-1.5 rounded-lg transition-colors"
                      style={{ color: isGlassLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.4)" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = isGlassLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                      title="Edit name"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                  ) : <div />}
                </div>
              </div>

              {/* Save / Update button (below header) */}
              {!editingId && !editingName && (
                <div className="px-4 py-2.5 border-b" style={{ borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)" }}>
                  <button
                    onClick={() => setEditingName(true)}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-[12px] font-medium transition-colors"
                    style={{ background: glassContentBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)", borderWidth: "1px", boxShadow: isGlassLight ? "0 2px 8px rgba(0,0,0,0.06)" : "0 2px 8px rgba(0,0,0,0.15)", color: glassText }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = isGlassLight ? `rgba(255,255,255,${glassOpacity * 0.85})` : `rgba(11,14,20,${glassOpacity + 0.05})`; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = glassContentBg; }}
                  >
                    <SaveIcon className="w-3.5 h-3.5" />
                    Save as Collection
                  </button>
                </div>
              )}

              {/* Name input when saving new collection */}
              {!editingId && editingName && (
                <div className="px-4 py-2.5 border-b" style={{ borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)" }}>
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={collectionName}
                      onChange={(e) => setCollectionName(e.target.value)}
                      className="w-full rounded-lg px-3 py-2 text-[12px] outline-none"
                      style={{ background: isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.2)", color: glassText, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` }}
                      placeholder="Collection name..."
                      autoFocus
                      onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setEditingName(false); setCollectionName(""); }}
                        className="flex-1 py-2 rounded-lg text-[12px] transition-colors"
                        style={{ background: glassContentBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)", borderWidth: "1px", color: glassTextSecondary }}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSave}
                        disabled={saving || !collectionName.trim()}
                        className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[12px] font-medium transition-all"
                        style={{
                          background: collectionName.trim() ? glassContentBg : isGlassLight ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.12)",
                          backdropFilter: `blur(${glassBlur}px)`,
                          WebkitBackdropFilter: `blur(${glassBlur}px)`,
                          borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)",
                          borderWidth: "1px",
                          boxShadow: collectionName.trim() ? (isGlassLight ? "0 2px 8px rgba(0,0,0,0.06)" : "0 2px 8px rgba(0,0,0,0.15)") : "none",
                          color: collectionName.trim() ? glassText : glassTextMuted,
                          opacity: saving ? 0.6 : 1,
                        }}
                      >
                        <SaveIcon className="w-3.5 h-3.5" />
                        {saving ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Edit mode save button */}
              {editingId && (
                <div className="px-4 py-2.5 border-b" style={{ borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)" }}>
                  <button
                    onClick={handleSave}
                    disabled={saving || !collectionName.trim()}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-[12px] font-medium transition-all"
                    style={{
                      background: collectionName.trim() ? glassContentBg : isGlassLight ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.12)",
                      backdropFilter: `blur(${glassBlur}px)`,
                      WebkitBackdropFilter: `blur(${glassBlur}px)`,
                      borderColor: isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)",
                      borderWidth: "1px",
                      boxShadow: collectionName.trim() ? (isGlassLight ? "0 2px 8px rgba(0,0,0,0.06)" : "0 2px 8px rgba(0,0,0,0.15)") : "none",
                      color: collectionName.trim() ? glassText : glassTextMuted,
                      opacity: saving ? 0.6 : 1,
                    }}
                    onMouseEnter={(e) => { if (collectionName.trim()) e.currentTarget.style.background = isGlassLight ? `rgba(255,255,255,${glassOpacity * 0.85})` : `rgba(11,14,20,${glassOpacity + 0.05})`; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = collectionName.trim() ? glassContentBg : isGlassLight ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.12)"; }}
                  >
                    <SaveIcon className="w-3.5 h-3.5" />
                    {saving ? "Saving..." : "Update"}
                  </button>
                </div>
              )}

              <div className="px-4 py-4 space-y-4 overflow-y-auto" style={{ maxHeight: "calc(100vh - 240px)" }}>
                {/* View section */}
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-semibold block mb-3 px-1" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>View</span>
                  {/* Search results count + view toggle */}
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[11px]" style={{ color: glassTextMuted }}>
                      {searchLoading ? "Searching..." : `${searchResults.length}${searchTotal > searchResults.length ? ` / ${searchTotal}` : ""} links`}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setSearchDisplay((d) => ({ ...d, viewMode: "list" }))}
                        className="p-1.5 rounded-lg transition-colors"
                        style={{
                          background: searchDisplay.viewMode === "list" ? glassContentBg : "transparent",
                          color: searchDisplay.viewMode === "list" ? glassText : glassTextMuted,
                          border: searchDisplay.viewMode === "list" ? `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` : "1px solid transparent",
                        }}
                      >
                        <ListIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setSearchDisplay((d) => ({ ...d, viewMode: "cards" }))}
                        className="p-1.5 rounded-lg transition-colors"
                        style={{
                          background: searchDisplay.viewMode === "cards" ? glassContentBg : "transparent",
                          color: searchDisplay.viewMode === "cards" ? glassText : glassTextMuted,
                          border: searchDisplay.viewMode === "cards" ? `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` : "1px solid transparent",
                        }}
                      >
                        <GridIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setSearchDisplay((d) => ({ ...d, viewMode: "masonry" }))}
                        className="p-1.5 rounded-lg transition-colors"
                        style={{
                          background: searchDisplay.viewMode === "masonry" ? glassContentBg : "transparent",
                          color: searchDisplay.viewMode === "masonry" ? glassText : glassTextMuted,
                          border: searchDisplay.viewMode === "masonry" ? `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` : "1px solid transparent",
                        }}
                      >
                        <MasonryIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Display toggles */}
                  <div className="p-3 rounded-xl mb-3" style={{ background: glassContentBg, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)" }`, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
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
                          className={`px-2 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            searchDisplay[key]
                              ? isGlassLight ? "bg-blue-500/25 text-blue-700 border border-blue-500/40" : "bg-blue-500/30 text-blue-200 border border-blue-400/40"
                              : isGlassLight ? "bg-black/[0.08] text-black/60 border border-black/10" : "bg-white/[0.08] text-white/60 border border-white/10"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Icon Size */}
                  <div className="p-3 rounded-xl" style={{ background: glassContentBg, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)" }`, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
                    <span className="text-[10px] uppercase tracking-wider font-semibold block mb-2" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>Icon Size</span>
                    <div className="flex gap-1.5">
                      {(["sm", "md", "lg"] as const).map((size) => (
                        <button
                          key={size}
                          onClick={() => setSearchDisplay((d) => ({ ...d, faviconSize: size }))}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            (searchDisplay.faviconSize ?? "sm") === size
                              ? isGlassLight ? "bg-blue-500/25 text-blue-700 border border-blue-500/40" : "bg-blue-500/30 text-blue-200 border border-blue-400/40"
                              : isGlassLight ? "bg-black/[0.08] text-black/60 border border-black/10" : "bg-white/[0.08] text-white/60 border border-white/10"
                          }`}
                        >
                          {size === "sm" ? "S" : size === "md" ? "M" : "L"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Filters section */}
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-semibold block mb-3 px-1" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>Filters</span>
                  {/* Tags */}
                  {availableTags.length > 0 && (
                    <div className="p-3 rounded-xl mb-3" style={{ background: glassContentBg, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)" }`, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
                      <span className="text-[10px] uppercase tracking-wider font-semibold block mb-2" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>Tags</span>
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin" }}>
                        {availableTags.map((tag) => (
                          <button
                            key={tag}
                            onClick={() => toggleTag(tag)}
                            className={`px-2 py-1 rounded-full text-[11px] font-medium transition-colors ${
                              (searchFilters.tags ?? []).includes(tag)
                                ? isGlassLight ? "bg-blue-500/25 text-blue-700 border border-blue-500/40" : "bg-blue-500/30 text-blue-200 border border-blue-400/40"
                                : isGlassLight ? "bg-black/[0.08] text-black/60 border border-black/10" : "bg-white/[0.08] text-white/60 border border-white/10"
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sources */}
                  <div className="p-3 rounded-xl mb-3" style={{ background: glassContentBg, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)" }`, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
                    <span className="text-[10px] uppercase tracking-wider font-semibold block mb-2" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>Source</span>
                    <div className="flex flex-wrap gap-1.5">
                      {sourceOptions.map((src) => (
                        <button
                          key={src.value}
                          onClick={() => toggleSource(src.value)}
                          className={`px-2 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            (searchFilters.sources ?? []).includes(src.value)
                              ? isGlassLight ? "bg-blue-500/25 text-blue-700 border border-blue-500/40" : "bg-blue-500/30 text-blue-200 border border-blue-400/40"
                              : isGlassLight ? "bg-black/[0.08] text-black/60 border border-black/10" : "bg-white/[0.08] text-white/60 border border-white/10"
                          }`}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sort */}
                  <div className="p-3 rounded-xl" style={{ background: glassContentBg, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)" }`, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
                    <span className="text-[10px] uppercase tracking-wider font-semibold block mb-2" style={{ color: isGlassLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)" }}>Sort</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={searchFilters.sort?.field ?? "date_captured"}
                        onChange={(e) =>
                          setSearchFilters((f) => ({
                            ...f,
                            sort: { field: e.target.value as NonNullable<FilterRules["sort"]>["field"], direction: f.sort?.direction ?? "desc" },
                          }))
                        }
                        className="flex-1 rounded-lg px-2 py-1.5 text-[11px] outline-none"
                        style={{ background: isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.2)", color: glassText, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` }}
                      >
                        {sortOptions.map((opt) => (
                          <option key={opt.value} value={opt.value} style={{ background: "#111620", color: "#e2e8f0" }}>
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
                        className="px-2.5 py-1.5 rounded-lg text-[11px] transition-colors"
                        style={{ background: isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)", color: glassTextSecondary, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.1)"}` }}
                      >
                        {searchFilters.sort?.direction === "asc" ? "\u2191" : "\u2193"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </aside>

            <DashboardResultsList
              results={searchResults}
              total={searchTotal}
              loading={searchLoading}
              editLoading={editLoading}
              hasSearched={hasSearched}
              textQuery={searchFilters.textQuery ?? ""}
              display={searchDisplay}
              glassText={glassText}
              glassTextSecondary={glassTextSecondary}
              glassTextMuted={glassTextMuted}
              cardBg={cardBg}
              cardHoverBg={cardHoverBg}
              glassBorder={glassBorder}
              glassShadowStyle={glassShadowStyle}
              glassBlur={glassBlur}
              isGlassLight={isGlassLight}
            />
           </>
         ) : (
          /* Collection grid */
          <main className="flex-1 px-8 pt-[48] pb-8 overflow-y-auto custom-scrollbar" ref={containerRef}>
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
                  className="rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
                  style={{ background: glassBtnBg, border: `1px solid ${glassBtnBorder}`, boxShadow: glassShadowStyle, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}
                >
                  <SearchIcon className="w-8 h-8" style={{ color: glassBtnText }} />
                </button>
                <p className="text-[14px] font-medium" style={{ color: glassTextMuted }}>
                  Create your first collection
                </p>
                <p className="text-[12px] mt-1" style={{ color: isGlassLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                  Search your links and save as a collection
                </p>
              </div>
            ) : (
              <CollectionGrid
                collections={collections}
                onEdit={(id, name) => {
                  setSearchMode(true);
                  setEditingId(id);
                  setCollectionName(name || "");
                }}
                isGlassLight={isGlassLight}
                glassOpacity={glassOpacity}
                glassBlur={glassBlur}
                glassShadow={glassShadow}
                gridWidth={gridWidth}
                gridCols={gridCols}
                collectionLayouts={collectionLayouts}
                saveLayoutDebounced={saveLayoutDebounced}
              />
            )} 
          </main>
        )}
      </div>

      {/* Settings panel */}
      <SettingsPanel
        open={showSettings}
        onClose={(save) => {
            if (save) {
              saveSettings({
                theme: pendingGlass.theme,
                glassOpacity: pendingGlass.opacity,
                glassBlur: pendingGlass.blur,
                glassShadow: pendingGlass.shadow,
                backgroundImage: pendingBg.backgroundImage,
                backgroundOverlayOpacity: pendingBg.backgroundOverlayOpacity,
              });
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

      {/* Unsaved changes modal */}
      {showUnsavedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.5)" }}>
          <div
            className="rounded-2xl p-6 w-full max-w-sm mx-4"
            style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder, borderWidth: "1px", boxShadow: `0 20px 60px rgba(0,0,0,${glassShadow * 0.5})` }}
          >
            <h3 className="text-[15px] font-semibold mb-2" style={{ color: glassText }}>Unsaved Changes</h3>
            <p className="text-[13px] mb-5" style={{ color: glassTextSecondary }}>
              You have unsaved changes to this collection. Are you sure you want to leave?
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowUnsavedModal(false)}
                className="flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: isGlassLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)", color: glassText, border: `1px solid ${isGlassLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}` }}
              >
                Stay
              </button>
              <button
                onClick={doExitSearch}
                className="flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: "rgba(239,68,68,0.15)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.25)" }}
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
