import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; tag: string }> }
) {
  const { id: linkId, tag: tagName } = await params;
  const decodedTag = decodeURIComponent(tagName);

  const tagDef = db
    .select()
    .from(facetDefinitions)
    .where(
      and(
        eq(facetDefinitions.userId, TEMP_USER_ID),
        eq(facetDefinitions.name, decodedTag),
        eq(facetDefinitions.type, "tag")
      )
    )
    .get();

  if (!tagDef) {
    return NextResponse.json({ error: "Tag not found" }, { status: 404 });
  }

  const existing = db
    .select()
    .from(linkFacets)
    .where(
      and(
        eq(linkFacets.linkId, linkId),
        eq(linkFacets.facetDefinitionId, tagDef.id)
      )
    )
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Tag not attached to this link" },
      { status: 404 }
    );
  }

  db.delete(linkFacets)
    .where(eq(linkFacets.id, existing.id))
    .run();

  db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} - 1` })
    .where(eq(facetDefinitions.id, tagDef.id))
    .run();

  return NextResponse.json({ deleted: true, tag: decodedTag });
}
