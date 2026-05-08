import { NextRequest, NextResponse } from "next/server";
import { executeFilterRules, enrichWithFacets } from "@/lib/query-builder";
import type { FilterRules } from "@/types";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { filterRules, limit = 50, offset = 0, totalCount = false } = body as { filterRules: FilterRules; limit?: number; offset?: number; totalCount?: boolean };

  if (!filterRules) {
    return NextResponse.json(
      { error: "filterRules is required" },
      { status: 400 }
    );
  }

  const total = totalCount ? executeFilterRules(filterRules, 100000, 0).length : undefined;
  const results = executeFilterRules(filterRules, limit, offset);
  const enriched = enrichWithFacets(results);
  return NextResponse.json({ links: enriched, count: enriched.length, total });
}
