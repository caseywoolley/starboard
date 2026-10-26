// ─── IndexedDB-backed preload cache ──────────────────────────────────────
// Stores the full /api/preload response in IndexedDB so page refreshes
// can hydrate TanStack DB collections before the API round-trip completes.
// On first visit (no cache), the API fetch proceeds normally.
//
// The library snapshot is stored as its raw JSON string: structured-cloning a
// string is a single memcpy, whereas cloning thousands of nested link objects
// dominated both reads and writes. Settings live under their own key so a
// settings save rewrites a few bytes instead of the whole library.

import type { SyncState } from "@/lib/delta-client";

const DB_NAME = "starboard-preload";
const STORE_NAME = "preload";
const DB_VERSION = 1;
const LIBRARY_KEY = "v1";
const SETTINGS_KEY = "settings";
const SYNC_KEY = "sync";

type LibraryEntry = {
  key: typeof LIBRARY_KEY;
  /** Raw JSON text of the snapshot (current format). */
  json?: string;
  /** Legacy format: structured-cloned object. */
  data?: any;
  cachedAt: number;
  /** djb2 hash of the raw /api/preload response text this cache was built from */
  hash?: number | null;
};

type SettingsEntry = { key: typeof SETTINGS_KEY; settings: any };

/** Delta sync bookkeeping (tokens + bucket hashes) so a refresh can skip the
 *  full library download. Kept under its own key next to the library. */
type SyncEntry = { key: typeof SYNC_KEY; state: SyncState | null };

let cachedData: any | null = null;
let cachedHash: number | null = null;
let cachedSyncState: SyncState | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(entries: Array<LibraryEntry | SettingsEntry | SyncEntry>): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const e of entries) store.put(e);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("[preload-cache] save failed", e);
  }
}

let initPromise: Promise<void> | null = null;

export async function initPreloadCache(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const db = await openDB();
      const store = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME);
      const [lib, settings, syncEntry] = await Promise.all([
        request(store.get(LIBRARY_KEY)) as Promise<LibraryEntry | undefined>,
        request(store.get(SETTINGS_KEY)) as Promise<SettingsEntry | undefined>,
        request(store.get(SYNC_KEY)) as Promise<SyncEntry | undefined>,
      ]);
      if (syncEntry) cachedSyncState = syncEntry.state ?? null;
      if (!lib) return;
      const data = lib.json != null ? JSON.parse(lib.json) : lib.data ?? null;
      if (data == null) return;
      if (settings && settings.settings !== undefined) data.settings = settings.settings;
      cachedData = data;
      cachedHash = lib.hash ?? null;
    } catch {
      // No IndexedDB (private mode, SSR, tests) — boot from the network.
    }
  })();
  return initPromise;
}

export function getCachedPreloadData(): any | null {
  return cachedData;
}

export function getCachedPreloadHash(): number | null {
  return cachedHash;
}

export function hasCachedPreloadData(): boolean {
  return cachedData !== null;
}

/** The last stored delta sync bookkeeping, or null when there is none. */
export function getSyncState(): SyncState | null {
  return cachedSyncState;
}

/** Persist the delta sync bookkeeping (also cached in memory immediately). */
export function setSyncState(state: SyncState | null): Promise<void> {
  cachedSyncState = state;
  return put([{ key: SYNC_KEY, state }]);
}

export function clearPreloadCache(): void {
  cachedData = null;
  cachedHash = null;
  cachedSyncState = null;
  put([
    { key: LIBRARY_KEY, json: "null", cachedAt: Date.now(), hash: null },
    { key: SETTINGS_KEY, settings: undefined },
    { key: SYNC_KEY, state: null },
  ]).catch(() => {});
}

/** Persist a full snapshot. Pass `json` when the caller already has the exact
 *  serialized text (e.g. the raw /api/preload body) to skip re-stringifying. */
export async function updatePreloadCache(data: any, hash: number | null = null, json?: string): Promise<void> {
  cachedData = data;
  cachedHash = hash;
  await put([
    { key: LIBRARY_KEY, json: json ?? JSON.stringify(data), cachedAt: Date.now(), hash },
    { key: SETTINGS_KEY, settings: data?.settings ?? null },
  ]);
}

/** Patch just the collections inside the cached preload snapshot and re-persist.
 *
 *  Collection mutations (create / delete) only touch the in-memory collection
 *  and localStorage, so the IndexedDB snapshot kept its stale rows. On the next
 *  boot that snapshot is a hydration source, which is how a deleted collection
 *  came back. Writing the local rows through keeps the cache in step with the
 *  local truth.
 *
 *  Guard: with no cached snapshot there is nothing to patch — we never invent
 *  a skeleton cache here. */
export async function updateCachedCollections(collections: unknown[]): Promise<void> {
  if (cachedData == null) return;
  cachedData = { ...cachedData, collections };
  await put([
    { key: LIBRARY_KEY, json: JSON.stringify(cachedData), cachedAt: Date.now(), hash: cachedHash },
  ]);
}

/** Patch just the settings inside the cached preload snapshot and re-persist.

 *  Used after a settings save so a refresh (which may hit an empty/default
 *  /api/preload on Vercel) still sees the user's chosen settings.
 *
 *  Guards (both required for local-first correctness):
 *  - If there is no cached snapshot (IDB not initialized yet), this is a no-op —
 *    we never invent a skeleton cache with the settings slapped on. A settings
 *    save is piped through updatePreloadCache() later in the boot flow anyway.
 *  - We never null out the hash, because the fresh hash is what lets preload
 *    skip a redundant bulkLoad pass. Setting it to null would force a full
 *    re-hydrate + IDB rewrite on every boot after the first save. */
export async function updateCachedSettings(
  settings: any,
  hash: number | null = null
): Promise<void> {
  if (cachedData == null) return;
  cachedData = { ...cachedData, settings: settings ?? null };
  if (hash === null || hash === cachedHash) {
    await put([{ key: SETTINGS_KEY, settings: settings ?? null }]);
    return;
  }
  // A new hash must be stored alongside the library entry it describes.
  cachedHash = hash;
  await put([
    { key: LIBRARY_KEY, json: JSON.stringify(cachedData), cachedAt: Date.now(), hash },
    { key: SETTINGS_KEY, settings: settings ?? null },
  ]);
}
