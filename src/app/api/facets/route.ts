import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { facetDefinitions } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { name, type, defaultValueInterfaceId, color, icon, description, isPublic } = body;

  if (!name || !type) {
    return NextResponse.json(
      { error: "name and type are required" },
      { status: 400 }
    );
  }

  const validTypes = ["rating", "tag", "text", "rating_text", "link"];
  if (!validTypes.includes(type)) {
    return NextResponse.json(
      { error: `type must be one of: ${validTypes.join(", ")}` },
      { status: 400 }
    );
  }

  const existing = db
    .select()
    .from(facetDefinitions)
    .where(
      and(eq(facetDefinitions.userId, TEMP_USER_ID), eq(facetDefinitions.name, name))
    )
    .get();

  if (existing) {
    return NextResponse.json(
      { error: "Facet with this name already exists", facet: existing },
      { status: 409 }
    );
  }

  const facet = db
    .insert(facetDefinitions)
    .values({
      userId: TEMP_USER_ID,
      name,
      type,
      defaultValueInterfaceId: defaultValueInterfaceId ?? null,
      color: color ?? null,
      icon: icon ?? null,
      description: description ?? null,
      isPublic: isPublic ?? false,
    })
    .returning()
    .get();

  return NextResponse.json(facet, { status: 201 });
}

export async function GET() {
  const facets = db
    .select()
    .from(facetDefinitions)
    .where(eq(facetDefinitions.userId, TEMP_USER_ID))
    .orderBy(desc(facetDefinitions.useCount))
    .all();

  return NextResponse.json({ facets });
}
