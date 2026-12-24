import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { aiProviders, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { createProviderSchema } from "@/modules/companion/models/companion.model";
import { toSafeProvider } from "@/modules/companion/services/companion.service";

export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await getDb();
    const rows = await db
        .select()
        .from(aiProviders)
        .where(eq(aiProviders.userId, user.id))
        .orderBy(desc(aiProviders.isDefault), desc(aiProviders.createdAt));

    return NextResponse.json({ providers: rows.map(toSafeProvider) });
}

export async function POST(request: Request) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createProviderSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            {
                error: "Invalid provider configuration",
                details: parsed.error.flatten(),
            },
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

    const id = crypto.randomUUID();
    const record = {
        id,
        userId: user.id,
        ...parsed.data,
        createdAt: now,
        updatedAt: now,
    };

    await db.insert(aiProviders).values(record);

    return NextResponse.json(
        { provider: toSafeProvider(record) },
        { status: 201 },
    );
}
