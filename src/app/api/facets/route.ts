import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { facetDefinitions } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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

  const existing = await db
    .select()
    .from(facetDefinitions)
    .where(
      and(eq(facetDefinitions.userId, userId), eq(facetDefinitions.name, name))
    )
    .execute().then((rows) => rows[0]);

  if (existing) {
    return NextResponse.json(
      { error: "Facet with this name already exists", facet: existing },
      { status: 409 }
    );
  }

  const facet = await db
    .insert(facetDefinitions)
    .values({
      userId,
      name,
      type,
      defaultValueInterfaceId: defaultValueInterfaceId ?? null,
      color: color ?? null,
      icon: icon ?? null,
      description: description ?? null,
      isPublic: isPublic ?? false,
    })
    .returning()
    .execute().then((rows) => rows[0]);

  return NextResponse.json(facet, { status: 201 });
}

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const facets = await db
    .select()
    .from(facetDefinitions)
    .where(eq(facetDefinitions.userId, userId))
    .orderBy(desc(facetDefinitions.useCount))
    .execute();

  return NextResponse.json(facets);
}