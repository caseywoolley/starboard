"use client";

import type { Link } from "@/types";
import { ExternalLinkIcon, EyeIcon } from "./icons";

function timeAgo(date: Date | null): string {
  if (!date) return "";
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

function getFaviconUrl(url: string): string {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
  } catch {
    return "";
  }
}

const sourceColors: Record<string, { bg: string; text: string }> = {
  manual: { bg: "var(--sb-accent-subtle)", text: "var(--sb-accent)" },
  extension: { bg: "var(--sb-teal-muted)", text: "var(--sb-teal)" },
  import_twitter: { bg: "var(--sb-amber-muted)", text: "var(--sb-amber)" },
  import_reddit: { bg: "var(--sb-rose-muted)", text: "var(--sb-rose)" },
  api: { bg: "var(--sb-green-muted)", text: "var(--sb-green)" },
};

export function LinkCard({
  link,
  onClick,
}: {
  link: Link;
  onClick: () => void;
}) {
  const colors = sourceColors[link.source] ?? sourceColors.manual;

  return (
    <button
      onClick={onClick}
      className="group w-full text-left rounded-xl p-4 transition-all duration-200 border relative overflow-hidden"
      style={{
        background: "var(--sb-bg-raised)",
        borderColor: "var(--sb-border)",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = "var(--sb-border-focus)";
        e.currentTarget.style.background = "var(--sb-bg-hover)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = "var(--sb-border)";
        e.currentTarget.style.background = "var(--sb-bg-raised)";
      }}
    >
      {/* Top row: favicon + domain + source badge */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={getFaviconUrl(link.url)}
            alt=""
            className="w-4 h-4 rounded-sm shrink-0"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
          <span className="text-[11px] font-medium truncate" style={{ color: "var(--sb-text-tertiary)" }}>
            {getDomain(link.url)}
          </span>
        </div>
        <span
          className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0"
          style={{ background: colors.bg, color: colors.text }}
        >
          {link.source.replace("import_", "")}
        </span>
      </div>

      {/* Title */}
      <h3
        className="text-[14px] font-semibold leading-snug mb-1.5 line-clamp-2 transition-colors duration-150"
        style={{ color: "var(--sb-text-primary)" }}
      >
        {link.title}
      </h3>

      {/* Description */}
      {link.description && (
        <p className="text-[12px] leading-relaxed line-clamp-2 mb-3"
          style={{ color: "var(--sb-text-secondary)" }}
        >
          {link.description}
        </p>
      )}

      {/* Bottom row */}
      <div className="flex items-center justify-between mt-auto pt-2 border-t"
        style={{ borderColor: "var(--sb-border-subtle)" }}
      >
        <span className="text-[11px]" style={{ color: "var(--sb-text-tertiary)" }}>
          {timeAgo(link.capturedAt)}
        </span>
        <div className="flex items-center gap-3">
          {link.visitCount > 0 && (
            <span className="flex items-center gap-1 text-[11px]" style={{ color: "var(--sb-text-tertiary)" }}>
              <EyeIcon className="w-3 h-3" />
              {link.visitCount}
            </span>
          )}
          <ExternalLinkIcon className="w-3.5 h-3.5 opacity-0 group-hover:opacity-60 transition-opacity" />
        </div>
      </div>
    </button>
  );
}
