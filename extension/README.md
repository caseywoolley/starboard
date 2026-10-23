# Starboard Companion (Chrome MV3)

Counts visits to links you saved in Starboard and keeps your browser bookmarks in two-way sync with Starboard. There's no build step: this folder is the extension.

## Load it

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this `extension/` folder.
3. Pin "Starboard Companion" and open its popup.
4. Optional: to use a local server, open **Server** in the popup, enter `http://localhost:3000` and click **Save**. The default is `https://starboard-staging.vercel.app`. Any other origin asks for host permission when you save it.
5. Click **Connect to Starboard**. A Starboard tab opens at `/extension/connect` with the pairing code filled in. Check that it matches the code in the popup, then click **Approve this browser**. Within about 2 seconds the popup switches to **Connected** and the first sync runs.

Connected browsers are listed, with **Revoke** buttons, on that same `/extension/connect` page. Settings → "Browser extension · connected browsers" links to it.

## How auth works

The extension uses a device-code pairing flow, the same shape as OAuth's device authorization grant. It never sees your Clerk session.

1. `POST /api/ext/pair/start` (public) returns a secret `deviceCode`, a short `userCode` such as `KXR4-9BTM`, and a verification URL. Both codes expire after 10 minutes. The server stores only a SHA-256 hash of the device code.
2. You approve the user code in a signed-in Starboard tab. `POST /api/ext/pair/approve` sits behind Clerk and binds the pairing to your user id. Comparing the codes stops someone else's pairing from being approved into your account.
3. The extension polls `POST /api/ext/pair/claim` with its device code. Once the pairing is approved, the server issues a random 256-bit bearer token (`sbx_…`), only once, and stores only its SHA-256 hash in `extension_devices`.
4. Every other call sends `Authorization: Bearer sbx_…`. Revoking the device, either with **Disconnect** in the popup (`DELETE /api/ext/me`) or **Revoke** on the web page, sets `revoked_at`. After that the token stops working immediately and the device's bookmark mappings are deleted.

Nothing secret ships in the extension. The token lives in `chrome.storage.local`, never in `storage.sync`.

## Privacy

- **Visits:** the extension downloads the list of your Starboard links and builds a local index keyed by normalized URL. When a top-level navigation commits, or a single-page app changes its URL with the History API, it looks up both the URL you asked for and the URL you landed on after redirects. That way a saved link counts however you reach it: a bookmark, the address bar, a link on another site, or a redirecting short link. Only a match is queued, and only as `{ linkId, visitedAt }`. URLs are never uploaded and history is never read: the extension doesn't request the `history` permission.
  - Reloads, back/forward navigations, and repeat visits to the same link within 60 seconds are ignored.
  - Clicks that start on the Starboard dashboard are skipped too, because the dashboard already counts those itself.
- **Toggles:** the popup has separate switches for **Track visits**, **Sync bookmarks** and **Mirror Starboard links**.

## How sync works

- **Mapping table.** `bookmark_mappings` stores one row per device per bookmark, linking a browser bookmark id to a Starboard link id. The extension keeps the same map locally, along with each entry's last synced URL, title and version.
- **Initial import.** On the first sync, every http(s) bookmark is pushed. The server dedupes each one against your existing links by normalized URL (lowercased host, no `www.`, no fragment, no `utm_*` or other tracking params, no trailing slash). Bookmarks you already brought in with the Starmarks import, or from another device, are mapped onto the existing link instead of being duplicated, and their Starboard title is kept. New ones are created with `source = "extension"`.
- **Browser to Starboard.** Bookmark create, rename and URL-change events become `upsert` changes, and removals become `delete` changes. They're queued in storage, compacted to the latest change per bookmark, and pushed in batches. Every storage update goes through one lock, so a visit or bookmark event that arrives during a sync isn't lost, and an edit made while a push is in flight stays queued for the next push. Bulk bookmark imports are skipped event by event and picked up in one pass when the import ends.
- **Reconciliation.** Every sync starts by walking the whole bookmark tree. It queues bookmarks Starboard has never seen, edits whose URL or title no longer match the last synced value, and deletes for mapped bookmarks that are gone. This catches changes made while the service worker was asleep, the browser was closed, or the extension was disabled. The periodic sync alarm is re-created whenever the worker starts.
- **Starboard to browser.** Each sync pulls a snapshot of your links (`GET /api/ext/sync`):
  - Mapped links that changed on the server update their bookmark.
  - Mapped links that were deleted in Starboard remove their bookmark.
  - With **Mirror** on, links that aren't in the browser yet are created in the **Starboard** folder.
- **Conflicts: last writer wins.** Each change carries the time it happened. The server applies it only if that time is at or after the link's `last_modified_at` (or `captured_at`). Otherwise it answers `stale` along with the server version, and the extension writes that version back to the bookmark.
  - During a pull, bookmarks with unsent local changes are left alone, because the local edit is newer.
  - A delete that loses to a newer Starboard edit unmaps the bookmark, and the link comes back in the Starboard folder.
- **Loop prevention.** Before the sync engine creates, updates or removes a bookmark, it registers that operation's key (`id:<bookmarkId>`, or `new:<parentId>|<normalized url>` for creates). The bookmark listeners swallow events whose key is registered, so the engine's own edits are never echoed back to the server.
- **Folders.**
  - Your existing folder layout is never changed. Imported bookmarks stay where they are, and moving bookmarks between folders isn't synced.
  - Only links that come from Starboard go into a **Starboard** folder under *Other bookmarks*. The extension reuses that folder if it already exists, so a reinstall doesn't create a second one.
  - Deleting the whole Starboard folder turns **Mirror** off instead of deleting every link in Starboard. Deleting individual bookmarks does delete the matching link.
  - If two bookmarks point at the same link, deleting one of them only unmaps it.
- **Schedule.** Changes push about 1.5 seconds after they happen, and a full sync also runs every 5 minutes, on browser startup, and from **Sync now**.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | MV3 manifest with permissions `bookmarks`, `storage`, `alarms`, `webNavigation`, `cookies` (only for the Clerk dev-browser cookie repair). Host access covers staging and localhost; other hosts are optional and requested at runtime. |
| `background.js` | Service worker: pairing, bookmark listeners, sync engine, visit tracking |
| `lib/sync-core.js` | Pure planning and visit-matching logic, unit-tested in `src/lib/extension-sync-core.test.ts` |
| `lib/normalize-url.js` | URL normalizer, kept identical to `src/lib/normalize-url.ts` by a test |
| `popup.*` | Connect status, pairing code, toggles, Sync now, server URL |
| `newtab.html` | New-tab override page: dark full-viewport `<iframe>` of the staging app |
| `lib/clerk-cookies.js` | Pure helpers for the Clerk dev-browser cookie repair (name/host allow-list, `SameSite=None; Secure` re-set) |
| `newtab.js` | New-tab logic (module): `MODE = "frame"` (default, keeps the iframe and follows the popup's **Server** origin) or `"redirect"` (old top-level `location.replace` fallback) |

## New tab

The extension overrides Chrome's new-tab page (`chrome_url_overrides.newtab`). The address bar stays **empty**: the tab never leaves `chrome-extension://…/newtab.html` (the virtual URL stays `chrome://newtab/`) and the Starboard app renders in a full-page `<iframe>` behind it.

- **Frame vs redirect mode.** `newtab.js` starts with a one-line switch: `const MODE = "frame"` (default) or `const MODE = "redirect"`. Frame mode renders the app in the iframe. Redirect mode is the previous behaviour — `location.replace` navigates the tab top-level to the app, so the address bar shows the app URL. To switch: edit the constant, then reload the extension at `chrome://extensions`.
- **Server setting.** In frame mode the iframe `src` is set from `newtab.js` (not written in the HTML) after the Clerk cookie repair below has run, capped at 300 ms (about 1 ms in practice; the dark page background means no white flash). It follows `apiBase` from `chrome.storage.local` when the popup's **Server** URL points at another origin; otherwise it is the staging URL. In redirect mode the target is always the staging URL.
- **Open in a tab.** The Starboard app's settings panel offers **Open in new tab** inside the frame, so the extension page itself has no escape-hatch link.
- **Logout loop and the Clerk cookie repair (the `cookies` permission).** The staging app runs a Clerk **development** instance (URL-based session syncing). Its signed-in state hangs on one *dev browser*, identified by the `__clerk_db_jwt` cookie (and its name-suffixed twin `__clerk_db_jwt_<id>`). Measured in Chromium 139 and 151: after **any top-level visit** to the app, clerk-js rewrites that cookie as `SameSite=Lax` (and `__client_uat` as `Strict`). The next new-tab **frame** then cannot use a Lax cookie in a cross-site frame, so clerk-js `POST`s `/v1/dev_browser`, mints a brand-new, signed-out dev browser and overwrites the shared cookie. Every tab (framed *or* the plain staging URL, because the cookie jar is shared) is then signed out. Reproduced 4 of 4 rounds without the repair; with a plain top-level-only profile, or with the extension in `MODE = "redirect"`, it never happens (0 of 5).
  - The repair: `lib/clerk-cookies.js` + `background.js` re-set `__clerk_db_jwt*` cookies to `Secure; SameSite=None` (value, expiry, path, domain and httpOnly are kept) on `chrome.cookies.onChanged`, at worker start, and `newtab.js` does it again right before it sets the iframe `src`. Only cookies named `__clerk_db_jwt` / `__clerk_db_jwt_<suffix>` on the staging host (or the host of your configured Server) are ever touched. `__session`, `__client_uat` and everything else are left alone.
  - With it: 0 new dev browsers over 6 sequential `[top-level visit, new tab]` rounds and 6 parallel new tabs, and the cookie's fingerprint never changes.
  - Cost / risk: the `cookies` permission (host access already existed), and the dev-browser token is then also sent in cross-site sub-requests to the app's own origin (dev instance only). If you would rather not have this, set `MODE = "redirect"` (the address bar then shows the app URL).
  - Not covered: Clerk dev sessions have a default **7-day maximum lifetime** and this instance has `single_session_mode` on, so a weekly sign-out can happen with or without the extension. Raising *Maximum lifetime* in the Clerk dashboard (dev instance) is a dashboard/app-side change, not part of this extension.
- **OAuth.** The sign-in page offers email + password, GitHub and Google. Clicking an OAuth button inside the frame opens a normal **top-level popup** (`accounts.google.com` → `clerk.shared.lcl.dev/v1/oauth_callback`); it is not framed, so provider `X-Frame-Options` don't apply and the new tab itself never navigates away. What happens after the popup finishes (handoff back into the frame) is unverified — no credentials were used.
- **Focus.** For a new-tab override Chrome focuses the omnibox itself and typing goes there. The page therefore never calls `focus()` and has no `autofocus` attribute — stealing focus would swallow the first keystrokes. (Real omnibox focus can't be observed in headless Chromium; verified in probe that `document.activeElement` is `body` and the framed sign-in form does not autofocus — Chrome blocks cross-origin subframe autofocus anyway.)
- **Sign in once**: sign in inside the frame (or via the popup OAuth) once per browser profile; the extension itself never sees your Clerk session.
- **First-run notice**: Chrome may show "Starboard Companion changed your new tab page" after install. That's the override being enabled; click **Keep it**.
- **Turn it off**: disable the extension at `chrome://extensions`, or remove `chrome_url_overrides` from `manifest.json` and reload the extension.

## Test it

- Unit and integration tests (PGlite) run from the repo root with `npm test`. The relevant files are `extension-server.test.ts`, `extension-sync-core.test.ts`, `extension-newtab.test.ts`, `extension-clerk-cookies.test.ts` and `normalize-url.test.ts`.
- To check by hand:
  1. Load the extension, point it at `http://localhost:3000` and connect.
  2. Add a bookmark: it shows up in Starboard after one sync. A bookmark for a URL that's already in Starboard doesn't create a duplicate.
  3. Rename a link in Starboard and click **Sync now**: the bookmark is renamed.
  4. Visit a saved link from the address bar: its visit count goes up by 1.
  5. Delete the bookmark: the link is deleted in Starboard.
