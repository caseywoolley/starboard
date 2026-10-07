import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import { getAuthUserId } from "@/lib/current-user";

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const { name, description, filterRules, displaySettings, layoutPosition, omnibarTokens, dashboardId } = body;

  if (!name || !filterRules) {
    return NextResponse.json(
      { error: "name and filterRules are required" },
      { status: 400 }
    );
  }

  const collection = await db
    .insert(smartCollections)
    .values({
      userId,
      name,
      description: description ?? null,
      filterRules,
      displaySettings: displaySettings ?? DEFAULT_DISPLAY_SETTINGS,
      layoutPosition: layoutPosition ?? null,
      dashboardId: typeof dashboardId === "string" ? dashboardId : null,
      omnibarTokens: Array.isArray(omnibarTokens) ? omnibarTokens : [],
    })
    .returning()
    .execute().then((rows) => rows[0]);

  return NextResponse.json(collection, { status: 201 });
}

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const collections = await db
    .select()
    .from(smartCollections)
    .where(eq(smartCollections.userId, userId))
    .execute();

  return NextResponse.json({ collections });
}