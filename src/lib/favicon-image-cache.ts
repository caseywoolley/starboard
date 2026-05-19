// ─── Pre-decoded favicon image cache ────────────────────────────────────────
// Decodes base64 favicons to ImageBitmap on app startup.
// Virtual scrolling performance is instant because images are already
// decoded and GPU-ready — no browser text decoding during scroll.

const imageBitmapCache = new Map<string, ImageBitmap>();
const loadingPromises = new Map<string, Promise<ImageBitmap | null>>();

/** Convert base64 string to ImageBitmap (async decode once) */
async function base64ToImageBitmap(base64: string): Promise<ImageBitmap | null> {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: "image/png" });
    return await createImageBitmap(blob);
  } catch (e) {
    console.warn("[favicon-image-cache] failed to decode:", e);
    return null;
  }
}

/** Pre-decode all favicons from preload data.
 *  Call this during app initialization to decode images before first render. */
export async function preloadFaviconImages(
  records: { domain: string; faviconData: string | null }[],
): Promise<void> {
  const promises: Promise<void>[] = [];

  for (const { domain, faviconData } of records) {
    if (!faviconData || imageBitmapCache.has(domain)) continue;

    const promise = base64ToImageBitmap(faviconData).then((bitmap) => {
      if (bitmap) {
        imageBitmapCache.set(domain, bitmap);
      }
    });
    promises.push(promise);
  }

  await Promise.all(promises);
  console.log("[favicon-image-cache] pre-decoded", imageBitmapCache.size, "favicons");
}

/** Get pre-decoded ImageBitmap (instant, no async) */
export function getFaviconImage(domain: string): ImageBitmap | undefined {
  return imageBitmapCache.get(domain);
}

/** Check if favicon is cached (synchronous) */
export function hasFaviconImage(domain: string): boolean {
  return imageBitmapCache.has(domain);
}

/** Cache a newly fetched favicon */
export async function cacheFaviconImage(domain: string, base64: string): Promise<ImageBitmap | null> {
  if (imageBitmapCache.has(domain)) {
    return imageBitmapCache.get(domain)!;
  }
  const bitmap = await base64ToImageBitmap(base64);
  if (bitmap) {
    imageBitmapCache.set(domain, bitmap);
  }
  return bitmap;
}

/** Remove favicon from cache (e.g., after refetch or removal) */
export function removeFaviconImage(domain: string): void {
  const bitmap = imageBitmapCache.get(domain);
  if (bitmap) {
    bitmap.close(); // Release GPU memory
    imageBitmapCache.delete(domain);
  }
}
