import { normalizeUrl } from "./lib/normalize-url.js";
import { applyDelta, flattenLinks, seedFromFull, shouldFullPull } from "./lib/delta-core.js";
import { buildVisitIndex, collectUrlNodes, compactQueue, matchVisit, planPull, planReconcile, remainingQueue, syncableUrl } from "./lib/sync-core.js";

const DEFAULT_API_BASE = "https://starboard-staging.vercel.app";
const FOLDER_TITLE = "Starboard";
const SYNC_PERIOD_MIN = 15;

const DEFAULTS = {
  apiBase: DEFAULT_API_BASE,
  token: null,
  deviceName: null,
  settings: { trackVisits: true, sync: true, mirror: true },
  map: {},
  folderId: null,
  queue: [],
  visitQueue: [],
  index: {},
  // Bucketed link state for delta sync (bucket -> links). Null means "pull the
  // full snapshot next time" (fresh install, an old server, or after a reset).
  linkSync: null,
  recentVisits: {},
  initialImportDone: false,
  pairing: null,
  lastSyncAt: null,
  lastError: null,
  stats: null,
};

const store = {
  async get() {
    return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
  },
  set: (patch) => chrome.storage.local.set(patch),
};

// Listeners fire concurrently, and an unserialized get → set loses whatever
// another listener wrote in between (a visit, a queued bookmark change). Every
// read-modify-write goes through here; `fn` must not make network calls.
let storeLock = Promise.resolve();
function mutate(fn) {
  const run = storeLock.then(async () => {
    const patch = await fn(await store.get());
    if (patch) await store.set(patch);
    return patch;
  });
  storeLock = run.catch(() => {});
  return run;
}

const withIds = (changes) => changes.map((c) => ({ ...c, cid: crypto.randomUUID() }));

// ─── API ─────────────────────────────────────────────────────────────────────

async function api(path, { method = "GET", body, auth = true } = {}) {
  const s = await store.get();
  const headers = { "Content-Type": "application/json" };
  if (auth) {
    if (!s.token) throw new Error("Not connected");
    headers.Authorization = `Bearer ${s.token}`;
  }
  const res = await fetch(new URL(path, s.apiBase), { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401 && auth) {
    await store.set({ token: null, deviceName: null, linkSync: null, lastError: "This browser was disconnected from Starboard" });
    throw new Error("Unauthorized");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 410) throw new Error(json.error ?? `HTTP ${res.status}`);
  return { status: res.status, json };
}

// ─── Pairing (device-code flow) ─────────────────────────────────────────────

function defaultDeviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Brave/.test(ua) ? "Brave" : "Chrome";
  const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "desktop";
  return `${browser} on ${os}`;
}

async function startPairing() {
  const deviceName = defaultDeviceName();
  const { json } = await api("/api/ext/pair/start", { method: "POST", body: { deviceName }, auth: false });
  const pairing = { deviceCode: json.deviceCode, userCode: json.userCode, verificationUrl: json.verificationUrl, expiresAt: json.expiresAt };
  await store.set({ pairing, lastError: null });
  await chrome.tabs.create({ url: pairing.verificationUrl });
  chrome.alarms.create("pair-poll", { periodInMinutes: 0.5 });
  void pollPairing();
  return pairing;
}

let polling = false;
async function pollPairing() {
  if (polling) return;
  polling = true;
  try {
    for (;;) {
      const { pairing } = await store.get();
      if (!pairing) return;
      if (Date.parse(pairing.expiresAt) < Date.now()) {
        await store.set({ pairing: null, lastError: "Pairing code expired — try again" });
        return;
      }
      const { json } = await api("/api/ext/pair/claim", { method: "POST", body: { deviceCode: pairing.deviceCode }, auth: false });
      if (json.status === "ok") {
        await store.set({ token: json.token, deviceName: json.deviceName, pairing: null, lastError: null });
        chrome.alarms.clear("pair-poll");
        void syncNow();
        return;
      }
      if (json.status === "expired") {
        await store.set({ pairing: null, lastError: "Pairing code expired — try again" });
        chrome.alarms.clear("pair-poll");
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch (err) {
    await store.set({ lastError: String(err.message ?? err) });
  } finally {
    polling = false;
  }
}

async function disconnect() {
  try {
    await api("/api/ext/me", { method: "DELETE" });
  } catch {
    // Already revoked server-side; clear local state regardless.
  }
  await store.set({ token: null, deviceName: null, map: {}, queue: [], visitQueue: [], index: {}, linkSync: null, initialImportDone: false, lastSyncAt: null, stats: null });
}

// ─── Loop prevention ────────────────────────────────────────────────────────
// Bookmark edits made by the sync engine fire the same listeners as user
// edits. Each one is registered here first, and the listener swallows it.

const suppressed = new Set();
const suppress = (key) => {
  suppressed.add(key);
  setTimeout(() => suppressed.delete(key), 10_000);
};
const consume = (key) => suppressed.delete(key);
// Chrome canonicalizes bookmark URLs (e.g. adds a trailing slash), so creates
// are keyed by normalized URL rather than the string we passed in.
const createKey = (parentId, url) => `new:${parentId}|${normalizeUrl(url) ?? url}`;

async function ensureFolder() {
  const s = await store.get();
  if (s.folderId) {
    const found = await chrome.bookmarks.get(s.folderId).catch(() => null);
    if (found?.length) return s.folderId;
  }
  const [root] = await chrome.bookmarks.getTree();
  const other = root.children.find((c) => c.id === "2") ?? root.children[root.children.length - 1];
  const existing = (other.children ?? []).find((c) => !c.url && c.title === FOLDER_TITLE);
  const folder = existing ?? (await chrome.bookmarks.create({ parentId: other.id, title: FOLDER_TITLE }));
  await store.set({ folderId: folder.id });
  return folder.id;
}

// ─── Bookmark listeners → change queue ──────────────────────────────────────

let flushTimer = null;
function scheduleFlush(ms = 1500) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void syncNow(), ms);
}

async function enqueue(changes) {
  if (!changes.length) return;
  const queued = await mutate((s) => (s.token && s.settings.sync ? { queue: [...s.queue, ...withIds(changes)] } : null));
  if (queued) scheduleFlush();
}

// A bookmark import (HTML file, another browser) creates nodes in bulk; Chrome
// asks observers to skip those events. The sync that follows reconciles the tree.
let importing = false;
chrome.bookmarks.onImportBegan.addListener(() => { importing = true; });
chrome.bookmarks.onImportEnded.addListener(() => { importing = false; scheduleFlush(500); });

chrome.bookmarks.onCreated.addListener(async (id, node) => {
  if (!node.url || !syncableUrl(node.url) || consume(createKey(node.parentId, node.url)) || importing) return;
  await enqueue([{ op: "upsert", browserId: id, url: node.url, title: node.title ?? "", changedAt: Date.now() }]);
});

chrome.bookmarks.onChanged.addListener(async (id, info) => {
  if (consume(`id:${id}`)) return;
  const [node] = await chrome.bookmarks.get(id).catch(() => []);
  if (!node?.url || !syncableUrl(node.url)) return;
  await enqueue([{ op: "upsert", browserId: id, url: node.url, title: node.title ?? info.title ?? "", changedAt: Date.now() }]);
});

chrome.bookmarks.onRemoved.addListener(async (id, info) => {
  if (consume(`id:${id}`)) return;
  const removed = collectUrlNodes([info.node]);
  const changes = [];
  await mutate((s) => {
    const map = { ...s.map };
    // Deleting the whole Starboard folder is treated as "stop mirroring", not as
    // deleting every link in Starboard.
    if (id === s.folderId) {
      for (const n of removed) delete map[n.id];
      return { map, folderId: null, settings: { ...s.settings, mirror: false } };
    }
    const queued = new Set(s.queue.map((c) => c.browserId));
    for (const n of removed) {
      const entry = map[n.id];
      // Not synced yet: the delete supersedes its queued upsert, so the link is never created.
      if (!entry) {
        if (queued.has(n.id)) changes.push({ op: "delete", browserId: n.id, changedAt: Date.now() });
        continue;
      }
      // Another bookmark still points at the same link: just unmap this one.
      if (Object.entries(map).some(([bid, e]) => bid !== n.id && e.linkId === entry.linkId)) delete map[n.id];
      else changes.push({ op: "delete", browserId: n.id, changedAt: Date.now() });
    }
    return { map };
  });
  await enqueue(changes);
});

// ─── Sync ────────────────────────────────────────────────────────────────────

let syncing = null;
let syncAgain = false;
/** One sync at a time; a request made while one runs gets a fresh run right after it. */
function syncNow() {
  if (syncing) {
    syncAgain = true;
    return syncing;
  }
  syncing = runSync().finally(() => {
    syncing = null;
    if (syncAgain) {
      syncAgain = false;
      void syncNow();
    }
  });
  return syncing;
}

async function runSync() {
  let s = await store.get();
  if (!s.token) return;
  // Each phase runs in its own try/catch so one failure (e.g. a bad bookmark
  // pushed to the server) can never stop pull(), which is what rebuilds the
  // visit index. The first error is kept and recorded; lastSyncAt is only set
  // (and lastError cleared) when everything succeeded.
  let firstError = null;
  const record = (err) => { firstError ??= err; };
  try { await flushVisits(); } catch (err) { record(err); }
  if (s.settings.sync) {
    try { await reconcile(); } catch (err) { record(err); }
    try { await pushChanges(); } catch (err) { record(err); }
  }
  try { await pull(); } catch (err) { record(err); }
  s = await store.get();
  if (!s.token) return;
  await store.set(firstError
    ? { lastError: String(firstError.message ?? firstError) }
    : { lastSyncAt: Date.now(), lastError: null });
}

/**
 * Queues whatever the bookmark tree says changed since the last sync. On the
 * first sync that is every existing URL bookmark (the server dedupes them
 * against links already in Starboard, including the Starmarks import); after
 * that it catches anything the listeners missed.
 */
async function reconcile() {
  const [tree, { folderId }] = await Promise.all([chrome.bookmarks.getTree(), store.get()]);
  const folderGone = !!folderId && !(await chrome.bookmarks.get(folderId).catch(() => null))?.length;
  const nodes = collectUrlNodes(tree);
  await mutate((s) => {
    const { changes, unmap } = planReconcile({ nodes, map: s.map, queue: s.queue, now: Date.now(), keepMissing: folderGone });
    if (!changes.length && !unmap.length && !folderGone && s.initialImportDone) return null;
    const map = { ...s.map };
    for (const id of unmap) delete map[id];
    return {
      map,
      queue: [...s.queue, ...withIds(changes)],
      initialImportDone: true,
      // The Starboard folder was deleted while the worker wasn't listening: same as deleting it live.
      ...(folderGone ? { folderId: null, settings: { ...s.settings, mirror: false } } : null),
    };
  });
}

/** Map entry for a synced bookmark; `bookmarkUrl`/`bookmarkTitle` are the browser's own values, which reconcile compares against. */
const mapEntry = (link, bookmark) => ({
  linkId: link.id, url: link.url, title: link.title, syncedAt: link.updatedAt,
  ...(bookmark ? { bookmarkUrl: bookmark.url, bookmarkTitle: bookmark.title ?? "" } : null),
});

async function pushChanges() {
  for (;;) {
    const snapshot = (await store.get()).queue;
    // Never send a URL too long for the server (it would fail the whole batch);
    // drop such queued upserts so they can't poison every sync.
    const batch = compactQueue(snapshot).filter((c) => c.op !== "upsert" || syncableUrl(c.url)).slice(0, 200);
    if (!batch.length) {
      await mutate((after) => {
        const queue = after.queue.filter((c) => c.op !== "upsert" || syncableUrl(c.url));
        return queue.length === after.queue.length ? null : { queue };
      });
      return;
    }
    const sent = new Set(batch.map((c) => c.browserId));
    const byBrowser = new Map(batch.map((c) => [c.browserId, c]));
    const { json } = await api("/api/ext/sync", { method: "POST", body: { changes: batch.map((c) => { const { cid, ...rest } = c; void cid; return rest; }) } });
    const results = json.results ?? [];
    // A change that lost to a newer Starboard edit gets the server version written back.
    const written = new Map();
    for (const r of results) {
      if (r.status === "stale" && r.link && byBrowser.get(r.browserId)?.op !== "delete") {
        written.set(r.browserId, await applyBookmark(r.browserId, r.link).catch(() => null));
      }
    }
    await mutate((after) => {
      const map = { ...after.map };
      for (const r of results) {
        const change = byBrowser.get(r.browserId);
        // A delete that lost to a newer server edit drops the mapping, so the next
        // pull recreates the bookmark in the Starboard folder.
        if (r.status === "deleted" || r.status === "skipped" || change?.op === "delete") delete map[r.browserId];
        else if (r.link) map[r.browserId] = mapEntry(r.link, written.get(r.browserId) ?? change);
      }
      const created = results.filter((r) => r.status === "created").length;
      const mappedCount = results.filter((r) => r.status === "mapped").length;
      const stats = { ...(after.stats ?? {}), pushed: (after.stats?.pushed ?? 0) + batch.length, created: (after.stats?.created ?? 0) + created, deduped: (after.stats?.deduped ?? 0) + mappedCount };
      return { map, queue: remainingQueue(after.queue, snapshot, sent).filter((c) => c.op !== "upsert" || syncableUrl(c.url)), stats };
    });
  }
}

/** Writes a link's URL/title onto its bookmark; resolves to the bookmark as stored (null if it's gone). */
async function applyBookmark(browserId, link) {
  const [node] = await chrome.bookmarks.get(browserId).catch(() => []);
  if (!node) return null;
  if (node.url === link.url && node.title === link.title) return node;
  suppress(`id:${browserId}`);
  return chrome.bookmarks.update(browserId, { url: link.url, title: link.title });
}

/**
 * Fetches the current link set, pulling a full snapshot only when the stored
 * delta state is missing or stale. Otherwise it asks the cheap head endpoint
 * first and only fetches the buckets that changed. Returns the links plus
 * whether the set changed, so the visit index is only rebuilt when needed.
 */
async function fetchLinks() {
  const s = await store.get();
  const state = s.linkSync ?? null;

  if (!shouldFullPull({ state, mapSize: Object.keys(s.map).length })) {
    try {
      const { json: head } = await api("/api/ext/sync/head");
      if (head && typeof head.token === "string") {
        // Same token: the stored links already are the whole set, no other call.
        if (head.token === state.token) return { links: flattenLinks(state), changed: false };

        const { json: delta } = await api("/api/ext/sync/delta", { method: "POST", body: { schema: state.schema, buckets: state.buckets } });
        if (delta && typeof delta.token === "string" && delta.changed && typeof delta.changed === "object") {
          const next = applyDelta(state, delta);
          await store.set({ linkSync: next });
          const changed = Object.keys(delta.changed).length > 0 || (delta.removed?.length ?? 0) > 0;
          return { links: flattenLinks(next), changed };
        }
      }
      // A head/delta response we can't read (an old or misbehaving server):
      // fall through to the full snapshot below.
    } catch (err) {
      // 409 full-reload-required (schema mismatch), 404 (endpoint missing on an
      // old server), or a transport error: full pull. A 401 already reset the
      // token, so let it abort the sync.
      if (err?.message === "Unauthorized") throw err;
    }
  }

  const { json } = await api("/api/ext/sync");
  const links = json.links ?? [];
  // seedFromFull returns null for a server without token/buckets, which keeps
  // the old "full pull every time" behavior.
  await store.set({ linkSync: seedFromFull(json) });
  return { links, changed: true };
}

async function pull() {
  const { links, changed } = await fetchLinks();
  let s = await store.get();
  // Rebuild the visit index only when the link set actually changed, or when
  // there isn't one yet (a fresh install, or after a disconnect).
  if (changed || Object.keys(s.index).length === 0) {
    await store.set({ index: buildVisitIndex(links) });
    s = await store.get();
  }
  if (!s.settings.sync) return;

  const pending = new Set(s.queue.map((c) => c.browserId));
  const plan = planPull({ links, map: s.map, pending, mirror: s.settings.mirror });
  /** @type {Record<string, object>} */
  const set = {};

  for (const browserId of plan.remove) {
    suppress(`id:${browserId}`);
    await chrome.bookmarks.remove(browserId).catch(() => consume(`id:${browserId}`));
  }
  for (const { browserId, link } of plan.update) {
    set[browserId] = mapEntry(link, await applyBookmark(browserId, link).catch(() => null));
  }

  const newMappings = [];
  if (plan.create.length) {
    const parentId = await ensureFolder();
    for (const link of plan.create) {
      suppress(createKey(parentId, link.url));
      const node = await chrome.bookmarks.create({ parentId, url: link.url, title: link.title }).catch(() => null);
      if (!node) continue;
      set[node.id] = mapEntry(link, node);
      newMappings.push({ browserId: node.id, linkId: link.id });
    }
  }
  // Merge into the map as it is now: listeners may have changed it during the bookmark writes above.
  await mutate((after) => {
    const map = { ...after.map };
    for (const browserId of plan.remove) delete map[browserId];
    Object.assign(map, set);
    for (const { browserId, link } of plan.touch) if (map[browserId]) map[browserId] = { ...map[browserId], syncedAt: link.updatedAt };
    return { map };
  });
  for (let i = 0; i < newMappings.length; i += 200) {
    await api("/api/ext/sync", { method: "POST", body: { mappings: newMappings.slice(i, i + 200) } });
  }
}

// ─── Visit tracking ─────────────────────────────────────────────────────────
// Only navigations that match a Starboard link are queued, as a link id plus a
// timestamp. Nothing else about browsing is stored or sent.

const lastUrlByTab = new Map();
const openerByTab = new Map();
const requestedUrlByTab = new Map();

chrome.webNavigation.onCreatedNavigationTarget.addListener(({ tabId, sourceTabId }) => {
  openerByTab.set(tabId, lastUrlByTab.get(sourceTabId) ?? null);
});

// Where a navigation started: a saved link that redirects commits under a different URL.
chrome.webNavigation.onBeforeNavigate.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0) requestedUrlByTab.set(tabId, url);
});

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  const requestedUrl = requestedUrlByTab.get(details.tabId) ?? null;
  requestedUrlByTab.delete(details.tabId);
  void trackNavigation(details, requestedUrl);
});

// Single-page apps (YouTube, Reddit, X…) move between pages with the history
// API, which never commits a new document.
chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) return;
  void trackNavigation(details, null);
});

async function trackNavigation(details, requestedUrl) {
  const previousUrl = lastUrlByTab.get(details.tabId) ?? null;
  const openerUrl = openerByTab.get(details.tabId) ?? null;
  lastUrlByTab.set(details.tabId, details.url);
  openerByTab.delete(details.tabId);

  const queued = await mutate((s) => {
    if (!s.token || !s.settings.trackVisits) return null;
    const now = Date.now();
    const linkId = matchVisit({
      url: details.url,
      requestedUrl,
      transitionType: details.transitionType,
      transitionQualifiers: details.transitionQualifiers,
      previousUrl,
      openerUrl,
      appOrigin: new URL(s.apiBase).origin,
      index: s.index,
      recent: s.recentVisits,
      now,
    });
    if (!linkId) return null;
    const recentVisits = Object.fromEntries(Object.entries({ ...s.recentVisits, [linkId]: now }).filter(([, t]) => now - t < 3_600_000));
    return { visitQueue: [...s.visitQueue, { linkId, visitedAt: now }], recentVisits };
  });
  if (!queued) return;
  clearTimeout(visitTimer);
  visitTimer = setTimeout(() => void flushVisits().catch(() => {}), 3000);
}

chrome.tabs.onRemoved.addListener((tabId) => {
  lastUrlByTab.delete(tabId);
  openerByTab.delete(tabId);
  requestedUrlByTab.delete(tabId);
});

let visitTimer = null;
let flushingVisits = null;
/** Single-flight, so the timer and a sync never post the same batch twice. */
function flushVisits() {
  flushingVisits ??= sendVisits().finally(() => (flushingVisits = null));
  return flushingVisits;
}

async function sendVisits() {
  const s = await store.get();
  if (!s.token || !s.visitQueue.length) return;
  const batch = s.visitQueue.slice(0, 500);
  await api("/api/ext/visits", { method: "POST", body: { visits: batch } });
  await mutate((after) => ({
    visitQueue: after.visitQueue.slice(batch.length),
    stats: { ...(after.stats ?? {}), visits: (after.stats?.visits ?? 0) + batch.length },
  }));
}

// ─── Lifecycle + popup messages ─────────────────────────────────────────────

// Chrome doesn't guarantee alarms survive a browser restart, and without the
// periodic sync the visit index goes stale. Re-create it whenever the worker starts.
async function ensureSyncAlarm() {
  if (!(await chrome.alarms.get("sync"))) await chrome.alarms.create("sync", { periodInMinutes: SYNC_PERIOD_MIN });
}
void ensureSyncAlarm();
chrome.runtime.onInstalled.addListener(() => void ensureSyncAlarm());
chrome.runtime.onStartup.addListener(() => void syncNow());

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "sync") void syncNow();
  if (alarm.name === "pair-poll") void pollPairing();
});

async function status() {
  const s = await store.get();
  return {
    apiBase: s.apiBase,
    connected: !!s.token,
    deviceName: s.deviceName,
    settings: s.settings,
    pairing: s.pairing ? { userCode: s.pairing.userCode, verificationUrl: s.pairing.verificationUrl, expiresAt: s.pairing.expiresAt } : null,
    lastSyncAt: s.lastSyncAt,
    lastError: s.lastError,
    mapped: Object.keys(s.map).length,
    known: Object.keys(s.index).length,
    pending: s.queue.length + s.visitQueue.length,
    stats: s.stats,
    syncing: !!syncing,
  };
}

const handlers = {
  status,
  connect: startPairing,
  cancelPairing: async () => {
    await store.set({ pairing: null });
    chrome.alarms.clear("pair-poll");
  },
  disconnect,
  syncNow,
  async setSettings({ settings }) {
    let prev;
    const { settings: next } = await mutate((s) => {
      prev = s.settings;
      return { settings: { ...s.settings, ...settings } };
    });
    if (next.sync && (!prev.sync || (next.mirror && !prev.mirror))) void syncNow();
  },
  async setApiBase({ apiBase }) {
    const origin = new URL(apiBase).origin;
    const s = await store.get();
    if (origin !== new URL(s.apiBase).origin) await disconnect();
    await store.set({ apiBase: origin, lastError: null });
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handler = handlers[msg?.type];
  if (!handler) return false;
  Promise.resolve(handler(msg))
    .then(async () => sendResponse({ ok: true, status: await status() }))
    .catch(async (err) => sendResponse({ ok: false, error: String(err.message ?? err), status: await status() }));
  return true;
});
