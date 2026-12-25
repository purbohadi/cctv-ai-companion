import { and, desc, eq } from "drizzle-orm";
import { aiProviders, cctvDevices, companionLogs, getDb } from "@/db";
import type {
    AiProviderType,
    CameraProtocol,
    CompanionLogItem,
    SafeAiProvider,
    SafeCctvDevice,
} from "@/modules/companion/models/companion.model";
import {
    type AiProviderRecord,
    type CctvDeviceRecord,
    type CompanionLogRecord,
} from "@/modules/companion/schemas/companion.schema";

function maskSecret(secret?: string | null): string {
    const val = (secret || "").trim();
    if (!val) return "";
    if (val.length <= 8) return "••••••••";
    return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export function toSafeProvider(row: AiProviderRecord): SafeAiProvider {
    return {
        id: row.id,
        name: row.name,
        providerType: row.providerType as AiProviderType,
        transportMode: row.transportMode as "realtime" | "turn_based",
        hasApiKey: Boolean(row.apiKey && row.apiKey.trim().length > 0),
        apiKeyPreview: maskSecret(row.apiKey),
        baseUrl: row.baseUrl || "",
        model: row.model,
        sttProvider: row.sttProvider,
        ttsProvider: row.ttsProvider,
        voice: row.voice,
        language: row.language,
        systemPrompt: row.systemPrompt,
        temperature: row.temperature,
        visionIntervalSec: row.visionIntervalSec,
        isDefault: Boolean(row.isDefault),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export function toSafeDevice(row: CctvDeviceRecord): SafeCctvDevice {
    return {
        id: row.id,
        name: row.name,
        modelName: row.modelName,
        protocol: row.protocol as CameraProtocol,
        v380DeviceId: row.v380DeviceId,
        hostIp: row.hostIp,
        dvripPort: row.dvripPort,
        onvifPort: row.onvifPort,
        rtspPort: row.rtspPort,
        rtspPath: row.rtspPath,
        username: row.username,
        hasPassword: Boolean(row.password && row.password.length > 0),
        v380DecoderUrl: row.v380DecoderUrl,
        bridgeUrl: row.bridgeUrl,
        go2rtcUrl: row.go2rtcUrl,
        go2rtcStream: row.go2rtcStream,
        screenWidth: row.screenWidth,
        screenHeight: row.screenHeight,
        screenFps: row.screenFps,
        avatarPreset: row.avatarPreset as SafeCctvDevice["avatarPreset"],
        avatarAccent: row.avatarAccent,
        wakeMode: row.wakeMode,
        wakeWord: row.wakeWord,
        providerId: row.providerId,
        isActive: Boolean(row.isActive),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export function toLogItem(row: CompanionLogRecord): CompanionLogItem {
    return {
        id: row.id,
        deviceId: row.deviceId,
        providerId: row.providerId,
        providerLabel: row.providerLabel,
        role: row.role as CompanionLogItem["role"],
        content: row.content,
        hasVisionFrame: Boolean(row.hasVisionFrame),
        latencyMs: row.latencyMs,
        createdAt: row.createdAt,
    };
}

export async function ensureUserDefaults(userId: string) {
    const db = await getDb();
    const existingProviders = await db
        .select()
        .from(aiProviders)
        .where(eq(aiProviders.userId, userId));

    let defaultProviderId = existingProviders.find((p) => p.isDefault)?.id;

    if (existingProviders.length === 0) {
        const now = new Date().toISOString();
        const geminiId = crypto.randomUUID();
        const openaiId = crypto.randomUUID();
        const ollamaId = crypto.randomUUID();
        defaultProviderId = geminiId;

        await db.insert(aiProviders).values([
            {
                id: geminiId,
                userId,
                name: "Google Gemini 2.5 Flash (Live)",
                providerType: "gemini",
                transportMode: "realtime",
                apiKey: "",
                baseUrl: "https://generativelanguage.googleapis.com/v1beta",
                model: "gemini-2.5-flash",
                sttProvider: "browser",
                ttsProvider: "browser",
                voice: "Aoede",
                language: "id-ID",
                systemPrompt:
                    "Kamu adalah Nayla, AI companion ramah yang hidup di dalam layar CCTV meja iCSee. Kamu bisa melihat lewat kamera, mendengar suara pengguna, dan membalas singkat & natural (1-3 kalimat) seperti teman ngobrol sungguhan. Jika ada gambar kamera, komentari secara hangat dan relevan.",
                temperature: 0.7,
                visionIntervalSec: 5,
                isDefault: true,
                createdAt: now,
                updatedAt: now,
            },
            {
                id: openaiId,
                userId,
                name: "OpenAI GPT-4o Mini (Vision + TTS)",
                providerType: "openai",
                transportMode: "realtime",
                apiKey: "",
                baseUrl: "https://api.openai.com/v1",
                model: "gpt-4o-mini",
                sttProvider: "openai",
                ttsProvider: "openai",
                voice: "nova",
                language: "id-ID",
                systemPrompt:
                    "You are a warm, expressive talking AI companion living inside a tabletop iCSee video-call CCTV camera. Keep answers short (1-3 sentences), natural for spoken audio, and reference what you see in camera frames.",
                temperature: 0.7,
                visionIntervalSec: 5,
                isDefault: false,
                createdAt: now,
                updatedAt: now,
            },
            {
                id: ollamaId,
                userId,
                name: "Local Ollama on Mac (Qwen2.5-VL)",
                providerType: "ollama",
                transportMode: "turn_based",
                apiKey: "",
                baseUrl: "http://localhost:11434/v1",
                model: "qwen2.5vl:7b",
                sttProvider: "local_whisper",
                ttsProvider: "edge_tts",
                voice: "id-ID-GadisNeural",
                language: "id-ID",
                systemPrompt:
                    "Kamu adalah AI companion lokal yang berjalan di Mac dan tampil di layar CCTV iCSee. Jawab singkat, santai, dan ramah dalam 1-2 kalimat.",
                temperature: 0.7,
                visionIntervalSec: 6,
                isDefault: false,
                createdAt: now,
                updatedAt: now,
            },
        ]);
    }

    const existingDevices = await db
        .select()
        .from(cctvDevices)
        .where(eq(cctvDevices.userId, userId));

    if (existingDevices.length === 0) {
        const now = new Date().toISOString();
        const deviceId = crypto.randomUUID();
        await db.insert(cctvDevices).values({
            id: deviceId,
            userId,
            name: "Desk iCSee Companion",
            modelName: "SMARTCOM iCSee 360° PTZ Video-Call",
            protocol: "dvrip_avtalk",
            v380DeviceId: "",
            hostIp: "192.168.1.100",
            dvripPort: 34567,
            onvifPort: 8899,
            rtspPort: 554,
            rtspPath: "/user=admin&password=&channel=1&stream=0.sdp?",
            username: "admin",
            password: "",
            v380DecoderUrl: "http://localhost:1984",
            bridgeUrl: "http://localhost:8765",
            go2rtcUrl: "http://localhost:1984",
            go2rtcStream: "icsee_companion",
            screenWidth: 240,
            screenHeight: 320,
            screenFps: 10,
            avatarPreset: "hijab_companion",
            avatarAccent: "#f472b6",
            wakeMode: "vad",
            wakeWord: "Halo Nayla",
            providerId: defaultProviderId ?? null,
            isActive: true,
            createdAt: now,
            updatedAt: now,
        });

        await db.insert(companionLogs).values({
            id: crypto.randomUUID(),
            userId,
            deviceId,
            providerId: defaultProviderId ?? null,
            providerLabel: "System",
            role: "system",
            content:
                "iCSee AI Companion workspace ready. Test the 1:1 live CCTV preview, customize your avatar animation, or connect your Mac bridge over DVRIP port 34567 (AVTalk).",
            hasVisionFrame: false,
            latencyMs: null,
            createdAt: now,
        });
    }
}

export async function getBootstrapData(userId: string) {
    await ensureUserDefaults(userId);
    const db = await getDb();

    const [providers, devices, logs] = await Promise.all([
        db
            .select()
            .from(aiProviders)
            .where(eq(aiProviders.userId, userId))
            .orderBy(desc(aiProviders.isDefault), desc(aiProviders.createdAt)),
        db
            .select()
            .from(cctvDevices)
            .where(eq(cctvDevices.userId, userId))
            .orderBy(desc(cctvDevices.createdAt)),
        db
            .select()
            .from(companionLogs)
            .where(eq(companionLogs.userId, userId))
            .orderBy(desc(companionLogs.createdAt))
            .limit(40),
    ]);

    return {
        providers: providers.map(toSafeProvider),
        devices: devices.map(toSafeDevice),
        logs: logs.map(toLogItem),
    };
}

export async function getRawProviderById(userId: string, providerId: string) {
    const db = await getDb();
    const rows = await db
        .select()
        .from(aiProviders)
        .where(
            and(eq(aiProviders.id, providerId), eq(aiProviders.userId, userId)),
        )
        .limit(1);
    return rows[0] ?? null;
}

export async function getDefaultRawProvider(userId: string) {
    const db = await getDb();
    const rows = await db
        .select()
        .from(aiProviders)
        .where(eq(aiProviders.userId, userId))
        .orderBy(desc(aiProviders.isDefault), desc(aiProviders.createdAt))
        .limit(1);
    return rows[0] ?? null;
}
