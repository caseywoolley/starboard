import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";

const TEMP_USER_ID = "dev-user";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { name, description, filterRules, displaySettings, layoutPosition, omnibarTokens } = body;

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
      displaySettings: displaySettings ?? DEFAULT_DISPLAY_SETTINGS,
      layoutPosition: layoutPosition ?? null,
      omnibarTokens: Array.isArray(omnibarTokens) ? omnibarTokens : [],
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
