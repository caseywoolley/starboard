import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import fs from "fs";
import path from "path";
import { getAuthUserId } from "@/lib/current-user";

const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const userId = await getAuthUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  const customPath = path.join(FAVICONS_DIR, domain, "custom.png");
  if (fs.existsSync(customPath)) {
    fs.unlinkSync(customPath);
  }

  // After removing custom, fall back to default's faviconData if it exists
  const record = await db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .execute().then((rows) => rows[0]);

  const defaultData = record?.faviconData ?? null;

  const now = new Date();
  await db.insert(domainFavicons)
    .values({
      domain,
      userId,
      faviconSource: "default",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconSource: "default", updatedAt: now },
    })
    .execute();

  return Response.json({ success: true, faviconSource: "default", faviconData: defaultData });
}