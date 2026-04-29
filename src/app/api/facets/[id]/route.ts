import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { facetDefinitions } from "@/db/schema";
import { eq, and } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const facet = db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.id, id), eq(facetDefinitions.userId, TEMP_USER_ID)))
    .get();

  if (!facet) {
    return NextResponse.json({ error: "Facet not found" }, { status: 404 });
  }

  return NextResponse.json(facet);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();

  const existing = db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.id, id), eq(facetDefinitions.userId, TEMP_USER_ID)))
    .get();

  if (!existing) {
    return NextResponse.json({ error: "Facet not found" }, { status: 404 });
  }

  const allowedFields = [
    "name",
    "type",
    "defaultValueInterfaceId",
    "color",
    "icon",
    "description",
    "isPublic",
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

  const updated = db
    .update(facetDefinitions)
    .set(updates)
    .where(and(eq(facetDefinitions.id, id), eq(facetDefinitions.userId, TEMP_USER_ID)))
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
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.id, id), eq(facetDefinitions.userId, TEMP_USER_ID)))
    .get();

  if (!existing) {
    return NextResponse.json({ error: "Facet not found" }, { status: 404 });
  }

  db.delete(facetDefinitions)
    .where(and(eq(facetDefinitions.id, id), eq(facetDefinitions.userId, TEMP_USER_ID)))
    .run();

  return NextResponse.json({ deleted: true });
}
