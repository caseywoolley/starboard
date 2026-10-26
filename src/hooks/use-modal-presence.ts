"use client";

import { useEffect, useState } from "react";

/** Matches the `.sb-modal-*[data-state="closing"]` animations in globals.css. */
export const MODAL_EXIT_MS = 170;

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Keeps a modal mounted for its exit animation after `open` turns false.
 * `content` is the last value seen while open, so a dialog doesn't flash
 * empty text (e.g. a cleared "pending delete" id) while it fades out.
 */
export function useModalPresence<T = undefined>(open: boolean, content?: T) {
  const [prevOpen, setPrevOpen] = useState(open);
  const [closing, setClosing] = useState(false);
  const [lastContent, setLastContent] = useState(content);
  if (open && !shallowEqual(lastContent, content)) setLastContent(content);

  // Derived during render (not in an effect) so the closing frame never unmounts first.
  if (prevOpen !== open) {
    setPrevOpen(open);
    setClosing(!open && !prefersReducedMotion());
  }

  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setClosing(false), MODAL_EXIT_MS);
    return () => clearTimeout(t);
  }, [closing]);

  return {
    mounted: open || closing,
    state: (open ? "open" : "closing") as "open" | "closing",
    content: (open ? content : lastContent) as T,
  };
}
