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
| `manifest.json` | MV3 manifest with permissions `bookmarks`, `storage`, `alarms`, `webNavigation`. Host access covers staging and localhost; other hosts are optional and requested at runtime. |
| `background.js` | Service worker: pairing, bookmark listeners, sync engine, visit tracking |
| `lib/sync-core.js` | Pure planning and visit-matching logic, unit-tested in `src/lib/extension-sync-core.test.ts` |
| `lib/normalize-url.js` | URL normalizer, kept identical to `src/lib/normalize-url.ts` by a test |
| `popup.*` | Connect status, pairing code, toggles, Sync now, server URL |
| `newtab.html` | New-tab override page: dark background and a synchronous redirect to the staging app |
| `newtab.js` | `location.replace`s a new tab to the staging app, keeping the redirect page out of history |

## New tab

The extension overrides Chrome's new-tab page (`chrome_url_overrides.newtab`). Opening a new tab immediately navigates to the Starboard staging app at `https://starboard-staging.vercel.app/`, so it feels like a native app tab. A top-level redirect is used on purpose — an iframe would break Clerk sign-in because SameSite=Lax cookies aren't sent in a cross-site subframe of a `chrome-extension://` page.

- **Sign in once**: the new tab just navigates to the staging app. You sign in there as usual (once per browser profile); the extension itself never sees your Clerk session.
- **First-run notice**: Chrome may show "Starboard Companion changed your new tab page" after install. That's the override being enabled; click **Keep it**.
- **Turn it off**: disable the extension at `chrome://extensions`, or remove `chrome_url_overrides` from `manifest.json` and reload the extension.
- **Server setting doesn't apply**: the **Server** URL in the popup only points the extension's API calls. It has no effect on the new-tab target, which is always the staging URL in `newtab.js`.

## Test it

- Unit and integration tests (PGlite) run from the repo root with `npm test`. The relevant files are `extension-server.test.ts`, `extension-sync-core.test.ts` and `normalize-url.test.ts`.
- To check by hand:
  1. Load the extension, point it at `http://localhost:3000` and connect.
  2. Add a bookmark: it shows up in Starboard after one sync. A bookmark for a URL that's already in Starboard doesn't create a duplicate.
  3. Rename a link in Starboard and click **Sync now**: the bookmark is renamed.
  4. Visit a saved link from the address bar: its visit count goes up by 1.
  5. Delete the bookmark: the link is deleted in Starboard.
