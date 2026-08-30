import { NextRequest, NextResponse } from "next/server";
import { importStarmarks } from "@/lib/import-starmarks";
import { buildPreloadSnapshot } from "@/lib/preload-snapshot";
import { getAuthUserId } from "@/lib/current-user";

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

    const result = await importStarmarks(content, userId);

    // Return a full preload snapshot of what was just imported (from the same
    // Postgres connection this request wrote to) so the client can store it
    // locally and survive refresh/tab reloads.
    const preload = await buildPreloadSnapshot(userId);

    return NextResponse.json({ result, preload });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Unknown error" },
      { status: 500 }
    );
  }
}