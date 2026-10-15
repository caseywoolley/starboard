import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { DELTA_SCHEMA_VERSION, getExtensionLinkToken } from "@/lib/delta-sync";
import { withDevice } from "@/lib/extension-route";

/** Cheap "anything changed since my token?" probe for the extension. */
export const GET = withDevice(async (_req, device) =>
  NextResponse.json(
    { schema: DELTA_SCHEMA_VERSION, token: await getExtensionLinkToken(db, device.userId) },
    { headers: { "Cache-Control": "no-store" } },
  ));
