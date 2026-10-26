import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const link = await db
    .select()
    .from(links)
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  return NextResponse.json(link);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json();

  const existing = await db
    .select()
    .from(links)
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  const allowedFields = [
    "title",
    "description",
    "isPublic",
    "source",
    "originalTitle",
  ] as const;

  const updates: Record<string, unknown> = {};
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates[field] = body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields to update" },
      { status: 400 }
    );
  }

  const updated = await db
    .update(links)
    .set({
      ...updates,
      lastModifiedAt: sql`now()`,
    })
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .returning()
    .execute().then((rows) => rows[0]);

  return NextResponse.json(updated);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const existing = await db
    .select()
    .from(links)
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  await db.delete(links)
    .where(and(eq(links.id, id), eq(links.userId, userId)))
    .execute();

  return NextResponse.json({ deleted: true });
}