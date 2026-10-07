"use client";

import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect, useDeferredValue, useSyncExternalStore } from "react";
import { useContainerWidth, type Layout, type LayoutItem } from "react-grid-layout";
import {
  SearchIcon, SettingsIcon, ArrowLeftIcon, SaveIcon, ImportIcon,
} from "@/components/icons";
import dynamic from "next/dynamic";
import type { DisplaySettings, FilterRules } from "@/types";
import { useStarboard } from "@/lib/starboard-context";
import { searchLinksRaw, linksCollection, linkFacetsCollection, facetsCollection, collectionsCollection, getRatingOverride, getLinkFacetVersion, subscribeLinkFacetChanges, filtersUseRating } from "@/lib/starboard-db";
import { Omnibar } from "@/components/omnibar/omnibar";
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
import { SaveCollectionModal } from "@/components/save-collection-modal";
import { StarRatingDefs } from "@/components/star-rating";
import { useGlassTheme, type GlassTheme } from "@/lib/glass-theme";
import { useSearchSession } from "@/hooks/use-search-session";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import type { OmnibarToken } from "@/types/omnibar";
import { DashboardResultsList } from "@/components/dashboard-results-list";
import { CollectionGrid, GRID_MARGIN, COL_UNIT, REFERENCE_COLS } from "@/components/collection-grid";
import { resolveBoardShortcut, isTypingTarget } from "@/lib/board-shortcuts";

// Overlays are not needed for first paint; they load at idle (or on first use)
// so their code — including the Unsplash picker — stays out of the boot bundle.
const SettingsPanel = dynamic(() => import("@/components/settings-panel").then((m) => m.SettingsPanel), { ssr: false });
const LinkEditPanel = dynamic(() => import("@/components/link-edit-panel").then((m) => m.LinkEditPanel), { ssr: false });
const LinkContextMenu = dynamic(() => import("@/components/link-context-menu").then((m) => m.LinkContextMenu), { ssr: false });

const subscribeNoop = () => () => {};
const getIsMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

type Settings = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  theme?: "glass-dark" | "glass-light";
  glassOpacity?: number;
  glassBlur?: number;
};

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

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

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [overlaysReady, setOverlaysReady] = useState(false);
  useEffect(() => {
    const ric = typeof requestIdleCallback === "function"
      ? requestIdleCallback(() => setOverlaysReady(true), { timeout: 2500 })
      : (setTimeout(() => setOverlaysReady(true), 1200) as unknown as number);
    return () => {
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(ric);
      else clearTimeout(ric);
    };
  }, []);
  const isMac = useSyncExternalStore(subscribeNoop, getIsMac, () => true);
  const modLabel = isMac ? "⌘" : "Ctrl+";
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; linkId: string; linkUrl: string } | null>(null);

  const session = useSearchSession({
    getCollection: useCallback((id: string) => {
      const c = collectionsCollection.get(id);
      return c ? { id: c.id, name: c.name, omnibarTokens: c.omnibarTokens ?? [] } : null;
    }, []),
    onCreate: useCallback(async (payload) => { await createCollection(payload); }, [createCollection]),
    onUpdate: useCallback(async (id, payload) => { await updateCollection(id, payload); }, [updateCollection]),
  });

  const searchMode = session.searchMode;
  const editingId = session.editingId;
  const collectionName = session.collectionName;
  const hasSearched = searchMode;

  // Live filters/display for results: compiled committed tokens + live typed text.
  // The Omnibar reports the live-compiled result via onChange; we hold it here.
  const [liveFilters, setLiveFilters] = useState<FilterRules>({});
  const [liveDisplay, setLiveDisplay] = useState<DisplaySettings>(DEFAULT_DISPLAY_SETTINGS);

  const headerRef = useRef<HTMLDivElement>(null);
  const searchbarRef = useRef<HTMLDivElement>(null);

  // Header wraps to two rows on small screens; track its real height so the
  // spacer/shadow positions move with it instead of hardcoding a single size.
  const [headerHeight, setHeaderHeight] = useState(72);
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [debouncedFilters, setDebouncedFilters] = useState<FilterRules>({});
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedFilters(liveFilters), 80);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [liveFilters]);

  const allTags = useMemo(
    () => facets.filter((f) => f.type === "tag").map((f) => f.name),
    [facets]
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
    setPendingGlass({ theme: themeVal, opacity: settingsData.glassOpacity ?? 75, blur: settingsData.glassBlur ?? 20, shadow: settingsData.glassShadow ?? 30 });
    setPendingBg({ 
      backgroundImage: settingsData.backgroundImage, 
      backgroundOverlayOpacity: settingsData.backgroundOverlayOpacity ?? 0,
      backgroundBlur: settingsData.backgroundBlur ?? 0,
    });
  }, [settingsData]);

  // Deep link ?edit=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (editId) session.editCollection(editId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusOmnibar = useCallback(() => {
    searchbarRef.current?.querySelector<HTMLInputElement>("[data-omnibar-input]")?.focus();
  }, []);

  // Board keyboard shortcuts: "/" or Mod+K search, N new card, Mod+S save,
  // Esc exits search (never click-outside).
  const shortcutCtx = { searchMode, saveModalOpen: session.saveModalOpen, exitModalOpen: session.exitModalOpen };
  const shortcutCtxRef = useRef(shortcutCtx);
  useLayoutEffect(() => { shortcutCtxRef.current = shortcutCtx; });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const action = resolveBoardShortcut(
        { key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, typing: isTypingTarget(e.target) },
        shortcutCtxRef.current,
      );
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case "focusSearch":
        case "newCard":
          focusOmnibar();
          break;
        case "save":
          session.openSaveModal();
          break;
        case "exit":
          session.requestExit();
          break;
        case "cancelExit":
          session.cancelExit();
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [focusOmnibar, session.openSaveModal, session.requestExit, session.cancelExit]);

  const handleOmnibarChange = useCallback(
    ({ filters, display }: { filters: FilterRules; display: DisplaySettings }) => {
      setLiveFilters(filters);
      setLiveDisplay(display);
    },
    []
  );

  const handleTokensChange = useCallback((tokens: OmnibarToken[]) => {
    session.setTokens(tokens);
  }, [session.setTokens]);

  const handleEditCollection = useCallback((id: string) => {
    session.editCollection(id);
  }, [session.editCollection]);

  const handleSearchModeChange = useCallback((active: boolean) => {
    if (active && !searchMode) session.setSearchMode(true);
  }, [searchMode, session.setSearchMode]);

  const handleLinkContextMenu = useCallback((e: React.MouseEvent, linkId: string, linkUrl: string) => {
    setContextMenu({ x: e.clientX, y: e.clientY, linkId, linkUrl });
  }, []);

  // Suggestion sources derived directly from raw collections — no enrichment
  // of the whole dataset. Tags come from reactive facet definitions; domains
  // from link URLs. Neither depends on rating changes.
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
        return allTags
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
    [allTags, suggestDomains]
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
      <div className="relative z-10 h-full flex flex-col">
        {/* Header — fixed, always visible */}
        <header
          ref={headerRef}
          className="fixed top-0 left-0 right-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 mx-4 mt-4 sm:px-8 sm:mx-6"
          style={{ 
            textShadow: "0 1px 3px rgba(0,0,0,0.5)",
            isolation: "isolate",
            transform: "translateZ(0)"   // helps contain backdrop-filter repaints from children
          }}>
          {/* Left: back, starboard name, collection name */}
          <div className="flex items-center gap-3 self-start shrink-0">
            <button
              onClick={() => session.requestExit()}
              className={`cursor-pointer p-1 rounded-lg transition-colors ${searchMode ? '' : 'invisible pointer-events-none'}`}
               style={{ color: glass.textSecondary }}
              title="Back to Dashboard"
            >
              <ArrowLeftIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                if (searchMode) session.requestExit();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
              style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
            >
              starboard
            </button>
            {searchMode && (
              <span
                data-testid="session-label"
                className="text-[13px] font-medium px-2 py-0.5 rounded-md text-white/80 hidden sm:inline truncate max-w-[220px]"
                style={{ background: "rgba(255,255,255,0.08)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
              >
                {editingId ? `Editing · ${collectionName || "card"}` : "New card"}
              </span>
            )}
          </div>

          {/* Center: omnibar — wraps to its own full-width row on small screens */}
          <div className="flex-1 flex justify-center min-w-0 order-3 w-full basis-full lg:order-1 lg:basis-auto lg:w-auto">
              <Omnibar
                key={session.sessionKey}
                initialTokens={editingId ? (collectionsCollection.get(editingId)?.omnibarTokens ?? []) : []}
                searchbarRef={searchbarRef}
                active={searchMode}
                onChange={handleOmnibarChange}
                onSearchModeChange={handleSearchModeChange}
                onTokensChange={handleTokensChange}
                totalCount={searchMode ? searchTotal : undefined}
                activeAreaRef={headerRef}
                isModalOpen={session.saveModalOpen}
                className="w-full max-w-2xl"
                glassStyle={glass}
                dynamicSuggestions={omnibarSuggestions}
              />
          </div>

          {/* Right: save, import and settings buttons */}
          <div className="flex items-center gap-2 self-start shrink-0 lg:order-2">
            <button
              type="button"
              data-testid={searchMode ? "save-card" : "new-card"}
              onClick={() => (searchMode ? session.openSaveModal() : focusOmnibar())}
              className="sb-hover-btn cursor-pointer flex items-center gap-1.5 px-3 h-10 rounded-full text-[12px] font-medium transition-colors"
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
                title={searchMode ? `${editingId ? "Update card" : "Save as card"} (${modLabel}S)` : "New card (N)"}
                aria-keyshortcuts={searchMode ? "Meta+S Control+S" : "N"}
              >
                {searchMode ? <SaveIcon className="w-3.5 h-3.5" /> : <span aria-hidden className="text-[15px] leading-none">+</span>}
                {searchMode ? (editingId ? "Update" : "Save") : "New card"}
                <kbd className="sb-kbd hidden md:inline-flex">{searchMode ? `${modLabel}S` : "N"}</kbd>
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
              aria-label="Import"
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
            aria-label="Settings"
          >
            <SettingsIcon className="w-4.5 h-4.5" />
            </button>
          </div>
        </header>

        {/* Spacer for fixed header — tracks wrapped/mobile height */}
        <div className="shrink-0" style={{ height: headerHeight + 78 }} />

        {/* Shadow bar — only visible in search mode */}
        {searchMode && (
          <div
            className="fixed left-0 right-0 pointer-events-none"
            style={{
              top: headerHeight + 28,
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
            textQuery={liveFilters.textQuery ?? ""}
            display={liveDisplay}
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
                type="button"
                aria-label="Create your first card"
                onClick={focusOmnibar}
                className="sb-focus rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
                style={{ background: glass.btnBg, border: `1px solid ${glass.btnBorder}`, boxShadow: glass.glassShadowStyle, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)` }}
              >
                <SearchIcon className="w-8 h-8" style={{ color: glass.btnText }} />
              </button>
              <p className="text-[14px] font-medium" style={{ color: glass.textMuted }}>
                Create your first card
              </p>
              <p className="text-[12px] mt-1" style={{ color: glass.isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                Press <kbd className="sb-kbd">N</kbd> or <kbd className="sb-kbd">/</kbd>, filter your links, then <kbd className="sb-kbd">{modLabel}S</kbd> to save
              </p>
            </div>
          </main>
        ) : (
          <main className={`flex-1 px-8 pt-[10] pb-8 overflow-y-auto custom-scrollbar ${searchMode ? 'hidden' : ''}`} ref={containerRef}>
            <CollectionGrid
              collections={collections}
              onEdit={handleEditCollection}
              onDelete={deleteCollection}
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
      {(overlaysReady || showSettings) && <SettingsPanel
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
      />}

      {/* Link edit panel */}
      {(overlaysReady || !!editingLinkId) && <LinkEditPanel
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
      />}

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
      {session.exitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.5)" }} onPointerDown={() => session.cancelExit()}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="unsaved-title"
            data-testid="unsaved-dialog"
            className="rounded-2xl p-6 w-full max-w-sm mx-4"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ background: glass.glassBg, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)`, borderColor: glass.glassBorder, borderWidth: "1px", boxShadow: `0 20px 60px rgba(0,0,0,${glass.shadowValue * 0.5})` }}
          >
            <h3 id="unsaved-title" className="text-[15px] font-semibold mb-2" style={{ color: glass.text }}>Unsaved changes</h3>
            <p className="text-[13px] mb-5" style={{ color: glass.textSecondary }}>
              {editingId
                ? `Your filter changes to "${collectionName || "this card"}" haven't been saved.`
                : "This search hasn't been saved as a card yet."}
            </p>
            <div className="flex gap-2">
              <button
                autoFocus
                onClick={() => session.cancelExit()}
                className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: glass.isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)", color: glass.text, border: `1px solid ${glass.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}` }}
              >
                Keep editing
              </button>
              <button
                onClick={() => { session.cancelExit(); session.openSaveModal(); }}
                className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: "rgba(59,130,246,0.2)", color: "#60a5fa", border: "1px solid rgba(59,130,246,0.3)" }}
              >
                {editingId ? "Update" : "Save"}
              </button>
              <button
                onClick={() => session.confirmExit()}
                className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: "rgba(239,68,68,0.15)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.25)" }}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save collection modal */}
      <SaveCollectionModal
        open={session.saveModalOpen}
        initialName={editingId && collectionName ? collectionName : ""}
        isEditing={!!editingId}
        filterCount={session.tokens.length}
        matchCount={searchTotal}
        onSave={async (name) => { await session.save(name); }}
        onSaveAsNew={async (name) => { await session.saveAsNew(name); }}
        onClose={() => session.closeSaveModal()}
        glassStyle={glass}
      />
    </div>
  );
}
