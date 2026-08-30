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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const userId = await getAuthUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

  let png: Buffer | null = null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("fetch failed");
    const arrayBuf = await res.arrayBuffer();
    png = await sharp(Buffer.from(arrayBuf)).resize(64, 64).png().toBuffer();
  } catch {
    png = null;
  }

  const now = new Date();

  // No favicon available: clear any previously cached default so the GET route
  // stops serving a stale image and the client shows the letter placeholder.
  if (!png) {
    try { fs.rmSync(getDefaultPath(domain), { force: true }); } catch {}
    await db.update(domainFavicons)
      .set({ faviconData: null, lastFetchedAt: now, updatedAt: now })
      .where(eq(domainFavicons.domain, domain))
      .execute();
    return Response.json({ success: true, faviconData: null });
  }

  const base64 = png.toString("base64");
  const dir = path.dirname(getDefaultPath(domain));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getDefaultPath(domain), png);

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

  return Response.json({ success: true, faviconData: base64 });
}