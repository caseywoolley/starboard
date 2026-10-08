import { normalizeUrl } from "./lib/normalize-url.js";
import { buildVisitIndex, collectUrlNodes, compactQueue, matchVisit, planPull } from "./lib/sync-core.js";

const DEFAULT_API_BASE = "https://starboard-staging.vercel.app";
const FOLDER_TITLE = "Starboard";
const SYNC_PERIOD_MIN = 5;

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
    await store.set({ token: null, deviceName: null, lastError: "This browser was disconnected from Starboard" });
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
  await store.set({ token: null, deviceName: null, map: {}, queue: [], visitQueue: [], index: {}, initialImportDone: false, lastSyncAt: null, stats: null });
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
  const s = await store.get();
  if (!s.token || !s.settings.sync || !changes.length) return;
  await store.set({ queue: [...s.queue, ...changes] });
  scheduleFlush();
}

chrome.bookmarks.onCreated.addListener(async (id, node) => {
  if (!node.url || consume(createKey(node.parentId, node.url))) return;
  await enqueue([{ op: "upsert", browserId: id, url: node.url, title: node.title ?? "", changedAt: Date.now() }]);
});

chrome.bookmarks.onChanged.addListener(async (id, info) => {
  if (consume(`id:${id}`)) return;
  const [node] = await chrome.bookmarks.get(id).catch(() => []);
  if (!node?.url) return;
  await enqueue([{ op: "upsert", browserId: id, url: node.url, title: node.title ?? info.title ?? "", changedAt: Date.now() }]);
});

chrome.bookmarks.onRemoved.addListener(async (id, info) => {
  if (consume(`id:${id}`)) return;
  const s = await store.get();
  const removed = collectUrlNodes([info.node]);
  const map = { ...s.map };
  // Deleting the whole Starboard folder is treated as "stop mirroring", not as
  // deleting every link in Starboard.
  if (id === s.folderId) {
    for (const n of removed) delete map[n.id];
    await store.set({ map, folderId: null, settings: { ...s.settings, mirror: false } });
    return;
  }
  const changes = [];
  for (const n of removed) {
    const entry = map[n.id];
    if (!entry) continue;
    // Another bookmark still points at the same link: just unmap this one.
    if (Object.entries(map).some(([bid, e]) => bid !== n.id && e.linkId === entry.linkId)) delete map[n.id];
    else changes.push({ op: "delete", browserId: n.id, changedAt: Date.now() });
  }
  await store.set({ map });
  await enqueue(changes);
});

// ─── Sync ────────────────────────────────────────────────────────────────────

let syncing = null;
function syncNow() {
  syncing ??= runSync().finally(() => (syncing = null));
  return syncing;
}

async function runSync() {
  let s = await store.get();
  if (!s.token) return;
  try {
    await flushVisits();
    if (s.settings.sync) {
      if (!s.initialImportDone) await initialImport();
      await pushChanges();
    }
    await pull();
    await store.set({ lastSyncAt: Date.now(), lastError: null });
  } catch (err) {
    s = await store.get();
    if (s.token) await store.set({ lastError: String(err.message ?? err) });
  }
}

/** First sync: every existing URL bookmark is pushed; the server dedupes them
 *  against links already in Starboard (including the Starmarks import). */
async function initialImport() {
  const tree = await chrome.bookmarks.getTree();
  const nodes = collectUrlNodes(tree).filter((n) => normalizeUrl(n.url));
  const s = await store.get();
  const queued = new Set(s.queue.map((c) => c.browserId));
  const changes = nodes
    .filter((n) => !s.map[n.id] && !queued.has(n.id))
    .map((n) => ({ op: "upsert", browserId: n.id, url: n.url, title: n.title, changedAt: n.dateAdded ?? Date.now() }));
  await store.set({ queue: [...changes, ...s.queue], initialImportDone: true });
}

async function pushChanges() {
  for (;;) {
    const s = await store.get();
    const batch = compactQueue(s.queue).slice(0, 200);
    if (!batch.length) return;
    const sent = new Set(batch.map((c) => c.browserId));
    const deletes = new Set(batch.filter((c) => c.op === "delete").map((c) => c.browserId));
    const { json } = await api("/api/ext/sync", { method: "POST", body: { changes: batch } });
    const after = await store.get();
    const map = { ...after.map };
    for (const r of json.results ?? []) {
      // A delete that lost to a newer server edit drops the mapping, so the next
      // pull recreates the bookmark in the Starboard folder.
      if (r.status === "deleted" || r.status === "skipped" || deletes.has(r.browserId)) {
        delete map[r.browserId];
      } else if (r.link) {
        if (r.status === "stale") await applyBookmark(r.browserId, r.link);
        map[r.browserId] = { linkId: r.link.id, url: r.link.url, title: r.link.title, syncedAt: r.link.updatedAt };
      }
    }
    const created = (json.results ?? []).filter((r) => r.status === "created").length;
    const mappedCount = (json.results ?? []).filter((r) => r.status === "mapped").length;
    const stats = { ...(after.stats ?? {}), pushed: (after.stats?.pushed ?? 0) + batch.length, created: (after.stats?.created ?? 0) + created, deduped: (after.stats?.deduped ?? 0) + mappedCount };
    await store.set({ map, queue: after.queue.filter((c) => !sent.has(c.browserId)), stats });
  }
}

async function applyBookmark(browserId, link) {
  const [node] = await chrome.bookmarks.get(browserId).catch(() => []);
  if (!node || (node.url === link.url && node.title === link.title)) return;
  suppress(`id:${browserId}`);
  await chrome.bookmarks.update(browserId, { url: link.url, title: link.title });
}

async function pull() {
  const { json } = await api("/api/ext/sync");
  const links = json.links ?? [];
  await store.set({ index: buildVisitIndex(links) });
  const s = await store.get();
  if (!s.settings.sync) return;

  const pending = new Set(s.queue.map((c) => c.browserId));
  const plan = planPull({ links, map: s.map, pending, mirror: s.settings.mirror });
  const map = { ...s.map };

  for (const browserId of plan.remove) {
    delete map[browserId];
    suppress(`id:${browserId}`);
    await chrome.bookmarks.remove(browserId).catch(() => consume(`id:${browserId}`));
  }
  for (const { browserId, link } of plan.update) {
    await applyBookmark(browserId, link).catch(() => {});
    map[browserId] = { linkId: link.id, url: link.url, title: link.title, syncedAt: link.updatedAt };
  }
  for (const { browserId, link } of plan.touch) map[browserId] = { ...map[browserId], syncedAt: link.updatedAt };

  const newMappings = [];
  if (plan.create.length) {
    const parentId = await ensureFolder();
    for (const link of plan.create) {
      suppress(createKey(parentId, link.url));
      const node = await chrome.bookmarks.create({ parentId, url: link.url, title: link.title }).catch(() => null);
      if (!node) continue;
      map[node.id] = { linkId: link.id, url: link.url, title: link.title, syncedAt: link.updatedAt };
      newMappings.push({ browserId: node.id, linkId: link.id });
    }
  }
  await store.set({ map });
  for (let i = 0; i < newMappings.length; i += 200) {
    await api("/api/ext/sync", { method: "POST", body: { mappings: newMappings.slice(i, i + 200) } });
  }
}

// ─── Visit tracking ─────────────────────────────────────────────────────────
// Only navigations that match a Starboard link are queued, as a link id plus a
// timestamp. Nothing else about browsing is stored or sent.

const lastUrlByTab = new Map();
const openerByTab = new Map();

chrome.webNavigation.onCreatedNavigationTarget.addListener(({ tabId, sourceTabId }) => {
  openerByTab.set(tabId, lastUrlByTab.get(sourceTabId) ?? null);
});

chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0) return;
  const previousUrl = lastUrlByTab.get(details.tabId) ?? null;
  const openerUrl = openerByTab.get(details.tabId) ?? null;
  lastUrlByTab.set(details.tabId, details.url);
  openerByTab.delete(details.tabId);

  const s = await store.get();
  if (!s.token || !s.settings.trackVisits) return;
  const now = Date.now();
  const linkId = matchVisit({
    url: details.url,
    transitionType: details.transitionType,
    transitionQualifiers: details.transitionQualifiers,
    previousUrl,
    openerUrl,
    appOrigin: new URL(s.apiBase).origin,
    index: s.index,
    recent: s.recentVisits,
    now,
  });
  if (!linkId) return;
  const recentVisits = Object.fromEntries(Object.entries({ ...s.recentVisits, [linkId]: now }).filter(([, t]) => now - t < 3_600_000));
  await store.set({ visitQueue: [...s.visitQueue, { linkId, visitedAt: now }], recentVisits });
  clearTimeout(visitTimer);
  visitTimer = setTimeout(() => void flushVisits().catch(() => {}), 3000);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  lastUrlByTab.delete(tabId);
  openerByTab.delete(tabId);
});

let visitTimer = null;
async function flushVisits() {
  const s = await store.get();
  if (!s.token || !s.visitQueue.length) return;
  const batch = s.visitQueue.slice(0, 500);
  await api("/api/ext/visits", { method: "POST", body: { visits: batch } });
  const after = await store.get();
  await store.set({ visitQueue: after.visitQueue.slice(batch.length), stats: { ...(after.stats ?? {}), visits: (after.stats?.visits ?? 0) + batch.length } });
}

// ─── Lifecycle + popup messages ─────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create("sync", { periodInMinutes: SYNC_PERIOD_MIN }));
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
    const s = await store.get();
    const next = { ...s.settings, ...settings };
    await store.set({ settings: next });
    if (next.sync && (!s.settings.sync || (next.mirror && !s.settings.mirror))) void syncNow();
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
