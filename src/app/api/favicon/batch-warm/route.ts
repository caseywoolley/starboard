import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import fs from "fs";
import path from "path";

const TEMP_USER_ID = "dev-user";
const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");
const CONCURRENCY = 10;

function getDefaultPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "default.png");
}

async function fetchOne(domain: string): Promise<{ domain: string; faviconData: string | null }> {
  try {
    const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("fetch failed");
    const buffer = Buffer.from(await res.arrayBuffer());
    const png = await sharp(buffer).resize(64, 64).png().toBuffer();
    const base64 = png.toString("base64");

    const dir = path.dirname(getDefaultPath(domain));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getDefaultPath(domain), png);

    const now = new Date();
    db.insert(domainFavicons)
      .values({
        domain,
        userId: TEMP_USER_ID,
        faviconSource: "default",
        faviconData: base64,
        lastFetchedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: domainFavicons.domain,
        set: { faviconData: base64, lastFetchedAt: now, updatedAt: now },
      })
      .run();

    return { domain, faviconData: base64 };
  } catch {
    return { domain, faviconData: null };
  }
}

async function batchFetch(domains: string[]): Promise<{ domain: string; faviconData: string | null }[]> {
  const results: { domain: string; faviconData: string | null }[] = [];
  for (let i = 0; i < domains.length; i += CONCURRENCY) {
    const batch = domains.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.allSettled(batch.map(fetchOne));
    for (const r of batchResults) {
      if (r.status === "fulfilled") results.push(r.value);
    }
  }
  return results;
}

export async function POST(request: Request) {
  const { domains }: { domains: string[] } = await request.json();
  if (!Array.isArray(domains) || domains.length === 0) {
    return Response.json({ results: [] });
  }

  const results = await batchFetch(domains);
  return Response.json({ results });
}
