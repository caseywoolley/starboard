// Pure sync/visit logic, kept free of chrome.* so it can be unit tested
// (src/lib/extension-sync-core.test.ts).

import { normalizeUrl } from "./normalize-url.js";

/**
 * @typedef {{ id: string, url: string, title: string, updatedAt: number }} SyncLink
 * @typedef {{ linkId: string, url: string, title: string, syncedAt: number }} MapEntry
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
 * dashboard already records those clicks.
 *
 * @param {{ url: string, transitionType?: string, transitionQualifiers?: string[], previousUrl?: string | null,
 *           openerUrl?: string | null, appOrigin: string, index: Record<string, string>,
 *           recent: Record<string, number>, now: number, dedupeMs?: number }} nav
 * @returns {string | null} the matching link id
 */
export function matchVisit({ url, transitionType, transitionQualifiers = [], previousUrl, openerUrl, appOrigin, index, recent, now, dedupeMs = 60_000 }) {
  if (transitionType === "reload" || transitionQualifiers.includes("forward_back")) return null;
  const fromApp = (u) => !!u && u.startsWith(appOrigin);
  if (fromApp(url) || fromApp(openerUrl) || (transitionType === "link" && fromApp(previousUrl))) return null;
  const n = normalizeUrl(url);
  const linkId = n ? index[n] : undefined;
  if (!linkId) return null;
  if (recent[linkId] && now - recent[linkId] < dedupeMs) return null;
  return linkId;
}
