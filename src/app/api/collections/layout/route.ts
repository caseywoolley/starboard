import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function PATCH(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const { layouts } = body as {
    layouts: { id: string; layoutPosition: { x: number; y: number; w: number; h: number } }[];
  };

  if (!Array.isArray(layouts) || layouts.length === 0) {
    return NextResponse.json({ error: "layouts array is required" }, { status: 400 });
  }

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
}