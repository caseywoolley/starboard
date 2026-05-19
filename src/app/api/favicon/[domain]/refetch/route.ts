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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;

  const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

  let buffer: Buffer;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("fetch failed");
    const arrayBuf = await res.arrayBuffer();
    buffer = Buffer.from(arrayBuf);
  } catch {
    const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#252e3f"/><text x="50%" y="55%" text-anchor="middle" dominant-baseline="middle" fill="#8494a7" font-size="28">&#x2693;</text></svg>`;
    buffer = await sharp(Buffer.from(fallbackSvg)).png().toBuffer();
  }

  let png: Buffer;
  try {
    png = await sharp(buffer).resize(64, 64).png().toBuffer();
  } catch {
    png = await sharp(buffer).png().toBuffer();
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

  return Response.json({ success: true, faviconData: base64 });
}
