import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

const RATING_SCALE = 20;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: linkId } = await params;
  const body = await request.json();
  const rating = body.rating;

  if (rating === undefined || rating < 0 || rating > 5) {
    return NextResponse.json(
      { error: "rating must be between 0 and 5" },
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

  let ratingFacetDef = await db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.userId, userId), eq(facetDefinitions.type, "rating")))
    .execute().then((rows) => rows[0]);

  if (!ratingFacetDef) {
    ratingFacetDef = await db
      .insert(facetDefinitions)
      .values({
        userId,
        name: "Starmarks Rating",
        type: "rating",
      })
      .returning()
      .execute().then((rows) => rows[0]);
  }

  if (rating === 0) {
    const existing = await db
      .select()
      .from(linkFacets)
      .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, ratingFacetDef.id)))
      .execute().then((rows) => rows[0]);
    if (existing) {
      await db.delete(linkFacets).where(eq(linkFacets.id, existing.id)).execute();
    }
  } else {
    const existing = await db
      .select()
      .from(linkFacets)
      .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, ratingFacetDef.id)))
      .execute().then((rows) => rows[0]);

    if (existing) {
      await db.update(linkFacets)
        .set({ numericValue: rating * RATING_SCALE, updatedAt: sql`now()` })
        .where(eq(linkFacets.id, existing.id))
        .execute();
    } else {
      await db.insert(linkFacets)
        .values({
          linkId,
          facetDefinitionId: ratingFacetDef.id,
          userId,
          numericValue: rating * RATING_SCALE,
        })
        .execute();
    }
  }

  return NextResponse.json({ rating });
}