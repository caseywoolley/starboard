import { NextRequest, NextResponse } from "next/server";
import { executeFilterRules, enrichWithFacets, countFilterRules } from "@/lib/query-builder";
import type { FilterRules } from "@/types";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { filterRules, limit = 1000, offset = 0, totalCount = false } = body as { filterRules: FilterRules; limit?: number; offset?: number; totalCount?: boolean };

  if (!filterRules) {
    return NextResponse.json(
      { error: "filterRules is required" },
      { status: 400 }
    );
  }

  const total = totalCount ? countFilterRules(filterRules) : undefined;
  const results = executeFilterRules(filterRules, limit, offset);
  const enriched = enrichWithFacets(results);
  return NextResponse.json({ links: enriched, count: enriched.length, total });
}
