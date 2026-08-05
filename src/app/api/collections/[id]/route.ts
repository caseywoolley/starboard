import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const collection = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

  if (!collection) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  return NextResponse.json(collection);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();

  const existing = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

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
  ] as const;

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates[field] = body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  const updated = db
    .update(smartCollections)
    .set({
      ...updates,
      updatedAt: sql`(unixepoch())`,
    })
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .returning()
    .get();

  return NextResponse.json(updated);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const existing = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

  if (!existing) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  db.delete(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .run();

  return NextResponse.json({ deleted: true });
}
