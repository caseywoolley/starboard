// Clerk dev-browser cookie repair, kept free of chrome.* so the pure parts can
// be unit tested (src/lib/extension-clerk-cookies.test.ts).
//
// Why this exists: the staging app runs a Clerk DEVELOPMENT instance
// (url_based_session_syncing). Its session is tied to a "dev browser" cookie,
// `__clerk_db_jwt` (plus a name-suffixed twin such as `__clerk_db_jwt_IGYGOrr4`).
// After ANY top-level visit, clerk-js rewrites `__clerk_db_jwt` with
// `SameSite=Lax`. A framed clerk-js (the extension's new tab) cannot read a Lax
// cookie in a cross-site frame, so it concludes there is no dev browser and
// POSTs /v1/dev_browser, minting a brand-new signed-out client and overwriting
// the shared cookie. Every tab — framed or top-level — is then signed out.
//
// The repair is narrow on purpose: only `__clerk_db_jwt*` cookies on the staging
// host (or the host of the user's configured Server) are ever touched, and only
// SameSite/Secure are changed. Value, expiry, path and domain are preserved.

export const DEFAULT_STAGING_HOST = "starboard-staging.vercel.app";

/** `__clerk_db_jwt` and its name-suffixed dev-browser twins ONLY. */
export const CLERK_DB_JWT_RE = /^__clerk_db_jwt(_[A-Za-z0-9]+)?$/;

/** Host of an apiBase URL, or null when it isn't parseable. */
export function hostFromApiBase(apiBase) {
  if (typeof apiBase !== "string" || !apiBase) return null;
  try {
    return new URL(apiBase).hostname || null;
  } catch {
    return null;
  }
}

/**
 * The hosts whose cookies we may touch: the default staging host plus the host
 * of the user's configured Server (chrome.storage.local "apiBase").
 * @param {string | null | undefined} apiBase
 * @returns {string[]}
 */
export function clerkCookieHosts(apiBase) {
  const hosts = new Set([DEFAULT_STAGING_HOST]);
  const host = hostFromApiBase(apiBase);
  if (host) hosts.add(host);
  return [...hosts];
}

/** @param {unknown} name */
export function matchesClerkCookieName(name) {
  return typeof name === "string" && CLERK_DB_JWT_RE.test(name);
}

const bareHost = (host) => (typeof host === "string" ? host.replace(/^\./, "").toLowerCase() : "");

/**
 * Exact-host match (the Clerk dev cookies are host-only on the app origin).
 * @param {string | undefined} domain @param {string[] | undefined} allowedHosts
 */
export function isAllowedHost(domain, allowedHosts) {
  const host = bareHost(domain);
  return (allowedHosts ?? []).some((h) => bareHost(h) === host);
}

/**
 * A cookie needs the repair when it is Lax/Strict/unset or not Secure — i.e.
 * anything a framed clerk-js could fail to read or send.
 * @param {{ sameSite?: string, secure?: boolean } | undefined | null} cookie
 */
export function needsFix(cookie) {
  return !cookie || cookie.sameSite !== "no_restriction" || cookie.secure !== true;
}

/** The https URL for a cookie's own host and path (used as chrome.cookies.set's url). */
export function cookieUrl(cookie) {
  return `https://${bareHost(cookie.domain)}${cookie.path ?? "/"}`;
}

/**
 * Build the chrome.cookies.set details for a repair. Preserves identity —
 * name, value, path, domain (omitted for host-only cookies, where the url picks
 * the host), httpOnly, expirationDate (a session cookie stays a session cookie)
 * and storeId — and forces `Secure; SameSite=None`.
 *
 * @param {{ name: string, value: string, path?: string, domain?: string, hostOnly?: boolean,
 *           httpOnly?: boolean, secure?: boolean, sameSite?: string, expirationDate?: number, storeId?: string }} cookie
 * @param {string} url
 */
export function buildSetDetails(cookie, url) {
  /** @type {Record<string, unknown>} */
  const details = {
    url,
    name: cookie.name,
    value: cookie.value,
    secure: true,
    sameSite: "no_restriction",
    httpOnly: !!cookie.httpOnly,
  };
  if (cookie.path !== undefined) details.path = cookie.path;
  if (!cookie.hostOnly && cookie.domain) details.domain = cookie.domain;
  if (cookie.expirationDate !== undefined) details.expirationDate = cookie.expirationDate;
  if (cookie.storeId !== undefined) details.storeId = cookie.storeId;
  return details;
}

/**
 * Repairs every matching cookie on the allowed hosts and returns how many were
 * changed. The chrome API is injected so tests can stub it; on any error, or
 * when chrome.cookies is unavailable, cookies are simply left alone.
 *
 * @param {{ cookies?: { getAll?: Function, set?: Function } } | undefined} chromeApi
 * @param {string[]} allowedHosts
 * @returns {Promise<number>}
 */
export async function normalizeAll(chromeApi, allowedHosts) {
  const cookiesApi = chromeApi && chromeApi.cookies;
  if (!cookiesApi?.getAll || !cookiesApi?.set) return 0;
  let changed = 0;
  for (const host of [...new Set((allowedHosts ?? []).filter(Boolean))]) {
    let cookies;
    try {
      cookies = await cookiesApi.getAll({ domain: host });
    } catch {
      continue;
    }
    for (const cookie of cookies ?? []) {
      if (!matchesClerkCookieName(cookie.name)) continue;
      if (!isAllowedHost(cookie.domain, [host])) continue;
      if (!needsFix(cookie)) continue;
      try {
        await cookiesApi.set(buildSetDetails(cookie, cookieUrl(cookie)));
        changed++;
      } catch {
        // Leave it; the frame still tries to load.
      }
    }
  }
  return changed;
}
