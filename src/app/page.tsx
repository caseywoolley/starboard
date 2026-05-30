"use client";

import { memo, useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from "react";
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
import { FaviconImage } from "@/components/favicon";
import type { DisplaySettings, FilterRules, LinkSource } from "@/types";
import { useStarboard } from "@/lib/starboard-context";
import { searchLinks as dbSearchLinks } from "@/lib/starboard-db";
import { Omnibar } from "@/components/omnibar/omnibar";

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

const LIST_FAV_SIZES = { sm: 16, md: 32, lg: 64 } as const;
const CARD_FAV_SIZES = { sm: 16, md: 32, lg: 64 } as const;

const DashboardResultsList = memo(function DashboardResultsList({
  results,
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
  glassOpacity,
  glassShadow,
}: {
  results: any[];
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
  glassOpacity: number;
  glassShadow: number;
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

  // Match collection-card item colours
  const opacityPct = glassOpacity;
  const isLight = isGlassLight;
  const titleColor = isLight ? "#1a1a2e" : "rgba(255,255,255,0.95)";
  const descColor = isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)";
  const metaColor = isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.3)";
  const dividerColor = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)";
  const cardBgItem = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.15})`
    : `rgba(255, 255, 255, ${opacityPct * 0.04})`;
  const cardBorderItem = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
  const cardItemHoverBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.27})`
    : `rgba(255, 255, 255, ${opacityPct * 0.16})`;

  // Collection-card-matching container styles (exact match with collection-card.tsx)
  const searchCardBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.9})`
    : `rgba(11, 14, 20, ${opacityPct})`;
  const searchCardBorder = isLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`;
  const searchCardShadow = isLight
    ? `0 4px 16px rgba(0, 0, 0, ${glassShadow * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${glassShadow}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`;

  const searchGAP = 2;
  const cardFavSize = CARD_FAV_SIZES[display.faviconSize ?? "sm"];
  const listFavSize = LIST_FAV_SIZES[display.faviconSize ?? "sm"];
  const descH = display.showDescription ? 20 : 0;
  const metaH = (display.showRating || display.showVisitCount || display.showDates || display.showSource) ? 18 : 0;
  const listRowH = 48;
  // Row height matching collection-card layout
  const baseH = 16 + cardFavSize;
  const titleH = display.showTitle ? 20 : 0;
  const searchRowHeight = display.viewMode === "list" ? listRowH : baseH + titleH + descH + metaH;
  const minCardWidth = (display.showTitle || display.showDescription || display.showRating) ? 160 : cardFavSize + 24;
  const searchColumns = display.viewMode === "list" ? 1 : Math.max(1, Math.floor((containerWidth + searchGAP) / (minCardWidth + searchGAP)));

  const searchGetScrollElement = useCallback(() => contentRef.current, []);
  const searchEstimateSize = useCallback(() => searchRowHeight + searchGAP, [searchRowHeight, searchGAP]);

  const searchOverscan = Math.min(10, Math.ceil(40 / Math.max(1, searchColumns)));

  const searchVirtualizer = useVirtualizer({
    count: results.length === 0 ? 0 : Math.ceil(results.length / searchColumns),
    getScrollElement: searchGetScrollElement,
    estimateSize: searchEstimateSize,
    overscan: searchOverscan,
  });

  const searchVirtualItems = searchVirtualizer.getVirtualItems();

  function stars(rating: number) {
    return "\u2605".repeat(Math.min(rating, 5)) + "\u2606".repeat(Math.max(0, 5 - rating));
  }

  const card = (link: any) => (
    <div key={link.id}
      className="rounded-xl overflow-hidden min-w-0"
      style={{
        background: searchCardBg,
        border: `1px solid ${searchCardBorder}`,
        boxShadow: searchCardShadow,
        backdropFilter: `blur(${glassBlur}px)`,
        WebkitBackdropFilter: `blur(${glassBlur}px)`,
        padding: "3px",
      }}>
      <a href={link.url} target="_blank" rel="noopener noreferrer"
         className="block p-2 rounded-lg transition-colors"
         style={{ background: cardBgItem, border: `1px solid ${cardBorderItem}`, cursor: "pointer" }}
         onMouseEnter={(e) => { e.currentTarget.style.background = cardItemHoverBg; }}
         onMouseLeave={(e) => { e.currentTarget.style.background = cardBgItem; }}>
        <div className="flex items-center gap-1.5" style={{ justifyContent: display.showTitle ? "start" : "center" }}>
          {display.showFavicon && (
            <FaviconImage url={link.url} size={cardFavSize}
                 className="rounded-sm" />
          )}
          {display.showTitle && <span className="text-[11px] font-medium truncate" style={{ color: titleColor }}>{link.title}</span>}
        </div>
        {display.showDescription && link.description && <p className="text-[10px] line-clamp-2" style={{ color: descColor }}>{link.description}</p>}
        <div className="flex items-center gap-2 mt-1">
          {display.showRating && <span className="text-[9px]" style={{ color: "#fbbf24" }}>{stars((link as any).rating)}</span>}
          {display.showVisitCount && link.visitCount > 0 && <span className="text-[9px]" style={{ color: metaColor }}>{link.visitCount}v</span>}
          {display.showDates && <span className="text-[9px]" style={{ color: metaColor }}>{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
          {display.showSource && <span className="text-[9px] uppercase font-medium" style={{ color: metaColor }}>{link.source.replace("import_", "")}</span>}
        </div>
      </a>
    </div>
  );

  const listCard = (link: any) => (
    <div key={link.id}
      className="rounded-xl overflow-hidden transition-colors"
      style={{
        background: searchCardBg,
        border: `1px solid ${searchCardBorder}`,
        boxShadow: searchCardShadow,
        backdropFilter: `blur(${glassBlur}px)`,
        WebkitBackdropFilter: `blur(${glassBlur}px)`,
      }}>
      <a href={link.url} target="_blank" rel="noopener noreferrer"
         className="flex items-center gap-2 px-3 py-2 transition-colors group"
         style={{ cursor: "pointer" }}
         onMouseEnter={(e) => { e.currentTarget.style.background = isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)"; }}
         onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
        {display.showFavicon && (
          <FaviconImage url={link.url} size={listFavSize}
               className="rounded-sm" />
        )}
        <div className="flex-1 min-w-0">
          {display.showTitle && <span className="text-[12px] font-medium truncate block" style={{ color: titleColor }}>{link.title}</span>}
          {display.showDescription && link.description && <span className="text-[10px] truncate block" style={{ color: descColor }}>{link.description}</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {display.showRating && <span className="text-[10px]" style={{ color: "#fbbf24" }}>{stars((link as any).rating)}</span>}
          {display.showSource && <span className="text-[9px] uppercase font-medium" style={{ color: metaColor }}>{link.source?.replace("import_", "")}</span>}
          {display.showVisitCount && link.visitCount > 0 && <span className="text-[10px]" style={{ color: metaColor }}>{link.visitCount}v</span>}
          {display.showDates && <span className="text-[10px]" style={{ color: metaColor }}>{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
        </div>
      </a>
    </div>
  );

  return (
    <div ref={contentRef} className="flex-1 min-w-0 custom-scrollbar overflow-y-auto"
      style={{
        paddingLeft: "24px",
        paddingRight: "24px",
        paddingTop: "10px",
        marginTop: "62px",
        boxShadow: isLight
          ? "inset 0 18px 24px -14px rgba(0,0,0,0.25)"
          : "inset 0 18px 24px -14px rgba(0,0,0,0.65)",
      }}>
      <div style={{ background: "transparent", minHeight: "200px" }}>
        {(hasSearched && results.length > 0) ? (
          display.viewMode === "list" ? (
            <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
              {searchVirtualItems.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const start = rowIndex * searchColumns;
                const rowItems = results.slice(start, start + searchColumns);
                const link = rowItems[0];
                return (
                  <div key={link.id} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                    {listCard(link)}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
              {searchVirtualItems.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const start = rowIndex * searchColumns;
                const rowItems = results.slice(start, start + searchColumns);
                return (
                  <div key={rowIndex} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, display: "grid", gridTemplateColumns: `repeat(${searchColumns}, 1fr)`, gap: `${searchGAP}px`, padding: `0 12px ${searchGAP}px`, contain: "layout style paint" }}>
                    {rowItems.map(link => card(link))}
                  </div>
                );
              })}
            </div>
          )
        ) : hasSearched ? (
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
        ) : null}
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
  linksReady,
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
  linksReady: boolean;
}) {
  const cards = useMemo(() => {
    const result: Array<{
      key: string;
      collection: any;
      previewLinks: any[];
      totalCount: number;
    }> = [];
    for (const col of collections) {
      const filterRules = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : (col.filterRules || null);
      const displaySettings = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
      let previewLinks: any[] = [];
      let totalCount = 0;
      try {
        if (filterRules) {
          const linkResult = dbSearchLinks(filterRules, -1, 0);
          previewLinks = linkResult.links;
          totalCount = linkResult.total;
        }
      } catch (e) {}
      result.push({
        key: col.id,
        collection: { id: col.id, name: col.name, filterRules, displaySettings },
        previewLinks,
        totalCount,
      });
    }
    return result;
  }, [collections, linksReady]);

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
      resizeConfig={{ handles: ["n", "s", "e", "w", "ne", "nw", "se", "sw"] }}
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
            linksReady={linksReady}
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
    linksReady,
  } = useStarboard();

  // Local copy of collections for optimistic layout updates (kept for grid drag-drop)
  const [collections, setCollections] = useState<any[]>(queryCollections);

  // Keep local collections in sync when context updates (after mutations)
  useEffect(() => {
    setCollections(queryCollections);
  }, [queryCollections]);

  // Separate layout state for immediate grid updates on drag/resize (avoids full page re-render)
  const [dragLayouts, setDragLayouts] = useState<LayoutItem[] | null>(null);
  // Clear drag layouts when context syncs (after persistence completes)
  useEffect(() => { setDragLayouts(null); }, [queryCollections]);

  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  const [showSettings, setShowSettings] = useState(false);
  const [pendingGlass, setPendingGlass] = useState({ theme: "glass-dark" as "glass-dark" | "glass-light", opacity: 75, blur: 20, shadow: 30 });
  const [pendingBg, setPendingBg] = useState({ backgroundImage: null as string | null, backgroundOverlayOpacity: 55 });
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

  const handleOmnibarChange = useCallback(
    ({ filters, display }: { filters: FilterRules; display: DisplaySettings }) => {
      setSearchFilters(filters);
      setSearchDisplay(display);
    },
    []
  );

  const computedLayouts: LayoutItem[] = useMemo(() => collections.map((col: any, i: number) => {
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

  const collectionLayouts = dragLayouts ?? computedLayouts;

  const saveLayoutDebounced = useCallback(
    (layout: Layout) => {
      const scale = gridColsRef.current / REFERENCE_COLS;
      const updates = layout.map((l) => ({
        id: l.i,
        layoutPosition: { x: Math.round(l.x / scale), y: l.y, w: Math.max(1, Math.round(l.w / scale)), h: l.h },
      }));

      setDragLayouts([...layout]);

      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        if (updates.length > 0) {
          saveLayoutMutation(updates);
        }
      }, 300);
    },
    [saveLayoutMutation]
  );

  const bgImage = pendingBg.backgroundImage || settingsData?.backgroundImage || DEFAULT_BG;
  // Sync CSS variable — skip initial mount so pre-hydration paint is preserved
  const initialBgRef = useRef(true);
  useLayoutEffect(() => {
    if (initialBgRef.current) {
      initialBgRef.current = false;
      return;
    }
    document.documentElement.style.setProperty("--sb-bg", bgImage ? `url(${bgImage})` : "none");
  }, [bgImage]);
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
        suppressHydrationWarning
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{
            backgroundImage: `var(--sb-bg, none)`,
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
            onClick={() => searchMode ? exitSearch() : window.scrollTo({ top: 0, behavior: "smooth" })}
            className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
            style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
          >
            starboard
          </button>

          {/* Omnibar search */}
          <div className="flex-1 flex justify-center">
            <Omnibar
              onChange={handleOmnibarChange}
              onSearchModeChange={(active) => {
                if (active && !searchMode) setSearchMode(true);
              }}
              className="w-full max-w-2xl"
              glassStyle={{
                bg: glassBg,
                border: glassBorder,
                blur: glassBlur,
                shadow: glassShadowStyle,
                contentBg: glassContentBg,
                cardBg,
                cardHoverBg,
                isLight: isGlassLight,
                text: glassText,
                textSecondary: glassTextSecondary,
                textMuted: glassTextMuted,
              }}
            />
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
          suppressHydrationWarning
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            top: "0px",
            height: "140px",
            zIndex: 14,
            backgroundImage: `var(--sb-bg, var(--sb-bg-deep))`,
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
            {/* Collection save toolbar — compact bar below header */}
            <div
              className="fixed left-0 right-0 z-15 flex items-center justify-center gap-3 px-8 py-2"
              style={{ top: "88px" }}
            >
              <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: glassBg, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)`, borderColor: glassBorder, borderWidth: "1px", boxShadow: glassShadowStyle }}>
                <button
                  onClick={exitSearch}
                  className="p-1.5 rounded-lg transition-colors"
                  style={{ color: glassTextSecondary }}
                  title="Back to Dashboard"
                >
                  <ArrowLeftIcon className="w-4 h-4" />
                </button>
                <span className="text-[11px]" style={{ color: glassTextMuted }}>
                  {searchResults.length} links
                </span>
                {editingName ? (
                  <>
                    <input
                      type="text"
                      value={collectionName}
                      onChange={(e) => setCollectionName(e.target.value)}
                      className="bg-transparent text-[12px] font-medium outline-none w-32"
                      style={{ color: glassText }}
                      autoFocus
                      placeholder="Collection name..."
                      onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") { setEditingName(false); setCollectionName(""); } }}
                    />
                    <button
                      onClick={handleSave}
                      disabled={saving || !collectionName.trim()}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
                      style={{ background: glassContentBg, color: collectionName.trim() ? glassText : glassTextMuted, border: `1px solid ${glassBorder}`, opacity: saving ? 0.6 : 1 }}
                    >
                      <SaveIcon className="w-3 h-3" />
                      {saving ? "..." : editingId ? "Update" : "Save"}
                    </button>
                    <button
                      onClick={() => { setEditingName(false); setCollectionName(""); }}
                      className="px-2 py-1 rounded-lg text-[11px] transition-colors"
                      style={{ color: glassTextSecondary }}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    {editingId && (
                      <span className="text-[12px] font-medium truncate max-w-[160px]" style={{ color: glassText }}>
                        {collectionName}
                      </span>
                    )}
                    <button
                      onClick={() => setEditingName(true)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
                      style={{ background: glassContentBg, color: glassText, border: `1px solid ${glassBorder}` }}
                    >
                      <SaveIcon className="w-3 h-3" />
                      {editingId ? "Edit" : "Save as Collection"}
                    </button>
                  </>
                )}
              </div>
            </div>

            <DashboardResultsList
              results={searchResults}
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
              glassOpacity={glassOpacity}
              glassShadow={glassShadow}
            />
           </>
         ) : (
          /* Collection grid */
          <main className="flex-1 px-8 pt-[48] pb-8 overflow-y-auto custom-scrollbar" ref={containerRef}>
            {collections.length === 0 ? (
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
                linksReady={linksReady}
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
