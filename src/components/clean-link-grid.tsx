"use client";

import { memo } from "react";
import type { LinkRecord } from "@/lib/starboard-db";
import { recordVisit } from "@/lib/starboard-db";
import type { GlassTheme } from "@/lib/glass-theme";
import { FaviconImage } from "@/components/favicon";
import { prettyUrl } from "@/components/link-item";

/** Clean view: Google-style favicon tiles with the title underneath. */
export const CleanLinkGrid = memo(function CleanLinkGrid({
  links,
  glass,
  onLinkContextMenu,
}: {
  links: LinkRecord[];
  glass: GlassTheme;
  onLinkContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  return (
    <div
      className="sb-clean-links grid px-2 py-2"
      style={{
        gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))",
        columnGap: 4,
        rowGap: 10,
      }}
    >
      {links.map((link) => {
        const label = link.title?.trim() || prettyUrl(link.url);
        return (
          <a
            key={link.id}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            data-link-item
            data-clean-tile
            title={label}
            onClick={() => recordVisit(link.id)}
            onAuxClick={(e) => { if (e.button === 1) recordVisit(link.id); }}
            onContextMenu={onLinkContextMenu
              ? (e) => { e.preventDefault(); onLinkContextMenu(e, link.id, link.url); }
              : undefined}
            className="sb-clean-tile flex min-w-0 flex-col items-center gap-1.5 rounded-xl px-1.5 py-2 transition-colors"
            style={{ textDecoration: "none", color: glass.text }}
          >
            <span
              className="flex shrink-0 items-center justify-center rounded-2xl shadow-sm"
              style={{
                width: 56,
                height: 56,
                background: glass.isLight ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.09)",
                border: glass.isLight ? "1px solid rgba(0,0,0,0.06)" : "1px solid rgba(255,255,255,0.06)",
              }}
            >
              <FaviconImage url={link.url} size={40} className="rounded-lg" />
            </span>
            <span
              className="w-full text-center"
              style={{
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
                overflowWrap: "anywhere",
                fontSize: 11,
                lineHeight: "14px",
                fontWeight: 500,
                color: glass.text,
              }}
            >
              {label}
            </span>
          </a>
        );
      })}
    </div>
  );
});
