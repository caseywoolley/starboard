import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { linkFacets, links, facetDefinitions } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const link = db
    .select()
    .from(links)
    .where(eq(links.id, linkId))
    .get();

  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }

  const facetDef = db
    .select()
    .from(facetDefinitions)
    .where(eq(facetDefinitions.id, facetDefinitionId))
    .get();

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

  const attachment = db
    .insert(linkFacets)
    .values({
      linkId,
      facetDefinitionId,
      userId: TEMP_USER_ID,
      valueInterfaceId: valueInterfaceId ?? null,
      numericValue: numericValue ?? null,
      textContent: textContent ?? null,
      targetLinkId: targetLinkId ?? null,
    })
    .returning()
    .get();

  db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} + 1` })
    .where(eq(facetDefinitions.id, facetDefinitionId))
    .run();

  return NextResponse.json(attachment, { status: 201 });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: linkId } = await params;

  const attachments = db
    .select()
    .from(linkFacets)
    .where(eq(linkFacets.linkId, linkId))
    .all();

  return NextResponse.json({ facets: attachments });
}
