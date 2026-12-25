import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { aiProviders, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { updateProviderSchema } from "@/modules/companion/models/companion.model";
import {
    getRawProviderById,
    toSafeProvider,
} from "@/modules/companion/services/companion.service";

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await getRawProviderById(user.id, id);
    if (!existing) {
        return NextResponse.json(
            { error: "Provider not found" },
            { status: 404 },
        );
    }

    const body = await request.json();
    const parsed = updateProviderSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: "Invalid update payload", details: parsed.error.flatten() },
            { status: 400 },
        );
    }

    const db = await getDb();
    const now = new Date().toISOString();

    if (parsed.data.isDefault) {
        await db
            .update(aiProviders)
            .set({ isDefault: false, updatedAt: now })
            .where(eq(aiProviders.userId, user.id));
    }

    const nextApiKey =
        parsed.data.apiKey !== undefined && parsed.data.apiKey.trim() !== ""
            ? parsed.data.apiKey.trim()
            : existing.apiKey;

    const updatedValues = {
        ...parsed.data,
        apiKey: nextApiKey,
        updatedAt: now,
    };

    await db
        .update(aiProviders)
        .set(updatedValues)
        .where(and(eq(aiProviders.id, id), eq(aiProviders.userId, user.id)));

    const refreshed = await getRawProviderById(user.id, id);
    return NextResponse.json({
        provider: refreshed ? toSafeProvider(refreshed) : null,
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
        .delete(aiProviders)
        .where(and(eq(aiProviders.id, id), eq(aiProviders.userId, user.id)));

    return NextResponse.json({ ok: true });
}
