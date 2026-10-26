import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; tag: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: linkId, tag: tagName } = await params;
  const decodedTag = decodeURIComponent(tagName);

  const tagDef = await db
    .select()
    .from(facetDefinitions)
    .where(
      and(
        eq(facetDefinitions.userId, userId),
        eq(facetDefinitions.name, decodedTag),
        eq(facetDefinitions.type, "tag")
      )
    )
    .execute().then((rows) => rows[0]);

  if (!tagDef) {
    return NextResponse.json({ error: "Tag not found" }, { status: 404 });
  }

  const existing = await db
    .select()
    .from(linkFacets)
    .where(
      and(
        eq(linkFacets.linkId, linkId),
        eq(linkFacets.facetDefinitionId, tagDef.id)
      )
    )
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json(
      { error: "Tag not attached to this link" },
      { status: 404 }
    );
  }

  await db.delete(linkFacets)
    .where(eq(linkFacets.id, existing.id))
    .execute();

  await db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} - 1` })
    .where(eq(facetDefinitions.id, tagDef.id))
    .execute();

  return NextResponse.json({ deleted: true, tag: decodedTag });
}