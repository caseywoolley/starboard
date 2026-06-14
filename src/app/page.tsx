"use client";

import { memo, useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect, useDeferredValue, useSyncExternalStore } from "react";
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
import { LinkEditPanel } from "@/components/link-edit-panel";
import { LinkContextMenu } from "@/components/link-context-menu";
import type { DisplaySettings, FilterRules, LinkSource } from "@/types";
import { getSize } from "@/types";
import { LinkItem, getLinkItemHeight, SIZE_SCALES } from "@/components/link-item";
import { useStarboard } from "@/lib/starboard-context";
import { searchLinksRaw, linksCollection, linkFacetsCollection, facetsCollection, getRatingOverride, getLinkFacetVersion, getFacetStructureVersion, subscribeLinkFacetChanges, filtersUseRating } from "@/lib/starboard-db";
import { Omnibar } from "@/components/omnibar/omnibar";
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
import { SaveCollectionModal } from "@/components/save-collection-modal";
import { StarRatingDefs } from "@/components/star-rating";
import { useGlassTheme, type GlassTheme } from "@/lib/glass-theme";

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
  showDescription: true,
  showRating: true,
  showDates: true,
  showVisitCount: true,
  showSource: false,
  showTags: true,
  size: "sm",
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

const DashboardResultsList = memo(function DashboardResultsList({
  results,
  hasSearched,
  textQuery,
  display,
  glass,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  results: any[];
  hasSearched: boolean;
  textQuery: string;
  display: DisplaySettings;
  glass: GlassTheme;
  onRatingChange: (linkId: string, rating: number) => void;
  onEditLink: (linkId: string) => void;
  onLinkContextMenu: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // Ignore 0-width reports from hidden containers (display:none during
        // view switching) — keeps column count stable while not visible.
        if (entry.contentRect.width > 0) setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const opacityPct = glass.opacity;
  const isLight = glass.isLight;

  const searchCardBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.9})`
    : `rgba(11, 14, 20, ${opacityPct})`;
  const searchCardBorder = isLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`;
  const searchCardShadow = isLight
    ? `0 4px 16px rgba(0, 0, 0, ${glass.shadowValue * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${glass.shadowValue}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`;

  const sizeKey = getSize(display);
  const scale = SIZE_SCALES[sizeKey];
  const isList = display.viewMode === "list";

  const searchRowHeight = getLinkItemHeight(display) + (isList ? 8 : 0);
  const searchGAP = scale.gap;
  const minCardWidth = (display.showTitle || display.showDescription || display.showRating) ? 160 : scale.favicon + 24;
  const searchColumns = isList ? 1 : Math.max(1, Math.floor((containerWidth - 24 + searchGAP) / (minCardWidth + searchGAP)));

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

  const hasResults = hasSearched && results.length > 0;

  return (
    <div ref={contentRef} className="flex-1 min-w-0 custom-scrollbar overflow-y-auto"
      style={{
        paddingLeft: "24px",
        paddingRight: "24px",
        paddingTop: "10px",
      } as React.CSSProperties}
    >
      {/* Single backdrop-blur surface for ALL rows — per-row backdrop-filter is
          one of the most expensive paint operations in Chromium and multiplies
          by every visible row. One layer here gives the same glass look. */}
      <div style={{
        background: "transparent",
        minHeight: "200px",
        ...(hasResults ? {
          backdropFilter: `blur(${glass.blur}px)`,
          WebkitBackdropFilter: `blur(${glass.blur}px)`,
          borderRadius: 12,
        } : null),
      }}>
        {(hasSearched && results.length > 0) ? (
          isList ? (
            <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
              {searchVirtualItems.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const start = rowIndex * searchColumns;
                const rowItems = results.slice(start, start + searchColumns);
                const link = rowItems[0];
                return (
                  <div key={link.id} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`,
                      height: `${searchRowHeight}px`,
                      boxSizing: "border-box",
                      background: searchCardBg,
                      border: `1px solid ${searchCardBorder}`,
                      boxShadow: searchCardShadow,
                      borderRadius: 12,
                      overflow: "hidden",
                    }}>
                    <LinkItem
                      link={link}
                      display={display}
                      glass={glass}
                      onRatingChange={onRatingChange}
                      onEdit={onEditLink}
                      onContextMenu={onLinkContextMenu}
                    />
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
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, height: `${searchRowHeight + searchGAP}px`, display: "grid", gridTemplateColumns: `repeat(${searchColumns}, 1fr)`, gap: `${searchGAP}px`, padding: `0 12px ${searchGAP}px`, boxSizing: "border-box", contain: "layout style paint" }}>
                    {rowItems.map(link => (
                      <div key={link.id}
                        style={{
                          height: "100%",
                          boxSizing: "border-box",
                          background: searchCardBg,
                          border: `1px solid ${searchCardBorder}`,
                          boxShadow: searchCardShadow,
                          borderRadius: 12,
                          overflow: "hidden",
                          padding: "3px",
                        }}>
                        <LinkItem
                          link={link}
                          display={display}
                          glass={glass}
                          onRatingChange={onRatingChange}
                          onEdit={onEditLink}
                          onContextMenu={onLinkContextMenu}
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )
        ) : hasSearched ? (
          <div className="flex flex-col items-center justify-center py-20" key="no-results">
            <InboxIcon className="w-12 h-12 mb-3" style={{ color: glass.isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.15)" }} />
            <p className="text-[14px] font-medium" style={{ color: glass.textMuted }}>
              {textQuery ? "No matches found" : "All your links will appear here"}
            </p>
            {!textQuery && (
              <p className="text-[12px] mt-1" style={{ color: glass.isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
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
  glass,
  gridWidth,
  gridCols,
  collectionLayouts,
  saveLayoutDebounced,
  linksReady,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  collections: any[];
  onEdit: (id: string, name: string) => void;
  glass: GlassTheme;
  gridWidth: number;
  gridCols: number;
  collectionLayouts: LayoutItem[];
  saveLayoutDebounced: (layout: Layout) => void;
  linksReady: boolean;
  onRatingChange?: (linkId: string, rating: number) => void;
  onEditLink?: (linkId: string) => void;
  onLinkContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  // Cards are fully virtualized lists (only visible rows render to the DOM),
  // so load every matching link to keep the card scrollable through its full
  // content. -1 means "unlimited" in searchLinksRaw.
  const PREVIEW_LIMIT = -1;

  const anyCollectionUsesRating = useMemo(
    () =>
      collections.some((col: any) => {
        const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
        return fr ? filtersUseRating(fr) : false;
      }),
    [collections],
  );

  // Internal subscription with relevance-aware snapshot: rating changes only
  // produce a new snapshot when some collection actually uses ratings; tag
  // structure changes always do. A star click on a non-rating dashboard
  // costs zero grid work.
  const facetVersion = useSyncExternalStore(
    subscribeLinkFacetChanges,
    () => (anyCollectionUsesRating ? getLinkFacetVersion() : getFacetStructureVersion()),
    () => 0,
  );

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
          const linkResult = searchLinksRaw(filterRules, PREVIEW_LIMIT, 0);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collections, linksReady, facetVersion]);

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
              glass={glass}
              linksReady={linksReady}
              onRatingChange={onRatingChange}
              onEditLink={onEditLink}
              onLinkContextMenu={onLinkContextMenu}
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
    createCollection,
    updateCollection,
    deleteCollection,
    saveLayout: saveLayoutMutation,
    saveSettings,
    isReady,
    linksReady,
    updateRating,
    updateLink,
    addTag,
    removeTag,
  } = useStarboard();

  const linkFacetVersion = useSyncExternalStore(subscribeLinkFacetChanges, getLinkFacetVersion, getLinkFacetVersion);

  // Use context collections directly — mirroring them into local state added an
  // extra render cycle on every change for no benefit.
  const collections = queryCollections;

  const [dragLayouts, setDragLayouts] = useState<LayoutItem[] | null>(null);
  useEffect(() => { setDragLayouts(null); }, [queryCollections]);

  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  const [showSettings, setShowSettings] = useState(false);
  const [pendingGlass, setPendingGlass] = useState({ theme: "glass-dark" as "glass-dark" | "glass-light", opacity: 75, blur: 20, shadow: 30 });
  const [pendingBg, setPendingBg] = useState({ 
    backgroundImage: null as string | null, 
    backgroundOverlayOpacity: 0,    // signed: >0 = darken with black, <0 = lighten with white, 0 = no tint
    backgroundBlur: 0               // px of blur applied to the background image
  });
  const [originalSettings, setOriginalSettings] = useState<{ glass: typeof pendingGlass; bg: typeof pendingBg } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width, containerRef } = useContainerWidth();
  const gridWidthRef = useRef(width);
  if (width > 0) gridWidthRef.current = width;
  const gridWidth = width > 0 ? width : gridWidthRef.current;

  const [searchMode, setSearchMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; linkId: string; linkUrl: string } | null>(null);

  const [searchFilters, setSearchFilters] = useState<FilterRules>(defaultFilters);
  const [searchDisplay, setSearchDisplay] = useState<DisplaySettings>(defaultDisplay);
  const [collectionName, setCollectionName] = useState("");
  const [saving, setSaving] = useState(false);
  const editLoading = false;
  const hasSearched = searchMode;
  const [hasEditChanges, setHasEditChanges] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const searchbarRef = useRef<HTMLDivElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const [hasTokens, setHasTokens] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [debouncedFilters, setDebouncedFilters] = useState(searchFilters);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedFilters(searchFilters);
    }, 80);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchFilters]);

  const allTags = useMemo(
    () => [...facetsCollection.values()].filter((f) => f.type === "tag").map((f) => f.name),
    [facetsCollection]
  );

  const editingLinkData = useMemo(() => {
    if (!editingLinkId) return null;
    const l = linksCollection.get(editingLinkId) as any;
    if (!l) return null;
    const linkFacets = [...linkFacetsCollection.values()].filter((lf) => lf.linkId === editingLinkId);
    const allFacets = [...facetsCollection.values()];
    const tagDefs = allFacets.filter((f) => f.type === "tag");
    const ratingDef = allFacets.find((f) => f.type === "rating");
    const override = getRatingOverride(editingLinkId);
    const rating =
      override !== undefined
        ? override
        : ratingDef
          ? Math.round((linkFacets.find((lf) => lf.facetDefinitionId === ratingDef.id)?.numericValue ?? 0) / 20)
          : 0;
    const tagNames = tagDefs
      .filter((d) => linkFacets.some((lf) => lf.facetDefinitionId === d.id))
      .map((d) => d.name);
    return {
      title: l.title as string,
      description: l.description as string,
      url: l.url as string,
      originalTitle: l.originalTitle as string | null,
      rating,
      tags: tagNames,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingLinkId, linkFacetVersion]);

  const deferredSearchMode = useDeferredValue(searchMode);

  // Raw search — no enrichment here; LinkItem enriches only visible rows.
  // Rating version is a dependency ONLY when the query actually uses ratings
  // (rating sort or rating filter), so a star click doesn't re-run the search.
  const searchRatingVersion = filtersUseRating(debouncedFilters) ? linkFacetVersion : 0;
  const searchResultsData = useMemo(() => {
    if (!deferredSearchMode) return { links: [], total: 0 };
    return searchLinksRaw(debouncedFilters, -1, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredSearchMode, debouncedFilters, linksReady, searchRatingVersion]);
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
    setPendingBg({ 
      backgroundImage: settingsData.backgroundImage, 
      backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 0,
      backgroundBlur: (settingsData as any).backgroundBlur ?? 0,
    });
  }, [settingsData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (editId) {
      setEditingId(editId);
      setSearchMode(true);
    }
  }, []);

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
      if (e.key === "Escape" && !isModalOpen) exitSearch();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [searchMode, isModalOpen]);

  useEffect(() => {
    if (!editingId) return;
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

  const handleModalSave = async (name: string) => {
    setSaving(true);
    const payload = {
      name,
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
    setIsModalOpen(false);
    if (window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  };

  const handleSaveClick = () => {
    setIsModalOpen(true);
  };

  const handleTokensChange = useCallback((tokens: any[]) => {
    setHasTokens(tokens.length > 0);
  }, []);

  // Stable callbacks for the always-mounted memoized CollectionGrid —
  // inline arrows here would invalidate its memo on every Home render.
  const handleEditCollection = useCallback((id: string, name: string) => {
    setSearchMode(true);
    setEditingId(id);
    setCollectionName(name || "");
  }, []);

  const handleLinkContextMenu = useCallback((e: React.MouseEvent, linkId: string, linkUrl: string) => {
    setContextMenu({ x: e.clientX, y: e.clientY, linkId, linkUrl });
  }, []);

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
    setHasEditChanges(false);
    if (window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  }

  function handleContentClick(e: React.MouseEvent) {
    if (!searchMode) return;
    const target = e.target as Node;
    if (searchbarRef.current?.contains(target)) return;
    if (saveButtonRef.current?.contains(target)) return;
    if ((target as Element).closest?.("a")) return;
    exitSearch();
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

  function toggleDisplay(key: keyof Omit<DisplaySettings, "viewMode" | "size" | "faviconSize">) {
    setSearchDisplay((d) => ({ ...d, [key]: !d[key] }));
  }

  const handleOmnibarChange = useCallback(
    ({ filters, display }: { filters: FilterRules; display: DisplaySettings }) => {
      setSearchFilters(filters);
      setSearchDisplay(display);
    },
    []
  );

  // Suggestion sources derived directly from raw collections — no enrichment
  // of the whole dataset. Tags come from facet definitions (already in memory);
  // domains from link URLs. Neither depends on rating changes.
  const suggestFacetVersion = getFacetStructureVersion();
  const suggestTags = useMemo(
    () => {
      void suggestFacetVersion;
      return [...facetsCollection.values()]
        .filter((f) => f.type === "tag")
        .map((f) => f.name);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linksReady, suggestFacetVersion, facets]
  );
  const suggestDomains = useMemo(
    () => {
      if (!linksReady) return [] as string[];
      const set = new Set<string>();
      for (const l of linksCollection.values()) {
        try { set.add(new URL(l.url).hostname.replace(/^www\./, "")); } catch {}
      }
      return [...set];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linksReady]
  );

  const omnibarSuggestions = useCallback(
    (param: OmnibarParam, query: string): OmnibarParamOption[] => {
      const q = query.toLowerCase();
      if (param.suggest === "tags") {
        return suggestTags
          .filter((t) => t.toLowerCase().includes(q))
          .slice(0, 8)
          .map((t) => ({ value: t, label: t }));
      }
      if (param.suggest === "domains") {
        return suggestDomains
          .filter((d) => d.toLowerCase().includes(q))
          .slice(0, 8)
          .map((d) => ({ value: d, label: d }));
      }
      return [];
    },
    [suggestTags, suggestDomains]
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
  const initialBgRef = useRef(true);
  useLayoutEffect(() => {
    if (initialBgRef.current) {
      initialBgRef.current = false;
      return;
    }
    document.documentElement.style.setProperty("--sb-bg", bgImage ? `url(${bgImage})` : "none");
  }, [bgImage]);
  // Signed overlay: positive = black tint (darken), negative = white tint (lighten), 0 = no tint
  const rawOverlay = pendingBg.backgroundOverlayOpacity ?? 0;
  const overlayAmount = Math.abs(rawOverlay) / 100;
  const overlayColor = rawOverlay > 0 
    ? `rgba(0, 0, 0, ${overlayAmount})` 
    : rawOverlay < 0 
      ? `rgba(255, 255, 255, ${overlayAmount})` 
      : 'transparent';

  const bgBlur = pendingBg.backgroundBlur ?? 0;
  const glassOpacity = pendingGlass.opacity ?? 75;
  const glassBlur = pendingGlass.blur ?? 20;
  const glassShadow = (pendingGlass.shadow ?? 30) / 100;
  const isGlassLight = pendingGlass.theme === "glass-light";

  const glass = useGlassTheme({
    isLight: isGlassLight,
    opacity: glassOpacity / 100,
    blur: glassBlur,
    shadow: glassShadow,
  });


  return (
    <div className="relative w-full h-screen overflow-hidden" style={{ background: "var(--sb-bg-deep)" }}>
      {/* Shared SVG defs for star rating gradients (one per document) */}
      <StarRatingDefs />
      {/* Background image */}
      <div
        suppressHydrationWarning
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `var(--sb-bg, none)`,
          opacity: bgImage ? 1 : 0,
          filter: bgBlur > 0 ? `blur(${bgBlur}px)` : undefined,
        }}
      />
      {/* Tint overlay: black to darken, white to lighten (0 = neutral) */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{ background: overlayColor }}
      />

      {/* Content */}
      <div className="relative z-10 h-full flex flex-col" onClick={handleContentClick}>
        {/* Header — fixed, always visible */}
        <header
          ref={headerRef}
          onClick={(e) => {
            if (!searchMode) return;
            const t = e.target as Node;
            if (searchbarRef.current?.contains(t)) return;
            if (saveButtonRef.current?.contains(t)) return;
            exitSearch();
          }}
          className="fixed top-0 left-0 right-0 z-20 flex items-center gap-4 px-8 py-4 mx-6 mt-4"
          style={{ 
            textShadow: "0 1px 3px rgba(0,0,0,0.5)",
            isolation: "isolate",
            transform: "translateZ(0)"   // helps contain backdrop-filter repaints from children
          }}>
          {/* Left: back, starboard name, collection name */}
          <div className="flex items-center gap-3 self-start">
            <button
              onClick={exitSearch}
              className={`cursor-pointer p-1 rounded-lg transition-colors ${searchMode ? '' : 'invisible pointer-events-none'}`}
               style={{ color: glass.textSecondary }}
              title="Back to Dashboard"
            >
              <ArrowLeftIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                if (searchMode) exitSearch();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
              style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
            >
              starboard
            </button>
            {editingId && collectionName && (
              <span
                className="text-[15px] font-normal opacity-60 text-white hidden sm:inline"
                style={{ textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
              >
                {collectionName}
              </span>
            )}
          </div>

          {/* Center: omnibar */}
          <div className="flex-1 flex justify-center">
              <Omnibar
              searchbarRef={searchbarRef}
              active={searchMode}
              onChange={handleOmnibarChange}
              onSearchModeChange={(active) => {
                if (active && !searchMode) setSearchMode(true);
              }}
              onTokensChange={handleTokensChange}
              totalCount={searchMode ? searchTotal : undefined}
              activeAreaRef={headerRef}
              isModalOpen={isModalOpen}
              className="w-full max-w-2xl"
              glassStyle={glass}
              dynamicSuggestions={omnibarSuggestions}
            />
          </div>

          {/* Right: save, import and settings buttons */}
          <div className="flex items-center gap-2 self-start">
            <button
              ref={saveButtonRef}
              onClick={handleSaveClick}
              className={`sb-hover-btn cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${searchMode ? '' : 'invisible pointer-events-none'}`}
                style={{
                   "--hbg": glass.btnBg,
                   "--htext": glass.btnText,
                   "--hbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                   "--htext-hover": glass.isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
                   borderColor: glass.btnBorder,
                   borderWidth: "1px",
                   boxShadow: glass.glassShadowStyle,
                   backdropFilter: `blur(${glass.blur}px)`,
                   WebkitBackdropFilter: `blur(${glass.blur}px)`,
                 } as React.CSSProperties}
                title={editingId ? "Update Collection" : "Save as Collection"}
              >
                <SaveIcon className="w-3 h-3" />
                {editingId ? "Update" : "Save"}
              </button>
            <button
              onClick={() => window.location.href = "/import"}
              className="sb-hover-btn cursor-pointer rounded-full w-10 h-10 flex items-center justify-center transition-colors"
               style={{
                 "--hbg": glass.btnBg,
                 "--htext": glass.btnText,
                 "--hbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                 "--htext-hover": glass.isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
                 borderColor: glass.btnBorder,
                 borderWidth: "1px",
                 boxShadow: glass.glassShadowStyle,
                 backdropFilter: `blur(${glass.blur}px)`,
                 WebkitBackdropFilter: `blur(${glass.blur}px)`,
               } as React.CSSProperties}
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
            className="sb-hover-btn cursor-pointer rounded-full w-10 h-10 flex items-center justify-center transition-colors"
            style={{
              "--hbg": glass.btnBg,
              "--htext": glass.btnText,
              "--hbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
              "--htext-hover": glass.isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
              borderColor: glass.btnBorder,
              borderWidth: "1px",
              boxShadow: glass.glassShadowStyle,
              backdropFilter: `blur(${glass.blur}px)`,
              WebkitBackdropFilter: `blur(${glass.blur}px)`,
            } as React.CSSProperties}
            title="Settings"
          >
            <SettingsIcon className="w-4.5 h-4.5" />
            </button>
          </div>
        </header>

        {/* Spacer for fixed header */}
        <div className="shrink-0" style={{ height: "150px" }} />

        {/* Shadow bar — only visible in search mode */}
        {searchMode && (
          <div
            className="fixed left-0 right-0 pointer-events-none"
            style={{
              top: "100px",
              height: "50px",
              zIndex: 14,
              boxShadow: glass.glassShadowStyle,
            }}
          />
        )}

        {/* Search mode */}
        <div className={`flex-1 overflow-y-auto custom-scrollbar ${searchMode ? '' : 'hidden'}`}
          style={{ paddingTop: "10px" }}
        >
          <DashboardResultsList
            results={searchResults}
            hasSearched={hasSearched}
            textQuery={searchFilters.textQuery ?? ""}
            display={searchDisplay}
            glass={glass}
            onRatingChange={updateRating}
            onEditLink={setEditingLinkId}
            onLinkContextMenu={handleLinkContextMenu}
          />
        </div>

        {/* Collection grid — ALWAYS mounted; search mode just hides it via CSS.
            Switching dashboard ↔ search is a pure visibility toggle: no remount,
            no virtualizer/grid-layout teardown, no preview re-query. */}
        {collections.length === 0 ? (
          <main className={`flex-1 px-8 pt-[10] pb-8 overflow-y-auto custom-scrollbar ${searchMode ? 'hidden' : ''}`} ref={containerRef}>
            <div className="flex flex-col items-center justify-center h-[60vh]">
              <button
                onClick={() => {
                  setSearchMode(true);
                }}
                className="rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
                style={{ background: glass.btnBg, border: `1px solid ${glass.btnBorder}`, boxShadow: glass.glassShadowStyle, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)` }}
              >
                <SearchIcon className="w-8 h-8" style={{ color: glass.btnText }} />
              </button>
              <p className="text-[14px] font-medium" style={{ color: glass.textMuted }}>
                Create your first collection
              </p>
              <p className="text-[12px] mt-1" style={{ color: glass.isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                Search your links and save as a collection
              </p>
            </div>
          </main>
        ) : (
          <main className={`flex-1 px-8 pt-[10] pb-8 overflow-y-auto custom-scrollbar ${searchMode ? 'hidden' : ''}`} ref={containerRef}>
            <CollectionGrid
              collections={collections}
              onEdit={handleEditCollection}
              glass={glass}
              gridWidth={gridWidth}
              gridCols={gridCols}
              collectionLayouts={collectionLayouts}
              saveLayoutDebounced={saveLayoutDebounced}
              linksReady={linksReady}
              onRatingChange={updateRating}
              onEditLink={setEditingLinkId}
              onLinkContextMenu={handleLinkContextMenu}
            />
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
                backgroundBlur: pendingBg.backgroundBlur,
              } as any);
            }
          setShowSettings(false);
          setOriginalSettings(null);
        }}
        onOpen={() => setOriginalSettings({ glass: { ...pendingGlass }, bg: { ...pendingBg } })}
        glass={pendingGlass}
        glassTheme={glass}
        onChangeGlass={(partial) => setPendingGlass((p) => ({ ...p, ...partial }))}
        original={originalSettings}
        bg={pendingBg}
        onChangeBg={(partial) => setPendingBg((p) => ({ ...p, ...partial }))}
      />

      {/* Link edit panel */}
      <LinkEditPanel
        open={!!editingLinkId}
        linkId={editingLinkId}
        linkTitle={editingLinkData?.title ?? ""}
        linkDescription={editingLinkData?.description ?? ""}
        linkUrl={editingLinkData?.url ?? ""}
        linkOriginalTitle={editingLinkData?.originalTitle ?? null}
        linkRating={editingLinkData?.rating ?? 0}
        linkTags={editingLinkData?.tags ?? []}
        allTags={allTags}
        glass={glass}
        onClose={() => setEditingLinkId(null)}
        onUpdateLink={updateLink}
        onUpdateRating={updateRating}
        onAddTag={addTag}
        onRemoveTag={removeTag}
      />

      {/* Link context menu */}
      {contextMenu && (
        <LinkContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          linkId={contextMenu.linkId}
          linkUrl={contextMenu.linkUrl}
          glass={glass}
          onEdit={(id) => setEditingLinkId(id)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Unsaved changes modal */}
      {showUnsavedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.5)" }}>
          <div
            className="rounded-2xl p-6 w-full max-w-sm mx-4"
            style={{ background: glass.glassBg, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)`, borderColor: glass.glassBorder, borderWidth: "1px", boxShadow: `0 20px 60px rgba(0,0,0,${glass.shadowValue * 0.5})` }}
          >
            <h3 className="text-[15px] font-semibold mb-2" style={{ color: glass.text }}>Unsaved Changes</h3>
            <p className="text-[13px] mb-5" style={{ color: glass.textSecondary }}>
              You have unsaved changes to this collection. Are you sure you want to leave?
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowUnsavedModal(false)}
                className="flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: glass.isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)", color: glass.text, border: `1px solid ${glass.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}` }}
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

      {/* Save collection modal */}
      <SaveCollectionModal
        open={isModalOpen}
        initialName={editingId && collectionName ? collectionName : ""}
        isEditing={!!editingId}
        onSave={handleModalSave}
        onClose={() => setIsModalOpen(false)}
        glassStyle={glass}
      />
    </div>
  );
}
