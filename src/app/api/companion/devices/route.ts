import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { cctvDevices, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { createDeviceSchema } from "@/modules/companion/models/companion.model";
import { toSafeDevice } from "@/modules/companion/services/companion.service";

export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await getDb();
    const rows = await db
        .select()
        .from(cctvDevices)
        .where(eq(cctvDevices.userId, user.id))
        .orderBy(desc(cctvDevices.createdAt));

    return NextResponse.json({ devices: rows.map(toSafeDevice) });
}

export async function POST(request: Request) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createDeviceSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            {
                error: "Invalid CCTV device configuration",
                details: parsed.error.flatten(),
            },
            { status: 400 },
        );
    }

    const db = await getDb();
    const now = new Date().toISOString();
    const record = {
        id: crypto.randomUUID(),
        userId: user.id,
        ...parsed.data,
        providerId: parsed.data.providerId ?? null,
        createdAt: now,
        updatedAt: now,
    };

    await db.insert(cctvDevices).values(record);
    return NextResponse.json({ device: toSafeDevice(record) }, { status: 201 });
}
