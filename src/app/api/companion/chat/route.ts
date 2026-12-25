import { NextResponse } from "next/server";
import { companionLogs, getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { companionChatSchema } from "@/modules/companion/models/companion.model";
import { generateCompanionReply } from "@/modules/companion/services/ai-provider.service";
import {
    getDefaultRawProvider,
    getRawProviderById,
    toLogItem,
} from "@/modules/companion/services/companion.service";

export async function POST(request: Request) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = companionChatSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: "Invalid chat request", details: parsed.error.flatten() },
            { status: 400 },
        );
    }

    const { deviceId, providerId, message, imageBase64, history, wantTts } =
        parsed.data;

    const provider = providerId
        ? await getRawProviderById(user.id, providerId)
        : await getDefaultRawProvider(user.id);

    if (!provider) {
        return NextResponse.json(
            {
                error: "No AI provider configured yet. Please add a provider in AI Providers.",
            },
            { status: 400 },
        );
    }

    try {
        const result = await generateCompanionReply({
            provider,
            message,
            history,
            imageBase64,
            wantTts,
        });

        const db = await getDb();
        const userNow = new Date().toISOString();
        const assistantNow = new Date(Date.now() + 1).toISOString();

        const userLog = {
            id: crypto.randomUUID(),
            userId: user.id,
            deviceId: deviceId ?? null,
            providerId: provider.id,
            providerLabel: result.providerLabel,
            role: "user",
            content: message,
            hasVisionFrame: Boolean(imageBase64),
            latencyMs: null,
            createdAt: userNow,
        };

        const assistantLog = {
            id: crypto.randomUUID(),
            userId: user.id,
            deviceId: deviceId ?? null,
            providerId: provider.id,
            providerLabel: result.providerLabel,
            role: "assistant",
            content: result.reply,
            hasVisionFrame: Boolean(imageBase64),
            latencyMs: result.latencyMs,
            createdAt: assistantNow,
        };

        await db.insert(companionLogs).values([userLog, assistantLog]);

        return NextResponse.json({
            ...result,
            logs: [toLogItem(assistantLog), toLogItem(userLog)],
        });
    } catch (error) {
        const messageText =
            error instanceof Error
                ? error.message
                : "AI provider request failed";
        return NextResponse.json({ error: messageText }, { status: 502 });
    }
}
