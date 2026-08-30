import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { getAuthUserId } from "@/lib/current-user";

const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");

function getDefaultPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "default.png");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const userId = await getAuthUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  // Check if we already have cached data for this domain
  const record = await db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .execute().then((rows) => rows[0]);

  // If we have cached data, return it — never re-fetch unless user triggers refetch
  if (record?.faviconData) {
    return Response.json({ faviconData: record.faviconData, faviconSource: record.faviconSource });
  }

  // Try to serve from disk even if DB record is missing
  const defaultPath = getDefaultPath(domain);
  if (fs.existsSync(defaultPath)) {
    const base64 = fs.readFileSync(defaultPath).toString("base64");
    const now = new Date();
    await db.insert(domainFavicons)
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
  }

  // First visit: fetch from Google, cache to disk + DB, return base64
  try {
    const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("fetch failed");
    const buffer = Buffer.from(await res.arrayBuffer());
    const png = await sharp(buffer).resize(64, 64).png().toBuffer();
    const base64 = png.toString("base64");

    const dir = path.dirname(defaultPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(defaultPath, png);

    const now = new Date();
    await db.insert(domainFavicons)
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
    // Persist failure so we never try again unless user manually refetches
    const now = new Date();
    await db.insert(domainFavicons)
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