import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { getAuthUserId } from "@/lib/current-user";
import { eq } from "drizzle-orm";
import { googleFaviconUrl, normalizeDomain, toPng } from "@/lib/favicon-core";

const CONCURRENCY = 10;

async function fetchOne(
  userId: string,
  domain: string,
): Promise<{ domain: string; ok: boolean }> {
  try {
    const res = await fetch(googleFaviconUrl(domain), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("fetch failed");
    const buffer = await toPng(Buffer.from(await res.arrayBuffer()));
    if (!buffer) throw new Error("not an image");
    const base64 = buffer.toString("base64");

    const now = new Date();
    await db
      .insert(domainFavicons)
      .values({
        domain,
        userId,
        faviconSource: "default",
        faviconData: base64,
        lastFetchedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: domainFavicons.domain,
        set: { faviconData: base64, lastFetchedAt: now, updatedAt: now },
        setWhere: eq(domainFavicons.faviconSource, "default"),
      })
      .execute();

    return { domain, ok: true };
  } catch {
    return { domain, ok: false };
  }
}

async function batchFetch(
  userId: string,
  domains: string[],
): Promise<{ domain: string; ok: boolean }[]> {
  const results: { domain: string; ok: boolean }[] = [];
  for (let i = 0; i < domains.length; i += CONCURRENCY) {
    const batch = domains.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.allSettled(
      batch.map((d) => fetchOne(userId, d)),
    );
    for (const r of batchResults) {
      if (r.status === "fulfilled") results.push(r.value);
    }
  }
  return results;
}

export async function POST(request: Request) {
  await initializeDatabase();

  const userId = await getAuthUserId();
  if (!userId)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domains }: { domains: string[] } = await request.json();
  if (!Array.isArray(domains) || domains.length === 0) {
    return Response.json({ results: [] });
  }

  const valid = [...new Set(domains.map((d) => (typeof d === "string" ? normalizeDomain(d) : null)))]
    .filter((d): d is string => d !== null)
    .slice(0, 100);
  const results = await batchFetch(userId, valid);
  return Response.json({ results });
}
