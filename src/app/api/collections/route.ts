import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import { getAuthUserId } from "@/lib/current-user";

// A DB outage must still answer with a JSON body (never an empty 500), so the
// client can tell "the server is unavailable" from "the request was rejected".
const DB_UNAVAILABLE = { error: "Database unavailable" } as const;

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name, description, filterRules, displaySettings, layoutPosition, omnibarTokens, dashboardId } = body as any;

  if (!name || !filterRules) {
    return NextResponse.json(
      { error: "name and filterRules are required" },
      { status: 400 }
    );
  }

  try {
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
  } catch (e) {
    console.error("[api/collections] POST failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const collections = await db
      .select()
      .from(smartCollections)
      .where(eq(smartCollections.userId, userId))
      .execute();

    return NextResponse.json({ collections });
  } catch (e) {
    console.error("[api/collections] GET failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}
