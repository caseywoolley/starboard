import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { getAuthUserId } from "@/lib/current-user";

const CONCURRENCY = 10;

async function fetchOne(
  userId: string,
  domain: string,
): Promise<{ domain: string; ok: boolean }> {
  try {
    const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("fetch failed");
    const buffer = Buffer.from(await res.arrayBuffer());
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

  const results = await batchFetch(userId, domains);
  return Response.json({ results });
}
