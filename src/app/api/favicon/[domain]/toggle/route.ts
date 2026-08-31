import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function POST(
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

  const currentSource = record?.faviconSource ?? "default";
  const newSource = currentSource === "default" ? "custom" : "default";

  const now = new Date();
  await db
    .insert(domainFavicons)
    .values({
      domain,
      userId,
      faviconSource: newSource,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconSource: newSource, updatedAt: now },
    })
    .execute();

  const updated = await db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .execute()
    .then((rows) => rows[0]);

  return Response.json({
    success: true,
    faviconSource: newSource,
    faviconData: updated?.faviconData ?? null,
  });
}
