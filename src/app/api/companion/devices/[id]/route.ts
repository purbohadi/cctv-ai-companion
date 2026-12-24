import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { cctvDevices, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { updateDeviceSchema } from "@/modules/companion/models/companion.model";
import { toSafeDevice } from "@/modules/companion/services/companion.service";

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const db = await getDb();
    const existingRows = await db
        .select()
        .from(cctvDevices)
        .where(and(eq(cctvDevices.id, id), eq(cctvDevices.userId, user.id)))
        .limit(1);
    const existing = existingRows[0];

    if (!existing) {
        return NextResponse.json(
            { error: "Device not found" },
            { status: 404 },
        );
    }

    const body = await request.json();
    const parsed = updateDeviceSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: "Invalid update payload", details: parsed.error.flatten() },
            { status: 400 },
        );
    }

    const now = new Date().toISOString();
    const nextPassword =
        parsed.data.password !== undefined && parsed.data.password !== ""
            ? parsed.data.password
            : existing.password;

    await db
        .update(cctvDevices)
        .set({
            ...parsed.data,
            password: nextPassword,
            updatedAt: now,
        })
        .where(and(eq(cctvDevices.id, id), eq(cctvDevices.userId, user.id)));

    const refreshedRows = await db
        .select()
        .from(cctvDevices)
        .where(and(eq(cctvDevices.id, id), eq(cctvDevices.userId, user.id)))
        .limit(1);

    return NextResponse.json({
        device: refreshedRows[0] ? toSafeDevice(refreshedRows[0]) : null,
    });
}

export async function DELETE(
    _request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const db = await getDb();
    await db
        .delete(cctvDevices)
        .where(and(eq(cctvDevices.id, id), eq(cctvDevices.userId, user.id)));

    return NextResponse.json({ ok: true });
}
