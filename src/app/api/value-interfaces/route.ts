import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { valueInterfaces, valueInterfaceOptions } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";
import { SYSTEM_USER_ID } from "@/lib/db";

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const { name, options, isPublic } = body;

  if (!name || !options || !Array.isArray(options) || options.length < 2) {
    return NextResponse.json(
      { error: "name and options (array of at least 2) are required" },
      { status: 400 }
    );
  }

  for (const opt of options) {
    if (!opt.label || !opt.icon || opt.value === undefined) {
      return NextResponse.json(
        { error: "Each option requires label, icon, and value" },
        { status: 400 }
      );
    }
    if (opt.value < -100 || opt.value > 100) {
      return NextResponse.json(
        { error: "Option values must be between -100 and 100" },
        { status: 400 }
      );
    }
  }

  const iface = await db
    .insert(valueInterfaces)
    .values({
      userId,
      name,
      isPublic: isPublic ?? false,
    })
    .returning()
    .execute().then((rows) => rows[0]);

  const insertedOptions = [];
  for (const [idx, opt] of options.entries()) {
    insertedOptions.push(
      await db
        .insert(valueInterfaceOptions)
        .values({
          valueInterfaceId: iface.id,
          label: opt.label,
          icon: opt.icon,
          value: opt.value,
          sortOrder: idx + 1,
        })
        .returning()
        .execute()
        .then((rows) => rows[0])
    );
  }

  return NextResponse.json(
    { ...iface, options: insertedOptions },
    { status: 201 }
  );
}

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const interfaces = await db
    .select()
    .from(valueInterfaces)
    .where(
      or(
        eq(valueInterfaces.userId, userId),
        eq(valueInterfaces.userId, SYSTEM_USER_ID),
        eq(valueInterfaces.isPublic, true)
      )
    )
    .execute();

  const withOptions = await Promise.all(
    interfaces.map(async (iface) => {
      const options = await db
        .select()
        .from(valueInterfaceOptions)
        .where(eq(valueInterfaceOptions.valueInterfaceId, iface.id))
        .execute();
      return { ...iface, options };
    })
  );

  return NextResponse.json({ valueInterfaces: withOptions });
}