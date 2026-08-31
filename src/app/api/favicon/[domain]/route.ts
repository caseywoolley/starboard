import { db, initializeDatabase } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";
import os from "os";
import fs from "fs";
import path from "path";

const GOOGLE_ICON = (domain: string) =>
  `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=64`;

function serveImage(buffer: Buffer, isFallback = false): Response {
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
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  await initializeDatabase();

  const userId = await getAuthUserId();
  const { domain } = await params;

  // 1. Check Neon for existing favicon data
  const record = await db
    .select()
    .from(domainFavicons)
    .where(eq(domainFavicons.domain, domain))
    .execute()
    .then((rows) => rows[0]);

  // Serve custom favicon only if the requesting user owns it
  if (
    record?.faviconSource === "custom" &&
    record.faviconData &&
    userId &&
    record.userId === userId
  ) {
    return serveImage(Buffer.from(record.faviconData, "base64"));
  }

  // Serve default data if available (any user, or no auth)
  if (record?.faviconData && record.faviconSource === "default") {
    return serveImage(Buffer.from(record.faviconData, "base64"));
  }

  // 2. Fetch from Google
  let source: Buffer | null = null;
  let contentType = "image/png";
  try {
    const res = await fetch(GOOGLE_ICON(domain), {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error("favicon fetch failed");
    contentType = res.headers.get("content-type") || "image/png";
    source = Buffer.from(await res.arrayBuffer());
  } catch {
    return serveImage(Buffer.alloc(0), true);
  }

  const buffer = source;
  const base64 = buffer.toString("base64");

  // 3. Persist to Neon (best-effort, after building the response buffer)
  const persistUserId = userId || "system";
  try {
    const now = new Date();
    await db
      .insert(domainFavicons)
      .values({
        domain,
        userId: persistUserId,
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
  } catch {
    // Swallow — we still have the image bytes to serve
  }

  // 4. Also write to tmpdir for possible warm-hit next cold start (best-effort)
  try {
    const tmpDir = path.join(os.tmpdir(), "starboard-favicons", domain);
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "default.png"), buffer);
  } catch {
    // Ignore — Neon is the source of truth
  }

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": contentType.includes("image") ? contentType : "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
