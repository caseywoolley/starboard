"use client";

import { useState, useRef, useEffect, useCallback, useSyncExternalStore, memo } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { getDomainFavicon, domainFaviconsCollection } from "@/lib/starboard-db";

const FaviconManagerContent = dynamic(
  () => import("@/components/favicon-manager").then((m) => m.FaviconManagerContent),
  { ssr: false },
);

// One TanStack subscription fanned out to every mounted favicon. Hundreds of
// icons each holding their own collection subscription made every favicon
// write notify (and re-run snapshot reads for) every icon separately.
const domainFaviconListeners = new Set<() => void>();
let domainFaviconUnsub: (() => void) | null = null;

function subscribeDomainFavicons(cb: () => void): () => void {
  domainFaviconListeners.add(cb);
  if (!domainFaviconUnsub) {
    const sub = domainFaviconsCollection.subscribeChanges(() => {
      domainFaviconListeners.forEach((l) => l());
    });
    domainFaviconUnsub = () => sub.unsubscribe();
  }
  return () => {
    domainFaviconListeners.delete(cb);
    if (domainFaviconListeners.size === 0 && domainFaviconUnsub) {
      domainFaviconUnsub();
      domainFaviconUnsub = null;
    }
  };
}

export function extractDomain(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function domainHue(domain: string): number {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = domain.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
}

function hashColor(domain: string): string {
  return `hsl(${domainHue(domain)}, 30%, 35%)`;
}

/** Image URLs that have finished loading once: remounts (virtualized rows) paint them without a fade. */
const loadedSrcs = new Set<string>();

// ─── Cache-bust version store ────────────────────────────────────────────────
// Favicons are plain <img src="/api/favicon/[domain]"> with immutable browser
// caching. When the user manually changes a favicon (refetch/upload/toggle/
// remove) we bump a per-domain version that is appended as ?v=N to bypass the
// browser cache. This is the ONLY reactive favicon state — notifications fire
// solely on manual favicon mutations, which are rare.
const faviconVersions = new Map<string, number>();
const faviconVersionListeners = new Set<() => void>();

function subscribeFaviconVersions(cb: () => void): () => void {
  faviconVersionListeners.add(cb);
  return () => { faviconVersionListeners.delete(cb); };
}

export function bustFaviconCache(domain: string) {
  faviconVersions.set(domain, (faviconVersions.get(domain) ?? 0) + 1);
  faviconVersionListeners.forEach((cb) => cb());
}

// Track domains whose <img> failed to load so sibling instances skip straight
// to the letter placeholder instead of re-requesting a known-broken URL.
const failedDomains = new Set<string>();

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

  const version = useSyncExternalStore(
    subscribeFaviconVersions,
    () => (domain ? faviconVersions.get(domain) ?? 0 : 0),
    () => 0,
  );

  // Read faviconData from TanStack DB for instant local paint
  const localFaviconData = useSyncExternalStore(
    subscribeDomainFavicons,
    () => {
      if (!domain) return null;
      const rec = getDomainFavicon(domain);
      return rec?.faviconData ?? null;
    },
    () => null,
  );

  const [showManager_, setShowManager] = useState(false);
  const [errored, setErrored] = useState(() => (domain ? failedDomains.has(domain) : false));
  const [triedGoogle, setTriedGoogle] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // A version bump (manual favicon change) should retry even previously failed domains.
  const lastVersionRef = useRef(version);
  if (lastVersionRef.current !== version) {
    lastVersionRef.current = version;
    if (domain) failedDomains.delete(domain);
    if (errored) setErrored(false);
    setTriedGoogle(false);
  }

  const handleError = useCallback(() => {
    if (!triedGoogle) {
      setTriedGoogle(true);
      return;
    }
    if (domain) failedDomains.add(domain);
    setErrored(true);
  }, [domain, triedGoogle]);

  const sizeStyle = { width: size, height: size, minWidth: size };
  // Links without a hostname (file:, javascript: bookmarklets) still hold the slot so rows never shift.
  if (!domain) {
    return (
      <div
        aria-hidden
        data-testid="favicon-placeholder"
        className={`${className ?? "rounded-sm shrink-0"} sb-favicon-placeholder inline-flex shrink-0`}
        style={{ ...sizeStyle, borderRadius: className?.includes("rounded") ? undefined : 2 }}
      />
    );
  }

  const src = localFaviconData
    ? `data:image/png;base64,${localFaviconData}`
    : `/api/favicon/${domain}${version > 0 ? `?v=${version}` : ""}`;
  const googleSrc = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
  const imgSrc = triedGoogle ? googleSrc : src;
  const loaded = loadedSrc === imgSrc || loadedSrcs.has(imgSrc);
  const markLoaded = () => { loadedSrcs.add(imgSrc); setLoadedSrc(imgSrc); };
  const radius = className?.includes("rounded") ? undefined : 2;

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0" style={sizeStyle}>
      {errored ? (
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
      ) : (
        <>
          {!loaded && (
            <div
              aria-hidden
              data-testid="favicon-skeleton"
              className={`${className ?? "rounded-sm shrink-0"} sb-favicon-skeleton absolute inset-0`}
              style={{ borderRadius: radius }}
            />
          )}
          <img
            ref={(el) => { if (el?.complete && el.naturalWidth > 0 && !loaded) markLoaded(); }}
            src={imgSrc}
            alt=""
            width={size}
            height={size}
            loading="lazy"
            decoding="async"
            className={`${className ?? "rounded-sm shrink-0"} sb-favicon-img`}
            data-loaded={loaded || undefined}
            style={sizeStyle}
            onLoad={markLoaded}
            onError={handleError}
          />
        </>
      )}
      {showManager && (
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
          {showManager_ && (
            <FaviconManagerPortal domain={domain} onClose={() => setShowManager(false)} triggerRef={containerRef} />
          )}
        </>
      )}
    </div>
  );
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
