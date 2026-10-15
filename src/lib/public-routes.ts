// Kept free of Clerk imports so the proxy rule can be unit-tested.

const PUBLIC_PAGE_PREFIXES = ["/sign-in", "/sign-up"];

const FAVICON_IMAGE_RE = /^\/api\/favicon\/[^/]+\/?$/;

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The browser extension has no Clerk session: these routes authenticate the
 *  per-device bearer token (or the pairing device code) themselves. Approving a
 *  pairing and managing devices stay behind Clerk. */
const EXTENSION_TOKEN_ROUTES = new Set([
  "/api/ext/pair/start",
  "/api/ext/pair/claim",
  "/api/ext/me",
  "/api/ext/visits",
  "/api/ext/sync",
  "/api/ext/sync/head",
  "/api/ext/sync/delta",
]);

/** `<img src="/api/favicon/<domain>">` can't reliably carry a Clerk session
 *  (dev-instance cookies, cross-origin embeds, prefetchers), so the image read
 *  is public. Mutations under /api/favicon/<domain>/... stay protected. */
export function isPublicApiRequest(method: string, pathname: string): boolean {
  if (EXTENSION_TOKEN_ROUTES.has(pathname.replace(/\/+$/, ""))) return true;
  return (method === "GET" || method === "HEAD") && FAVICON_IMAGE_RE.test(pathname);
}
