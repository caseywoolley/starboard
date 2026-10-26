import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { valueInterfaces, valueInterfaceOptions } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const iface = await db
    .select()
    .from(valueInterfaces)
    .where(eq(valueInterfaces.id, id))
    .execute().then((rows) => rows[0]);

  if (!iface) {
    return NextResponse.json(
      { error: "Value interface not found" },
      { status: 404 }
    );
  }

  const options = await db
    .select()
    .from(valueInterfaceOptions)
    .where(eq(valueInterfaceOptions.valueInterfaceId, id))
    .execute();

  return NextResponse.json({ ...iface, options });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const existing = await db
    .select()
    .from(valueInterfaces)
    .where(
      and(eq(valueInterfaces.id, id), eq(valueInterfaces.userId, userId))
    )
    .execute().then((rows) => rows[0]);

  if (!existing) {
    return NextResponse.json(
      { error: "Value interface not found or not owned by you" },
      { status: 404 }
    );
  }

  await db
    .delete(valueInterfaces)
    .where(
      and(eq(valueInterfaces.id, id), eq(valueInterfaces.userId, userId))
    )
    .execute();

  return NextResponse.json({ deleted: true });
}