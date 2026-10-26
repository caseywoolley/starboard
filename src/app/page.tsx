"use client";

import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect, useDeferredValue, useSyncExternalStore } from "react";
import { useContainerWidth, type Layout, type LayoutItem } from "react-grid-layout";
import {
  SearchIcon, SettingsIcon, XIcon, SaveIcon,
} from "@/components/icons";
import dynamic from "next/dynamic";
import type { DisplaySettings, FilterRules } from "@/types";
import { useStarboard, type SettingsData } from "@/lib/starboard-context";
import { searchLinksRaw, linksCollection, linkFacetsCollection, facetsCollection, collectionsCollection, getRatingOverride, getLinkFacetVersion, subscribeLinkFacetChanges, filtersUseRating } from "@/lib/starboard-db";
import { Omnibar } from "@/components/omnibar/omnibar";
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
import { SaveCollectionModal } from "@/components/save-collection-modal";
import { StarRatingDefs } from "@/components/star-rating";
import { useGlassTheme, type GlassTheme } from "@/lib/glass-theme";
import { useSearchSession } from "@/hooks/use-search-session";
import { useAppearanceDraftSync } from "@/hooks/use-appearance-draft-sync";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import type { OmnibarToken } from "@/types/omnibar";
import { DashboardResultsList } from "@/components/dashboard-results-list";
import { CollectionGrid, type DragPoint } from "@/components/collection-grid";
import {
  CARD_ROW_HEIGHT,
  DEFAULT_DENSITY,
  cardGridGap,
  normalizeDensity,
  previewDensity,
  TOP_BAR_HEIGHT,
  GRID_UNIT,
  type Density,
} from "@/lib/grid-unit";
import { rowsForVisiblePage } from "@/lib/card-fit";
import { resolveBoardShortcut, resolveDashboardShortcut, isTypingTarget } from "@/lib/board-shortcuts";
import { DashboardTabs } from "@/components/dashboard-tabs";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  PAGE_COLS, PAGE_ROWS, dashboardOf, findFreeSpot, fitToPage, getDashboards, nextDashboardName, type Dashboard,
  effectiveAppearance, appearanceSavePayload, type AppearanceScope, type DashboardAppearance,
} from "@/lib/dashboards";
import type { CreateCollectionPayload } from "@/lib/starboard-context";
import { isDisplayControlToken, withViewSetting, type ViewSettingKey } from "@/lib/display-tokens";
import { duplicateCollection } from "@/lib/collection-duplicate";
import { useBootReveal } from "@/hooks/use-boot-reveal";
import { useModalPresence } from "@/hooks/use-modal-presence";

const ACTIVE_DASHBOARD_KEY = "sb-active-dashboard";
const CLEAN_VIEW_KEY = "sb-clean-view";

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

  // ── Dashboards: fixed pages; the board shows only the active page's cards.
  const dashboards = useMemo(() => getDashboards(settingsData), [settingsData]);
  const dashboardsRef = useRef(dashboards);
  dashboardsRef.current = dashboards;
  const [storedDashboardId, setStoredDashboardId] = useState<string | null>(null);
  useEffect(() => { setStoredDashboardId(localStorage.getItem(ACTIVE_DASHBOARD_KEY)); }, []);
  const activeDashboardId = dashboards.some((d) => d.id === storedDashboardId) ? storedDashboardId! : dashboards[0].id;
  const selectDashboard = useCallback((id: string) => {
    setStoredDashboardId(id);
    localStorage.setItem(ACTIVE_DASHBOARD_KEY, id);
  }, []);
  const collections = useMemo(
    () => queryCollections.filter((c) => dashboardOf(c, dashboards) === activeDashboardId),
    [queryCollections, dashboards, activeDashboardId],
  );
  const cardCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of queryCollections) { const d = dashboardOf(c, dashboards); counts[d] = (counts[d] ?? 0) + 1; }
    return counts;
  }, [queryCollections, dashboards]);

  const [dragLayouts, setDragLayouts] = useState<LayoutItem[] | null>(null);
  useEffect(() => { setDragLayouts(null); }, [queryCollections, activeDashboardId]);

  const createDashboard = useCallback((): Dashboard => {
    const page = { id: crypto.randomUUID(), name: nextDashboardName(dashboards) };
    saveSettings({ dashboards: [...dashboards, page] });
    selectDashboard(page.id);
    return page;
  }, [dashboards, saveSettings, selectDashboard]);
  const renameDashboard = useCallback((id: string, name: string) => {
    saveSettings({ dashboards: dashboards.map((d) => (d.id === id ? { ...d, name } : d)) });
  }, [dashboards, saveSettings]);
  const [pendingDashboardDelete, setPendingDashboardDelete] = useState<string | null>(null);
  const cancelDashboardDelete = useCallback(() => setPendingDashboardDelete(null), []);
  const requestDeleteDashboard = useCallback((id: string) => {
    if (dashboards.length > 1) setPendingDashboardDelete(id);
  }, [dashboards.length]);
  const deleteDashboard = useCallback((id: string) => {
    setPendingDashboardDelete(null);
    if (dashboards.length <= 1) return;
    const cards = queryCollections.filter((c) => dashboardOf(c, dashboards) === id);
    for (const c of cards) deleteCollection(c.id);
    const rest = dashboards.filter((d) => d.id !== id);
    saveSettings({ dashboards: rest });
    if (id === activeDashboardId) selectDashboard(rest[Math.max(0, dashboards.findIndex((d) => d.id === id) - 1)].id);
  }, [dashboards, queryCollections, deleteCollection, saveSettings, activeDashboardId, selectDashboard]);

  // Dragging a collection onto another dashboard's tab moves it to that dashboard.
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const [draggingCard, setDraggingCard] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const tabAt = useCallback((point: DragPoint): string | null => {
    if (!point) return null;
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="dashboard-tabs"] [data-dashboard-id]')) {
      const r = el.getBoundingClientRect();
      // Generous hit area: the pointer is usually under the dragged card's header, not exactly on the tab.
      if (point.x >= r.left - 12 && point.x <= r.right + 12 && point.y >= r.top - 20 && point.y <= r.bottom + 20) {
        const id = el.dataset.dashboardId!;
        return id === activeDashboardId ? null : id;
      }
    }
    return null;
  }, [activeDashboardId]);
  const handleCardDrag = useCallback((_id: string, point: DragPoint) => {
    setDraggingCard(true);
    const id = tabAt(point);
    if (id !== dropTargetRef.current) {
      dropTargetRef.current = id;
      setDropTarget(id);
      document.documentElement.classList.toggle("sb-drop-armed", !!id);
    }
  }, [tabAt]);
  const handleCardDrop = useCallback((cardId: string, point: DragPoint): boolean => {
    const target = tabAt(point);
    dropTargetRef.current = null;
    setDropTarget(null);
    setDraggingCard(false);
    document.documentElement.classList.remove("sb-drop-armed");
    if (!target) return false;
    const card = queryCollections.find((c) => c.id === cardId);
    const size = card?.layoutPosition ? { w: card.layoutPosition.w, h: card.layoutPosition.h } : undefined;
    const taken = queryCollections
      .filter((c) => c.id !== cardId && dashboardOf(c, dashboards) === target)
      .flatMap((c) => (c.layoutPosition ? [c.layoutPosition] : []));
    const spot = findFreeSpot(taken, size) ?? fitToPage({ x: 0, y: 0, w: size?.w ?? 6, h: size?.h ?? 5 });
    setDragLayouts(null);
    updateCollection(cardId, { dashboardId: target, layoutPosition: spot });
    return true;
  }, [tabAt, queryCollections, dashboards, updateCollection]);

  // Header view/size toggles: persisted on the collection (tokens too, so editing keeps them).
  const handleCardDisplayChange = useCallback((id: string, setting: ViewSettingKey, value: string) => {
    const c = collectionsCollection.get(id);
    if (!c) return;
    const current = (typeof c.displaySettings === "string" ? JSON.parse(c.displaySettings) : c.displaySettings) ?? DEFAULT_DISPLAY_SETTINGS;
    updateCollection(id, {
      omnibarTokens: withViewSetting(c.omnibarTokens ?? [], setting, value),
      displaySettings: { ...current, [setting]: value },
    });
  }, [updateCollection]);

  // New cards land in the first free spot of the active page, or on a new page when it's full.
  const placementRef = useRef({ collections, activeDashboardId, createDashboard });
  placementRef.current = { collections, activeDashboardId, createDashboard };
  const createCard = useCallback(async (payload: CreateCollectionPayload) => {
    const { collections: onPage, activeDashboardId: pageId, createDashboard: addPage } = placementRef.current;
    const taken = onPage.flatMap((c) => (c.layoutPosition ? [c.layoutPosition] : []));
    const spot = findFreeSpot(taken);
    const dashboardId = spot ? pageId : addPage().id;
    await createCollection({ ...payload, dashboardId, layoutPosition: spot ?? findFreeSpot([])! });
  }, [createCollection]);
  // Renaming a card (double-click on its title) goes through the same
  // state/persistence path as any other collection update.
  const handleRenameCollection = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    void updateCollection(id, { name: trimmed });
  }, [updateCollection]);

  // Duplicating a card copies it onto the same page with a free "… copy" name.
  const handleDuplicateCollection = useCallback((id: string) => {
    const c = collectionsCollection.get(id);
    if (!c) return;
    const taken = collections.flatMap((cc) => (cc.layoutPosition ? [cc.layoutPosition] : []));
    const spot = findFreeSpot(taken) ?? findFreeSpot([])!;
    const copy = duplicateCollection(
      {
        ...c,
        dashboardId: dashboardOf(c, dashboards),
      },
      {
        existingNames: queryCollections.map((cc) => cc.name),
        layoutPosition: spot,
      },
    );
    void createCollection({
      name: copy.name,
      filterRules: copy.filterRules,
      displaySettings: copy.displaySettings ?? DEFAULT_DISPLAY_SETTINGS,
      omnibarTokens: copy.omnibarTokens,
      dashboardId: copy.dashboardId,
      layoutPosition: copy.layoutPosition,
    });
  }, [collections, queryCollections, dashboards, createCollection]);

  const [settings, setSettings] = useState<Settings>({ backgroundImage: null, backgroundOverlayOpacity: 55 });
  const [showSettings, setShowSettings] = useState(false);
  const [cleanView, setCleanView] = useState(false);
  useEffect(() => {
    try { setCleanView(localStorage.getItem(CLEAN_VIEW_KEY) === "1"); } catch {}
  }, []);
  const toggleCleanView = useCallback(() => {
    setCleanView((current) => {
      const next = !current;
      try { localStorage.setItem(CLEAN_VIEW_KEY, next ? "1" : "0"); } catch {}
      return next;
    });
  }, []);
  const [pendingGlass, setPendingGlass] = useState({ theme: "glass-dark" as "glass-dark" | "glass-light", opacity: 75, blur: 20, shadow: 30 });
  const [pendingBg, setPendingBg] = useState({ 
    backgroundImage: null as string | null, 
    backgroundOverlayOpacity: 0,    // signed: >0 = darken with black, <0 = lighten with white, 0 = no tint
    backgroundBlur: 0,              // px of blur applied to the background image
    backgroundTintColor: null as string | null,
    backgroundTintStrength: 0,      // 0-100 color wash over the image
  });
  const [originalSettings, setOriginalSettings] = useState<{ glass: typeof pendingGlass; bg: typeof pendingBg } | null>(null);
  const [pendingDensity, setPendingDensity] = useState<Density>(DEFAULT_DENSITY);
  const [originalDensity, setOriginalDensity] = useState<Density>(DEFAULT_DENSITY);
  // While the settings panel is open the pending slider value drives the board
  // immediately; closing (save or cancel) falls back to the persisted density.
  const density = previewDensity(settingsData?.density, pendingDensity, showSettings);
  // Appearance edits apply to every dashboard ("global") or only the active one.
  const activeDashboard = useMemo(() => dashboards.find((d) => d.id === activeDashboardId), [dashboards, activeDashboardId]);
  const [appearanceScope, setAppearanceScope] = useState<AppearanceScope>("global");
  const [originalScope, setOriginalScope] = useState<AppearanceScope>("global");
  const applyAppearance = useCallback((a: DashboardAppearance) => {
    setPendingGlass({ theme: a.theme, opacity: a.glassOpacity, blur: a.glassBlur, shadow: a.glassShadow });
    setPendingBg({
      backgroundImage: a.backgroundImage,
      backgroundOverlayOpacity: a.backgroundOverlayOpacity,
      backgroundBlur: a.backgroundBlur,
      backgroundTintColor: a.backgroundTintColor,
      backgroundTintStrength: a.backgroundTintStrength,
    });
  }, []);
  const openSettings = useCallback(() => {
    const scope: AppearanceScope = activeDashboard?.appearance ? "dashboard" : "global";
    setAppearanceScope(scope);
    setOriginalScope(scope);
    setOriginalSettings({ glass: { ...pendingGlass }, bg: { ...pendingBg } });
    setPendingDensity(density);
    setOriginalDensity(density);
  }, [activeDashboard, pendingGlass, pendingBg, density]);
  const changeAppearanceScope = useCallback((scope: AppearanceScope) => {
    setAppearanceScope(scope);
    // Switching to "all dashboards" previews the global look; a new page override starts from the current look.
    if (scope === "global") applyAppearance(effectiveAppearance(settingsData, undefined));
  }, [applyAppearance, settingsData]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width, containerRef } = useContainerWidth();
  const gridWidthRef = useRef(width);
  if (width > 0) gridWidthRef.current = width;
  const gridWidth = width > 0 ? width : gridWidthRef.current;

  // A page has its nominal rows, but a taller viewport can show more. Track the
  // rows that actually fit so snapping a bottom-row card can use the free space
  // without being clamped back to the nominal page height when the layout saves.
  const [pageRows, setPageRows] = useState(PAGE_ROWS);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const rows = rowsForVisiblePage({
        gridTop: rect.top,
        pageBottom: rect.bottom,
        rowHeight: CARD_ROW_HEIGHT,
        gap: cardGridGap(normalizeDensity(density)),
      });
      const next = Math.max(PAGE_ROWS, rows);
      setPageRows((prev) => (prev === next ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, density, collections.length, activeDashboardId]);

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
    onCreate: createCard,
    onUpdate: useCallback(async (id, payload) => { await updateCollection(id, payload); }, [updateCollection]),
  });

  // Updating an existing collection saves straight away and returns to the
  // dashboard; only a brand-new collection asks for a name.
  const omnibarCommitRef = useRef<(() => OmnibarToken[]) | null>(null);
  const saveSearch = useCallback(() => {
    const tokens = omnibarCommitRef.current?.() ?? session.tokens;
    if (session.editingId) {
      void session.save(session.collectionName || "Untitled collection", tokens);
      return;
    }
    session.setTokens(tokens);
    session.openSaveModal();
  }, [session]);
  const saveSearchRef = useRef(saveSearch);
  useLayoutEffect(() => { saveSearchRef.current = saveSearch; });

  const exitPresence = useModalPresence(session.exitModalOpen);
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

  // A page is a fixed PAGE_COLS × PAGE_ROWS grid. Card rows use the shared
  // grid unit instead of stretching to the viewport, so spacing stays even.
  const gridCols = PAGE_COLS;

  // Sync stored settings + apply the appearance. Guarded by
  // useAppearanceDraftSync: while the settings panel is open, background
  // refreshes (new settingsData/activeDashboard references) must not
  // overwrite the user's unsaved draft via applyAppearance.
  const syncStoredSettings = useCallback((s: SettingsData) => {
    const themeStr = s.theme ?? "glass-dark";
    setSettings({
      backgroundImage: s.backgroundImage,
      backgroundOverlayOpacity: s.backgroundOverlayOpacity ?? 55,
      theme: themeStr as "glass-dark" | "glass-light",
      glassOpacity: s.glassOpacity ?? 75,
      glassBlur: s.glassBlur ?? 20,
    });
  }, []);
  const applyDraftAppearance = useCallback(
    (s: SettingsData, d: Dashboard | undefined) => applyAppearance(effectiveAppearance(s, d)),
    [applyAppearance],
  );
  useAppearanceDraftSync(settingsData, activeDashboard, showSettings, syncStoredSettings, applyDraftAppearance);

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

  // New collection: the floating "+" button and the N shortcut share this
  // handler. The omnibar only exists inside the search modal, so opening it
  // and focusing the input are two steps — the focus waits for the next
  // render, when the omnibar is mounted.
  const pendingOmnibarFocusRef = useRef(false);
  const startNewCollection = useCallback(() => {
    pendingOmnibarFocusRef.current = true;
    session.enterSearch();
  }, [session.enterSearch]);
  useEffect(() => {
    if (!pendingOmnibarFocusRef.current || !searchMode) return;
    pendingOmnibarFocusRef.current = false;
    focusOmnibar();
  }, [searchMode, focusOmnibar]);

  // Board keyboard shortcuts: "/" or Mod+K search, N new card, Mod+S save,
  // Esc exits search (never click-outside).
  const shortcutCtx = { searchMode, saveModalOpen: session.saveModalOpen, exitModalOpen: session.exitModalOpen };
  const shortcutCtxRef = useRef(shortcutCtx);
  useLayoutEffect(() => { shortcutCtxRef.current = shortcutCtx; });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const pageIndex = resolveDashboardShortcut({ key: e.key, code: e.code, altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey }, shortcutCtxRef.current);
      if (pageIndex !== null) {
        const page = dashboardsRef.current[pageIndex];
        if (page) { e.preventDefault(); selectDashboard(page.id); }
        return;
      }
      const action = resolveBoardShortcut(
        { key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, typing: isTypingTarget(e.target) },
        shortcutCtxRef.current,
      );
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case "focusSearch":
        case "newCard":
          startNewCollection();
          break;
        case "save":
          saveSearchRef.current();
          break;
        case "exit":
          // Quick search in clean view is an ephemeral overlay: Escape closes
          // it straight back to the grid instead of asking about unsaved work.
          if (cleanView) session.confirmExit();
          else session.requestExit();
          break;
        case "cancelExit":
          session.cancelExit();
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [startNewCollection, session.openSaveModal, session.requestExit, session.confirmExit, session.cancelExit, selectDashboard, cleanView]);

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

  // Text typed in the omnibar is not a pill yet, but it is unsaved work: the
  // session needs it to know that dismissing the search would lose it.
  const handleOmnibarInputChange = useCallback((text: string) => {
    session.setLiveText(text);
  }, [session.setLiveText]);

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
          .slice(0, 50)
          .map((t) => ({ value: t, label: t }));
      }
      if (param.suggest === "domains") {
        return suggestDomains
          .filter((d) => d.toLowerCase().includes(q))
          .slice(0, 50)
          .map((d) => ({ value: d, label: d }));
      }
      return [];
    },
    [allTags, suggestDomains]
  );

  const computedLayouts: LayoutItem[] = useMemo(() => collections.map((col: any, i: number) => {
    const box = col.layoutPosition
      ? fitToPage(col.layoutPosition, pageRows)
      : fitToPage({ x: (i * 6) % gridCols, y: Math.floor((i * 6) / gridCols) * 5, w: 6, h: 5 }, pageRows);
    return { i: col.id, ...box, minW: 2, minH: 2 };
  }), [collections, gridCols, pageRows]);

  const collectionLayouts = dragLayouts ?? computedLayouts;

  const saveLayoutDebounced = useCallback(
    (layout: Layout) => {
      const updates = layout.map((l) => ({ id: l.i, layoutPosition: fitToPage(l, pageRows) }));

      setDragLayouts([...layout]);

      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        if (updates.length > 0) {
          saveLayoutMutation(updates);
        }
      }, 300);
    },
    [saveLayoutMutation, pageRows]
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

  const { revealed, bgReady, settled } = useBootReveal(collections.length > 0 || linksReady);
  const bgBlur = pendingBg.backgroundBlur ?? 0;
  const tintStrength = pendingBg.backgroundTintStrength ?? 0;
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
    <div
      className={`relative w-full h-screen overflow-hidden${cleanView ? " sb-clean-view" : ""}`}
      style={{ background: cleanView ? (isGlassLight ? "#f8f9fa" : "var(--sb-bg-deep)") : "var(--sb-bg-deep)" }}
    >
      {/* Shared SVG defs for star rating gradients (one per document) */}
      <StarRatingDefs />
      <div className="sb-bg-layer fixed inset-0 z-0 pointer-events-none" style={{ opacity: bgReady ? 1 : 0 }}>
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
      {tintStrength > 0 && pendingBg.backgroundTintColor && (
        <div
          data-testid="bg-tint-overlay"
          className="fixed inset-0 pointer-events-none z-0"
          style={{ background: pendingBg.backgroundTintColor, opacity: (tintStrength / 100) * 0.85 }}
        />
      )}
      </div>

      {/* Content */}
      <div className={`sb-boot relative z-10 h-full flex flex-col ${revealed ? "sb-boot-in" : ""} ${settled ? "sb-boot-settled" : ""}`} data-revealed={revealed || undefined}>
        {/* Header — fixed, always visible */}
        <header
          ref={headerRef}
          className="fixed top-0 left-0 right-0 z-20 flex items-center gap-x-4 gap-y-3 px-5 py-3 mx-4 mt-4 sm:px-8 sm:mx-6"
          style={{ 
            minHeight: TOP_BAR_HEIGHT,
            paddingTop: GRID_UNIT * 2,
            paddingBottom: GRID_UNIT * 2,
            textShadow: "0 1px 3px rgba(0,0,0,0.5)",
            isolation: "isolate",
            transform: "translateZ(0)"
          }}>
          {/* Left: Starboard text */}
          <div className="flex items-center gap-3 self-center shrink-0">
            <button
              onClick={() => {
                if (searchMode) session.requestExit();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="text-[22px] font-normal text-white tracking-tight transition-colors cursor-pointer"
              style={{ fontFamily: "var(--font-display)", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
            >
              Starboard
            </button>
          </div>

          {/* Right: page tabs moved into this bar */}
          {!searchMode && (
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <DashboardTabs
                dashboards={dashboards}
                activeId={activeDashboardId}
                glass={glass}
                cardCounts={cardCounts}
                onSelect={selectDashboard}
                onCreate={createDashboard}
                onRename={renameDashboard}
                onDelete={requestDeleteDashboard}
                dropTarget={dropTarget}
                dragging={draggingCard}
                editMode={editMode}
              />
              <button
                type="button"
                data-testid="toggle-edit-mode"
                aria-pressed={editMode}
                title={editMode ? "Done editing" : "Edit dashboard pages"}
                onClick={() => setEditMode((v) => !v)}
                className="sb-hover-btn ml-auto shrink-0 h-7 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-colors"
                style={{
                  "--hbg": editMode ? "rgba(59,130,246,0.85)" : glass.btnBg,
                  "--htext": editMode ? "#fff" : glass.btnText,
                  "--hbg-hover": editMode ? "rgba(59,130,246,1)" : glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                  "--htext-hover": editMode ? "#fff" : glass.isLight ? "rgba(0,0,0,0.85)" : "#fff",
                  border: `1px solid ${editMode ? "rgba(147,197,253,0.8)" : glass.btnBorder}`,
                  backdropFilter: `blur(${glass.blur}px)`,
                  WebkitBackdropFilter: `blur(${glass.blur}px)`,
                  textShadow: "none",
                } as React.CSSProperties}
              >
                {editMode ? (
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M3 8.5 6.5 12 13 4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                ) : (
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" strokeLinejoin="round" /></svg>
                )}
                {editMode ? "Done" : "Edit"}
              </button>
              <button
                type="button"
                data-testid="clean-view-toggle"
                aria-pressed={cleanView}
                aria-label={cleanView ? "Exit clean view" : "Clean view"}
                title={cleanView ? "Exit clean view" : "Clean view — links first"}
                onClick={toggleCleanView}
                className="sb-hover-btn cursor-pointer rounded-full h-9 px-3 flex items-center justify-center gap-1.5 transition-colors text-[12px] font-medium"
                style={{
                  "--hbg": cleanView ? "rgba(59,130,246,0.85)" : glass.btnBg,
                  "--htext": cleanView ? "#fff" : glass.btnText,
                  "--hbg-hover": cleanView ? "rgba(59,130,246,1)" : glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                  "--htext-hover": cleanView ? "#fff" : glass.isLight ? "rgba(0,0,0,0.85)" : "#fff",
                  border: `1px solid ${cleanView ? "rgba(147,197,253,0.8)" : glass.btnBorder}`,
                  backdropFilter: `blur(${glass.blur}px)`,
                  WebkitBackdropFilter: `blur(${glass.blur}px)`,
                  textShadow: "none",
                } as React.CSSProperties}
              >
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <rect x="2" y="2" width="5" height="5" rx="1" />
                  <rect x="9" y="2" width="5" height="5" rx="1" />
                  <rect x="2" y="9" width="5" height="5" rx="1" />
                  <rect x="9" y="9" width="5" height="5" rx="1" />
                </svg>
                <span className="hidden sm:inline">Clean</span>
              </button>
              <button
                onClick={() => {
                  if (!showSettings) openSettings();
                  setShowSettings(!showSettings);
                }}
                className="sb-hover-btn cursor-pointer rounded-full w-9 h-9 flex items-center justify-center transition-colors"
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
                <SettingsIcon className="w-4 h-4" />
              </button>
            </div>
          )}
        </header>

        {/* Spacer for fixed header */}
        <div className={`shrink-0`} style={{ height: headerHeight + 24 }}>
        </div>

        {/* Floating new collection button */}
        {!searchMode && (
          <button
            type="button"
            data-testid="new-collection"
            onClick={startNewCollection}
            className="fixed bottom-6 right-6 z-30 w-12 h-12 rounded-full flex items-center justify-center shadow-lg sb-hover-btn"
            style={{
              "--hbg": glass.btnBg,
              "--htext": glass.btnText,
              "--hbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
              "--htext-hover": glass.isLight ? "rgba(0,0,0,0.85)" : "#fff",
              border: `1px solid ${glass.btnBorder}`,
              boxShadow: glass.glassShadowStyle,
              backdropFilter: `blur(${glass.blur}px)`,
              WebkitBackdropFilter: `blur(${glass.blur}px)`,
            } as React.CSSProperties}
            title="New collection (N, /)"
            aria-label="New collection"
          >
            <span className="text-[22px] leading-none">+</span>
          </button>
        )}

        {/* Search mode — now opens as modal overlay */}
        {searchMode && (
          <div data-testid={cleanView ? "quick-search" : "search-view"} className="sb-view-fade fixed inset-0 z-40 flex flex-col">
            <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => session.requestExit()} />
            <div className="relative z-10 flex flex-col h-full pt-6 px-4 sm:px-8">
              <div className="flex items-center gap-3 mb-4 max-w-4xl mx-auto w-full">
                <div className="flex-1">
                  <Omnibar
                    key={session.sessionKey}
                    initialTokens={editingId ? (collectionsCollection.get(editingId)?.omnibarTokens ?? []) : []}
                    searchbarRef={searchbarRef}
                    active={searchMode}
                    onChange={handleOmnibarChange}
                    onSearchModeChange={handleSearchModeChange}
                    onTokensChange={handleTokensChange}
                    onInputChange={handleOmnibarInputChange}
                    totalCount={searchMode ? searchTotal : undefined}
                    activeAreaRef={headerRef}
                    isModalOpen={session.saveModalOpen}
                    className="w-full max-w-2xl"
                    glassStyle={glass}
                    dynamicSuggestions={omnibarSuggestions}
                    commitRef={omnibarCommitRef}
                    cleanView={cleanView}
                  />
                </div>
                {session.isDirty && (
                  <button
                    type="button"
                    onClick={saveSearch}
                    data-testid="save-search"
                    className="sb-hover-btn cursor-pointer shrink-0 flex items-center gap-1.5 px-3 h-10 rounded-full text-[12px] font-medium transition-colors"
                    style={{
                       "--hbg": glass.btnBg,
                       "--htext": glass.btnText,
                       "--htbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                       "--htext-hover": glass.isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
                       borderColor: glass.btnBorder,
                       borderWidth: "1px",
                       boxShadow: glass.glassShadowStyle,
                       backdropFilter: `blur(${glass.blur}px)`,
                       WebkitBackdropFilter: `blur(${glass.blur}px)`,
                     } as React.CSSProperties}
                     title={`${editingId ? "Update collection" : "Save as collection"} (${modLabel}S)`}
                  >
                    <SaveIcon className="w-3.5 h-3.5" />
                    {editingId ? "Update" : "Save"}
                    <kbd className="sb-kbd hidden md:inline-flex">{modLabel}S</kbd>
                  </button>
                )}
                {/* Closing works like clicking outside: unsaved work is confirmed first. */}
                <button
                  type="button"
                  onClick={() => session.requestExit()}
                  className="sb-hover-btn cursor-pointer shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors"
                  style={{
                    "--hbg": glass.btnBg,
                    "--htext": glass.btnText,
                    "--htbg-hover": glass.isLight ? `rgba(255,255,255,${glass.opacity})` : `rgba(11,14,20,${glass.opacity})`,
                    "--htext-hover": glass.isLight ? "rgba(0,0,0,0.85)" : "#fff",
                    border: `1px solid ${glass.btnBorder}`,
                    boxShadow: glass.glassShadowStyle,
                    backdropFilter: `blur(${glass.blur}px)`,
                    WebkitBackdropFilter: `blur(${glass.blur}px)`,
                    textShadow: "none",
                  } as React.CSSProperties}
                  title="Close (Esc)"
                  aria-label="Close"
                  data-testid="close-modal"
                >
                  <XIcon className="w-4.5 h-4.5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 max-w-4xl mx-auto w-full rounded-t-2xl overflow-hidden" style={{ background: glass.cardBg, border: `1px solid ${glass.cardBorder}`, backdropFilter: `blur(${glass.blur}px)` }}>
                <DashboardResultsList
                  results={searchResults}
                  hasSearched={hasSearched}
                  textQuery={liveFilters.textQuery ?? ""}
                  display={liveDisplay}
                  glass={glass}
                  topInset={16}
                  onRatingChange={updateRating}
                  onEditLink={setEditingLinkId}
                  onLinkContextMenu={handleLinkContextMenu}
                />
              </div>
            </div>
          </div>
        )}

        {/* Collection grid */}
        {collections.length === 0 ? (
          <main className={`sb-view-fade flex-1 px-8 pt-[10] pb-8 overflow-y-auto custom-scrollbar`} ref={containerRef}>
            <div className="flex flex-col items-center justify-center h-[60vh]">
              <button
                type="button"
                aria-label="Create your first collection"
                onClick={startNewCollection}
                className="sb-focus rounded-2xl w-20 h-20 flex items-center justify-center mb-4 hover:scale-105 transition-transform"
                style={{ background: glass.btnBg, border: `1px solid ${glass.btnBorder}`, boxShadow: glass.glassShadowStyle, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)` }}
              >
                <SearchIcon className="w-8 h-8" style={{ color: glass.btnText }} />
              </button>
              <p className="text-[14px] font-medium" style={{ color: glass.textMuted }}>
                Create your first collection
              </p>
              <p className="text-[12px] mt-1" style={{ color: glass.isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                Press <kbd className="sb-kbd">N</kbd> or <kbd className="sb-kbd">/</kbd>, filter your links, then <kbd className="sb-kbd">{modLabel}S</kbd> to save
              </p>
            </div>
          </main>
        ) : (
          <main data-testid="dashboard-main" className={`sb-view-fade flex-1 min-h-0 px-8 pb-6 overflow-y-auto custom-scrollbar`} ref={containerRef}>
           <div className="h-full" data-testid="dashboard-page">
            <CollectionGrid
              collections={collections}
              onEdit={handleEditCollection}
              onDelete={deleteCollection}
              glass={glass}
              gridWidth={gridWidth}
              gridCols={gridCols}
              maxRows={pageRows}
              collectionLayouts={collectionLayouts}
              saveLayoutDebounced={saveLayoutDebounced}
              linksReady={linksReady}
              onRatingChange={updateRating}
              onEditLink={setEditingLinkId}
              onLinkContextMenu={handleLinkContextMenu}
              onCardDrag={handleCardDrag}
              onCardDrop={handleCardDrop}
              onDisplayChange={handleCardDisplayChange}
              onDuplicate={handleDuplicateCollection}
              onRename={handleRenameCollection}
              cleanView={cleanView}
              density={density}
            />
           </div>
          </main>
        )}
      </div>

      {/* Settings panel */}
      {(overlaysReady || showSettings) && <SettingsPanel
        open={showSettings}
        onClose={(save) => {
            if (save) {
              const appearance: DashboardAppearance = {
                theme: pendingGlass.theme,
                glassOpacity: pendingGlass.opacity,
                glassBlur: pendingGlass.blur,
                glassShadow: pendingGlass.shadow,
                backgroundImage: pendingBg.backgroundImage,
                backgroundOverlayOpacity: pendingBg.backgroundOverlayOpacity,
                backgroundBlur: pendingBg.backgroundBlur,
                backgroundTintColor: pendingBg.backgroundTintColor,
                backgroundTintStrength: pendingBg.backgroundTintStrength,
              };
              saveSettings({
                ...appearanceSavePayload(appearanceScope, appearance, dashboards, activeDashboardId),
                density: pendingDensity,
              });
            }
          setShowSettings(false);
          setOriginalSettings(null);
          setOriginalDensity(pendingDensity);
        }}
        onOpen={openSettings}
        scope={appearanceScope}
        originalScope={originalScope}
        onScopeChange={changeAppearanceScope}
        dashboardName={activeDashboard?.name ?? "this dashboard"}
        glass={pendingGlass}
        glassTheme={glass}
        onChangeGlass={(partial) => setPendingGlass((p) => ({ ...p, ...partial }))}
        original={originalSettings}
        bg={pendingBg}
        onChangeBg={(partial) => setPendingBg((p) => ({ ...p, ...partial }))}
        density={pendingDensity}
        originalDensity={originalDensity}
        onChangeDensity={setPendingDensity}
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
      {exitPresence.mounted && (
        <div className="sb-modal-backdrop fixed inset-0 z-50 flex items-center justify-center" data-state={exitPresence.state} style={{ background: "rgba(0,0,0,0.5)" }} onPointerDown={() => session.exitModalOpen && session.cancelExit()}>
          <div
            data-state={exitPresence.state}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="unsaved-title"
            data-testid="unsaved-dialog"
            className="sb-modal-panel rounded-2xl p-6 w-full max-w-sm mx-4"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ background: glass.glassBg, backdropFilter: `blur(${glass.blur}px)`, WebkitBackdropFilter: `blur(${glass.blur}px)`, borderColor: glass.glassBorder, borderWidth: "1px", boxShadow: `0 20px 60px rgba(0,0,0,${glass.shadowValue * 0.5})` }}
          >
            <h3 id="unsaved-title" className="text-[15px] font-semibold mb-2" style={{ color: glass.text }}>Unsaved changes</h3>
            <p className="text-[13px] mb-5" style={{ color: glass.textSecondary }}>
              {editingId
                ? `Your filter changes to "${collectionName || "this collection"}" haven't been saved.`
                : "This search hasn't been saved as a collection yet."}
            </p>
            <div className="flex gap-2">
              <button
                autoFocus
                data-testid="unsaved-cancel"
                onClick={() => session.cancelExit()}
                className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: glass.isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)", color: glass.text, border: `1px solid ${glass.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}` }}
              >
                Keep editing
              </button>
              <button
                data-testid="unsaved-save"
                onClick={() => { session.cancelExit(); saveSearch(); }}
                className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors"
                style={{ background: "rgba(59,130,246,0.2)", color: "#60a5fa", border: "1px solid rgba(59,130,246,0.3)" }}
              >
                {editingId ? "Update" : "Save"}
              </button>
              <button
                data-testid="unsaved-discard"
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

      <ConfirmDialog
        open={!!pendingDashboardDelete}
        title={`Delete "${dashboards.find((d) => d.id === pendingDashboardDelete)?.name ?? "dashboard"}"?`}
        message={(() => {
          const n = pendingDashboardDelete ? cardCounts[pendingDashboardDelete] ?? 0 : 0;
          return n ? `Its ${n} collection${n === 1 ? "" : "s"} will be deleted too. Your links are kept.` : "This dashboard is empty.";
        })()}
        glass={glass}
        onCancel={cancelDashboardDelete}
        onConfirm={() => pendingDashboardDelete && deleteDashboard(pendingDashboardDelete)}
      />

      {/* Save collection modal */}
      <SaveCollectionModal
        open={session.saveModalOpen}
        initialName={editingId && collectionName ? collectionName : ""}
        isEditing={!!editingId}
        filterCount={session.tokens.filter((t) => !isDisplayControlToken(t)).length}
        matchCount={searchTotal}
        onSave={async (name) => { await session.save(name); }}
        onSaveAsNew={async (name) => { await session.saveAsNew(name); }}
        onClose={() => session.closeSaveModal()}
        glassStyle={glass}
      />
    </div>
  );
}
