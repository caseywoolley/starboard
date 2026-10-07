"use client";

import { useEffect, useState } from "react";

/** Never hold the first paint hostage to a slow image or network. */
const BG_WAIT_MS = 700;
const MAX_WAIT_MS = 1200;

/** The background the boot script put on `--sb-bg` (stored setting or default). */
function bootBackgroundUrl(): string | null {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--sb-bg").trim();
  const m = raw.match(/^url\(["']?(.*?)["']?\)$/);
  return m ? m[1] : null;
}

/**
 * Gates the first reveal of the app until the client snapshot (theme,
 * collections, tabs) has replaced the server's empty render and the background
 * image is decoded, so the page fades in once, fully formed, instead of
 * flashing an empty dashboard, the default theme and a background pop-in.
 */
export function useBootReveal(dataReady: boolean) {
  const [bgReady, setBgReady] = useState(false);
  const [timedOut, setTimedOut] = useState({ bg: false, all: false });
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const url = bootBackgroundUrl();
    let live = true;
    const done = () => { if (live) setBgReady(true); };
    if (!url) done();
    else {
      const img = new Image();
      img.onload = img.onerror = done;
      img.src = url;
      img.decode?.().then(done, done);
    }
    const bg = setTimeout(() => live && setTimedOut((t) => ({ ...t, bg: true })), BG_WAIT_MS);
    const all = setTimeout(() => live && setTimedOut({ bg: true, all: true }), MAX_WAIT_MS);
    return () => { live = false; clearTimeout(bg); clearTimeout(all); };
  }, []);

  const ready = timedOut.all || (dataReady && (bgReady || timedOut.bg));
  useEffect(() => {
    if (!ready || revealed) return;
    // One frame so effects that apply the stored theme have painted first.
    const raf = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(raf);
  }, [ready, revealed]);

  return { revealed, bgReady };
}
