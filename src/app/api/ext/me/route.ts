import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { revokeDevice } from "@/lib/extension-server";
import { withDevice } from "@/lib/extension-route";

export const GET = withDevice(async (_req, device) => NextResponse.json({ deviceId: device.id, name: device.name }));

export const DELETE = withDevice(async (_req, device) => {
  await revokeDevice(db, device.userId, device.id);
  return NextResponse.json({ revoked: true });
});
