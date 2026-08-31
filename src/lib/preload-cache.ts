// ─── IndexedDB-backed preload cache ──────────────────────────────────────
// Stores the full /api/preload response in IndexedDB so page refreshes
// can hydrate TanStack DB collections before the API round-trip completes.
// On first visit (no cache), the API fetch proceeds normally.

const DB_NAME = "starboard-preload";
const STORE_NAME = "preload";
const DB_VERSION = 1;

type PreloadCache = {
  key: "v1";
  data: any;
  cachedAt: number;
  /** djb2 hash of the raw /api/preload response text this cache was built from */
  hash?: number | null;
};

let cachedData: any | null = null;
let cachedHash: number | null = null;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadFromDB(): Promise<PreloadCache | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    return new Promise((resolve) => {
      const req = store.get("v1");
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveToDB(data: any, hash: number | null): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({
      key: "v1",
      data,
      cachedAt: Date.now(),
      hash,
    } satisfies PreloadCache);
    tx.oncomplete = () => {};
  } catch (e) {
    console.warn("[preload-cache] save failed", e);
  }
}

let initPromise: Promise<void> | null = null;

export async function initPreloadCache(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const entry = await loadFromDB();
    if (entry) {
      cachedData = entry.data;
      cachedHash = entry.hash ?? null;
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

export function clearPreloadCache(): void {
  cachedData = null;
  cachedHash = null;
  saveToDB(null, null).catch(() => {});
}

export async function updatePreloadCache(data: any, hash: number | null = null): Promise<void> {
  cachedData = data;
  cachedHash = hash;
  await saveToDB(data, hash);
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
  const base = { ...cachedData };
  base.settings = settings ?? null;
  // Preserve the existing hash unless a non-null one is supplied.
  cachedData = base;
  if (hash !== null) cachedHash = hash;
  await saveToDB(base, cachedHash);
}
