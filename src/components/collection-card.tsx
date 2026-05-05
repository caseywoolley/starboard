"use client";

import { ExternalLinkIcon, EyeIcon } from "./icons";
import { useEffect, useRef, useState } from "react";

import type { DisplaySettings } from "@/types";
import type { Link } from "@/types";

const FAVICON_SIZES = { sm: 32, md: 48, lg: 64 } as const;
const ICONS_ITEM_PAD = 16;
const CARDS_ITEM_PAD = 24;
const ITEM_GAP = 8;
const MAX_STRETCH_RATIO = 1.6;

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

function useContentWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setWidth(entry.contentRect.width);
      }
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  return { ref, width };
}

function IconsView({ links, ds }: { links: Link[]; ds: DisplaySettings }) {
  const { ref, width } = useContentWidth();
  const faviconSize = ds.faviconSize ?? "sm";
  const sizePx = FAVICON_SIZES[faviconSize];
  const labelWidth = sizePx <= 32 ? 60 : sizePx <= 48 ? 80 : 100;
  const baseItemW = sizePx + ICONS_ITEM_PAD * 2;

  const cols = width > 0 ? Math.max(1, Math.floor((width + ITEM_GAP) / (baseItemW + ITEM_GAP))) : 1;
  const leftover = width - (cols * baseItemW + (cols - 1) * ITEM_GAP);
  const stretchPerItem = cols > 1 ? leftover / cols : 0;
  const stretchedW = stretchPerItem > 0 ? baseItemW + Math.min(stretchPerItem, baseItemW * (MAX_STRETCH_RATIO - 1)) : baseItemW;
  const finalW = leftover >= 0 ? Math.round(stretchedW) : baseItemW;

  return (
    <div
      ref={ref}
      className="p-3 content-start"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, ${finalW}px)`,
        gap: ITEM_GAP,
      }}
    >
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex flex-col items-center gap-1.5 p-2 rounded-lg transition-all duration-150 hover:bg-white/5"
          title={link.title}
        >
          {ds.showFavicon && (
            <img
              src={getFaviconUrl(link.url, sizePx)}
              alt=""
              style={{ width: sizePx, height: sizePx }}
              className="rounded-lg"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${sizePx} ${sizePx}'%3E%3Crect width='${sizePx}' height='${sizePx}' rx='6' fill='%23252e3f'/%3E%3Ctext x='50%25' y='55%25' text-anchor='middle' dominant-baseline='middle' fill='%238494a7' font-size='${Math.round(sizePx * 0.44)}'%3E%E2%9A%93%3C/text%3E%3C/svg%3E`;
              }}
            />
          )}
          {ds.showTitle && (
            <span
              className="text-center text-white/80 truncate group-hover:text-white/95 transition-colors"
              style={{ fontSize: sizePx <= 32 ? 10 : 11, maxWidth: labelWidth }}
            >
              {link.title.length > 12 ? getDomain(link.url) : link.title}
            </span>
          )}
        </a>
      ))}
    </div>
  );
}

const LIST_FAV_SIZES = { sm: 20, md: 28, lg: 36 } as const;
const CARD_FAV_SIZES = { sm: 18, md: 24, lg: 32 } as const;

function ListView({ links, ds }: { links: Link[]; ds: DisplaySettings }) {
  const listFavSize = LIST_FAV_SIZES[ds.faviconSize ?? "sm"];

  return (
    <div className="divide-y divide-white/10">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/5 group"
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
              <span className="text-[13px] text-white/95 truncate block group-hover:text-white transition-colors">
                {link.title}
              </span>
            )}
            {ds.showDescription && link.description && (
              <span className="text-[11px] text-white/60 truncate block">
                {link.description}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {ds.showVisitCount && link.visitCount > 0 && (
              <span className="flex items-center gap-1 text-[10px] text-white/55">
                <EyeIcon className="w-3 h-3" />
                {link.visitCount}
              </span>
            )}
            {ds.showDates && (
              <span className="text-[10px] text-white/50">
                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
              </span>
            )}
            <ExternalLinkIcon className="w-3 h-3 text-white/0 group-hover:text-white/60 transition-colors" />
          </div>
        </a>
      ))}
    </div>
  );
}

function CardsView({ links, ds }: { links: Link[]; ds: DisplaySettings }) {
  const { ref, width } = useContentWidth();
  const cardFavSize = CARD_FAV_SIZES[ds.faviconSize ?? "sm"];
  const baseItemW = cardFavSize + 8 + 60 + CARD_FAV_SIZES[ds.faviconSize ?? "sm"] * 2;

  const cols = width > 0 ? Math.max(1, Math.floor((width + ITEM_GAP) / (baseItemW + ITEM_GAP))) : 1;
  const leftover = width - (cols * baseItemW + (cols - 1) * ITEM_GAP);
  const stretchPerItem = cols > 1 ? leftover / cols : 0;
  const maxStretch = baseItemW * (MAX_STRETCH_RATIO - 1);
  const finalW = cols === 1 ? Math.min(width, baseItemW + Math.min(leftover, maxStretch)) : Math.round(baseItemW + Math.min(stretchPerItem, maxStretch));

  return (
    <div
      ref={ref}
      className="p-3 content-start"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, ${finalW}px)`,
        gap: ITEM_GAP,
      }}
    >
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-lg bg-white/5 border border-white/10 hover:bg-white/8 hover:border-white/14 transition-all group"
        >
          <div className="flex items-center gap-2 mb-1.5">
            {ds.showFavicon && (
              <img
                src={getFaviconUrl(link.url, cardFavSize)}
                alt=""
                style={{ width: cardFavSize, height: cardFavSize }}
                className="rounded-sm shrink-0"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
            )}
            {ds.showTitle && (
              <span className="text-[12px] font-medium text-white/95 truncate group-hover:text-white transition-colors">
                {link.title}
              </span>
            )}
          </div>
          {ds.showDescription && link.description && (
            <p className="text-[11px] text-white/60 line-clamp-2">{link.description}</p>
          )}
          <div className="flex items-center gap-2 mt-2">
            {ds.showVisitCount && link.visitCount > 0 && (
              <span className="text-[10px] text-white/55">{link.visitCount} visits</span>
            )}
            {ds.showDates && (
              <span className="text-[10px] text-white/50">
                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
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
}: {
  collection: CollectionData;
  onEdit: (id: string) => void;
}) {
  const [links, setLinks] = useState<Link[]>([]);

  useEffect(() => {
    fetch(`/api/collections/${collection.id}/links`)
      .then((r) => r.json())
      .then((data) => setLinks(data.links ?? []));
  }, [collection.id]);

  const ds = collection.displaySettings;

  return (
    <div className="glass bg-white/8 backdrop-blur-md rounded-2xl overflow-hidden flex flex-col h-full">
      <div className="collection-drag-handle flex items-center justify-between px-4 py-3 border-b border-white/10 cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[13px] font-semibold text-white/95 truncate">
            {collection.name}
          </h3>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-white/10 text-white/60 border border-white/10 shrink-0">
            {links.length}
          </span>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
          className="p-1 rounded-md text-white/35 hover:text-white/70 hover:bg-white/5 transition-colors shrink-0"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l-.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l-.22.38a2 2 0 0 0 2.73.73l-.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l-.15.08a2 2 0 0 0 2.73-.73l-.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto bg-black/20">
        {links.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-[12px] text-white/50">No matching links</span>
          </div>
        ) : ds.viewMode === "list" ? (
          <ListView links={links} ds={ds} />
        ) : ds.viewMode === "cards" ? (
          <CardsView links={links} ds={ds} />
        ) : (
          <IconsView links={links} ds={ds} />
        )}
      </div>
    </div>
  );
}
