import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "@/modules/auth/schemas/auth.schema";

export const aiProviders = sqliteTable("ai_providers", {
    id: text("id").primaryKey(),
    userId: text("user_id")
        .notNull()
        .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    providerType: text("provider_type").notNull(), // gemini | openai | anthropic | openrouter | groq | ollama | openai_compatible
    transportMode: text("transport_mode").notNull().default("realtime"), // realtime | turn_based
    apiKey: text("api_key").default(""),
    baseUrl: text("base_url").default(""),
    model: text("model").notNull(),
    sttProvider: text("stt_provider").notNull().default("browser"), // browser | openai | groq | gemini | local_whisper
    ttsProvider: text("tts_provider").notNull().default("browser"), // browser | openai | gemini | edge_tts | elevenlabs
    voice: text("voice").notNull().default("Aoede"),
    language: text("language").notNull().default("id-ID"),
    systemPrompt: text("system_prompt")
        .notNull()
        .default(
            "You are a warm, attentive, conversational AI companion living inside a tabletop CCTV camera with a built-in screen. You can see through the camera, hear the user, and speak back in concise, natural sentences (1-3 sentences) suitable for spoken conversation. When an image frame is attached, naturally reference what you see without sounding robotic.",
        ),
    temperature: real("temperature").notNull().default(0.7),
    visionIntervalSec: integer("vision_interval_sec").notNull().default(5),
    isDefault: integer("is_default", { mode: "boolean" })
        .notNull()
        .default(false),
    createdAt: text("created_at")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
});

export const cctvDevices = sqliteTable("cctv_devices", {
    id: text("id").primaryKey(),
    userId: text("user_id")
        .notNull()
        .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    modelName: text("model_name")
        .notNull()
        .default("SMARTCOM iCSee 360° PTZ Video-Call"),
    protocol: text("protocol").notNull().default("dvrip_avtalk"), // dvrip_avtalk | rtsp_onvif | go2rtc_webrtc
    v380DeviceId: text("v380_device_id").notNull().default(""),
    hostIp: text("host_ip").notNull().default("192.168.1.100"),
    dvripPort: integer("dvrip_port").notNull().default(34567),
    onvifPort: integer("onvif_port").notNull().default(8899),
    rtspPort: integer("rtsp_port").notNull().default(554),
    rtspPath: text("rtsp_path")
        .notNull()
        .default("/user=admin&password=&channel=1&stream=0.sdp?"),
    username: text("username").notNull().default("admin"),
    password: text("password").notNull().default(""),
    v380DecoderUrl: text("v380_decoder_url")
        .notNull()
        .default("http://localhost:1984"),
    bridgeUrl: text("bridge_url").notNull().default("http://localhost:8765"),
    go2rtcUrl: text("go2rtc_url").notNull().default("http://localhost:1984"),
    go2rtcStream: text("go2rtc_stream").notNull().default("icsee_companion"),
    screenWidth: integer("screen_width").notNull().default(240),
    screenHeight: integer("screen_height").notNull().default(320),
    screenFps: integer("screen_fps").notNull().default(10),
    avatarPreset: text("avatar_preset").notNull().default("hijab_companion"), // hijab_companion | kawaii_bot | minimal_orb | warm_buddy
    avatarAccent: text("avatar_accent").notNull().default("#ec4899"),
    wakeMode: text("wake_mode").notNull().default("vad"), // vad | push_to_talk | wake_word
    wakeWord: text("wake_word").notNull().default("Halo Teman"),
    providerId: text("provider_id").references(() => aiProviders.id, {
        onDelete: "set null",
    }),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
});

export const companionLogs = sqliteTable("companion_logs", {
    id: text("id").primaryKey(),
    userId: text("user_id")
        .notNull()
        .references(() => user.id, { onDelete: "cascade" }),
    deviceId: text("device_id").references(() => cctvDevices.id, {
        onDelete: "set null",
    }),
    providerId: text("provider_id"),
    providerLabel: text("provider_label"),
    role: text("role").notNull(), // user | assistant | vision | system
    content: text("content").notNull(),
    hasVisionFrame: integer("has_vision_frame", { mode: "boolean" })
        .notNull()
        .default(false),
    latencyMs: integer("latency_ms"),
    createdAt: text("created_at")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
});

export type AiProviderRecord = typeof aiProviders.$inferSelect;
export type NewAiProviderRecord = typeof aiProviders.$inferInsert;
export type CctvDeviceRecord = typeof cctvDevices.$inferSelect;
export type NewCctvDeviceRecord = typeof cctvDevices.$inferInsert;
export type CompanionLogRecord = typeof companionLogs.$inferSelect;
