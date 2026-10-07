import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { userSettings } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // Idempotent schema bootstrap (CREATE ... IF NOT EXISTS). On Vercel the
    // instrumentation register() may not have run in this process yet, and
    // without it the first SELECT throws "relation does not exist" (42P01).
    await initializeDatabase();

    let settings = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .execute().then((rows) => rows[0]);

    if (!settings) {
      settings = await db
        .insert(userSettings)
        .values({ userId })
        .returning()
        .execute().then((rows) => rows[0]);
    }

    return NextResponse.json(settings);
  } catch (err) {
    console.error("[/api/settings GET] error:", err);
    return NextResponse.json(
      { error: "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await initializeDatabase();
    const body = await request.json();

    let existing = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .execute().then((rows) => rows[0]);

    if (!existing) {
      existing = await db
        .insert(userSettings)
        .values({ userId })
        .returning()
        .execute().then((rows) => rows[0]);
    }

    const updates: Record<string, unknown> = {};
    const allowedFields = [
      "backgroundImage",
      "backgroundOverlayOpacity",
      "backgroundBlur",
      "backgroundTintColor",
      "backgroundTintStrength",
      "gridColumns",
      "theme",
      "glassOpacity",
      "glassBlur",
      "glassShadow",
      "dashboards",
    ] as const;

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates[field] = body[field];
      }
    }
    if (updates.dashboards !== undefined) {
      const pages = Array.isArray(updates.dashboards) ? updates.dashboards : [];
      const clean = pages
        .filter((d: unknown): d is { id: string; name: string } =>
          !!d && typeof (d as { id?: unknown }).id === "string" && typeof (d as { name?: unknown }).name === "string")
        .map((d) => ({ id: d.id.slice(0, 64), name: d.name.trim().slice(0, 60) || "Untitled" }));
      if (clean.length === 0) return NextResponse.json({ error: "dashboards must list at least one page" }, { status: 400 });
      updates.dashboards = clean;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(existing);
    }

    const updated = await db
      .update(userSettings)
      .set({
        ...updates,
        updatedAt: sql`now()`,
      })
      .where(eq(userSettings.userId, userId))
      .returning()
      .execute().then((rows) => rows[0]);

    return NextResponse.json(updated);
  } catch (err) {
    console.error("[/api/settings PATCH] error:", err);
    // Always return valid JSON so the client can handle it
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 }
    );
  }
}