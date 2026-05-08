import { NextRequest, NextResponse } from "next/server";
import { executeFilterRules, enrichWithFacets } from "@/lib/query-builder";
import type { FilterRules } from "@/types";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { filterRules } = body as { filterRules: FilterRules };

  if (!filterRules) {
    return NextResponse.json(
      { error: "filterRules is required" },
      { status: 400 }
    );
  }

  const results = executeFilterRules(filterRules);
  const enriched = enrichWithFacets(results);
  return NextResponse.json({ links: enriched, count: enriched.length });
}
