import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import fs from "fs";
import path from "path";

const TEMP_USER_ID = "dev-user";
const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;

  const customPath = path.join(FAVICONS_DIR, domain, "custom.png");
  if (fs.existsSync(customPath)) {
    fs.unlinkSync(customPath);
  }

  // After removing custom, fall back to default's faviconData if it exists
  const record = db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .get();

  const defaultData = record?.faviconData ?? null;

  const now = new Date();
  db.insert(domainFavicons)
    .values({
      domain,
      userId: TEMP_USER_ID,
      faviconSource: "default",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconSource: "default", updatedAt: now },
    })
    .run();

  return Response.json({ success: true, faviconSource: "default", faviconData: defaultData });
}
