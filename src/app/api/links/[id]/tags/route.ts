import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: linkId } = await params;
  const body = await request.json();
  const { tagName } = body;

  if (!tagName || typeof tagName !== "string") {
    return NextResponse.json(
      { error: "tagName is required" },
      { status: 400 }
    );
  }

  const link = await db
    .select()
    .from(links)
    .where(and(eq(links.id, linkId), eq(links.userId, userId)))
    .execute().then((rows) => rows[0]);

  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  let tagDef = await db
    .select()
    .from(facetDefinitions)
    .where(
      and(
        eq(facetDefinitions.userId, userId),
        eq(facetDefinitions.name, tagName),
        eq(facetDefinitions.type, "tag")
      )
    )
    .execute().then((rows) => rows[0]);

  if (!tagDef) {
    tagDef = await db
      .insert(facetDefinitions)
      .values({
        userId,
        name: tagName,
        type: "tag",
      })
      .returning()
      .execute().then((rows) => rows[0]);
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

  if (existing) {
    return NextResponse.json(
      { error: "Tag already attached to this link" },
      { status: 409 }
    );
  }

  const attachment = await db
    .insert(linkFacets)
    .values({
      linkId,
      facetDefinitionId: tagDef.id,
      userId,
    })
    .returning()
    .execute().then((rows) => rows[0]);

  await db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} + 1` })
    .where(eq(facetDefinitions.id, tagDef.id))
    .execute();

  return NextResponse.json(
    {
      attachment,
      facetDef: { id: tagDef.id, name: tagDef.name, type: tagDef.type, color: tagDef.color ?? null },
    },
    { status: 201 }
  );
}