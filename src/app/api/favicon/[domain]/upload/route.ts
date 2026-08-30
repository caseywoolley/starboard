import { db } from "@/lib/db";
import { domainFavicons } from "@/db/schema";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { getAuthUserId } from "@/lib/current-user";

const FAVICONS_DIR = path.join(process.cwd(), "data", "favicons");
const MAX_DIM = 512;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

function getCustomPath(domain: string): string {
  return path.join(FAVICONS_DIR, domain, "custom.png");
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const userId = await getAuthUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { domain } = await params;

  const formData = await request.formData();
  const file = formData.get("favicon") as File | null;

  if (!file) {
    return Response.json({ error: "No file provided" }, { status: 400 });
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    return Response.json(
      { error: "Unsupported file type. Accepted: PNG, JPEG, WebP, GIF" },
      { status: 400 },
    );
  }

  const arrayBuf = await file.arrayBuffer();
  let img = sharp(Buffer.from(arrayBuf));
  const metadata = await img.metadata();

  if (metadata.width !== metadata.height) {
    return Response.json(
      { error: "Image must be square (equal width and height)" },
      { status: 400 },
    );
  }

  if ((metadata.width ?? 0) > MAX_DIM || (metadata.height ?? 0) > MAX_DIM) {
    img = img.resize(MAX_DIM, MAX_DIM);
  }

  const png = await img.png().toBuffer();
  const base64 = png.toString("base64");

  const dir = path.dirname(getCustomPath(domain));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getCustomPath(domain), png);

  const now = new Date();
  await db.insert(domainFavicons)
    .values({
      domain,
      userId,
      faviconSource: "custom",
      faviconData: base64,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: domainFavicons.domain,
      set: { faviconSource: "custom", faviconData: base64, updatedAt: now },
    })
    .execute();

  return Response.json({ success: true, faviconSource: "custom", faviconData: base64 });
}