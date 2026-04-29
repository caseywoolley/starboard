"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { Link, DisplaySettings, FilterRules, LinkSource } from "@/types";
import { SearchIcon, XIcon, ListIcon, GridIcon, ChevronRightIcon } from "@/components/icons";
import { ExternalLinkIcon, EyeIcon } from "@/components/icons";

const defaultDisplay: DisplaySettings = {
  viewMode: "list",
  showFavicon: true,
  showTitle: true,
  showDescription: false,
  showRating: false,
  showDates: false,
  showVisitCount: false,
  showSource: false,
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

function getFaviconUrl(url: string): string {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
  } catch {
    return "";
  }
}

function SearchPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get("edit");

  const [filters, setFilters] = useState<FilterRules>(defaultFilters);
  const [display, setDisplay] = useState<DisplaySettings>(defaultDisplay);
  const [results, setResults] = useState<Link[]>([]);
  const [loading, setLoading] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [showSave, setShowSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  // Load tag facet definitions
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

  // Load existing collection if editing
  useEffect(() => {
    if (!editId) return;
    fetch(`/api/collections/${editId}`)
      .then((r) => r.json())
      .then((col) => {
        if (col.error) return;
        const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
        const ds = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
        setFilters({ ...defaultFilters, ...fr });
        setDisplay({ ...defaultDisplay, ...ds });
        setCollectionName(col.name ?? "");
      });
  }, [editId]);

  // Run search when filters change
  const runSearch = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/collections/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filterRules: filters }),
    });
    const data = await res.json();
    setResults(data.links ?? []);
    setLoading(false);
  }, [filters]);

  useEffect(() => {
    const debounce = setTimeout(runSearch, 200);
    return () => clearTimeout(debounce);
  }, [runSearch]);

  async function handleSave() {
    if (!collectionName.trim()) return;
    setSaving(true);

    if (editId) {
      await fetch(`/api/collections/${editId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: collectionName,
          filterRules: filters,
          displaySettings: display,
        }),
      });
    } else {
      await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: collectionName,
          filterRules: filters,
          displaySettings: display,
        }),
      });
    }
    router.push("/");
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

  function toggleDisplay(key: keyof Omit<DisplaySettings, "viewMode">) {
    setDisplay((d) => ({ ...d, [key]: !d[key] }));
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--sb-bg-deep)" }}>
      <div className="max-w-5xl mx-auto px-6 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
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
        </div>

        {/* Search bar */}
        <div className="flex items-center gap-3 mb-5 rounded-xl px-4 py-3"
          style={{ background: "var(--sb-bg-surface)", border: "1px solid var(--sb-border)" }}
        >
          <SearchIcon className="w-4 h-4 text-white/30 shrink-0" />
          <input
            type="text"
            value={filters.textQuery ?? ""}
            onChange={(e) => setFilters((f) => ({ ...f, textQuery: e.target.value }))}
            placeholder="Search links by title, description..."
            className="flex-1 bg-transparent text-[14px] outline-none text-white/90 placeholder:text-white/25"
            autoFocus
          />
          {filters.textQuery && (
            <button
              onClick={() => setFilters((f) => ({ ...f, textQuery: "" }))}
              className="text-white/30 hover:text-white/60 transition-colors"
            >
              <XIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filters row */}
        <div className="space-y-3 mb-5">
          {/* Tags */}
          {availableTags.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold w-14 shrink-0">Tags</span>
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
          )}

          {/* Sources */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold w-14 shrink-0">Source</span>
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

          {/* Sort */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold w-14 shrink-0">Sort</span>
            <select
              value={filters.sort?.field ?? "date_captured"}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sort: { field: e.target.value as FilterRules["sort"] extends undefined ? never : NonNullable<FilterRules["sort"]>["field"], direction: f.sort?.direction ?? "desc" },
                }))
              }
              className="glass-input rounded-lg px-3 py-1.5 text-[12px]"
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
              className="glass-button rounded-lg px-3 py-1.5 text-[12px] text-white/60"
            >
              {filters.sort?.direction === "asc" ? "↑ Asc" : "↓ Desc"}
            </button>
          </div>
        </div>

        {/* Display toggles + view mode */}
        <div className="flex items-center justify-between mb-4 pb-4 border-b"
          style={{ borderColor: "var(--sb-border-subtle)" }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] uppercase tracking-wider text-white/30 font-semibold mr-1">Show</span>
            {(
              [
                ["showFavicon", "Favicon"],
                ["showTitle", "Title"],
                ["showDescription", "Description"],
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
            <span className="text-[12px] text-white/30 ml-2">
              {loading ? "..." : `${results.length} links`}
            </span>
          </div>
        </div>

        {/* Results */}
        <div className="mb-6 rounded-xl overflow-hidden border"
          style={{ background: "var(--sb-bg-surface)", borderColor: "var(--sb-border)" }}
        >
          {results.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <span className="text-[28px] mb-2">&#9875;</span>
              <p className="text-[13px] text-white/40">
                {filters.textQuery ? "No matches found" : "All your links will appear here"}
              </p>
            </div>
          ) : display.viewMode === "list" ? (
            <div className="divide-y" style={{ borderColor: "var(--sb-border-subtle)" }}>
              {results.map((link) => (
                <div key={link.id} className="flex items-center gap-3 px-4 py-3 hover:bg-white/3 transition-colors group">
                  {display.showFavicon && (
                    <img
                      src={getFaviconUrl(link.url)}
                      alt=""
                      className="w-5 h-5 rounded-sm shrink-0"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    {display.showTitle && (
                      <span className="text-[13px] text-white/85 font-medium truncate block">
                        {link.title}
                      </span>
                    )}
                    {display.showDescription && link.description && (
                      <span className="text-[11px] text-white/40 truncate block">
                        {link.description}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    {display.showSource && (
                      <span className="text-[10px] uppercase text-white/25 font-medium">
                        {link.source.replace("import_", "")}
                      </span>
                    )}
                    {display.showVisitCount && (
                      <span className="flex items-center gap-1 text-[11px] text-white/30">
                        <EyeIcon className="w-3 h-3" />
                        {link.visitCount}
                      </span>
                    )}
                    {display.showDates && (
                      <span className="text-[11px] text-white/25">
                        {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                      </span>
                    )}
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white/0 group-hover:text-white/40 transition-colors"
                    >
                      <ExternalLinkIcon className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 p-4">
              {results.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-xl border hover:bg-white/3 transition-all group"
                  style={{ background: "var(--sb-bg-raised)", borderColor: "var(--sb-border)" }}
                >
                  <div className="flex items-center gap-2 mb-2">
                    {display.showFavicon && (
                      <img
                        src={getFaviconUrl(link.url)}
                        alt=""
                        className="w-5 h-5 rounded-sm"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                      />
                    )}
                    {display.showTitle && (
                      <span className="text-[13px] font-medium text-white/85 truncate group-hover:text-white transition-colors">
                        {link.title}
                      </span>
                    )}
                  </div>
                  {display.showDescription && link.description && (
                    <p className="text-[11px] text-white/40 line-clamp-2 mb-2">{link.description}</p>
                  )}
                  <div className="flex items-center gap-3 mt-auto">
                    {display.showVisitCount && link.visitCount > 0 && (
                      <span className="text-[10px] text-white/30">{link.visitCount} visits</span>
                    )}
                    {display.showDates && (
                      <span className="text-[10px] text-white/25">
                        {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                      </span>
                    )}
                    {display.showSource && (
                      <span className="text-[10px] uppercase text-white/20">
                        {link.source.replace("import_", "")}
                      </span>
                    )}
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Save bar */}
        <div className="sticky bottom-0 pb-6">
          {showSave ? (
            <div className="flex items-center gap-3 p-4 rounded-xl animate-scale-in"
              style={{ background: "var(--sb-bg-surface)", border: "1px solid var(--sb-border)" }}
            >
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
                    fetch(`/api/collections/${editId}`)
                      .then((r) => r.json())
                      .then((col) => setCollectionName(col.name ?? ""));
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
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center" style={{ background: "var(--sb-bg-deep)" }}><span className="text-white/30">Loading...</span></div>}>
      <SearchPageContent />
    </Suspense>
  );
}
