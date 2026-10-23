import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

// A DB outage must still answer with a JSON body (never an empty 500), so the
// client can tell "the server is unavailable" from "the request was rejected".
const DB_UNAVAILABLE = { error: "Database unavailable" } as const;

export async function PATCH(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { layouts?: { id: string; layoutPosition: { x: number; y: number; w: number; h: number } }[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { layouts } = body;

  if (!Array.isArray(layouts) || layouts.length === 0) {
    return NextResponse.json({ error: "layouts array is required" }, { status: 400 });
  }

  try {
    for (const item of layouts) {
      await db.update(smartCollections)
        .set({
          layoutPosition: item.layoutPosition,
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(smartCollections.id, item.id),
            eq(smartCollections.userId, userId)
          )
        )
        .execute();
    }

    return NextResponse.json({ updated: layouts.length });
  } catch (e) {
    console.error("[api/collections/layout] PATCH failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}
