import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const updated = db
    .update(links)
    .set({
      visitCount: sql`${links.visitCount} + 1`,
      lastVisitedAt: sql`(unixepoch())`,
    })
    .where(and(eq(links.id, id), eq(links.userId, TEMP_USER_ID)))
    .returning()
    .get();

  if (!updated) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  return NextResponse.json(updated);
}
