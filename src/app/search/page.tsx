"use client";

import { ChevronRightIcon, ExternalLinkIcon, EyeIcon, GridIcon, ListIcon, MasonryIcon, SearchIcon, XIcon } from "@/components/icons";
import type { DisplaySettings, FilterRules, LinkSource } from "@/types";
import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStarboard } from "@/lib/starboard-context";
import { useVirtualizer } from "@tanstack/react-virtual";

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

const SearchPageResultsList = memo(function SearchPageResultsList({
  results,
  total,
  loading,
  display,
}: {
  results: any[];
  total: number;
  loading: boolean;
  display: DisplaySettings;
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
    <div ref={contentRef} className="glass bg-white/10 backdrop-blur-sm rounded-2xl flex-1 custom-scrollbar" style={{ overflowY: "auto", minHeight: "200px" }}>
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20">
          <span className="text-[13px] text-white/40">Loading...</span>
        </div>
      ) : results.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20">
          <span className="text-[28px] mb-2">&#9875;</span>
          <p className="text-[13px] text-white/40">
            All your links will appear here
          </p>
        </div>
      ) : (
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
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                  <div className="flex items-center gap-3 px-5 py-3.5 hover:bg-white/3 transition-colors group">
                    {display.showFavicon && (
                      <img src={getFaviconUrl(link.url, LIST_FAV_SIZES[display.faviconSize ?? "sm"])} alt=""
                           style={{ width: LIST_FAV_SIZES[display.faviconSize ?? "sm"], height: LIST_FAV_SIZES[display.faviconSize ?? "sm"] }}
                           className="rounded-sm shrink-0"
                           onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    )}
                    <div className="flex-1 min-w-0">
                      {display.showTitle && <span className="text-[13px] text-white/85 font-medium truncate block">{link.title}</span>}
                      {display.showDescription && link.description && <span className="text-[11px] text-white/40 truncate block">{link.description}</span>}
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      {display.showRating && <span className="text-[12px] text-yellow-400">{"\u2605".repeat((link as any).rating ?? 0)}{"\u2606".repeat(5 - ((link as any).rating ?? 0))}</span>}
                      {display.showSource && <span className="text-[10px] uppercase text-white/25 font-medium">{link.source.replace("import_", "")}</span>}
                      {display.showVisitCount && <span className="flex items-center gap-1 text-[11px] text-white/30"><EyeIcon className="w-3 h-3" />{link.visitCount}</span>}
                      {display.showDates && <span className="text-[11px] text-white/25">{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
                    </div>
                  </div>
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
                     className="flex-1 min-w-0 p-4 rounded-xl bg-white/5 border border-white/8 hover:bg-white/8 transition-all group"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      {display.showFavicon && (
                        <img src={getFaviconUrl(link.url, CARD_FAV_SIZES[display.faviconSize ?? "sm"])} alt=""
                             style={{ width: CARD_FAV_SIZES[display.faviconSize ?? "sm"], height: CARD_FAV_SIZES[display.faviconSize ?? "sm"] }}
                             className="rounded-sm"
                             onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      )}
                      {display.showTitle && <span className="text-[13px] font-medium text-white/85 truncate group-hover:text-white transition-colors">{link.title}</span>}
                    </div>
                    {display.showDescription && link.description && <p className="text-[11px] text-white/40 line-clamp-2 mb-2">{link.description}</p>}
                    <div className="flex items-center gap-3 mt-auto">
                      {display.showRating && <span className="text-[12px] text-yellow-400">{"\u2605".repeat((link as any).rating ?? 0)}{"\u2606".repeat(5 - ((link as any).rating ?? 0))}</span>}
                      {display.showVisitCount && link.visitCount > 0 && <span className="text-[10px] text-white/30">{link.visitCount} visits</span>}
                      {display.showDates && <span className="text-[10px] text-white/25">{link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>}
                      {display.showSource && <span className="text-[10px] uppercase text-white/20">{link.source.replace("import_", "")}</span>}
                    </div>
                  </a>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center" style={{ background: "var(--sb-bg-deep)" }}><span className="text-white/30">Loading...</span></div>}>
      <SearchPageContent />
    </Suspense>
  );
}

function SearchPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get("edit");

  const { settings, facets, collections, searchLinks, createCollection, updateCollection, saveSettings } = useStarboard();

  const bgImage = settings?.backgroundImage ?? null;
  const bgOpacity = settings?.backgroundOverlayOpacity ?? 40;
  const bgReady = !!settings;
  const availableTags = (facets ?? [])
    .filter((f: { type: string }) => f.type === "tag")
    .map((f: { name: string }) => f.name);

  const [filters, setFilters] = useState<FilterRules>(defaultFilters);
  const [display, setDisplay] = useState<DisplaySettings>(defaultDisplay);
  const [collectionName, setCollectionName] = useState("");
  const [showSave, setShowSave] = useState(false);
  const [saving, setSaving] = useState(false);
  // Search results — synchronous from in-memory TanStack DB
  const resultsData = useMemo(() => searchLinks(filters, -1, 0), [filters, searchLinks, collections]);
  const results = resultsData.links;
  const total = resultsData.total;
  const loading = false;

  // Edit collection data from TanStack DB (synchronous, in-memory)
  useEffect(() => {
    if (!editId) return;
    const col = collections.find((c: any) => c.id === editId);
    if (!col) return;
    const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
    const ds = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
    setFilters({ ...defaultFilters, ...fr });
    setDisplay({ ...defaultDisplay, ...ds });
    setCollectionName(col.name ?? "");
  }, [editId, collections]);

  // Infinite scroll disabled in MVP for dedicated search page (use dashboard search mode or increase limit)
  // Sentinel observer removed — results are loaded in one batch for now.

  async function handleSave() {
    if (!collectionName.trim()) return;
    setSaving(true);
    try {
      if (editId) {
        await updateCollection(editId, {
          name: collectionName,
          filterRules: filters,
          displaySettings: display,
        });
      } else {
        await createCollection({
          name: collectionName,
          filterRules: filters,
          displaySettings: display,
        });
      }
      router.push("/");
    } finally {
      setSaving(false);
    }
  }

  function toggleTag(tag: string) {
    setFilters((f) => ({
      ...f,
      tags: f.tags?.includes(tag)
        ? f.tags.filter((t) => t !== tag)
        : [...(f.tags ?? []), tag],
    }));
  }

  function toggleSource(src: LinkSource) {
    setFilters((f) => ({
      ...f,
      sources: f.sources?.includes(src)
        ? f.sources.filter((s) => s !== src)
        : [...(f.sources ?? []), src],
    }));
  }

  function toggleDisplay(key: keyof Omit<DisplaySettings, "viewMode" | "faviconSize">) {
    setDisplay((d) => ({ ...d, [key]: !d[key] }));
  }

  const bgUrl = bgReady ? (bgImage || DEFAULT_BG) : null;


  return (
    <div className="relative w-full h-screen overflow-hidden" style={{ background: "var(--sb-bg-deep)" }}>
      {/* Background image */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-700 ease-out"
        style={{
          backgroundImage: bgUrl ? `url(${bgUrl})` : "none",
          opacity: bgUrl ? 1 : 0,
        }}
      />
      {/* Dark overlay */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{ background: `rgba(0, 0, 0, ${bgOpacity / 100})` }}
      />

      {/* Content */}
      <div className="relative z-10 h-full flex flex-col">
        {/* Header */}
        <header className="fixed top-0 left-0 right-0 z-20 glass bg-white/10 backdrop-blur-sm flex items-center justify-between px-8 py-4 mx-6 mt-4 rounded-2xl">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/")}
              className="text-[13px] text-white/40 hover:text-white/70 transition-colors"
            >
              &#8592; Home
            </button>
            <ChevronRightIcon className="w-3 h-3 text-white/20" />
            <span className="text-[13px] text-white/70 font-medium">
              {editId ? "Edit Collection" : "New Collection"}
            </span>
          </div>
        </header>

        {/* Spacer for fixed header */}
        <div className="shrink-0" style={{ height: "88px" }} />

        {/* Fade strip */}
        <div
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            top: "0px",
            height: "140px",
            zIndex: 14,
            backgroundImage: bgReady ? (bgImage || DEFAULT_BG) : "var(--sb-bg-deep)",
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
            style={{ background: `rgba(0, 0, 0, ${bgOpacity / 100})` }}
          />
        </div>

        <div className="flex gap-6 pb-6 flex-1 min-h-0" style={{ paddingLeft: "24px", paddingRight: "24px" }}>
          {/* Sidebar — filters — fixed */}
          <aside
            className="w-72 rounded-2xl overflow-hidden"
            style={{
              position: "fixed",
              top: "88px",
              left: "24px",
              zIndex: 15,
              background: "rgba(11,14,20,0.75)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
              border: "1px solid rgba(255,255,255,0.12)",
              boxShadow: "0 4px 16px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)",
            }}
          >
            <div className="p-5 space-y-5">
            {/* Search bar */}
            <div className="flex items-center gap-3 rounded-xl px-4 py-3 bg-black/20 border border-white/8">
              <SearchIcon className="w-4 h-4 text-white/30 shrink-0" />
              <input
                type="text"
                value={filters.textQuery ?? ""}
                onChange={(e) => setFilters((f) => ({ ...f, textQuery: e.target.value }))}
                placeholder="Search links..."
                className="flex-1 bg-transparent text-[13px] outline-none text-white/90 placeholder:text-white/25"
                autoFocus
              />
              {filters.textQuery && (
                <button
                  onClick={() => setFilters((f) => ({ ...f, textQuery: "" }))}
                  className="text-white/30 hover:text-white/60 transition-colors"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Tags */}
            {availableTags.length > 0 && (
              <div>
                <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold block mb-2">Tags</span>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin" }}>
                  {availableTags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => toggleTag(tag)}
                      className={`toggle-chip ${(filters.tags ?? []).includes(tag) ? "toggle-chip-on" : "toggle-chip-off"}`}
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
                    className={`toggle-chip ${(filters.sources ?? []).includes(src.value) ? "toggle-chip-on" : "toggle-chip-off"}`}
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
                  value={filters.sort?.field ?? "date_captured"}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      sort: { field: e.target.value as FilterRules["sort"] extends undefined ? never : NonNullable<FilterRules["sort"]>["field"], direction: f.sort?.direction ?? "desc" },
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
                    setFilters((f) => ({
                      ...f,
                      sort: {
                        field: f.sort?.field ?? "date_captured",
                        direction: f.sort?.direction === "asc" ? "desc" : "asc",
                      },
                    }))
                  }
                  className="glass-button bg-white/10 backdrop-blur-sm rounded-lg px-3 py-1.5 text-[12px] text-white/60"
                >
                  {filters.sort?.direction === "asc" ? "\u2191" : "\u2193"}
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
                    className={`toggle-chip ${display[key] ? "toggle-chip-on" : "toggle-chip-off"}`}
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
                    onClick={() => setDisplay((d) => ({ ...d, faviconSize: size }))}
                    className={`toggle-chip ${(display.faviconSize ?? "sm") === size ? "toggle-chip-on" : "toggle-chip-off"}`}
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
                  onClick={() => setDisplay((d) => ({ ...d, viewMode: "list" }))}
                  className="p-1.5 rounded-lg transition-colors"
                  style={{
                    background: display.viewMode === "list" ? "var(--sb-bg-active)" : "transparent",
                    color: display.viewMode === "list" ? "var(--sb-text-primary)" : "var(--sb-text-tertiary)",
                  }}
                >
                  <ListIcon className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setDisplay((d) => ({ ...d, viewMode: "cards" }))}
                  className="p-1.5 rounded-lg transition-colors"
                  style={{
                    background: display.viewMode === "cards" ? "var(--sb-bg-active)" : "transparent",
                    color: display.viewMode === "cards" ? "var(--sb-text-primary)" : "var(--sb-text-tertiary)",
                  }}
                >
                  <GridIcon className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setDisplay((d) => ({ ...d, viewMode: "masonry" }))}
                  className="p-1.5 rounded-lg transition-colors"
                  style={{
                    background: display.viewMode === "masonry" ? "var(--sb-bg-active)" : "transparent",
                    color: display.viewMode === "masonry" ? "var(--sb-text-primary)" : "var(--sb-text-tertiary)",
                  }}
                >
                  <MasonryIcon className="w-4 h-4" />
                </button>
                <span className="text-[12px] text-white/30 ml-2">
                  {loading ? "..." : `${results.length}${total > results.length ? ` / ${total}` : ""} links`}
                </span>
              </div>
            </div>
            </div>
          </aside>

          {/* Main content — results */}
          <div className="flex-1 min-w-0 min-h-0" style={{ marginLeft: "304px", display: "flex", flexDirection: "column" }}>
          <SearchPageResultsList
            results={results}
            total={total}
            loading={loading}
            display={display}
          />

            {/* Save bar */}
            <div className="sticky bottom-0 pt-4 pb-6">
              {showSave ? (
                <div className="glass bg-white/10 backdrop-blur-sm flex items-center gap-3 p-4 rounded-xl animate-scale-in">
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
                    {saving ? "Saving..." : editId ? "Update Collection" : "Save Collection"}
                  </button>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    onClick={() => {
                      setShowSave(true);
                      if (editId && !collectionName) {
                        const col = collections.find((c: any) => c.id === editId);
                        if (col) setCollectionName(col.name ?? "");
                      }
                    }}
                    className="px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-all"
                    style={{ background: "var(--sb-accent)", color: "#fff" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-accent-muted)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "var(--sb-accent)"; }}
                  >
                    {editId ? "Update Collection" : "Save as Collection"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
