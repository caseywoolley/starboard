// New tab: show the Starboard app in a full-page <iframe>, so the address bar
// stays EMPTY like a normal new tab (the virtual URL stays chrome://newtab/).
//
//   MODE = "frame"     — the app renders in the iframe (default).
//   MODE = "redirect"  — the old behaviour: navigate this tab to the app
//                        top-level. The address bar then shows the app URL.
//
// Focus: for a chrome_url_overrides new tab, Chrome focuses the omnibox itself
// and typing goes there. This page must never call focus() or set autofocus on
// anything, or the first keystrokes would land in the page instead.
//
// Signed-in state inside the cross-site iframe depends on Clerk's dev-browser
// cookie being readable by the framed clerk-js. After a top-level visit that
// cookie is SameSite=Lax, which the frame can't see, so clerk-js would mint a
// brand-new dev browser and sign every tab out. We therefore normalise the
// `__clerk_db_jwt*` cookies BEFORE assigning the iframe src (see lib/clerk-cookies.js).
import { clerkCookieHosts, normalizeAll } from "./lib/clerk-cookies.js";

const MODE = "frame";

const TARGET = "https://starboard-staging.vercel.app/";

// Cap on the pre-frame cookie repair. It is normally a few ms; a slow or blocked
// cookies API must never hold the page back.
const COOKIE_FIX_TIMEOUT_MS = 300;

const startedAt = performance.now();

/** Resolves when `promise` settles or after `ms`, whichever comes first. */
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms))]);
}

/** The app URL to frame: the configured Server origin, or the staging default. */
function frameTarget(apiBase) {
  if (!apiBase) return TARGET;
  try {
    return `${new URL(apiBase).origin}/`;
  } catch {
    return TARGET;
  }
}

/** Points the iframe (and the escape hatch) at `target`; returns the mount time. */
function mountFrame(target) {
  const iframe = document.getElementById("app");
  if (iframe) iframe.src = target;
  const openInTab = document.getElementById("open-in-tab");
  if (openInTab) openInTab.href = target;
  return performance.now();
}

async function enterFrameMode() {
  let apiBase = null;
  try {
    ({ apiBase } = await chrome.storage.local.get(["apiBase"]));
  } catch {
    // No storage (or no permission): fall back to the staging default.
  }
  const target = frameTarget(apiBase);

  let normalizeMs = 0;
  try {
    const started = performance.now();
    await withTimeout(normalizeAll(chrome, clerkCookieHosts(apiBase)), COOKIE_FIX_TIMEOUT_MS);
    normalizeMs = performance.now() - started;
  } catch {
    normalizeMs = performance.now() - startedAt;
  }

  const frameSetMs = mountFrame(target);
  // Read by the Playwright timing probe; cheap and harmless otherwise.
  window.__starboardNewtabTiming = { normalizeMs, frameSetMs };
}

if (MODE === "redirect") {
  // location.replace instead of location.href: the redirect page is removed
  // from history, so pressing Back after landing doesn't loop through it.
  // This runs before the body parses, so the iframe never starts loading.
  location.replace(TARGET);
} else {
  void enterFrameMode();
}
