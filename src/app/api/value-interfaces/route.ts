import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { valueInterfaces, valueInterfaceOptions } from "@/db/schema";
import { eq, or } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";
const SYSTEM_USER_ID = "system";

export async function POST(request: NextRequest) {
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

  const iface = db
    .insert(valueInterfaces)
    .values({
      userId: TEMP_USER_ID,
      name,
      isPublic: isPublic ?? false,
    })
    .returning()
    .get();

  const insertedOptions = options.map(
    (opt: { label: string; icon: string; value: number }, idx: number) =>
      db
        .insert(valueInterfaceOptions)
        .values({
          valueInterfaceId: iface.id,
          label: opt.label,
          icon: opt.icon,
          value: opt.value,
          sortOrder: idx + 1,
        })
        .returning()
        .get()
  );

  return NextResponse.json(
    { ...iface, options: insertedOptions },
    { status: 201 }
  );
}

export async function GET() {
  const interfaces = db
    .select()
    .from(valueInterfaces)
    .where(
      or(
        eq(valueInterfaces.userId, TEMP_USER_ID),
        eq(valueInterfaces.userId, SYSTEM_USER_ID),
        eq(valueInterfaces.isPublic, true)
      )
    )
    .all();

  const withOptions = interfaces.map((iface) => {
    const options = db
      .select()
      .from(valueInterfaceOptions)
      .where(eq(valueInterfaceOptions.valueInterfaceId, iface.id))
      .all();
    return { ...iface, options };
  });

  return NextResponse.json({ valueInterfaces: withOptions });
}
