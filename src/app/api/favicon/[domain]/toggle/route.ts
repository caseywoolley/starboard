import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;

  const record = db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .get();

  const currentSource = record?.faviconSource ?? "default";
  const newSource = currentSource === "default" ? "custom" : "default";

  const now = new Date();
  db.insert(domainFavicons)
    .values({
      domain,
      userId: TEMP_USER_ID,
      faviconSource: newSource,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconSource: newSource, updatedAt: now },
    })
    .run();

  // Re-read to get the current faviconData for the active source
  const updated = db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .get();

  return Response.json({
    success: true,
    faviconSource: newSource,
    faviconData: updated?.faviconData ?? null,
  });
}
