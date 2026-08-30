import { NextRequest, NextResponse } from "next/server";
import { importStarmarks } from "@/lib/import-starmarks";
import { buildPreloadSnapshot } from "@/lib/preload-snapshot";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const content = await file.text();

    const result = await importStarmarks(content);

    // Return a full preload snapshot of what was just imported (from the same
    // sqlite connection this request wrote to). On Vercel the sqlite DB in /tmp
    // is ephemeral and may be gone or reset by the next cold start, so the
    // client stores this snapshot locally to survive refresh.
    const preload = await buildPreloadSnapshot();

    return NextResponse.json({ result, preload });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Unknown error" },
      { status: 500 }
    );
  }
}
