import {
    type AiProviderType,
    type CompanionEmotionState,
    PROVIDER_CATALOG,
} from "@/modules/companion/models/companion.model";
import type { AiProviderRecord } from "@/modules/companion/schemas/companion.schema";

export interface CompanionChatTurn {
    role: "user" | "assistant";
    content: string;
}

export interface CompanionReplyResult {
    reply: string;
    emotion: CompanionEmotionState;
    latencyMs: number;
    providerLabel: string;
    isDemo: boolean;
    audioBase64?: string;
    audioMimeType?: string;
}

function stripDataUrlPrefix(dataUrl: string): {
    mimeType: string;
    data: string;
} {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
        return { mimeType: match[1], data: match[2] };
    }
    return { mimeType: "image/jpeg", data: dataUrl };
}

function extractEmotionAndCleanReply(
    rawReply: string,
    userMessage = "",
): { reply: string; emotion: CompanionEmotionState } {
    let reply = rawReply.trim();
    let explicitEmotion: CompanionEmotionState | null = null;
    const tagMatch = reply.match(
        /\[(?:EMOTION|EXPRESSION)\s*:\s*(idle|listening|thinking|speaking|happy|laughing|sad|surprised|sleepy)\]/i,
    );
    if (tagMatch) {
        explicitEmotion = tagMatch[1].toLowerCase() as CompanionEmotionState;
        reply = reply.replace(tagMatch[0], "").trim();
    }

    if (explicitEmotion) {
        return { reply, emotion: explicitEmotion };
    }

    const combined = `${userMessage} ${reply}`.toLowerCase();
    if (
        combined.includes("sedih") ||
        combined.includes("menangis") ||
        combined.includes("kecewa") ||
        combined.includes("sad") ||
        combined.includes("crying") ||
        combined.includes("😢") ||
        combined.includes("😭")
    ) {
        return { reply, emotion: "sad" };
    }
    if (
        combined.includes("tertawa") ||
        combined.includes("ketawa") ||
        combined.includes("haha") ||
        combined.includes("wkwk") ||
        combined.includes("hehe") ||
        combined.includes("laugh") ||
        combined.includes("😂") ||
        combined.includes("😆")
    ) {
        return { reply, emotion: "laughing" };
    }
    if (
        combined.includes("senang") ||
        combined.includes("keren") ||
        combined.includes("great") ||
        combined.includes("happy") ||
        combined.includes("😊") ||
        combined.includes("😄")
    ) {
        return { reply, emotion: "happy" };
    }
    if (
        combined.includes("kaget") ||
        combined.includes("wah") ||
        combined.includes("wow") ||
        combined.includes("serius") ||
        combined.includes("surpris")
    ) {
        return { reply, emotion: "surprised" };
    }
    if (
        combined.includes("selamat malam") ||
        combined.includes("tidur") ||
        combined.includes("ngantuk") ||
        combined.includes("good night") ||
        combined.includes("sleep")
    ) {
        return { reply, emotion: "sleepy" };
    }
    return { reply, emotion: "speaking" };
}

function buildDemoReply(
    userMessage: string,
    hasImage: boolean,
    language: string,
    providerLabel: string,
): string {
    const isIndo = language.toLowerCase().startsWith("id");
    const lower = userMessage.toLowerCase();

    if (isIndo) {
        if (lower.includes("lihat") || lower.includes("kelihatan") || lower.includes("see")) {
            return hasImage
                ? `Aku bisa lihat feed kameramu sekarang! (Mode Demo — tambahkan API key untuk ${providerLabel} di menu AI Providers supaya aku bisa menganalisis objek secara langsung.)`
                : `Kamera sedang standby. Aktifkan Webcam Preview atau sambungkan iCSee Mac Bridge supaya aku bisa melihat sekitarmu!`;
        }
        if (lower.includes("halo") || lower.includes("hai") || lower.includes("hi")) {
            return `Halo! Aku siap jadi teman ngobrol di layar CCTV iCSee kamu. Saat ini berjalan di mode demo untuk ${providerLabel} — pasang API key atau Ollama lokal agar respons AI aktif penuh!`;
        }
        return `Aku dengar kamu bilang: "${userMessage}". ${
            hasImage ? "Frame kamera juga sudah ikut terkirim! " : ""
        }Masukkan API key ${providerLabel} (atau jalankan Ollama lokal di Mac) di tab AI Providers supaya aku bisa menjawab dengan model aslimu.`;
    }

    if (lower.includes("see") || lower.includes("look")) {
        return hasImage
            ? `I received your live camera frame! Add your ${providerLabel} API key in AI Providers so I can analyze the real scene.`
            : `My camera eye is currently standby. Turn on Browser Camera or connect your iCSee Mac bridge so I can see!`;
    }
    return `I heard: "${userMessage}". ${
        hasImage ? "I also captured a live snapshot from the camera. " : ""
    }Add your ${providerLabel} API key or select local Ollama in AI Providers to unlock full live AI reasoning.`;
}

async function callGemini(
    provider: AiProviderRecord,
    message: string,
    history: CompanionChatTurn[],
    imageBase64?: string,
): Promise<string> {
    const baseUrl = (
        provider.baseUrl || PROVIDER_CATALOG.gemini.defaultBaseUrl
    ).replace(/\/$/, "");
    const url = `${baseUrl}/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey || "")}`;

    const contents: Array<{
        role: "user" | "model";
        parts: Array<
            | { text: string }
            | { inline_data: { mime_type: string; data: string } }
        >;
    }> = history.map((turn) => ({
        role: turn.role === "assistant" ? "model" : "user",
        parts: [{ text: turn.content }],
    }));

    const userParts: Array<
        { text: string } | { inline_data: { mime_type: string; data: string } }
    > = [{ text: message }];

    if (imageBase64) {
        const { mimeType, data } = stripDataUrlPrefix(imageBase64);
        userParts.push({
            inline_data: {
                mime_type: mimeType,
                data,
            },
        });
    }

    contents.push({ role: "user", parts: userParts });

    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            system_instruction: {
                parts: [{ text: provider.systemPrompt }],
            },
            contents,
            generationConfig: {
                temperature: provider.temperature ?? 0.7,
                maxOutputTokens: 320,
            },
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini API ${response.status}: ${errText.slice(0, 260)}`);
    }

    const json = (await response.json()) as {
        candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
        }>;
    };

    const text = json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim();

    if (!text) {
        throw new Error("Gemini returned an empty response.");
    }
    return text;
}

async function callAnthropic(
    provider: AiProviderRecord,
    message: string,
    history: CompanionChatTurn[],
    imageBase64?: string,
): Promise<string> {
    const baseUrl = (
        provider.baseUrl || PROVIDER_CATALOG.anthropic.defaultBaseUrl
    ).replace(/\/$/, "");
    const url = `${baseUrl}/messages`;

    const messages: Array<{
        role: "user" | "assistant";
        content:
            | string
            | Array<
                  | { type: "text"; text: string }
                  | {
                        type: "image";
                        source: {
                            type: "base64";
                            media_type: string;
                            data: string;
                        };
                    }
              >;
    }> = history.map((turn) => ({
        role: turn.role,
        content: turn.content,
    }));

    if (imageBase64) {
        const { mimeType, data } = stripDataUrlPrefix(imageBase64);
        messages.push({
            role: "user",
            content: [
                {
                    type: "image",
                    source: {
                        type: "base64",
                        media_type: mimeType,
                        data,
                    },
                },
                { type: "text", text: message },
            ],
        });
    } else {
        messages.push({ role: "user", content: message });
    }

    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-api-key": provider.apiKey || "",
            "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
            model: provider.model,
            max_tokens: 320,
            temperature: provider.temperature ?? 0.7,
            system: provider.systemPrompt,
            messages,
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(
            `Anthropic API ${response.status}: ${errText.slice(0, 260)}`,
        );
    }

    const json = (await response.json()) as {
        content?: Array<{ type: string; text?: string }>;
    };
    const text = json.content
        ?.filter((c) => c.type === "text")
        .map((c) => c.text || "")
        .join("")
        .trim();

    if (!text) {
        throw new Error("Anthropic returned an empty response.");
    }
    return text;
}

async function callOpenAiCompatible(
    provider: AiProviderRecord,
    message: string,
    history: CompanionChatTurn[],
    imageBase64?: string,
): Promise<string> {
    const preset =
        PROVIDER_CATALOG[provider.providerType as AiProviderType] ||
        PROVIDER_CATALOG.openai_compatible;
    const baseUrl = (provider.baseUrl || preset.defaultBaseUrl).replace(
        /\/$/,
        "",
    );
    const url = baseUrl.endsWith("/chat/completions")
        ? baseUrl
        : `${baseUrl}/chat/completions`;

    const headers: Record<string, string> = {
        "Content-Type": "application/json",
    };
    if (provider.apiKey) {
        headers.Authorization = `Bearer ${provider.apiKey}`;
    }
    if (provider.providerType === "openrouter") {
        headers["HTTP-Referer"] = "https://cctv-companion.local";
        headers["X-Title"] = "CCTV AI Companion";
    }

    const messages: Array<{
        role: "system" | "user" | "assistant";
        content:
            | string
            | Array<
                  | { type: "text"; text: string }
                  | { type: "image_url"; image_url: { url: string } }
              >;
    }> = [
        { role: "system", content: provider.systemPrompt },
        ...history.map((t) => ({ role: t.role, content: t.content })),
    ];

    if (imageBase64) {
        const normalizedUrl = imageBase64.startsWith("data:")
            ? imageBase64
            : `data:image/jpeg;base64,${imageBase64}`;
        messages.push({
            role: "user",
            content: [
                { type: "text", text: message },
                { type: "image_url", image_url: { url: normalizedUrl } },
            ],
        });
    } else {
        messages.push({ role: "user", content: message });
    }

    const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
            model: provider.model,
            messages,
            temperature: provider.temperature ?? 0.7,
            max_tokens: 320,
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(
            `${preset.shortLabel} API ${response.status}: ${errText.slice(0, 260)}`,
        );
    }

    const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) {
        throw new Error(`${preset.shortLabel} returned an empty response.`);
    }
    return text;
}

async function tryOpenAiTts(
    provider: AiProviderRecord,
    text: string,
): Promise<{ audioBase64: string; audioMimeType: string } | null> {
    if (provider.ttsProvider !== "openai" || !provider.apiKey) {
        return null;
    }
    const baseUrl = (
        provider.providerType === "openai" && provider.baseUrl
            ? provider.baseUrl
            : "https://api.openai.com/v1"
    ).replace(/\/$/, "");
    try {
        const res = await fetch(`${baseUrl}/audio/speech`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${provider.apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                model: "gpt-4o-mini-tts",
                voice: provider.voice || "nova",
                input: text,
                response_format: "mp3",
            }),
        });
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return {
            audioBase64: btoa(binary),
            audioMimeType: "audio/mpeg",
        };
    } catch {
        return null;
    }
}

export async function generateCompanionReply(params: {
    provider: AiProviderRecord;
    message: string;
    history: CompanionChatTurn[];
    imageBase64?: string;
    wantTts?: boolean;
}): Promise<CompanionReplyResult> {
    const started = Date.now();
    const { provider, message, history, imageBase64, wantTts } = params;
    const preset =
        PROVIDER_CATALOG[provider.providerType as AiProviderType] ||
        PROVIDER_CATALOG.openai_compatible;
    const providerLabel = `${provider.name} (${provider.model})`;

    if (preset.requiresApiKey && !provider.apiKey?.trim()) {
        const rawDemo = buildDemoReply(
            message,
            Boolean(imageBase64),
            provider.language || "id-ID",
            provider.name,
        );
        const parsedDemo = extractEmotionAndCleanReply(rawDemo, message);
        return {
            reply: parsedDemo.reply,
            emotion: parsedDemo.emotion,
            latencyMs: Date.now() - started,
            providerLabel,
            isDemo: true,
        };
    }

    let rawReply: string;
    if (provider.providerType === "gemini") {
        rawReply = await callGemini(provider, message, history, imageBase64);
    } else if (provider.providerType === "anthropic") {
        rawReply = await callAnthropic(provider, message, history, imageBase64);
    } else {
        rawReply = await callOpenAiCompatible(
            provider,
            message,
            history,
            imageBase64,
        );
    }

    const { reply, emotion } = extractEmotionAndCleanReply(rawReply, message);
    const tts = wantTts ? await tryOpenAiTts(provider, reply) : null;

    return {
        reply,
        emotion,
        latencyMs: Date.now() - started,
        providerLabel,
        isDemo: false,
        ...(tts ?? {}),
    };
}

export async function testAiProvider(
    provider: AiProviderRecord,
): Promise<{ ok: boolean; latencyMs: number; message: string; sample?: string }> {
    const started = Date.now();
    const preset =
        PROVIDER_CATALOG[provider.providerType as AiProviderType] ||
        PROVIDER_CATALOG.openai_compatible;

    if (preset.requiresApiKey && !provider.apiKey?.trim()) {
        return {
            ok: false,
            latencyMs: Date.now() - started,
            message: `Missing API key for ${preset.shortLabel}. Add your key to test live inference.`,
        };
    }

    try {
        const res = await generateCompanionReply({
            provider,
            message: "Reply with just: Companion online!",
            history: [],
            wantTts: false,
        });
        return {
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected to ${provider.model} in ${res.latencyMs}ms`,
            sample: res.reply,
        };
    } catch (error) {
        return {
            ok: false,
            latencyMs: Date.now() - started,
            message:
                error instanceof Error
                    ? error.message
                    : "Failed to reach provider",
        };
    }
}
