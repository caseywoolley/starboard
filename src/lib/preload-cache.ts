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
};

let cachedData: any | null = null;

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

async function saveToDB(data: any): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({
      key: "v1",
      data,
      cachedAt: Date.now(),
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
    }
  })();
  return initPromise;
}

export function getCachedPreloadData(): any | null {
  return cachedData;
}

export function hasCachedPreloadData(): boolean {
  return cachedData !== null;
}

export function clearPreloadCache(): void {
  cachedData = null;
  saveToDB(null).catch(() => {});
}

export async function updatePreloadCache(data: any): Promise<void> {
  cachedData = data;
  await saveToDB(data);
}
