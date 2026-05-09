import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { executeFilterRules, enrichWithFacets, countFilterRules } from "@/lib/query-builder";
import type { FilterRules } from "@/types";

const TEMP_USER_ID = "dev-user";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);

  const collection = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

  if (!collection) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  const filterRules = collection.filterRules as FilterRules;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "1000"), 1000);
  const offset = parseInt(searchParams.get("offset") ?? "0");
  const countOnly = searchParams.get("count") === "true";

  if (countOnly) {
    const total = countFilterRules(filterRules);
    return NextResponse.json({ total });
  }

  const results = executeFilterRules(filterRules, limit, offset);
  const enriched = enrichWithFacets(results);
  const total = countFilterRules(filterRules);

  return NextResponse.json({ links: enriched, count: enriched.length, total });
}
