import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  await initializeDatabase();

  const userId = await getAuthUserId();
  if (!userId)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  const record = await db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .execute()
    .then((rows) => rows[0]);

  if (record?.faviconData) {
    return Response.json({
      faviconData: record.faviconData,
      faviconSource: record.faviconSource,
    });
  }

  // No cached data — fetch from Google on demand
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

    return Response.json({ faviconData: base64, faviconSource: "default" });
  } catch {
    const now = new Date();
    await db
      .insert(domainFavicons)
      .values({
        domain,
        userId,
        faviconSource: "default",
        faviconData: null,
        lastFetchedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: domainFavicons.domain,
        set: { faviconData: null, lastFetchedAt: now, updatedAt: now },
      })
      .execute();
    return Response.json({ faviconData: null, faviconSource: "default" });
  }
}
