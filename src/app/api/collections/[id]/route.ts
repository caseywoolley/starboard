import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const collection = await db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!collection) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  return NextResponse.json(collection);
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
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};
  const allowedFields = [
    "name",
    "description",
    "filterRules",
    "displaySettings",
    "layoutPosition",
    "omnibarTokens",
    "isPinned",
    "dashboardId",
  ] as const;

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates[field] = body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  const updated = await db
    .update(smartCollections)
    .set({
      ...updates,
      updatedAt: sql`now()`,
    })
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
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
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  await db.delete(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
    .execute();

  return NextResponse.json({ deleted: true });
}