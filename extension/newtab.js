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
// Note the iframe is cross-site relative to chrome-extension:// pages: signed-in
// state inside it depends on cookies (see extension/README.md, "New tab").
const MODE = "frame";

const TARGET = "https://starboard-staging.vercel.app/";

if (MODE === "redirect") {
  // location.replace instead of location.href: the redirect page is removed
  // from history, so pressing Back after landing doesn't loop through it.
  // This runs before the body parses, so the iframe never starts loading.
  location.replace(TARGET);
} else {
  // In frame mode the iframe already has src=TARGET in the HTML (instant load).
  // If the popup's Server setting points at another origin, follow it there.
  chrome.storage.local.get(["apiBase"]).then(({ apiBase }) => {
    if (!apiBase) return;
    let origin;
    try {
      origin = new URL(apiBase).origin;
    } catch {
      return;
    }
    if (origin === new URL(TARGET).origin) return;
    const iframe = document.getElementById("app");
    if (iframe) iframe.src = `${origin}/`;
    const openInTab = document.getElementById("open-in-tab");
    if (openInTab) openInTab.href = `${origin}/`;
  });
}
