import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { getAuthUserId } from "@/lib/current-user";
import { revokeDevice } from "@/lib/extension-server";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initializeDatabase();
  const { id } = await params;
  if (!(await revokeDevice(db, userId, id))) return NextResponse.json({ error: "Device not found" }, { status: 404 });
  return NextResponse.json({ revoked: true });
}
