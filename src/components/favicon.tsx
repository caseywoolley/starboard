"use client";

import { useState, useRef, useEffect, useMemo, memo } from "react";
import { createPortal } from "react-dom";
import { FaviconManagerContent } from "@/components/favicon-manager";
import {
  getFaviconBlobUrl,
  storeFavicon,
  removeFavicon as removeFaviconFromStore,
  initPromise,
} from "@/lib/favicon-store";

export function extractDomain(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function hashColor(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = domain.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h = Math.abs(hash) % 360;
  return `hsl(${h}, 30%, 35%)`;
}

// ─── Module-level state (survives unmount/remount) ─────────────────────────

const failedDomains = new Set<string>();
const loadingDomains = new Set<string>();

/** Per-domain subscribers — only components displaying THIS domain re-render
 *  when its fetch completes, instead of all components on every fetch. */
const domainSubs = new Map<string, Set<() => void>>();

function notifyDomain(domain: string) {
  const subs = domainSubs.get(domain);
  if (subs) for (const cb of subs) cb();
}

async function fetchAndStore(domain: string) {
  if (loadingDomains.has(domain)) return;
  loadingDomains.add(domain);

  try {
    // Wait for IndexedDB to finish loading — if it already populated a blob URL
    // for this domain we can skip the network request entirely.
    await initPromise;
    if (getFaviconBlobUrl(domain)) return; // IndexedDB had it, nothing to do

    const res = await fetch(`/api/favicon/${domain}`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    // Detect server-generated fallback (anchor icon) → don't store, treat as failure
    if (res.headers.get("X-Favicon-Fallback") === "1") {
      failedDomains.add(domain);
      return;
    }
    const blob = await res.blob();
    await storeFavicon(domain, blob);
  } catch {
    failedDomains.add(domain);
  } finally {
    loadingDomains.delete(domain);
    notifyDomain(domain);
  }
}

export function bustFaviconCache(domain: string) {
  failedDomains.delete(domain);
  loadingDomains.delete(domain);
  removeFaviconFromStore(domain);
  notifyDomain(domain);
}

// ─── Component ──────────────────────────────────────────────────────────────

type Props = { url: string; size: number; className?: string; showManager?: boolean };

export const FaviconImage = memo(function FaviconImage({
  url, size, className, showManager,
}: Props) {
  const domain = extractDomain(url);
  const [tick, setTick] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const [showManager_, setShowManager] = useState(false);

  // Subscribe to changes for THIS domain only
  useEffect(() => {
    if (!domain) return;
    const cb = () => setTick((n) => n + 1);
    let subs = domainSubs.get(domain);
    if (!subs) { subs = new Set(); domainSubs.set(domain, subs); }
    subs.add(cb);
    return () => { subs.delete(cb); if (subs.size === 0) domainSubs.delete(domain); };
  }, [domain]);

  // Stable blob URL — only recomputed when domain changes or THIS domain loads/fails
  // eslint-disable-next-line react-hooks/exhaustive-deps — tick triggers re-evaluation
  const blobUrl = useMemo(() => domain ? getFaviconBlobUrl(domain) : undefined, [domain, tick]);

  // ── Render ──

  if (!domain) return null;
  const sizeStyle = useMemo(() => ({ width: size, height: size, minWidth: size }), [size]);

  // 1. Have blob URL → instant render, no network
  // Note: Blob URLs appearing in DevTools Network tab is expected. Each time an
  // <img> element mounts (e.g., from virtual scrolling), Chrome logs the blob: URL
  // "request" even though it reads from memory cache (0 bytes transferred).
  if (blobUrl) {
    return (
      <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
        <img
          src={blobUrl}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className={className ?? "rounded-sm shrink-0"}
          style={sizeStyle}
        />
        {renderManager()}
      </div>
    );
  }

  // 2. Previously failed → permanent placeholder
  if (failedDomains.has(domain)) {
    return (
      <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
        <Placeholder domain={domain} size={size} className={className} />
        {renderManager()}
      </div>
    );
  }

  // 3. First encounter → kick off fetch, show skeleton while loading
  if (!loadingDomains.has(domain)) fetchAndStore(domain);

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
      <Skeleton size={size} className={className} />
      {renderManager()}
    </div>
  );

  // ── Manager ──

  function renderManager() {
    if (!showManager) return null;
    return (
      <>
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowManager((v) => !v); }}
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity z-10 cursor-pointer"
          style={{ background: "rgba(0,0,0,0.6)" }}
          title="Manage favicon"
        >
          <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
          </svg>
        </button>
        {showManager_ && domain && (
          <FaviconManagerPortal domain={domain} onClose={() => setShowManager(false)} triggerRef={containerRef} />
        )}
      </>
    );
  }
});

function Placeholder({ domain, size, className }: { domain: string; size: number; className?: string }) {
  const sizeStyle = { width: size, height: size, minWidth: size };
  return (
    <div
      className={className ?? "rounded-sm shrink-0"}
      style={{
        ...sizeStyle,
        background: hashColor(domain),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(10, Math.round(size * 0.44)),
        color: "rgba(255,255,255,0.7)",
        fontWeight: 600,
        lineHeight: 1,
        overflow: "hidden",
      }}
    >
      {domain.charAt(0).toUpperCase()}
    </div>
  );
}

function Skeleton({ size, className }: { size: number; className?: string }) {
  const sizeStyle = { width: size, height: size, minWidth: size };
  return (
    <div
      className={`${className ?? "rounded-sm shrink-0"} animate-pulse`}
      style={{
        ...sizeStyle,
        background: "rgba(100, 116, 139, 0.2)", // slate-400 with low opacity
      }}
    />
  );
}

function FaviconManagerPortal({
  domain, onClose, triggerRef,
}: {
  domain: string; onClose: () => void; triggerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelWidth = 220;
    setPos({
      top: rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left + rect.width / 2 - panelWidth / 2, window.innerWidth - panelWidth - 8)),
    });
  }, [triggerRef]);

  return createPortal(
    <div className="fixed inset-0 z-[9999]"
         onMouseDown={(e) => {
           if (!(e.target as HTMLElement).closest("[data-favicon-manager-panel]")) onClose();
         }}>
      <div data-favicon-manager-panel
           style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 10000 }}
           onClick={(e) => e.stopPropagation()}>
        <FaviconManagerContent domain={domain} onClose={onClose} />
      </div>
    </div>,
    document.body,
  );
}
