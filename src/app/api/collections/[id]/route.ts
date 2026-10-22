import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

// The database can be temporarily unreachable (a Neon compute-quota outage,
// a cold start, a flaky network). An uncaught driver error makes Next return a
// 500 with an EMPTY body, which the client cannot even parse. Every handler
// therefore catches its DB work and answers with a JSON body — 503 for a DB
// outage, 400 for a malformed request body.
const DB_UNAVAILABLE = { error: "Database unavailable" } as const;

async function findCollection(id: string, userId: string) {
  return db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
    .execute().then((rows) => rows[0]);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const collection = await findCollection(id, userId);
    if (!collection) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }
    return NextResponse.json(collection);
  } catch (e) {
    console.error("[api/collections/:id] GET failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const existing = await findCollection(id, userId);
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
  } catch (e) {
    console.error("[api/collections/:id] PATCH failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const existing = await findCollection(id, userId);
    if (!existing) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }

    await db.delete(smartCollections)
      .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
      .execute();

    return NextResponse.json({ deleted: true });
  } catch (e) {
    console.error("[api/collections/:id] DELETE failed", e);
    return NextResponse.json(DB_UNAVAILABLE, { status: 503 });
  }
}
