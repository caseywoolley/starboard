import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function PATCH(request: NextRequest) {
  const body = await request.json();
  const { updates } = body;

  if (!Array.isArray(updates) || updates.length === 0) {
    return NextResponse.json({ error: "No updates provided" }, { status: 400 });
  }

  for (const update of updates) {
    if (!update.id || !update.displaySettings) continue;

    db.update(smartCollections)
      .set({
        displaySettings: JSON.stringify(update.displaySettings),
        updatedAt: sql`(unixepoch())`,
      })
      .where(and(eq(smartCollections.id, update.id), eq(smartCollections.userId, TEMP_USER_ID)))
      .run();
  }

  return NextResponse.json({ updated: updates.length });
}
