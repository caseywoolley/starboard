// Kept free of Clerk imports so the proxy rule can be unit-tested.

const PUBLIC_PAGE_PREFIXES = ["/sign-in", "/sign-up"];

const FAVICON_IMAGE_RE = /^\/api\/favicon\/[^/]+\/?$/;

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** `<img src="/api/favicon/<domain>">` can't reliably carry a Clerk session
 *  (dev-instance cookies, cross-origin embeds, prefetchers), so the image read
 *  is public. Mutations under /api/favicon/<domain>/... stay protected. */
export function isPublicApiRequest(method: string, pathname: string): boolean {
  return (method === "GET" || method === "HEAD") && FAVICON_IMAGE_RE.test(pathname);
}
