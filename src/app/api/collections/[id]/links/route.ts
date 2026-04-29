import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { executeFilterRules } from "@/lib/query-builder";
import type { FilterRules } from "@/types";

const TEMP_USER_ID = "dev-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const collection = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

  if (!collection) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  const filterRules = collection.filterRules as FilterRules;
  const results = executeFilterRules(filterRules);

  return NextResponse.json({ links: results, count: results.length });
}
