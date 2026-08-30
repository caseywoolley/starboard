import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { linkFacets, links, facetDefinitions } from "@/db/schema";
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
  const { facetDefinitionId, valueInterfaceId, numericValue, textContent, targetLinkId } =
    body;

  if (!facetDefinitionId) {
    return NextResponse.json(
      { error: "facetDefinitionId is required" },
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

  const facetDef = await db
    .select()
    .from(facetDefinitions)
    .where(eq(facetDefinitions.id, facetDefinitionId))
    .execute().then((rows) => rows[0]);

  if (!facetDef) {
    return NextResponse.json(
      { error: "Facet definition not found" },
      { status: 404 }
    );
  }

  if (numericValue !== undefined && (numericValue < -100 || numericValue > 100)) {
    return NextResponse.json(
      { error: "numericValue must be between -100 and 100" },
      { status: 400 }
    );
  }

  const attachment = await db
    .insert(linkFacets)
    .values({
      linkId,
      facetDefinitionId,
      userId,
      valueInterfaceId: valueInterfaceId ?? null,
      numericValue: numericValue ?? null,
      textContent: textContent ?? null,
      targetLinkId: targetLinkId ?? null,
    })
    .returning()
    .execute().then((rows) => rows[0]);

  await db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} + 1` })
    .where(eq(facetDefinitions.id, facetDefinitionId))
    .execute();

  return NextResponse.json(attachment, { status: 201 });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: linkId } = await params;

  const attachments = await db
    .select()
    .from(linkFacets)
    .where(eq(linkFacets.linkId, linkId))
    .execute();

  return NextResponse.json({ facets: attachments });
}