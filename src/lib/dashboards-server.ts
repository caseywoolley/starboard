import { and, eq, isNull, sql } from "drizzle-orm";
import type { StarboardDb } from "@/lib/db";
import { smartCollections, userSettings } from "@/db/schema";
import { migrateBoard, type Dashboard, type GridBox } from "@/lib/dashboards";

/**
 * One-time move of a user's legacy scrolling board onto fixed dashboard pages.
 * Runs on preload; a no-op once `user_settings.dashboards` is set. The
 * conditional UPDATE makes concurrent preloads (two tabs) migrate only once.
 */
export async function ensureDashboards(
  database: StarboardDb,
  userId: string,
  cards: Array<{ id: string; layoutPosition: unknown }>,
): Promise<{ dashboards: Dashboard[]; placements: Record<string, { dashboardId: string; layoutPosition: GridBox }> } | null> {
  const plan = migrateBoard(cards.map((c) => ({ id: c.id, layoutPosition: (c.layoutPosition as GridBox | null) ?? null })));
  return database.transaction(async (tx) => {
    // Bound how long this can hold row locks if the instance stalls mid-transaction.
    await tx.execute(sql`SET LOCAL statement_timeout = '10s'`);
    await tx.execute(sql`SET LOCAL idle_in_transaction_session_timeout = '10s'`);
    await tx.insert(userSettings).values({ userId }).onConflictDoNothing().execute();
    const claimed = await tx
      .update(userSettings)
      .set({ dashboards: plan.dashboards, updatedAt: sql`now()` })
      .where(and(eq(userSettings.userId, userId), isNull(userSettings.dashboards)))
      .returning({ id: userSettings.id })
      .execute();
    if (claimed.length === 0) return null;
    for (const [id, p] of Object.entries(plan.placements)) {
      await tx
        .update(smartCollections)
        .set({ dashboardId: p.dashboardId, layoutPosition: p.layoutPosition })
        .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, userId)))
        .execute();
    }
    return plan;
  });
}
