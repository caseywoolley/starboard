import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { getAuthUserId } from "@/lib/current-user";
import {
  CACHE_CUSTOM,
  CACHE_DEFAULT,
  CACHE_FALLBACK,
  fallbackFaviconPng,
  googleFaviconUrl,
  normalizeDomain,
  toPng,
} from "@/lib/favicon-core";

// This route is public (see src/proxy.ts) and must answer 200 image/png for
// every request: a cold Neon, missing Clerk keys, or an unreachable Google
// endpoint all degrade to the next source instead of erroring.

const DB_TIMEOUT_MS = 2500;
const UPSTREAM_TIMEOUT_MS = 4000;

type FaviconRow = typeof domainFavicons.$inferSelect;
type Source = "custom" | "cache" | "google" | "fallback";

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function png(buf: Buffer, cacheControl: string, source: Source): Response {
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(buf.length),
      "Cache-Control": cacheControl,
      "X-Favicon-Source": source,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readRecord(domain: string): Promise<FaviconRow | null> {
  try {
    return await withTimeout(
      (async () => {
        await initializeDatabase();
        const rows = await db.select().from(domainFavicons).where(eq(domainFavicons.domain, domain)).execute();
        return rows[0] ?? null;
      })(),
      DB_TIMEOUT_MS,
    );
  } catch {
    return null;
  }
}

async function currentUserId(): Promise<string | null> {
  try {
    return await getAuthUserId();
  } catch {
    return null;
  }
}

async function fetchUpstream(domain: string): Promise<Buffer | null> {
  try {
    const res = await fetch(googleFaviconUrl(domain), { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (!res.ok) return null;
    return await toPng(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;
  }
}

async function persistDefault(domain: string, userId: string | null, data: Buffer) {
  const base64 = data.toString("base64");
  const now = new Date();
  await initializeDatabase();
  await db
    .insert(domainFavicons)
    .values({ domain, userId: userId ?? "system", faviconSource: "default", faviconData: base64, lastFetchedAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconData: base64, lastFetchedAt: now, updatedAt: now },
      // Never overwrite someone's custom upload with the Google default.
      setWhere: eq(domainFavicons.faviconSource, "default"),
    })
    .execute();
}

function schedule(task: () => Promise<void>) {
  const run = () => task().catch((e) => console.warn("[favicon] persist failed:", e));
  try {
    after(run);
  } catch {
    void run();
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain: rawDomain } = await params;
  const domain = normalizeDomain(rawDomain);
  if (!domain) return png(fallbackFaviconPng(rawDomain), CACHE_FALLBACK, "fallback");

  const [record, userId] = await Promise.all([readRecord(domain), currentUserId()]);

  // A domain with a custom upload must never land in a shared cache — the same
  // URL answers differently for its owner.
  const hasCustom = record?.faviconSource === "custom";
  const sharedCache = hasCustom ? CACHE_CUSTOM : CACHE_DEFAULT;

  const stored = record?.faviconData ? await toPng(Buffer.from(record.faviconData, "base64")) : null;
  if (stored) {
    if (hasCustom && userId && record!.userId === userId) return png(stored, CACHE_CUSTOM, "custom");
    if (!hasCustom) return png(stored, CACHE_DEFAULT, "cache");
  }

  const fetched = await fetchUpstream(domain);
  if (!fetched) return png(fallbackFaviconPng(domain), hasCustom ? CACHE_CUSTOM : CACHE_FALLBACK, "fallback");

  if (!hasCustom) schedule(() => persistDefault(domain, userId, fetched));
  return png(fetched, sharedCache, "google");
}
