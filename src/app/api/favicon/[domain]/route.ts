import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import fs from "fs";
import path from "path";

const TEMP_USER_ID = "dev-user";
const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");
const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#252e3f"/><text x="50%" y="55%" text-anchor="middle" dominant-baseline="middle" fill="#8494a7" font-size="28">&#x2693;</text></svg>`;

function getDefaultPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "default.png");
}

function getCustomPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "custom.png");
}

async function fetchAndCacheDefault(domain: string): Promise<{ buffer: Buffer; base64: string; isFallback: boolean }> {
  const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

  let buffer: Buffer;
  let isFallback = false;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("fetch failed");
    const arrayBuf = await res.arrayBuffer();
    buffer = Buffer.from(arrayBuf);
  } catch {
    const fallbackBuf = Buffer.from(FALLBACK_SVG);
    buffer = await sharp(fallbackBuf).png().toBuffer();
    isFallback = true;
  }

  let png: Buffer;
  try {
    png = await sharp(buffer).resize(64, 64).png().toBuffer();
  } catch {
    png = await sharp(Buffer.from(FALLBACK_SVG)).png().toBuffer();
    isFallback = true;
  }

  const base64 = png.toString("base64");

  // Only cache real favicons to disk + DB — fallbacks are re-checked on next visit
  if (!isFallback) {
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
  }

  return { buffer: png, base64, isFallback };
}

function serveImage(buffer: Buffer, isFallback = false): Response {
  const headers: Record<string, string> = {
    "Content-Type": "image/png",
    // Real favicons: immutable for a year (manual changes cache-bust via ?v=N).
    // Fallbacks: short TTL so newly-available favicons get picked up.
    "Cache-Control": isFallback
      ? "public, max-age=3600"
      : "public, max-age=31536000, immutable",
  };
  if (isFallback) headers["X-Favicon-Fallback"] = "1";
  return new Response(new Uint8Array(buffer), { headers });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;

  const record = db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .get();

  if (record?.faviconSource === "custom") {
    const customPath = getCustomPath(domain);
    if (fs.existsSync(customPath)) {
      return serveImage(fs.readFileSync(customPath));
    }
  }

  const defaultPath = getDefaultPath(domain);
  if (fs.existsSync(defaultPath)) {
    return serveImage(fs.readFileSync(defaultPath));
  }

  const { buffer, isFallback } = await fetchAndCacheDefault(domain);
  return serveImage(buffer, isFallback);
}
