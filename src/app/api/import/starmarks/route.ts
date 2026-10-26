import { NextRequest, NextResponse } from "next/server";
import { importStarmarks } from "@/lib/import-starmarks";
import { getAuthUserId } from "@/lib/current-user";

// Bulk import finishes in seconds; the explicit ceiling covers a cold Neon
// compute on very large exports instead of relying on the platform default.
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const content = await file.text();
    const startedAt = Date.now();
    const result = await importStarmarks(content, userId);

    // Summary only: a full library snapshot of a large import approaches the
    // response size limit. The client refetches /api/preload afterwards.
    return NextResponse.json({ result, durationMs: Date.now() - startedAt });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Unknown error" },
      { status: 500 }
    );
  }
}
