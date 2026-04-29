import { NextRequest, NextResponse } from "next/server";
import { executeFilterRules } from "@/lib/query-builder";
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
  return NextResponse.json({ links: results, count: results.length });
}
