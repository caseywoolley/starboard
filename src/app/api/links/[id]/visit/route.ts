import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const updated = await db
    .update(links)
    .set({
      visitCount: sql`${links.visitCount} + 1`,
      lastVisitedAt: sql`now()`,
    })
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .returning()
    .execute().then((rows) => rows[0]);

  if (!updated) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  return NextResponse.json(updated);
}