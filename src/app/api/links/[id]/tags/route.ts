import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: linkId } = await params;
  const body = await request.json();
  const { tagName } = body;

  if (!tagName || typeof tagName !== "string") {
    return NextResponse.json(
      { error: "tagName is required" },
      { status: 400 }
    );
  }

  const link = db
    .select()
    .from(links)
    .where(and(eq(links.id, linkId), eq(links.userId, TEMP_USER_ID)))
    .get();

  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  let tagDef = db
    .select()
    .from(facetDefinitions)
    .where(
      and(
        eq(facetDefinitions.userId, TEMP_USER_ID),
        eq(facetDefinitions.name, tagName),
        eq(facetDefinitions.type, "tag")
      )
    )
    .get();

  if (!tagDef) {
    tagDef = db
      .insert(facetDefinitions)
      .values({
        userId: TEMP_USER_ID,
        name: tagName,
        type: "tag",
      })
      .returning()
      .get();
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

  if (existing) {
    return NextResponse.json(
      { error: "Tag already attached to this link" },
      { status: 409 }
    );
  }

  const attachment = db
    .insert(linkFacets)
    .values({
      linkId,
      facetDefinitionId: tagDef.id,
      userId: TEMP_USER_ID,
    })
    .returning()
    .get();

  db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} + 1` })
    .where(eq(facetDefinitions.id, tagDef.id))
    .run();

  return NextResponse.json(
    {
      attachment,
      facetDef: { id: tagDef.id, name: tagDef.name, type: tagDef.type, color: tagDef.color ?? null },
    },
    { status: 201 }
  );
}
