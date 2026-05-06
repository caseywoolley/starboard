import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { userSettings } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET() {
  let settings = db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .get();

  if (!settings) {
    settings = db
      .insert(userSettings)
      .values({ userId: TEMP_USER_ID })
      .returning()
      .get();
  }

  return NextResponse.json(settings);
}

export async function PATCH(request: NextRequest) {
  const body = await request.json();

  let existing = db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .get();

  if (!existing) {
    existing = db
      .insert(userSettings)
      .values({ userId: TEMP_USER_ID })
      .returning()
      .get();
  }

  const updates: Record<string, unknown> = {};
  const allowedFields = [
    "backgroundImage",
    "backgroundOverlayOpacity",
    "gridColumns",
    "theme",
    "glassOpacity",
    "glassBlur",
    "glassShadow",
  ] as const;

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates[field] = body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  const updated = db
    .update(userSettings)
    .set({
      ...updates,
      updatedAt: sql`(unixepoch())`,
    })
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .returning()
    .get();

  return NextResponse.json(updated);
}
