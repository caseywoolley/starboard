import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";
import os from "os";
import fs from "fs";
import path from "path";

const GOOGLE_ICON = (domain: string) =>
  `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  await initializeDatabase();

  const userId = await getAuthUserId();
  if (!userId)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  let png: Buffer | null = null;
  try {
    const res = await fetch(GOOGLE_ICON(domain), {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error("fetch failed");
    png = Buffer.from(await res.arrayBuffer());
  } catch {
    png = null;
  }

  const now = new Date();

  if (!png) {
    await db
      .update(domainFavicons)
      .set({ faviconData: null, lastFetchedAt: now, updatedAt: now })
      .where(eq(domainFavicons.domain, domain))
      .execute();
    return Response.json({ success: true, faviconData: null });
  }

  const base64 = png.toString("base64");

  // Best-effort tmpdir cache
  try {
    const tmpDir = path.join(os.tmpdir(), "starboard-favicons", domain);
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "default.png"), png);
  } catch {
    // Ignore — Neon is the source of truth
  }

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

  return Response.json({ success: true, faviconData: base64 });
}
