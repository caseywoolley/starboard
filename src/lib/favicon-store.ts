// ─── IndexedDB-backed favicon store ────────────────────────────────────────
// Provides synchronous blob: URL reads from an in-memory cache that is
// populated from IndexedDB before the first render.  Zero network on page
// reload — the binary favicon data lives entirely in the local database.

const DB_NAME = "starboard-favicons";
const STORE_NAME = "favicons";
// Bump version to 2 to clear any anchor-fallback blobs stored by older code.
const DB_VERSION = 2;

// In-memory cache: domain → blob: URL (populated from IndexedDB during init)
const blobUrlCache = new Map<string, string>();
// Track which domains are in IndexedDB (fast check without opening a txn)
const persistedDomains = new Set<string>();

let initResolve: () => void;
export const initPromise = new Promise<void>((r) => { initResolve = r; });
let ready = false;

// ─── Internal IndexedDB helpers ──────────────────────────────────────────

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      // Drop the old store on any upgrade (clears v1 anchor-fallback blobs)
      if ((event as IDBVersionChangeEvent).oldVersion > 0 && db.objectStoreNames.contains(STORE_NAME)) {
        db.deleteObjectStore(STORE_NAME);
      }
      const store = db.createObjectStore(STORE_NAME, { keyPath: "domain" });
      store.createIndex("domain", "domain", { unique: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadAllFromDB() {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readonly");
  const store = tx.objectStore(STORE_NAME);
  return new Promise<{ domain: string; blob: Blob }[]>((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function putInDB(domain: string, blob: Blob) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).put({ domain, blob });
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function removeFromDB(domain: string) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).delete(domain);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ─── Public API ───────────────────────────────────────────────────────────

/** Start initializing the store.  Reads all previously-cached blobs from
 *  IndexedDB and creates blob: URLs.  Call this early (e.g. in the app root
 *  provider) so the cache is populated before components render. */
export async function initFaviconStore() {
  try {
    const items = await loadAllFromDB();
    for (const { domain, blob } of items) {
      // Don't overwrite — fetchAndStore may have already created one
      if (!blobUrlCache.has(domain)) {
        const url = URL.createObjectURL(blob);
        blobUrlCache.set(domain, url);
      }
      persistedDomains.add(domain);
    }
  } catch (e) {
    console.warn("[favicon-store] init error (first visit is fine):", e);
  }
  ready = true;
  initResolve();
}

/** Synchronous read — returns a blob: URL if the domain is already cached,
 *  or undefined if it hasn't been fetched yet. */
export function getFaviconBlobUrl(domain: string): string | undefined {
  return blobUrlCache.get(domain);
}

/** True after initFaviconStore completes. */
export function isFaviconStoreReady(): boolean {
  return ready;
}

/** True if this domain has been persisted to IndexedDB (from a previous
 *  session).  Useful for deciding whether to attempt a sync callback. */
export function hasPersistedFavicon(domain: string): boolean {
  return persistedDomains.has(domain);
}

/** Store a favicon Blob in IndexedDB and create a blob: URL for it.
 *  If a blob URL already exists for this domain (e.g. from initFaviconStore),
 *  we keep it — no pointless revocation and re-creation.  Only the INDEXEDDB
 *  write is performed to keep the persistent store up to date. */
export async function storeFavicon(domain: string, blob: Blob) {
  // Already have a blob URL (from initFaviconStore or a previous call) → preserve it
  if (blobUrlCache.has(domain)) {
    // Still persist to IndexedDB for future sessions
    putInDB(domain, blob).catch((e) =>
      console.warn("[favicon-store] write error:", e),
    );
    return;
  }

  const url = URL.createObjectURL(blob);
  blobUrlCache.set(domain, url);
  persistedDomains.add(domain);

  putInDB(domain, blob).catch((e) =>
    console.warn("[favicon-store] write error:", e),
  );
}

/** Remove a favicon from the store (e.g. after a refetch/mutation clears it). */
export async function removeFavicon(domain: string) {
  const old = blobUrlCache.get(domain);
  if (old) URL.revokeObjectURL(old);
  blobUrlCache.delete(domain);
  persistedDomains.delete(domain);
  await removeFromDB(domain);
}

/** Replace an existing favicon with a fresh one (after refetch or upload). */
export async function replaceFavicon(domain: string, blob: Blob) {
  // Revoke old blob URL, store new one, persist to IndexedDB
  const old = blobUrlCache.get(domain);
  if (old) URL.revokeObjectURL(old);

  const url = URL.createObjectURL(blob);
  blobUrlCache.set(domain, url);
  persistedDomains.add(domain);

  await putInDB(domain, blob);
}

/** Hydrate blob URLs from preload data (base64 strings) — call this during
 *  app initialization to have favicons available immediately on first render,
 *  before IndexedDB has finished loading.  Skips domains already in cache. */
export function hydrateFaviconsFromPreload(records: { domain: string; faviconData: string | null }[]) {
  for (const { domain, faviconData } of records) {
    if (!faviconData || blobUrlCache.has(domain)) continue;
    try {
      const binary = atob(faviconData);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "image/png" });
      const url = URL.createObjectURL(blob);
      blobUrlCache.set(domain, url);
      // Note: we don't add to persistedDomains here — these will be written
      // to IndexedDB by initFaviconStore() when it runs.
    } catch (e) {
      console.warn("[favicon-store] failed to hydrate favicon for", domain, e);
    }
  }
}
