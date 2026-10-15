import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { isPng, fallbackFaviconPng, normalizeDomain } from "@/lib/favicon-core";
import { isPublicApiRequest, isPublicPage } from "@/lib/public-routes";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  dbError: null as Error | null,
  initError: null as Error | null,
  userId: null as string | null,
  authError: null as Error | null,
  inserts: [] as Array<{ values: Record<string, unknown>; conflict: { setWhere?: unknown } }>,
  afterTasks: [] as Array<() => unknown>,
}));

vi.mock("next/server", () => ({
  after: (fn: () => unknown) => { state.afterTasks.push(fn); },
}));

vi.mock("@/lib/current-user", () => ({
  getAuthUserId: async () => {
    if (state.authError) throw state.authError;
    return state.userId;
  },
}));

vi.mock("@/lib/db", () => {
  const select = () => ({
    from: () => ({
      where: () => ({
        execute: async () => {
          if (state.dbError) throw state.dbError;
          return state.rows;
        },
      }),
    }),
  });
  const insert = () => ({
    values: (values: Record<string, unknown>) => ({
      onConflictDoUpdate: (conflict: { setWhere?: unknown }) => ({
        execute: async () => { state.inserts.push({ values, conflict }); },
      }),
    }),
  });
  return {
    db: { select, insert },
    initializeDatabase: async () => { if (state.initError) throw state.initError; },
  };
});

import { GET } from "./route";

// 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const call = (domain: string) =>
  GET(new Request(`http://localhost/api/favicon/${domain}`), { params: Promise.resolve({ domain }) });

async function body(res: Response) {
  return Buffer.from(await res.arrayBuffer());
}

const fetchMock = vi.fn();

beforeEach(() => {
  state.rows = [];
  state.dbError = null;
  state.initError = null;
  state.userId = null;
  state.authError = null;
  state.inserts = [];
  state.afterTasks = [];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/favicon/[domain]", () => {
  it("serves a stored default favicon from Postgres without hitting Google", async () => {
    state.rows = [{ domain: "example.com", userId: "system", faviconSource: "default", faviconData: TINY_PNG.toString("base64") }];
    const res = await call("example.com");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toMatch(/^public, max-age=86400/);
    expect(res.headers.get("x-favicon-source")).toBe("cache");
    expect((await body(res)).equals(TINY_PNG)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches from Google on a miss and persists after the response", async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array(TINY_PNG), { status: 200, headers: { "content-type": "image/png" } }));
    const res = await call("github.com");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-favicon-source")).toBe("google");
    expect(isPng(await body(res))).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain("url=https://github.com");

    expect(state.inserts).toHaveLength(0);
    await Promise.all(state.afterTasks.map((t) => t()));
    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0].values).toMatchObject({ domain: "github.com", faviconSource: "default" });
    expect(state.inserts[0].conflict.setWhere).toBeDefined();
  });

  it("returns a 200 PNG fallback with short caching when Google fails", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 404 }));
    const res = await call("no-icon.example");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-favicon-source")).toBe("fallback");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=3600");
    expect(isPng(await body(res))).toBe(true);
    expect(state.afterTasks).toHaveLength(0);
  });

  it("returns a fallback when the upstream request throws (timeout/network)", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const res = await call("example.org");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-favicon-source")).toBe("fallback");
  });

  it("still serves when the database and Clerk are unavailable", async () => {
    state.initError = new Error("DATABASE_URL is not set");
    state.authError = new Error("Clerk: missing publishable key");
    fetchMock.mockResolvedValue(new Response(new Uint8Array(TINY_PNG), { status: 200 }));
    const res = await call("example.com");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-favicon-source")).toBe("google");
  });

  it("serves a custom favicon only to its owner, with private caching", async () => {
    const custom = { domain: "example.com", userId: "user_1", faviconSource: "custom", faviconData: TINY_PNG.toString("base64") };
    state.rows = [custom];
    state.userId = "user_1";
    const own = await call("example.com");
    expect(own.headers.get("x-favicon-source")).toBe("custom");
    expect(own.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(fetchMock).not.toHaveBeenCalled();

    state.userId = "user_2";
    fetchMock.mockResolvedValue(new Response(new Uint8Array(TINY_PNG), { status: 200 }));
    const other = await call("example.com");
    expect(other.headers.get("x-favicon-source")).toBe("google");
    expect(other.headers.get("cache-control")).toBe("private, max-age=86400");
    // The owner's upload must not be overwritten by someone else's request.
    expect(state.afterTasks).toHaveLength(0);
  });

  it("converts non-PNG upstream images to PNG", async () => {
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#f00" } }).jpeg().toBuffer();
    fetchMock.mockResolvedValue(new Response(new Uint8Array(jpeg), { status: 200, headers: { "content-type": "image/jpeg" } }));
    const res = await call("jpeg.example");
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(isPng(await body(res))).toBe(true);
  });

  it("rejects junk domains with a fallback and never forwards them upstream", async () => {
    const res = await call("evil.com%2F..%2Fadmin");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-favicon-source")).toBe("fallback");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("favicon helpers", () => {
  it("normalizes hostnames", () => {
    expect(normalizeDomain("GitHub.com")).toBe("github.com");
    expect(normalizeDomain("localhost:3000")).toBe("localhost:3000");
    expect(normalizeDomain("a.b.example.co.uk.")).toBe("a.b.example.co.uk");
    expect(normalizeDomain("bad domain")).toBeNull();
    expect(normalizeDomain("x.com/path")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
  });

  it("generates a valid 64x64 fallback PNG", () => {
    const buf = fallbackFaviconPng("example.com");
    expect(isPng(buf)).toBe(true);
    expect(buf.readUInt32BE(16)).toBe(64);
    expect(buf.readUInt32BE(20)).toBe(64);
  });
});

describe("proxy public routes", () => {
  it("lets favicon image reads through without a session", () => {
    expect(isPublicApiRequest("GET", "/api/favicon/github.com")).toBe(true);
    expect(isPublicApiRequest("HEAD", "/api/favicon/github.com/")).toBe(true);
  });

  it("keeps favicon mutations and other APIs protected", () => {
    expect(isPublicApiRequest("POST", "/api/favicon/github.com")).toBe(false);
    expect(isPublicApiRequest("POST", "/api/favicon/github.com/upload")).toBe(false);
    expect(isPublicApiRequest("GET", "/api/favicon/github.com/data")).toBe(false);
    expect(isPublicApiRequest("GET", "/api/preload")).toBe(false);
  });

  it("lets extension token routes through but keeps pairing approval and device management behind Clerk", () => {
    expect(isPublicApiRequest("POST", "/api/ext/pair/start")).toBe(true);
    expect(isPublicApiRequest("POST", "/api/ext/pair/claim")).toBe(true);
    expect(isPublicApiRequest("GET", "/api/ext/sync")).toBe(true);
    expect(isPublicApiRequest("GET", "/api/ext/sync/head")).toBe(true);
    expect(isPublicApiRequest("POST", "/api/ext/sync/delta")).toBe(true);
    expect(isPublicApiRequest("POST", "/api/ext/visits")).toBe(true);
    expect(isPublicApiRequest("POST", "/api/ext/pair/approve")).toBe(false);
    expect(isPublicApiRequest("GET", "/api/ext/devices")).toBe(false);
    expect(isPublicApiRequest("DELETE", "/api/ext/devices/abc")).toBe(false);
  });

  it("treats only the Clerk auth pages as public pages", () => {
    expect(isPublicPage("/sign-in")).toBe(true);
    expect(isPublicPage("/sign-up/verify")).toBe(true);
    expect(isPublicPage("/")).toBe(false);
    expect(isPublicPage("/sign-inside")).toBe(false);
  });
});
