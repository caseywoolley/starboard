"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { ExternalLinkIcon, EyeIcon } from "./icons";
import type { DisplaySettings, Link } from "@/types";

const FAVICON_SIZES = { sm: 32, md: 48, lg: 64 } as const;
const CARD_FAV_SIZES = { sm: 18, md: 24, lg: 32 } as const;
const LIST_FAV_SIZES = { sm: 20, md: 28, lg: 36 } as const;
const CARD_PAGE_SIZE = 15;

function getFaviconUrl(url: string, size: number = 32): string {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=${size}`;
  } catch {
    return "";
  }
}

function getDomain(url: string): string {
  try { return new URL(url).hostname.replace("www.", ""); }
  catch { return url; }
}

function IconsView({ links, ds, theme = "dark", blur = 20 }: { links: Link[]; ds: DisplaySettings; theme?: "dark" | "light"; blur?: number }) {
  const sizePx = FAVICON_SIZES[ds.faviconSize ?? "sm"];
  const isLight = theme === "light";

  return (
    <div
      className="p-3 content-start"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fill, minmax(${sizePx}px, 1fr))`,
        gap: 8,
      }}
    >
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center transition-all duration-150 hover:scale-110 rounded-lg"
          title={link.title}
          style={{ textShadow: isLight ? "none" : "0 1px 4px rgba(0,0,0,0.6)" }}
        >
          {ds.showFavicon && (
            <img
              src={getFaviconUrl(link.url, sizePx)}
              alt=""
              style={{ width: sizePx, height: sizePx }}
              className="rounded-lg shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${sizePx} ${sizePx}'%3E%3Crect width='${sizePx}' height='${sizePx}' rx='6' fill='%23252e3f'/%3E%3Ctext x='50%25' y='55%25' text-anchor='middle' dominant-baseline='middle' fill='%238494a7' font-size='${Math.round(sizePx * 0.44)}'%3E%E2%9A%93%3C/text%3E%3C/svg%3E`;
              }}
            />
          )}
        </a>
      ))}
    </div>
  );
}

function ListView({ links, ds, theme = "dark" }: { links: Link[]; ds: DisplaySettings; theme?: "dark" | "light" }) {
  const listFavSize = LIST_FAV_SIZES[ds.faviconSize ?? "sm"];
  const isLight = theme === "light";
  const titleColor = isLight ? "#1a1a2e" : "rgba(255,255,255,0.95)";
  const descColor = isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)";
  const metaColor = isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.3)";
  const hoverBg = isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)";
  const dividerColor = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)";

  return (
    <div className="divide-y" style={{ borderColor: dividerColor }}>
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 px-4 py-2.5 transition-colors group"
          style={{ textShadow: isLight ? "none" : "0 1px 3px rgba(0,0,0,0.4)" }}
          onMouseEnter={(e) => { e.currentTarget.style.background = hoverBg; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
        >
          {ds.showFavicon && (
            <img
              src={getFaviconUrl(link.url, listFavSize)}
              alt=""
              style={{ width: listFavSize, height: listFavSize }}
              className="rounded-sm shrink-0"
              onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
            />
          )}
          <div className="flex-1 min-w-0">
            {ds.showTitle && (
              <span className="text-[13px] truncate block group-hover:opacity-80 transition-opacity" style={{ color: titleColor }}>
                {link.title}
              </span>
            )}
            {ds.showDescription && link.description && (
              <span className="text-[11px] truncate block" style={{ color: descColor }}>
                {link.description}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {ds.showRating && (
              <span className="text-[12px] text-yellow-400">
                {"★".repeat((link as any).rating ?? 0)}{"☆".repeat(5 - ((link as any).rating ?? 0))}
              </span>
            )}
            {ds.showSource && (
              <span className="text-[10px] uppercase font-medium" style={{ color: metaColor }}>
                {link.source?.replace("import_", "")}
              </span>
            )}
            {ds.showVisitCount && (
              <span className="flex items-center gap-1 text-[11px]" style={{ color: descColor }}>
                <EyeIcon className="w-3 h-3" />
                {link.visitCount}
              </span>
            )}
            {ds.showDates && (
              <span className="text-[11px]" style={{ color: metaColor }}>
                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
              </span>
            )}
          </div>
        </a>
      ))}
    </div>
  );
}

function CardsView({ links, ds, theme = "dark", blur = 20, opacity = 75 }: { links: Link[]; ds: DisplaySettings; theme?: "dark" | "light"; blur?: number; opacity?: number }) {
  const isLight = theme === "light";
  const favSize = CARD_FAV_SIZES[ds.faviconSize ?? "sm"];
  const cardBg = isLight
    ? `rgba(255, 255, 255, ${(opacity / 100) * 0.15})`
    : `rgba(255, 255, 255, ${(opacity / 100) * 0.04})`;
  const cardBorder = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
  const titleColor = isLight ? "#1a1a2e" : "rgba(255,255,255,0.85)";
  const metaColor = isLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.3)";
  const cardHoverBg = isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)";

  return (
    <div className="flex flex-wrap gap-3 p-3">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl border transition-all group shrink-0"
          style={{
            background: cardBg,
            borderColor: cardBorder,
            backdropFilter: `blur(${blur}px)`,
            WebkitBackdropFilter: `blur(${blur}px)`,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = cardHoverBg; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = cardBg; }}
        >
          <div className="flex items-center gap-2 mb-1.5">
            {ds.showFavicon && (
              <img
                src={getFaviconUrl(link.url, favSize)}
                alt=""
                style={{ width: favSize, height: favSize }}
                className="rounded-sm"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
            )}
            {ds.showTitle && (
              <span className="text-[12px] font-medium truncate max-w-[140px]" style={{ color: titleColor }}>
                {link.title}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            {ds.showRating && (
              <span className="text-[10px] text-yellow-400">
                {"★".repeat((link as any).rating ?? 0)}{"☆".repeat(5 - ((link as any).rating ?? 0))}
              </span>
            )}
            {ds.showVisitCount && link.visitCount > 0 && (
              <span className="text-[10px]" style={{ color: metaColor }}>{link.visitCount}</span>
            )}
            {ds.showSource && (
              <span className="text-[9px] uppercase" style={{ color: isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.2)" }}>
                {link.source?.replace("import_", "")}
              </span>
            )}
          </div>
        </a>
      ))}
    </div>
  );
}

type CollectionData = {
  id: string;
  name: string;
  displaySettings: DisplaySettings;
};

export function CollectionCard({
  collection,
  onEdit,
  glassTheme = "dark",
  glassOpacity = 75,
  glassBlur = 20,
  glassShadow = 30,
}: {
  collection: CollectionData;
  onEdit: (id: string) => void;
  glassTheme?: "dark" | "light";
  glassOpacity?: number;
  glassBlur?: number;
  glassShadow?: number;
}) {
  const [links, setLinks] = useState<Link[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadedRef = useRef(false);

  const loadLinks = useCallback(async (offset = 0, append = false) => {
    if (offset === 0) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }
    try {
      const res = await fetch(`/api/collections/${collection.id}/links?limit=${CARD_PAGE_SIZE}&offset=${offset}`);
      const data = await res.json();
      if (offset === 0) {
        setLinks(data.links ?? []);
      } else {
        setLinks((prev) => [...prev, ...(data.links ?? [])]);
      }
      setTotal(data.total ?? 0);
      setHasMore((offset + (data.links ?? []).length) < (data.total ?? 0));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [collection.id]);

  // Initial load — only once
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    loadLinks(0, false);
  }, [loadLinks]);

  // Infinite scroll within card
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadLinks(links.length, true);
        }
      },
      { rootMargin: "100px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, links.length, loadLinks]);

  const ds = collection.displaySettings;
  const isIconOnly = ds.showFavicon && !ds.showTitle && !ds.showDescription && !ds.showVisitCount && !ds.showDates && !ds.showSource;
  const opacityPct = glassOpacity / 100;
  const shadowPct = glassShadow / 100;
  const isLight = glassTheme === "light";
  const cardBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.9})`
    : `rgba(11, 14, 20, ${opacityPct})`;
  const cardBorder = isLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`;
  const cardShadow = isLight
    ? `0 4px 16px rgba(0, 0, 0, ${shadowPct * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${shadowPct}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`;
  const cardText = isLight ? "#1a1a2e" : "#fff";
  const cardContentBg = isLight ? `rgba(0,0,0,${opacityPct * 0.04})` : `rgba(255,255,255,${opacityPct * 0.04})`;
  const cardHoverBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.95})`
    : `rgba(11, 14, 20, ${opacityPct + 0.05})`;

  const displayTotal = total > 0 ? total : links.length;

  return (
    <div className="glass rounded-2xl overflow-hidden flex flex-col h-full" style={{ background: cardBg, borderColor: cardBorder, boxShadow: cardShadow, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
      <div className="collection-drag-handle flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`, cursor: "grab" }}>
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[13px] font-semibold truncate" style={{ color: cardText, textShadow: isLight ? "none" : "0 1px 3px rgba(0,0,0,0.5)" }}>
            {collection.name}
          </h3>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0" style={{
            background: isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)",
            color: isLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.6)",
            border: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`,
          }}>
            {loading ? "..." : displayTotal}
          </span>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
          className="p-1 rounded-md transition-colors shrink-0"
          style={{
            color: isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)";
            e.currentTarget.style.background = isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)";
            e.currentTarget.style.background = "transparent";
          }}
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l-.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l-.22.38a2 2 0 0 0 2.73.73l-.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l-.15.08a2 2 0 0 0 2.73-.73l-.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto" style={{ background: cardContentBg }}>
        {loading && links.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : links.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-[12px]" style={{ color: isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.5)" }}>No matching links</span>
          </div>
        ) : isIconOnly ? (
          <>
            <IconsView links={links} ds={ds} theme={glassTheme} blur={glassBlur} />
            {hasMore && (
              <div ref={sentinelRef} className="flex items-center justify-center py-3">
                {loadingMore && (
                  <div className="w-3 h-3 border border-indigo-400 border-t-transparent rounded-full animate-spin" />
                )}
              </div>
            )}
          </>
        ) : ds.viewMode === "list" ? (
          <>
            <ListView links={links} ds={ds} theme={glassTheme} />
            {hasMore && (
              <div ref={sentinelRef} className="flex items-center justify-center py-3">
                {loadingMore && (
                  <div className="w-3 h-3 border border-indigo-400 border-t-transparent rounded-full animate-spin" />
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <CardsView links={links} ds={ds} theme={glassTheme} blur={glassBlur} opacity={glassOpacity} />
            {hasMore && (
              <div ref={sentinelRef} className="flex items-center justify-center py-3">
                {loadingMore && (
                  <div className="w-3 h-3 border border-indigo-400 border-t-transparent rounded-full animate-spin" />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
