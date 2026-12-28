import { z } from "zod";

export const AI_PROVIDER_TYPES = [
    "gemini",
    "openai",
    "anthropic",
    "openrouter",
    "groq",
    "ollama",
    "openai_compatible",
] as const;

export type AiProviderType = (typeof AI_PROVIDER_TYPES)[number];

export const CAMERA_PROTOCOLS = [
    "fh8616_rtsp",
    "dvrip_avtalk",
    "go2rtc_webrtc",
    "rtsp_onvif",
    "v380_pro",
] as const;

export type CameraProtocol = (typeof CAMERA_PROTOCOLS)[number];

export const AVATAR_PRESETS = [
    "hijab_companion",
    "kawaii_bot",
    "minimal_orb",
    "warm_buddy",
] as const;

export type AvatarPreset = (typeof AVATAR_PRESETS)[number];

export const ANIMATION_STATES = [
    "idle",
    "listening",
    "thinking",
    "speaking",
    "happy",
    "laughing",
    "sad",
    "surprised",
    "sleepy",
] as const;

export type CompanionEmotionState = (typeof ANIMATION_STATES)[number];

export interface AvatarAnimationConfig {
    preset: AvatarPreset;
    accentColor: string;
    bgTheme: "sky" | "cream" | "slate" | "mint" | "sunset";
    animationSpeed: number; // 0.5 - 2.0
    mouthSensitivity: number; // 0.5 - 2.0
    blinkRate: number; // 0.5 - 2.0
    showWifiHud: boolean;
    showClockHud: boolean;
    showSubtitleBar: boolean;
    companionName: string;
}

export const DEFAULT_AVATAR_CONFIG: AvatarAnimationConfig = {
    preset: "hijab_companion",
    accentColor: "#f472b6",
    bgTheme: "sky",
    animationSpeed: 1.0,
    mouthSensitivity: 1.15,
    blinkRate: 1.0,
    showWifiHud: true,
    showClockHud: false,
    showSubtitleBar: true,
    companionName: "Nayla",
};

export interface ProviderPresetMeta {
    type: AiProviderType;
    label: string;
    shortLabel: string;
    description: string;
    defaultModel: string;
    suggestedModels: string[];
    defaultBaseUrl: string;
    supportsRealtime: boolean;
    supportsVision: boolean;
    requiresApiKey: boolean;
    defaultVoice: string;
    voices: string[];
    defaultTts: "browser" | "openai" | "gemini" | "edge_tts" | "elevenlabs";
}

export const PROVIDER_CATALOG: Record<AiProviderType, ProviderPresetMeta> = {
    gemini: {
        type: "gemini",
        label: "Google Gemini (Live / Multimodal)",
        shortLabel: "Gemini",
        description:
            "Native vision + audio companion (same AI family used in the Threads reference demo). Works with Gemini 2.5 Flash & Gemini Live WebSocket.",
        defaultModel: "gemini-2.5-flash",
        suggestedModels: [
            "gemini-2.5-flash",
            "gemini-2.5-pro",
            "gemini-2.0-flash",
            "gemini-2.0-flash-live-001",
        ],
        defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
        supportsRealtime: true,
        supportsVision: true,
        requiresApiKey: true,
        defaultVoice: "Aoede",
        voices: ["Aoede", "Kore", "Puck", "Charon", "Fenrir"],
        defaultTts: "browser",
    },
    openai: {
        type: "openai",
        label: "OpenAI (GPT-4o / Realtime)",
        shortLabel: "OpenAI",
        description:
            "GPT-4o Vision + OpenAI Realtime Audio & native TTS voices (alloy, nova, shimmer, coral).",
        defaultModel: "gpt-4o-mini",
        suggestedModels: [
            "gpt-4o-mini",
            "gpt-4o",
            "gpt-4o-realtime-preview",
            "gpt-4.1-mini",
        ],
        defaultBaseUrl: "https://api.openai.com/v1",
        supportsRealtime: true,
        supportsVision: true,
        requiresApiKey: true,
        defaultVoice: "nova",
        voices: ["nova", "alloy", "shimmer", "coral", "echo", "sage"],
        defaultTts: "openai",
    },
    anthropic: {
        type: "anthropic",
        label: "Anthropic Claude (Vision)",
        shortLabel: "Claude",
        description:
            "Natural, expressive persona reasoning with image frame understanding via Claude Messages API.",
        defaultModel: "claude-sonnet-4-5-20250929",
        suggestedModels: [
            "claude-sonnet-4-5-20250929",
            "claude-haiku-4-5-20251001",
            "claude-3-5-sonnet-20241022",
        ],
        defaultBaseUrl: "https://api.anthropic.com/v1",
        supportsRealtime: false,
        supportsVision: true,
        requiresApiKey: true,
        defaultVoice: "id-ID-GadisNeural",
        voices: ["id-ID-GadisNeural", "en-US-AvaNeural", "browser"],
        defaultTts: "browser",
    },
    openrouter: {
        type: "openrouter",
        label: "OpenRouter (Multi-Model Gateway)",
        shortLabel: "OpenRouter",
        description:
            "Route to 200+ vision & chat models (Gemini, Claude, Qwen-VL, Llama, DeepSeek) with a single key.",
        defaultModel: "google/gemini-2.5-flash",
        suggestedModels: [
            "google/gemini-2.5-flash",
            "openai/gpt-4o-mini",
            "qwen/qwen2.5-vl-72b-instruct",
            "anthropic/claude-sonnet-4",
        ],
        defaultBaseUrl: "https://openrouter.ai/api/v1",
        supportsRealtime: false,
        supportsVision: true,
        requiresApiKey: true,
        defaultVoice: "id-ID-GadisNeural",
        voices: ["id-ID-GadisNeural", "en-US-JennyNeural", "browser"],
        defaultTts: "browser",
    },
    groq: {
        type: "groq",
        label: "Groq (Ultra-Low Latency)",
        shortLabel: "Groq",
        description:
            "Sub-second voice-to-reply latency with Llama 4 Scout Vision + Whisper v3 Turbo STT.",
        defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
        suggestedModels: [
            "meta-llama/llama-4-scout-17b-16e-instruct",
            "llama-3.3-70b-versatile",
        ],
        defaultBaseUrl: "https://api.groq.com/openai/v1",
        supportsRealtime: false,
        supportsVision: true,
        requiresApiKey: true,
        defaultVoice: "id-ID-GadisNeural",
        voices: ["id-ID-GadisNeural", "en-US-AriaNeural", "browser"],
        defaultTts: "browser",
    },
    ollama: {
        type: "ollama",
        label: "Ollama (100% Local on Mac)",
        shortLabel: "Ollama",
        description:
            "Private on-device vision + chat running directly on your Mac (Apple Silicon) with zero API cost.",
        defaultModel: "qwen2.5vl:7b",
        suggestedModels: [
            "qwen2.5vl:7b",
            "gemma3:4b",
            "llama3.2-vision:11b",
            "llava:7b",
        ],
        defaultBaseUrl: "http://localhost:11434/v1",
        supportsRealtime: false,
        supportsVision: true,
        requiresApiKey: false,
        defaultVoice: "id-ID-GadisNeural",
        voices: ["id-ID-GadisNeural", "en-US-AvaNeural", "browser"],
        defaultTts: "edge_tts",
    },
    openai_compatible: {
        type: "openai_compatible",
        label: "Custom OpenAI-Compatible",
        shortLabel: "Custom API",
        description:
            "Connect LM Studio, vLLM, DeepSeek, Qwen DashScope, Together, or any OpenAI-compatible server.",
        defaultModel: "qwen-vl-max",
        suggestedModels: ["qwen-vl-max", "deepseek-chat", "local-model"],
        defaultBaseUrl: "http://localhost:1234/v1",
        supportsRealtime: false,
        supportsVision: true,
        requiresApiKey: false,
        defaultVoice: "browser",
        voices: ["browser", "alloy", "nova"],
        defaultTts: "browser",
    },
};

export interface SafeAiProvider {
    id: string;
    name: string;
    providerType: AiProviderType;
    transportMode: "realtime" | "turn_based";
    hasApiKey: boolean;
    apiKeyPreview: string;
    baseUrl: string;
    model: string;
    sttProvider: string;
    ttsProvider: string;
    voice: string;
    language: string;
    systemPrompt: string;
    temperature: number;
    visionIntervalSec: number;
    isDefault: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface SafeCctvDevice {
    id: string;
    name: string;
    modelName: string;
    protocol: CameraProtocol;
    v380DeviceId: string;
    hostIp: string;
    dvripPort: number;
    onvifPort: number;
    rtspPort: number;
    rtspPath: string;
    username: string;
    hasPassword: boolean;
    v380DecoderUrl: string;
    bridgeUrl: string;
    go2rtcUrl: string;
    go2rtcStream: string;
    screenWidth: number;
    screenHeight: number;
    screenFps: number;
    avatarPreset: AvatarPreset;
    avatarAccent: string;
    wakeMode: string;
    wakeWord: string;
    providerId: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface CompanionLogItem {
    id: string;
    deviceId: string | null;
    providerId: string | null;
    providerLabel: string | null;
    role: "user" | "assistant" | "vision" | "system";
    content: string;
    hasVisionFrame: boolean;
    latencyMs: number | null;
    createdAt: string;
}

export const createProviderSchema = z.object({
    name: z.string().min(1, "Name is required").max(80),
    providerType: z.enum(AI_PROVIDER_TYPES),
    transportMode: z.enum(["realtime", "turn_based"]).default("realtime"),
    apiKey: z.string().optional().default(""),
    baseUrl: z.string().optional().default(""),
    model: z.string().min(1, "Model is required").max(160),
    sttProvider: z.string().default("browser"),
    ttsProvider: z.string().default("browser"),
    voice: z.string().default("Aoede"),
    language: z.string().default("id-ID"),
    systemPrompt: z.string().min(1).max(4000),
    temperature: z.number().min(0).max(2).default(0.7),
    visionIntervalSec: z.number().int().min(1).max(120).default(5),
    isDefault: z.boolean().default(false),
});

export const updateProviderSchema = createProviderSchema.partial();

export const createDeviceSchema = z.object({
    name: z.string().min(1, "Device name is required").max(80),
    modelName: z.string().default("SMARTCOM iCSee 360° PTZ Video-Call"),
    protocol: z.enum(CAMERA_PROTOCOLS).default("dvrip_avtalk"),
    v380DeviceId: z.string().default(""),
    hostIp: z.string().min(1).default("192.168.1.100"),
    dvripPort: z.number().int().min(1).max(65535).default(34567),
    onvifPort: z.number().int().min(1).max(65535).default(8899),
    rtspPort: z.number().int().min(1).max(65535).default(554),
    rtspPath: z
        .string()
        .default("/user=admin&password=&channel=1&stream=0.sdp?"),
    username: z.string().default("admin"),
    password: z.string().default(""),
    v380DecoderUrl: z.string().default("http://localhost:1984"),
    bridgeUrl: z.string().default("http://localhost:8765"),
    go2rtcUrl: z.string().default("http://localhost:1984"),
    go2rtcStream: z.string().default("icsee_companion"),
    screenWidth: z.number().int().min(120).max(1080).default(240),
    screenHeight: z.number().int().min(120).max(1080).default(320),
    screenFps: z.number().int().min(1).max(30).default(10),
    avatarPreset: z.enum(AVATAR_PRESETS).default("hijab_companion"),
    avatarAccent: z.string().default("#f472b6"),
    wakeMode: z.enum(["vad", "push_to_talk", "wake_word"]).default("vad"),
    wakeWord: z.string().default("Halo Teman"),
    providerId: z.string().nullable().optional(),
    isActive: z.boolean().default(true),
});

export const updateDeviceSchema = createDeviceSchema.partial();

export const companionChatSchema = z.object({
    deviceId: z.string().optional(),
    providerId: z.string().optional(),
    message: z.string().min(1).max(2000),
    imageBase64: z.string().optional(),
    history: z
        .array(
            z.object({
                role: z.enum(["user", "assistant"]),
                content: z.string(),
            }),
        )
        .max(16)
        .optional()
        .default([]),
    wantTts: z.boolean().optional().default(true),
});
