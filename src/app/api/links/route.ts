import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/db/schema";
import { eq, desc, and, like } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { url, title, description, source, isPublic } = body;

  if (!url || !title) {
    return NextResponse.json(
      { error: "url and title are required" },
      { status: 400 }
    );
  }

  const existing = db
    .select()
    .from(links)
    .where(and(eq(links.userId, TEMP_USER_ID), eq(links.url, url)))
    .get();

  if (existing) {
    return NextResponse.json(
      { error: "Link already exists", link: existing },
      { status: 409 }
    );
  }

  const link = db
    .insert(links)
    .values({
      userId: TEMP_USER_ID,
      url,
      title,
      description: description ?? null,
      source: source ?? "manual",
      isPublic: isPublic ?? false,
    })
    .returning()
    .get();

  return NextResponse.json(link, { status: 201 });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("q");
  const source = searchParams.get("source");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "1000"), 1000);
  const offset = parseInt(searchParams.get("offset") ?? "0");

  const conditions = [eq(links.userId, TEMP_USER_ID)];

  if (source) {
    conditions.push(eq(links.source, source as typeof links.source.enumValues[number]));
  }

  if (search) {
    conditions.push(like(links.title, `%${search}%`));
  }

  const results = db
    .select()
    .from(links)
    .where(and(...conditions))
    .orderBy(desc(links.capturedAt))
    .limit(limit)
    .offset(offset)
    .all();

  return NextResponse.json({ links: results, count: results.length });
}
