import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { valueInterfaces, valueInterfaceOptions } from "@/db/schema";
import { eq, and } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const iface = db
    .select()
    .from(valueInterfaces)
    .where(eq(valueInterfaces.id, id))
    .get();

  if (!iface) {
    return NextResponse.json(
      { error: "Value interface not found" },
      { status: 404 }
    );
  }

  const options = db
    .select()
    .from(valueInterfaceOptions)
    .where(eq(valueInterfaceOptions.valueInterfaceId, id))
    .all();

  return NextResponse.json({ ...iface, options });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const existing = db
    .select()
    .from(valueInterfaces)
    .where(
      and(eq(valueInterfaces.id, id), eq(valueInterfaces.userId, TEMP_USER_ID))
    )
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Value interface not found or not owned by you" },
      { status: 404 }
    );
  }

  db.delete(valueInterfaces)
    .where(
      and(eq(valueInterfaces.id, id), eq(valueInterfaces.userId, TEMP_USER_ID))
    )
    .run();

  return NextResponse.json({ deleted: true });
}
