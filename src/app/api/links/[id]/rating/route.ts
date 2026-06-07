import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";
const RATING_SCALE = 20;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: linkId } = await params;
  const body = await request.json();
  const rating = body.rating;

  if (rating === undefined || rating < 0 || rating > 5) {
    return NextResponse.json(
      { error: "rating must be between 0 and 5" },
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

  let ratingFacetDef = db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.userId, TEMP_USER_ID), eq(facetDefinitions.type, "rating")))
    .get();

  if (!ratingFacetDef) {
    ratingFacetDef = db
      .insert(facetDefinitions)
      .values({
        userId: TEMP_USER_ID,
        name: "Starmarks Rating",
        type: "rating",
      })
      .returning()
      .get();
  }

  if (rating === 0) {
    const existing = db
      .select()
      .from(linkFacets)
      .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, ratingFacetDef.id)))
      .get();
    if (existing) {
      db.delete(linkFacets).where(eq(linkFacets.id, existing.id)).run();
    }
  } else {
    const existing = db
      .select()
      .from(linkFacets)
      .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, ratingFacetDef.id)))
      .get();

    if (existing) {
      db.update(linkFacets)
        .set({ numericValue: rating * RATING_SCALE, updatedAt: sql`(unixepoch())` })
        .where(eq(linkFacets.id, existing.id))
        .run();
    } else {
      db.insert(linkFacets)
        .values({
          linkId,
          facetDefinitionId: ratingFacetDef.id,
          userId: TEMP_USER_ID,
          numericValue: rating * RATING_SCALE,
        })
        .run();
    }
  }

  return NextResponse.json({ rating });
}
