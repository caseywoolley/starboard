"use client";

import { ExternalLinkIcon, EyeIcon } from "./icons";
import { useEffect, useState } from "react";

import type { DisplaySettings } from "@/types";
import type { Link } from "@/types";

const FAVICON_SIZES = { sm: 32, md: 48, lg: 64 } as const;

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

function IconsView({ links, ds }: { links: Link[]; ds: DisplaySettings }) {
  const sizePx = FAVICON_SIZES[ds.faviconSize ?? "sm"];
  const labelWidth = sizePx <= 32 ? 60 : sizePx <= 48 ? 80 : 100;

  return (
    <div className="flex flex-wrap gap-2 p-3 content-start">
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
              className="text-center text-white/60 truncate group-hover:text-white/90 transition-colors"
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
    <div className="divide-y divide-white/5">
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
              <span className="text-[13px] text-white/80 truncate block group-hover:text-white transition-colors">
                {link.title}
              </span>
            )}
            {ds.showDescription && link.description && (
              <span className="text-[11px] text-white/40 truncate block">
                {link.description}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {ds.showVisitCount && link.visitCount > 0 && (
              <span className="flex items-center gap-1 text-[10px] text-white/30">
                <EyeIcon className="w-3 h-3" />
                {link.visitCount}
              </span>
            )}
            {ds.showDates && (
              <span className="text-[10px] text-white/25">
                {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
              </span>
            )}
            <ExternalLinkIcon className="w-3 h-3 text-white/0 group-hover:text-white/40 transition-colors" />
          </div>
        </a>
      ))}
    </div>
  );
}

function CardsView({ links, ds }: { links: Link[]; ds: DisplaySettings }) {
  const cardFavSize = CARD_FAV_SIZES[ds.faviconSize ?? "sm"];

  return (
    <div className="flex flex-wrap gap-2 p-3 content-start">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-lg bg-white/3 border border-white/5 hover:bg-white/6 hover:border-white/10 transition-all group shrink-0"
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
              <span className="text-[12px] font-medium text-white/80 truncate group-hover:text-white transition-colors">
                {link.title}
              </span>
            )}
          </div>
          {ds.showDescription && link.description && (
            <p className="text-[11px] text-white/40 line-clamp-2">{link.description}</p>
          )}
          <div className="flex items-center gap-2 mt-2">
            {ds.showVisitCount && link.visitCount > 0 && (
              <span className="text-[10px] text-white/30">{link.visitCount} visits</span>
            )}
            {ds.showDates && (
              <span className="text-[10px] text-white/25">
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
  const ViewComponent = ds.viewMode === "list" ? ListView
    : ds.viewMode === "cards" ? CardsView
    : IconsView;

  return (
    <div className="glass bg-white/10 backdrop-blur-sm rounded-2xl overflow-hidden animate-scale-in flex flex-col h-full">
      <div className="collection-drag-handle flex items-center justify-between px-4 py-3 border-b border-white/8 cursor-grab active:cursor-grabbing">
        <h3 className="text-[13px] font-semibold text-white/90 truncate">
          {collection.name}
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-white/30">{links.length}</span>
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
            className="text-[11px] text-white/30 hover:text-white/70 transition-colors px-1.5 py-0.5 rounded hover:bg-white/5"
          >
            edit
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-black/10">
        {links.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-[12px] text-white/25">No matching links</span>
          </div>
        ) : (
          <ViewComponent links={links} ds={ds} />
        )}
      </div>
    </div>
  );
}
