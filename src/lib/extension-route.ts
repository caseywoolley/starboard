import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { authenticateDevice, type ExtensionDevice } from "@/lib/extension-server";

/** Wraps an extension route that authenticates with a per-device bearer token
 *  instead of a Clerk session. */
export function withDevice(handler: (req: NextRequest, device: ExtensionDevice) => Promise<Response>) {
  return async (req: NextRequest) => {
    await initializeDatabase();
    const device = await authenticateDevice(db, req.headers.get("authorization"));
    if (!device) return NextResponse.json({ error: "Invalid or revoked extension token" }, { status: 401 });
    return handler(req, device);
  };
}

export async function readJson<T>(req: NextRequest): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
