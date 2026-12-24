import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { companionLogs, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { toLogItem } from "@/modules/companion/services/companion.service";

export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await getDb();
    const rows = await db
        .select()
        .from(companionLogs)
        .where(eq(companionLogs.userId, user.id))
        .orderBy(desc(companionLogs.createdAt))
        .limit(80);

    return NextResponse.json({ logs: rows.map(toLogItem) });
}

export async function DELETE() {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await getDb();
    await db
        .delete(companionLogs)
        .where(eq(companionLogs.userId, user.id));

    return NextResponse.json({ ok: true });
}
