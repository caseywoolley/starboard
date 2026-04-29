import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { name, description, filterRules, displaySettings, layoutPosition } = body;

  if (!name || !filterRules) {
    return NextResponse.json(
      { error: "name and filterRules are required" },
      { status: 400 }
    );
  }

  const collection = db
    .insert(smartCollections)
    .values({
      userId: TEMP_USER_ID,
      name,
      description: description ?? null,
      filterRules,
      displaySettings: displaySettings ?? {
        viewMode: "icons",
        showFavicon: true,
        showTitle: true,
        showDescription: false,
        showRating: false,
        showDates: false,
        showVisitCount: false,
        showSource: false,
      },
      layoutPosition: layoutPosition ?? null,
    })
    .returning()
    .get();

  return NextResponse.json(collection, { status: 201 });
}

export async function GET() {
  const collections = db
    .select()
    .from(smartCollections)
    .where(eq(smartCollections.userId, TEMP_USER_ID))
    .all();

  return NextResponse.json({ collections });
}
