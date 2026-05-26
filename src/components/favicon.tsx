"use client";

import { useState, useCallback, useRef, useEffect, memo } from "react";
import { useSyncExternalStore } from "react";
import { domainFaviconsCollection, type DomainFaviconRecord } from "@/lib/starboard-db";
import { FaviconManagerContent } from "@/components/favicon-manager";
import { createPortal } from "react-dom";
import { getFaviconImage, cacheFaviconImage, hasFaviconImage, removeFaviconImage } from "@/lib/favicon-image-cache";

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

type FaviconImageProps = {
  url: string;
  size: number;
  className?: string;
  showManager?: boolean;
};

export const FaviconImage = memo(function FaviconImage({
  url,
  size,
  className,
  showManager,
}: FaviconImageProps) {
  const domain = extractDomain(url);

  const internalDomainRef = useRef(domain);
  internalDomainRef.current = domain;

  // Reactive: re-renders when the collection is updated (e.g. after cache populate or background warm)
  // Returns the full record or null if no record yet
  const faviconEntry: DomainFaviconRecord | null = useSyncExternalStore(
    useCallback(
      (cb: () => void) => {
        const unsub = domainFaviconsCollection.subscribeChanges(cb);
        return () => unsub.unsubscribe();
      },
      [],
    ),
    useCallback(() => {
      if (!domain) return null;
      return domainFaviconsCollection.get(domain) ?? null;
    }, [domain]),
    () => null,
  );

  const [showManager_, setShowManager] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Draw pre-decoded ImageBitmap to canvas (instant, 0ms decode time)
  useEffect(() => {
    if (!domain || !canvasRef.current) return;
    
    const bitmap = getFaviconImage(domain);
    if (bitmap && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Clear and draw the pre-decoded bitmap
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(bitmap, 0, 0, size, size);
      }
    }
  }, [domain, size]);

  // On first encounter (no record exists): fetch base64 data and populate the collection.
  // Once a record exists (even with null faviconData), never try again.
  useEffect(() => {
    if (!domain || faviconEntry !== null) return;
    let cancelled = false;
    const currentDomain = domain;
    fetch(`/api/favicon/${domain}/data`)
      .then((r) => r.json())
      .then(async (data) => {
        if (cancelled || internalDomainRef.current !== currentDomain) return;
        const record = {
          domain,
          userId: "dev-user",
          faviconSource: data.faviconSource ?? "default",
          faviconData: data.faviconData ?? null,
          lastFetchedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const existing = domainFaviconsCollection.get(domain);
        if (existing) {
          domainFaviconsCollection.update(domain, (draft) => {
            Object.assign(draft, record);
          });
        } else {
          domainFaviconsCollection.insert(record);
        }
        // Pre-decode the image for instant future renders
        if (data.faviconData) {
          await cacheFaviconImage(domain, data.faviconData);
        }
      })
      .catch(() => {
        if (cancelled || internalDomainRef.current !== currentDomain) return;
        const existing = domainFaviconsCollection.get(domain);
        if (existing) return;
        domainFaviconsCollection.insert({
          domain,
          userId: "dev-user",
          faviconSource: "default",
          faviconData: null,
          lastFetchedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      });
    return () => { cancelled = true; };
  }, [domain, faviconEntry]);

  if (!domain) return null;

  const sizeStyle = { width: size, height: size, minWidth: size };

  // Have pre-decoded image → render canvas (instant paint, 0ms decode)
  if (hasFaviconImage(domain)) {
    return (
      <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          className={className ?? "rounded-sm shrink-0"}
          style={sizeStyle}
        />
        {showManager && renderManager()}
      </div>
    );
  }

  // Have data but not yet decoded → decode now and render as data URL
  if (faviconEntry?.faviconData) {
    // Cache the image for next render
    cacheFaviconImage(domain, faviconEntry.faviconData);
    
    return (
      <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
        <img
          src={`data:image/png;base64,${faviconEntry.faviconData}`}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className={className ?? "rounded-sm shrink-0"}
          style={sizeStyle}
        />
        {showManager && renderManager()}
      </div>
    );
  }

  // Loading state → colored placeholder (no skeleton — instant paint, no wait for API)
  if (faviconEntry === null) {
    return (
      <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
        <div
          className={`${className ?? "rounded-sm shrink-0"} flex items-center justify-center font-semibold overflow-hidden`}
          style={{
            ...sizeStyle,
            background: hashColor(domain),
            fontSize: Math.max(10, Math.round(size * 0.44)),
            color: "rgba(255,255,255,0.7)",
            lineHeight: 1,
          }}
        >
          {domain.charAt(0).toUpperCase()}
        </div>
        {showManager && renderManager()}
      </div>
    );
  }

  // Failed or no favicon → colored placeholder
  return (
    <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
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
      {showManager && renderManager()}
    </div>
  );

  function renderManager() {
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

/** Ultra-lightweight favicon for dense grids. No canvas, no DB subscription, no refs.
 *  Reads synchronously from the in-memory collection — cheaper in bulk at the cost
 *  of not auto-updating when data arrives (picks up changes on parent re-render). */
export const GridFavicon = memo(function GridFavicon({ url, size, className }: { url: string; size: number; className?: string }) {
  const domain = extractDomain(url);
  if (!domain) return null;

  const existing = domainFaviconsCollection.get(domain);
  const s = { width: size, height: size, minWidth: size };

  // Data available → render as CSS background-image (no canvas, no decode)
  if (existing?.faviconData) {
    return (
      <div
        className={`${className ?? "rounded-sm"} bg-cover bg-center bg-no-repeat`}
        style={{ ...s, backgroundImage: `url(data:image/png;base64,${existing.faviconData})` }}
      />
    );
  }

  // Colored letter placeholder (no fetch — batch warm handles this upstream)
  return (
    <div
      className={`${className ?? "rounded-sm"} flex items-center justify-center font-semibold overflow-hidden`}
      style={{ ...s, background: hashColor(domain), fontSize: Math.max(10, Math.round(size * 0.44)), color: "rgba(255,255,255,0.7)", lineHeight: 1 }}
    >
      {domain.charAt(0).toUpperCase()}
    </div>
  );
});

export function bustFaviconCache(domain: string) {
  const existing = domainFaviconsCollection.get(domain);
  if (existing) {
    domainFaviconsCollection.delete(domain);
  }
  // Also clear the pre-decoded image cache to force re-decode on next render
  removeFaviconImage(domain);
}
