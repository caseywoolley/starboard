import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { links } from "@/db/schema";
import { sql, eq, and, inArray } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "1000"), 1000);

  if (!query || query.trim().length === 0) {
    return NextResponse.json(
      { error: "Search query 'q' is required" },
      { status: 400 }
    );
  }

  const ftsResults = db.all<{ id: string; rank: number }>(
    sql`SELECT links.id, rank
        FROM links_fts
        JOIN links ON links.rowid = links_fts.rowid
        WHERE links_fts MATCH ${query}
          AND links.user_id = ${TEMP_USER_ID}
        ORDER BY rank
        LIMIT ${limit}`
  );

  if (ftsResults.length === 0) {
    return NextResponse.json({ links: [], count: 0 });
  }

  const ids = ftsResults.map((r) => r.id);

  const results = db
    .select()
    .from(links)
    .where(and(eq(links.userId, TEMP_USER_ID), inArray(links.id, ids)))
    .all();

  const ranked = ids.map((id) => results.find((r) => r.id === id)).filter(Boolean);

  return NextResponse.json({ links: ranked, count: ranked.length });
}
