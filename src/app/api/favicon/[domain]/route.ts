import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import fs from "fs";
import path from "path";

const TEMP_USER_ID = "dev-user";
const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");

function getDefaultPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "default.png");
}

function getCustomPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "custom.png");
}

async function fetchAndCacheDefault(domain: string): Promise<{ buffer: Buffer | null; isFallback: boolean }> {
  const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

  let source: Buffer | null = null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("fetch failed");
    const arrayBuf = await res.arrayBuffer();
    source = Buffer.from(arrayBuf);
  } catch {
    // No favicon available — the client renders a colored-letter placeholder.
    return { buffer: null, isFallback: true };
  }

  let png: Buffer;
  try {
    png = await sharp(source).resize(64, 64).png().toBuffer();
  } catch {
    // Source wasn't a decodable image — treat as no favicon.
    return { buffer: null, isFallback: true };
  }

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

  return { buffer: png, isFallback: false };
}

function serveImage(buffer: Buffer, isFallback = false): Response {
  // When no real favicon exists, respond with a non-2xx status (no image body)
  // so the client <img> fires onError and renders the colored-letter
  // placeholder instead of an anchor glyph. A short TTL lets newly-available
  // favicons get picked up on a later visit.
  if (isFallback) {
    return new Response(null, {
      status: 404,
      headers: {
        "Cache-Control": "public, max-age=3600",
        "X-Favicon-Fallback": "1",
      },
    });
  }
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "image/png",
      // Real favicons: immutable for a year (manual changes cache-bust via ?v=N).
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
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
  if (isFallback || !buffer) return serveImage(Buffer.alloc(0), true);
  return serveImage(buffer, false);
}
