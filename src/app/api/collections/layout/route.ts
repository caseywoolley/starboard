import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function PATCH(request: NextRequest) {
  const body = await request.json();
  const { layouts } = body as {
    layouts: { id: string; layoutPosition: { x: number; y: number; w: number; h: number } }[];
  };

  if (!Array.isArray(layouts) || layouts.length === 0) {
    return NextResponse.json({ error: "layouts array is required" }, { status: 400 });
  }

  for (const item of layouts) {
    db.update(smartCollections)
      .set({
        layoutPosition: item.layoutPosition,
        updatedAt: sql`(unixepoch())`,
      })
      .where(
        and(
          eq(smartCollections.id, item.id),
          eq(smartCollections.userId, TEMP_USER_ID)
        )
      )
      .run();
  }

  return NextResponse.json({ updated: layouts.length });
}
