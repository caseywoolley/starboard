import { describe, it, expect, vi } from "vitest";
import {
  buildSetDetails,
  clerkCookieHosts,
  cookieUrl,
  DEFAULT_STAGING_HOST,
  hostFromApiBase,
  isAllowedHost,
  matchesClerkCookieName,
  needsFix,
  normalizeAll,
} from "../../extension/lib/clerk-cookies.js";

type Cookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  hostOnly: boolean;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
  expirationDate?: number;
  storeId?: string;
};

const cookie = (over: Partial<Cookie> = {}): Cookie => ({
  name: "__clerk_db_jwt",
  value: "secret-value",
  domain: DEFAULT_STAGING_HOST,
  path: "/",
  hostOnly: true,
  httpOnly: false,
  secure: false,
  sameSite: "lax",
  ...over,
});

/** Minimal chrome.cookies stub; `set` records every call. */
function stubChrome(cookies: Cookie[]) {
  const set = vi.fn<(details: Record<string, unknown>) => Promise<void>>(async () => {});
  const getAll = vi.fn<(details: { domain?: string }) => Promise<Cookie[]>>(async () => cookies);
  return { api: { cookies: { getAll, set } }, set, getAll };
}

describe("clerk cookie helper", () => {
  it("matches only the Clerk dev-browser cookie names", () => {
    expect(matchesClerkCookieName("__clerk_db_jwt")).toBe(true);
    expect(matchesClerkCookieName("__clerk_db_jwt_IGYGOrr4")).toBe(true);
    expect(matchesClerkCookieName("__clerk_db_jwt_abc123")).toBe(true);
    expect(matchesClerkCookieName("__session")).toBe(false);
    expect(matchesClerkCookieName("__client_uat")).toBe(false);
    expect(matchesClerkCookieName("__client_uat_IGYGOrr4")).toBe(false);
    expect(matchesClerkCookieName("sb_decoy")).toBe(false);
    expect(matchesClerkCookieName("__clerk_db_jwt-bad")).toBe(false);
    expect(matchesClerkCookieName(undefined)).toBe(false);
  });

  it("only allows the staging host and the configured Server host", () => {
    expect(isAllowedHost(DEFAULT_STAGING_HOST, clerkCookieHosts(null))).toBe(true);
    expect(isAllowedHost(".starboard-staging.vercel.app", clerkCookieHosts(null))).toBe(true);
    expect(isAllowedHost("evil.example.com", clerkCookieHosts(null))).toBe(false);
    expect(isAllowedHost("sub.starboard-staging.vercel.app", clerkCookieHosts(null))).toBe(false);
    expect(isAllowedHost(DEFAULT_STAGING_HOST, [])).toBe(false);

    const hosts = clerkCookieHosts("http://localhost:3000");
    expect(hosts).toEqual([DEFAULT_STAGING_HOST, "localhost"]);
    expect(isAllowedHost("localhost", hosts)).toBe(true);

    expect(hostFromApiBase("https://app.example.com/x")).toBe("app.example.com");
    expect(hostFromApiBase("nonsense")).toBeNull();
    expect(clerkCookieHosts("nonsense")).toEqual([DEFAULT_STAGING_HOST]);
  });

  it("flags Lax/Strict/insecure cookies and passes None + Secure", () => {
    expect(needsFix(cookie({ sameSite: "lax" }))).toBe(true);
    expect(needsFix(cookie({ sameSite: "strict" }))).toBe(true);
    expect(needsFix(cookie({ sameSite: "unspecified" }))).toBe(true);
    expect(needsFix(cookie({ sameSite: "no_restriction", secure: true }))).toBe(false);
    expect(needsFix(cookie({ sameSite: "no_restriction", secure: false }))).toBe(true);
    expect(needsFix(cookie({ secure: true }))).toBe(true);
    expect(needsFix(undefined)).toBe(true);
  });

  it("preserves identity and forces Secure + SameSite=None", () => {
    const c = cookie({ httpOnly: true, expirationDate: 1893456000, storeId: "0" });
    expect(buildSetDetails(c, cookieUrl(c))).toEqual({
      url: `https://${DEFAULT_STAGING_HOST}/`,
      name: "__clerk_db_jwt",
      value: "secret-value",
      secure: true,
      sameSite: "no_restriction",
      httpOnly: true,
      path: "/",
      expirationDate: 1893456000,
      storeId: "0",
    });
  });

  it("omits the domain for host-only cookies and keeps session cookies session", () => {
    const hostOnly = buildSetDetails(cookie({ hostOnly: true }), cookieUrl(cookie()));
    expect(hostOnly).not.toHaveProperty("domain");
    expect(hostOnly.url).toBe(`https://${DEFAULT_STAGING_HOST}/`);

    const domainCookie = cookie({ hostOnly: false, domain: ".starboard-staging.vercel.app", expirationDate: undefined });
    const details = buildSetDetails(domainCookie, cookieUrl(domainCookie));
    expect(details.domain).toBe(".starboard-staging.vercel.app");
    expect(details).not.toHaveProperty("expirationDate");
    expect(details.url).toBe("https://starboard-staging.vercel.app/");
  });

  it("repairs only matching Lax/insecure cookies on allowed hosts", async () => {
    const { api, set } = stubChrome([
      cookie({ name: "__clerk_db_jwt", sameSite: "lax" }),
      cookie({ name: "__clerk_db_jwt_IGYGOrr4", sameSite: "strict" }),
      cookie({ name: "__clerk_db_jwt", sameSite: "no_restriction", secure: true }),
      cookie({ name: "__client_uat", sameSite: "strict" }),
      cookie({ name: "__session", sameSite: "no_restriction" }),
      cookie({ name: "__clerk_db_jwt", domain: "evil.example.com", sameSite: "lax" }),
    ]);
    await expect(normalizeAll(api, clerkCookieHosts(null))).resolves.toBe(2);
    expect(api.cookies.getAll).toHaveBeenCalledWith({ domain: DEFAULT_STAGING_HOST });
    expect(set.mock.calls.map((call) => String(call[0].name)).sort()).toEqual([
      "__clerk_db_jwt",
      "__clerk_db_jwt_IGYGOrr4",
    ]);
    for (const call of set.mock.calls) {
      expect(call[0]).toMatchObject({ secure: true, sameSite: "no_restriction", value: "secret-value" });
    }
  });

  it("is idempotent: an already None+Secure cookie is never re-set", async () => {
    const { api, set } = stubChrome([cookie({ sameSite: "no_restriction", secure: true })]);
    await expect(normalizeAll(api, clerkCookieHosts(null))).resolves.toBe(0);
    expect(set).not.toHaveBeenCalled();
  });

  it("does nothing when chrome.cookies is unavailable", async () => {
    await expect(normalizeAll(undefined, clerkCookieHosts(null))).resolves.toBe(0);
    await expect(normalizeAll({}, clerkCookieHosts(null))).resolves.toBe(0);
    await expect(normalizeAll({ cookies: {} }, clerkCookieHosts(null))).resolves.toBe(0);
  });

  it("keeps going when getAll throws for a host", async () => {
    const set = vi.fn(async () => {});
    const api = { cookies: { getAll: vi.fn(async () => { throw new Error("no permission"); }), set } };
    await expect(normalizeAll(api, clerkCookieHosts(null))).resolves.toBe(0);
    expect(set).not.toHaveBeenCalled();
  });

  it("queries each allowed host once", async () => {
    const getAll = vi.fn<(details: { domain?: string }) => Promise<Cookie[]>>(async () => []);
    await normalizeAll({ cookies: { getAll, set: vi.fn(async () => {}) } }, clerkCookieHosts("http://localhost:3000"));
    expect(getAll.mock.calls.map((call) => call[0].domain)).toEqual([DEFAULT_STAGING_HOST, "localhost"]);
  });
});
