// Pure sync/visit logic, kept free of chrome.* so it can be unit tested
// (src/lib/extension-sync-core.test.ts).

import { normalizeUrl } from "./normalize-url.js";

/**
 * Longest URL the server will accept for a bookmark. Mirrored in
 * src/lib/extension-server.ts (exported there as MAX_URL_LENGTH) — keep the two
 * identical. Longer URLs (e.g. huge draw.io fragments) would blow past Postgres'
 * btree index row limit and fail the whole sync batch, so they are never sent.
 */
export const MAX_URL_LENGTH = 2000;

/** True when a URL is a normal web URL the server can store (not too long). */
export function syncableUrl(url) {
  return typeof url === "string" && normalizeUrl(url) !== null && url.length <= MAX_URL_LENGTH;
}

/**
 * @typedef {{ id: string, url: string, title: string, updatedAt: number }} SyncLink
 * @typedef {{ linkId: string, url: string, title: string, syncedAt: number, bookmarkUrl?: string, bookmarkTitle?: string }} MapEntry
 *   `url`/`title` are Starboard's; `bookmarkUrl`/`bookmarkTitle` are the bookmark's own at the last sync.
 * @typedef {{ op: "upsert", browserId: string, url: string, title: string, changedAt: number }
 *         | { op: "delete", browserId: string, changedAt: number }} Change
 */

/** normalized URL -> link id, used to match navigations without sending URLs anywhere. */
export function buildVisitIndex(/** @type {SyncLink[]} */ links) {
  /** @type {Record<string, string>} */
  const index = {};
  for (const l of links) {
    const n = normalizeUrl(l.url);
    if (n && !(n in index)) index[n] = l.id;
  }
  return index;
}

/** Flattens a chrome.bookmarks tree into its URL bookmarks (folders skipped). */
export function collectUrlNodes(nodes, out = []) {
  for (const n of nodes ?? []) {
    if (n.url) out.push({ id: n.id, url: n.url, title: n.title ?? "", parentId: n.parentId, dateAdded: n.dateAdded });
    if (n.children) collectUrlNodes(n.children, out);
  }
  return out;
}

/** Collapses a queue so each bookmark sends only its latest change. */
export function compactQueue(/** @type {Change[]} */ queue) {
  /** @type {Map<string, Change>} */
  const latest = new Map();
  for (const c of queue) latest.set(c.browserId, c);
  return [...latest.values()];
}

/** Changes queued before ids were assigned fall back to their contents. */
const changeKey = (/** @type {Change & { cid?: string }} */ c) => c.cid ?? `${c.browserId}|${c.op}|${c.changedAt}`;

/**
 * The queue left after a push. Only changes that were in the queue when the
 * batch was built (and belong to a bookmark in the batch) are dropped, so an
 * edit made while the push was in flight is kept for the next one.
 *
 * @param {Change[]} queueNow @param {Change[]} snapshot @param {Set<string>} sentBrowserIds
 */
export function remainingQueue(queueNow, snapshot, sentBrowserIds) {
  const sent = new Set(snapshot.filter((c) => sentBrowserIds.has(c.browserId)).map(changeKey));
  return queueNow.filter((c) => !sent.has(changeKey(c)));
}

/**
 * Compares the live bookmark tree with what has been synced, so changes made
 * while the extension wasn't listening (worker asleep, sync paused, bulk
 * imports, dropped events) still reach Starboard.
 *
 * - URL bookmarks Starboard has never seen → upsert
 * - mapped bookmarks edited since their last sync (URL or title differ from
 *   the bookmark's own synced values; entries without them are left alone) → upsert
 * - mapped bookmarks that are gone → delete, or just unmap when another
 *   bookmark still points at the same link or URL. When `keepMissing` is set
 *   (the Starboard folder itself vanished) nothing is deleted, only unmapped.
 *
 * @param {{ nodes: Array<{ id: string, url: string, title: string, dateAdded?: number }>, map: Record<string, MapEntry>,
 *           queue: Change[], now: number, keepMissing?: boolean }} input
 * @returns {{ changes: Change[], unmap: string[] }}
 */
export function planReconcile({ nodes, map, queue, now, keepMissing = false }) {
  const queued = new Set(queue.map((c) => c.browserId));
  const live = new Map(nodes.map((n) => [n.id, n]));
  /** @type {Change[]} */
  const changes = [];
  /** @type {string[]} */
  const unmap = [];

  for (const n of nodes) {
    // Oversize URLs are skipped just like non-web ones; a mapping that already
    // exists for such a bookmark is left alone (never turned into a delete).
    if (queued.has(n.id) || !syncableUrl(n.url)) continue;
    const entry = map[n.id];
    if (!entry) changes.push({ op: "upsert", browserId: n.id, url: n.url, title: n.title, changedAt: n.dateAdded ?? now });
    else if (entry.bookmarkUrl !== undefined && (entry.bookmarkUrl !== n.url || entry.bookmarkTitle !== n.title)) {
      changes.push({ op: "upsert", browserId: n.id, url: n.url, title: n.title, changedAt: now });
    }
  }

  const missing = Object.keys(map).filter((id) => !live.has(id) && !queued.has(id));
  const gone = new Set(missing);
  const liveUrls = new Set(nodes.map((n) => normalizeUrl(n.url)).filter(Boolean));
  for (const id of missing) {
    const shared = Object.entries(map).some(([bid, e]) => bid !== id && !gone.has(bid) && e.linkId === map[id].linkId);
    // The same page is still bookmarked (e.g. restored under a new id): keep the link.
    const stillBookmarked = liveUrls.has(normalizeUrl(map[id].url));
    if (keepMissing || shared || stillBookmarked) unmap.push(id);
    else changes.push({ op: "delete", browserId: id, changedAt: now });
  }
  return { changes, unmap };
}

/**
 * Decides what to do to browser bookmarks after pulling the server snapshot.
 * Server-side edits win only when they are newer than the entry's last sync and
 * the bookmark has no unsent local change (last-writer-wins). Links the browser
 * doesn't have yet are created in the Starboard folder when mirroring is on.
 *
 * @param {{ links: SyncLink[], map: Record<string, MapEntry>, pending: Set<string>, mirror: boolean }} input
 */
export function planPull({ links, map, pending, mirror }) {
  const byId = new Map(links.map((l) => [l.id, l]));
  const mappedLinks = new Set(Object.values(map).map((e) => e.linkId));
  /** @type {{ create: SyncLink[], update: Array<{ browserId: string, link: SyncLink }>, remove: string[], touch: Array<{ browserId: string, link: SyncLink }> }} */
  const plan = { create: [], update: [], remove: [], touch: [] };

  for (const [browserId, entry] of Object.entries(map)) {
    if (pending.has(browserId)) continue;
    const link = byId.get(entry.linkId);
    if (!link) {
      plan.remove.push(browserId);
      continue;
    }
    if (link.updatedAt <= entry.syncedAt) continue;
    if (link.url !== entry.url || link.title !== entry.title) plan.update.push({ browserId, link });
    else plan.touch.push({ browserId, link });
  }
  if (mirror) {
    for (const link of links) {
      if (!mappedLinks.has(link.id) && normalizeUrl(link.url)) plan.create.push(link);
    }
  }
  return plan;
}

/**
 * Whether a top-frame navigation should be reported as a Starboard visit.
 * Navigations that start from the Starboard app itself are skipped because the
 * dashboard already records those clicks. `requestedUrl` is where the
 * navigation started, so a saved link that redirects (http → https, short
 * links, login walls) still matches; in-page (history API) navigations pass
 * the new URL as `url`.
 *
 * @param {{ url: string, requestedUrl?: string | null, transitionType?: string, transitionQualifiers?: string[],
 *           previousUrl?: string | null, openerUrl?: string | null, appOrigin: string, index: Record<string, string>,
 *           recent: Record<string, number>, now: number, dedupeMs?: number }} nav
 * @returns {string | null} the matching link id
 */
export function matchVisit({ url, requestedUrl, transitionType, transitionQualifiers = [], previousUrl, openerUrl, appOrigin, index, recent, now, dedupeMs = 60_000 }) {
  if (transitionType === "reload" || transitionQualifiers.includes("forward_back")) return null;
  const fromApp = (u) => !!u && u.startsWith(appOrigin);
  if (fromApp(url) || fromApp(openerUrl) || (transitionType === "link" && fromApp(previousUrl))) return null;
  let linkId;
  for (const candidate of [url, requestedUrl]) {
    const n = candidate ? normalizeUrl(candidate) : null;
    if (n && index[n]) { linkId = index[n]; break; }
  }
  if (!linkId) return null;
  if (recent[linkId] && now - recent[linkId] < dedupeMs) return null;
  return linkId;
}
