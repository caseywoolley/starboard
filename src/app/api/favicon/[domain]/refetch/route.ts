import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";
import { googleFaviconUrl, normalizeDomain, toPng } from "@/lib/favicon-core";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  await initializeDatabase();

  const userId = await getAuthUserId();
  if (!userId)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const domain = normalizeDomain((await params).domain);
  if (!domain) return Response.json({ error: "Invalid domain" }, { status: 400 });

  let png: Buffer | null = null;
  try {
    const res = await fetch(googleFaviconUrl(domain), {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) png = await toPng(Buffer.from(await res.arrayBuffer()));
  } catch {
    png = null;
  }

  const now = new Date();

  if (!png) {
    await db
      .update(domainFavicons)
      .set({ faviconSource: "default", faviconData: null, lastFetchedAt: now, updatedAt: now })
      .where(eq(domainFavicons.domain, domain))
      .execute();
    return Response.json({ success: true, faviconData: null });
  }

  const base64 = png.toString("base64");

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
      set: { faviconSource: "default", faviconData: base64, lastFetchedAt: now, updatedAt: now },
    })
    .execute();

  return Response.json({ success: true, faviconData: base64 });
}
