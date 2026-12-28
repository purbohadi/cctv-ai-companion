"use client";

import {
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Camera,
    CameraOff,
    Cpu,
    Eye,
    History,
    Loader2,
    Mic,
    MicOff,
    Radio,
    RotateCcw,
    Send,
    Settings2,
    Sparkles,
    Volume2,
    VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import LogoutButton from "@/modules/auth/components/logout-button";
import type { AuthUser } from "@/modules/auth/models/user.model";
import { AvatarAnimationStudio } from "@/modules/companion/components/AvatarAnimationStudio";
import { CctvHardwareReplica } from "@/modules/companion/components/CctvHardwareReplica";
import { ConversationLogsPanel } from "@/modules/companion/components/ConversationLogsPanel";
import { HardwareSetupPanel } from "@/modules/companion/components/HardwareSetupPanel";
import { ProviderManagerPanel } from "@/modules/companion/components/ProviderManagerPanel";
import {
    type AvatarAnimationConfig,
    type CompanionEmotionState,
    type CompanionLogItem,
    DEFAULT_AVATAR_CONFIG,
    PROVIDER_CATALOG,
    type SafeAiProvider,
    type SafeCctvDevice,
} from "@/modules/companion/models/companion.model";

interface CompanionDashboardProps {
    user: AuthUser;
    initialProviders: SafeAiProvider[];
    initialDevices: SafeCctvDevice[];
    initialLogs: CompanionLogItem[];
}

type ActiveTab = "studio" | "providers" | "hardware" | "logs";

interface BrowserSpeechRecognition {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: ((ev: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
}

const AVATAR_STORAGE_KEY = "cambuddy.avatar.config.v1";

export function CompanionDashboard({
    user,
    initialProviders,
    initialDevices,
    initialLogs,
}: CompanionDashboardProps) {
    const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
    const [providers, setProviders] =
        useState<SafeAiProvider[]>(initialProviders);
    const [devices, setDevices] = useState<SafeCctvDevice[]>(initialDevices);
    const [logs, setLogs] = useState<CompanionLogItem[]>(initialLogs);

    const activeDevice = devices[0] ?? null;

    const [activeProviderId, setActiveProviderId] = useState<string | null>(
        () =>
            activeDevice?.providerId ||
            initialProviders.find((p) => p.isDefault)?.id ||
            initialProviders[0]?.id ||
            null,
    );

    const activeProvider = useMemo(
        () => providers.find((p) => p.id === activeProviderId) ?? providers[0] ?? null,
        [providers, activeProviderId],
    );

    // 1:1 Hardware Replica & Avatar Animation state
    const [avatarConfig, setAvatarConfig] = useState<AvatarAnimationConfig>(
        () => ({
            ...DEFAULT_AVATAR_CONFIG,
            preset: activeDevice?.avatarPreset || "hijab_companion",
            accentColor: activeDevice?.avatarAccent || "#f472b6",
        }),
    );
    const [emotion, setEmotion] = useState<CompanionEmotionState>("idle");
    const [speechLevel, setSpeechLevel] = useState<number>(0);
    const [caption, setCaption] = useState<string>(
        "Ready — press Talk or test animation",
    );
    const [panDeg, setPanDeg] = useState<number>(0);
    const [tiltDeg, setTiltDeg] = useState<number>(0);
    const [isSavingAvatar, setIsSavingAvatar] = useState(false);

    // Vision ("SEE") state
    const [visionSource, setVisionSource] = useState<"webcam" | "cctv">("webcam");
    const [webcamOn, setWebcamOn] = useState(false);
    const [attachVision, setAttachVision] = useState(true);
    const [lastSnapshot, setLastSnapshot] = useState<string | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const webcamStreamRef = useRef<MediaStream | null>(null);

    // Voice & Chat ("HEAR" + "SPEAK") state
    const [isListening, setIsListening] = useState(false);
    const [isThinking, setIsThinking] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [promptInput, setPromptInput] = useState("");
    const [bridgeConnected, setBridgeConnected] = useState(false);

    const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
    const speechTimerRef = useRef<number | null>(null);
    const audioElRef = useRef<HTMLAudioElement | null>(null);
    const broadcastRef = useRef<BroadcastChannel | null>(null);

    // Hydrate saved extended avatar animation preferences from localStorage
    useEffect(() => {
        try {
            const raw = localStorage.getItem(AVATAR_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<AvatarAnimationConfig>;
                setAvatarConfig((prev) => ({ ...prev, ...parsed }));
            }
        } catch {
            // ignore storage errors
        }
    }, []);

    // Persist avatar preferences & broadcast to 240x320 popout screen
    useEffect(() => {
        try {
            localStorage.setItem(
                AVATAR_STORAGE_KEY,
                JSON.stringify(avatarConfig),
            );
        } catch {
            // ignore
        }
        if (typeof BroadcastChannel !== "undefined") {
            try {
                if (!broadcastRef.current) {
                    broadcastRef.current = new BroadcastChannel(
                        "cambuddy-lcd-sync",
                    );
                }
                broadcastRef.current.postMessage({
                    type: "state",
                    config: avatarConfig,
                    emotion,
                    speechLevel,
                    caption,
                });
            } catch {
                // Re-open channel if closed during React StrictMode remount
                broadcastRef.current = new BroadcastChannel("cambuddy-lcd-sync");
                broadcastRef.current.postMessage({
                    type: "state",
                    config: avatarConfig,
                    emotion,
                    speechLevel,
                    caption,
                });
            }
        }
    }, [avatarConfig, emotion, speechLevel, caption]);

    useEffect(() => {
        return () => {
            broadcastRef.current?.close();
            broadcastRef.current = null;
            if (webcamStreamRef.current) {
                for (const track of webcamStreamRef.current.getTracks()) {
                    track.stop();
                }
            }
            if (speechTimerRef.current) {
                window.clearInterval(speechTimerRef.current);
            }
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
            }
        };
    }, []);

    const [checkingBridge, setCheckingBridge] = useState(false);

    const checkBridgeHealth = useCallback(
        async (silent = true) => {
            const bridgeUrl = activeDevice?.bridgeUrl?.trim();
            if (!bridgeUrl) {
                setBridgeConnected(false);
                return false;
            }
            if (!silent) setCheckingBridge(true);
            try {
                const res = await fetch(
                    `${bridgeUrl.replace(/\/$/, "")}/health`,
                    { signal: AbortSignal.timeout(3000) },
                );
                const ok = res.ok;
                setBridgeConnected(ok);
                if (!silent) {
                    if (ok) {
                        toast.success("Connected to local Mac bridge!");
                    } else {
                        toast.error(`Mac bridge returned HTTP ${res.status}`);
                    }
                }
                return ok;
            } catch {
                setBridgeConnected(false);
                if (!silent) {
                    toast.error(
                        `Cannot reach ${bridgeUrl}. Start ./mac-setup.sh on your Mac and allow local network access.`,
                    );
                }
                return false;
            } finally {
                if (!silent) setCheckingBridge(false);
            }
        },
        [activeDevice?.bridgeUrl],
    );

    useEffect(() => {
        void checkBridgeHealth(true);
    }, [checkBridgeHealth]);

    useEffect(() => {
        if (visionSource !== "cctv") return;
        void checkBridgeHealth(true);
        if (bridgeConnected) return;
        const timer = window.setInterval(() => {
            void checkBridgeHealth(true);
        }, 5000);
        return () => window.clearInterval(timer);
    }, [visionSource, bridgeConnected, checkBridgeHealth]);

    const refreshData = useCallback(async () => {
        const res = await fetch("/api/companion/bootstrap");
        if (!res.ok) return;
        const data = (await res.json()) as {
            providers: SafeAiProvider[];
            devices: SafeCctvDevice[];
            logs: CompanionLogItem[];
        };
        setProviders(data.providers);
        setDevices(data.devices);
        setLogs(data.logs);
    }, []);

    // Stop any running TTS / lip-sync timer
    const stopSpeaking = useCallback(() => {
        if (speechTimerRef.current) {
            window.clearInterval(speechTimerRef.current);
            speechTimerRef.current = null;
        }
        if (audioElRef.current) {
            audioElRef.current.pause();
            audioElRef.current = null;
        }
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
        setSpeechLevel(0);
    }, []);

    // Speak text aloud while driving real-time mouth lip-sync on the 1:1 CCTV LCD
    const speakWithLipSync = useCallback(
        (
            text: string,
            options?: {
                audioBase64?: string;
                audioMimeType?: string;
                activeEmotion?: CompanionEmotionState;
                nextEmotion?: CompanionEmotionState;
            },
        ) => {
            stopSpeaking();
            setCaption(text);
            const liveEmotion: CompanionEmotionState =
                options?.activeEmotion && options.activeEmotion !== "idle"
                    ? options.activeEmotion
                    : "speaking";
            setEmotion(liveEmotion);

            // Also push TTS / animation text + expression to local Mac bridge if connected
            if (bridgeConnected && activeDevice?.bridgeUrl) {
                fetch(`${activeDevice.bridgeUrl.replace(/\/$/, "")}/speak`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        text,
                        emotion: liveEmotion,
                        avatar: avatarConfig,
                        language: activeProvider?.language || "id-ID",
                    }),
                }).catch(() => {});
            }

            // Start rhythmic mouth lip-sync envelope synced to spoken duration
            let tick = 0;
            speechTimerRef.current = window.setInterval(() => {
                tick += 1;
                const env =
                    0.25 +
                    0.45 * Math.abs(Math.sin(tick * 0.65)) +
                    0.25 * Math.abs(Math.cos(tick * 1.15));
                setSpeechLevel(Math.min(1, env));
            }, 65);

            const finish = () => {
                if (speechTimerRef.current) {
                    window.clearInterval(speechTimerRef.current);
                    speechTimerRef.current = null;
                }
                setSpeechLevel(0);
                setEmotion(options?.nextEmotion || "idle");
            };

            if (isMuted) {
                const estMs = Math.max(1800, Math.min(6500, text.length * 55));
                window.setTimeout(finish, estMs);
                return;
            }

            // 1. If server returned OpenAI TTS audio, play real MP3!
            if (options?.audioBase64) {
                const audio = new Audio(
                    `data:${options.audioMimeType || "audio/mpeg"};base64,${options.audioBase64}`,
                );
                audioElRef.current = audio;
                audio.onended = finish;
                audio.onerror = finish;
                audio.play().catch(finish);
                return;
            }

            // 2. Otherwise use Browser Web Speech API with language matching active provider
            if (
                typeof window !== "undefined" &&
                "speechSynthesis" in window
            ) {
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.lang = activeProvider?.language || "id-ID";
                utterance.rate = 1.03;
                utterance.pitch = 1.05;
                utterance.onend = finish;
                utterance.onerror = finish;
                window.speechSynthesis.speak(utterance);
            } else {
                const estMs = Math.max(1800, Math.min(6500, text.length * 55));
                globalThis.setTimeout(finish, estMs);
            }
        },
        [
            activeDevice?.bridgeUrl,
            activeProvider?.language,
            avatarConfig,
            bridgeConnected,
            isMuted,
            stopSpeaking,
        ],
    );

    // Toggle browser webcam ("SEE" live test mode)
    const toggleWebcam = async () => {
        if (webcamOn) {
            for (const track of webcamStreamRef.current?.getTracks() ?? []) {
                track.stop();
            }
            webcamStreamRef.current = null;
            if (videoRef.current) {
                videoRef.current.srcObject = null;
            }
            setWebcamOn(false);
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 360, facingMode: "user" },
                audio: false,
            });
            webcamStreamRef.current = stream;
            setWebcamOn(true);
            requestAnimationFrame(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.play().catch(() => {});
                }
            });
            toast.success("Camera eye live — companion can see now!");
        } catch {
            toast.error(
                "Could not access browser webcam. You can still test chat or connect your iCSee Mac bridge.",
            );
        }
    };

    // Capture a live JPEG frame from webcam (or V380Decoder snapshot) for multimodal Vision AI
    const captureVisionFrame = useCallback(async (): Promise<
        string | undefined
    > => {
        if (!attachVision) return undefined;

        if (visionSource === "webcam" && webcamOn && videoRef.current) {
            const video = videoRef.current;
            if (video.videoWidth > 0 && video.videoHeight > 0) {
                const canvas = document.createElement("canvas");
                canvas.width = 480;
                canvas.height = Math.round(
                    (video.videoHeight / video.videoWidth) * 480,
                );
                const ctx = canvas.getContext("2d");
                if (ctx) {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
                    setLastSnapshot(dataUrl);
                    return dataUrl;
                }
            }
        }

        if (visionSource === "cctv" && activeDevice?.bridgeUrl) {
            try {
                const res = await fetch(
                    `${activeDevice.bridgeUrl.replace(/\/$/, "")}/snapshot`,
                );
                if (res.ok) {
                    const data = (await res.json()) as { imageBase64?: string };
                    if (data.imageBase64) {
                        setLastSnapshot(data.imageBase64);
                        return data.imageBase64;
                    }
                }
            } catch {
                // ignore when bridge offline
            }
        }
        return undefined;
    }, [activeDevice?.bridgeUrl, attachVision, visionSource, webcamOn]);

    // Send a spoken/typed message + live camera frame to the configured AI provider
    const sendCompanionMessage = useCallback(
        async (rawText: string) => {
            const text = rawText.trim();
            if (!text || isThinking) return;

            setIsThinking(true);
            setEmotion("thinking");
            setCaption("Thinking...");
            setPromptInput("");

            try {
                const imageBase64 = await captureVisionFrame();
                const recentHistory = logs
                    .filter((l) => l.role === "user" || l.role === "assistant")
                    .slice(0, 8)
                    .reverse()
                    .map((l) => ({
                        role: l.role as "user" | "assistant",
                        content: l.content,
                    }));

                const res = await fetch("/api/companion/chat", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        deviceId: activeDevice?.id,
                        providerId: activeProvider?.id,
                        message: text,
                        imageBase64,
                        history: recentHistory,
                        wantTts: true,
                    }),
                });
                const data = (await res.json()) as {
                    reply?: string;
                    emotion?: CompanionEmotionState;
                    audioBase64?: string;
                    audioMimeType?: string;
                    isDemo?: boolean;
                    logs?: CompanionLogItem[];
                    error?: string;
                };

                if (!res.ok || !data.reply) {
                    throw new Error(data.error || "AI companion error");
                }

                if (data.logs && data.logs.length > 0) {
                    setLogs((prev) => [...data.logs!, ...prev].slice(0, 80));
                }

                const expressiveStates: CompanionEmotionState[] = [
                    "happy",
                    "laughing",
                    "sad",
                    "surprised",
                    "sleepy",
                ];
                const nextEmo =
                    data.emotion && expressiveStates.includes(data.emotion)
                        ? data.emotion
                        : "idle";

                speakWithLipSync(data.reply, {
                    audioBase64: data.audioBase64,
                    audioMimeType: data.audioMimeType,
                    activeEmotion: data.emotion,
                    nextEmotion: nextEmo,
                });
            } catch (err) {
                setEmotion("idle");
                setCaption("Provider error — check AI Providers");
                toast.error(
                    err instanceof Error
                        ? err.message
                        : "Failed to reach AI provider",
                );
            } finally {
                setIsThinking(false);
            }
        },
        [
            activeDevice?.id,
            activeProvider?.id,
            captureVisionFrame,
            isThinking,
            logs,
            speakWithLipSync,
        ],
    );

    // Voice microphone toggle ("HEAR")
    const toggleVoiceInput = () => {
        if (isListening) {
            recognitionRef.current?.stop();
            setIsListening(false);
            setEmotion("idle");
            setCaption("Mic standby");
            return;
        }

        const win = window as unknown as {
            SpeechRecognition?: new () => BrowserSpeechRecognition;
            webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
        };
        const SpeechRec =
            win.SpeechRecognition || win.webkitSpeechRecognition;

        if (!SpeechRec) {
            toast.error(
                "Browser Speech Recognition unavailable here — use the text input or Mac Bridge mic.",
            );
            return;
        }

        stopSpeaking();
        const rec = new SpeechRec();
        rec.lang = activeProvider?.language || "id-ID";
        rec.continuous = false;
        rec.interimResults = false;
        rec.onresult = (event) => {
            const transcript = event.results?.[0]?.[0]?.transcript;
            if (transcript) {
                setIsListening(false);
                void sendCompanionMessage(transcript);
            }
        };
        rec.onerror = (ev) => {
            setIsListening(false);
            setEmotion("idle");
            if (ev.error !== "aborted") {
                toast.error(`Microphone error: ${ev.error}`);
            }
        };
        rec.onend = () => {
            setIsListening(false);
        };

        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
        setEmotion("listening");
        setCaption("Listening to you...");
    };

    // PTZ 360° / 90° Control (updates 1:1 replica + sends command to local bridge / V380Decoder)
    const handlePtz = async (
        dir: "left" | "right" | "up" | "down" | "center",
    ) => {
        if (dir === "left") setPanDeg((v) => Math.max(-180, v - 25));
        if (dir === "right") setPanDeg((v) => Math.min(180, v + 25));
        if (dir === "up") setTiltDeg((v) => Math.min(45, v + 15));
        if (dir === "down") setTiltDeg((v) => Math.max(-45, v - 15));
        if (dir === "center") {
            setPanDeg(0);
            setTiltDeg(0);
        }

        if (activeDevice?.bridgeUrl && bridgeConnected) {
            try {
                await fetch(
                    `${activeDevice.bridgeUrl.replace(/\/$/, "")}/ptz/${dir}`,
                    { method: "POST" },
                );
            } catch {
                // non-blocking
            }
        }
    };

    const handleSaveAvatarToDevice = async () => {
        if (!activeDevice) return;
        setIsSavingAvatar(true);
        try {
            const res = await fetch(
                `/api/companion/devices/${activeDevice.id}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        avatarPreset: avatarConfig.preset,
                        avatarAccent: avatarConfig.accentColor,
                        providerId: activeProvider?.id ?? null,
                    }),
                },
            );
            if (!res.ok) throw new Error("Failed to save");
            if (bridgeConnected && activeDevice.bridgeUrl) {
                fetch(`${activeDevice.bridgeUrl.replace(/\/$/, "")}/avatar`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(avatarConfig),
                }).catch(() => {});
            }
            toast.success("Avatar & animation saved to camera!");
            await refreshData();
        } catch {
            toast.error("Could not save avatar settings");
        } finally {
            setIsSavingAvatar(false);
        }
    };

    const openPopoutScreen = () => {
        window.open(
            "/dashboard/screen",
            "cambuddy_lcd_screen",
            "width=300,height=420,menubar=no,toolbar=no,location=no,status=no",
        );
    };

    const recentMessages = useMemo(
        () =>
            logs
                .filter((l) => l.role === "user" || l.role === "assistant")
                .slice(0, 6)
                .reverse(),
        [logs],
    );

    const activeProviderMeta = activeProvider
        ? PROVIDER_CATALOG[activeProvider.providerType]
        : null;

    return (
        <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
            {/* Top Navigation Bar */}
            <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                    <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
                            <Radio className="h-4.5 w-4.5" />
                        </div>
                        <div>
                            <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                                CamBuddy Studio
                            </h1>
                            <p className="text-[11px] text-slate-500">
                                iCSee Screen CCTV (DVRIP AVTalk) → AI Companion
                            </p>
                        </div>
                    </div>

                    {/* Primary Tab Navigation */}
                    <nav
                        aria-label="Dashboard sections"
                        className="flex items-center gap-1 rounded-xl bg-slate-100 p-1"
                    >
                        {(
                            [
                                {
                                    id: "studio",
                                    label: "Live 1:1 Studio",
                                    icon: Sparkles,
                                },
                                {
                                    id: "providers",
                                    label: "AI Providers",
                                    icon: Cpu,
                                },
                                {
                                    id: "hardware",
                                    label: "Camera & Mac",
                                    icon: Settings2,
                                },
                                {
                                    id: "logs",
                                    label: "History",
                                    icon: History,
                                },
                            ] as const
                        ).map((tab) => {
                            const Icon = tab.icon;
                            const active = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                        active
                                            ? "bg-white text-slate-900 shadow-xs"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    <Icon className="h-3.5 w-3.5" />
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </nav>

                    {/* Active Model Quick Switcher + Better Auth User */}
                    <div className="flex items-center gap-2.5">
                        <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 md:flex">
                            <Cpu className="h-3.5 w-3.5 text-slate-500" />
                            <select
                                aria-label="Active AI model provider"
                                value={activeProvider?.id || ""}
                                onChange={(e) => {
                                    setActiveProviderId(e.target.value);
                                    toast.success("Switched active AI model");
                                }}
                                className="max-w-[180px] bg-transparent text-xs font-medium text-slate-800 outline-none"
                            >
                                {providers.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <span className="hidden text-xs text-slate-500 lg:inline">
                            {user.name || user.email}
                        </span>
                        <LogoutButton />
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
                {activeTab === "studio" && (
                    <div className="grid gap-6 lg:grid-cols-12">
                        {/* LEFT COLUMN: 1:1 Interactive Physical CCTV Replica + PTZ Pad */}
                        <section className="space-y-4 lg:col-span-5 xl:col-span-4">
                            <div className="flex flex-col items-center rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90 p-5 shadow-xs">
                                <div className="mb-3 flex w-full items-center justify-between">
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900">
                                            {activeDevice?.name ||
                                                "iCSee Companion"}
                                        </h2>
                                        <p className="text-[11px] text-slate-500">
                                            1:1 Live Copy •{" "}
                                            {activeDevice?.screenWidth || 240}×
                                            {activeDevice?.screenHeight || 320}{" "}
                                            LCD
                                        </p>
                                    </div>
                                    <Badge
                                        variant="secondary"
                                        className={`text-[10px] capitalize ${
                                            emotion === "speaking"
                                                ? "bg-rose-100 text-rose-700"
                                                : emotion === "listening"
                                                  ? "bg-emerald-100 text-emerald-700"
                                                  : emotion === "thinking"
                                                    ? "bg-amber-100 text-amber-700"
                                                    : "bg-slate-100 text-slate-700"
                                        }`}
                                    >
                                        {emotion}
                                    </Badge>
                                </div>

                                <CctvHardwareReplica
                                    config={avatarConfig}
                                    emotion={emotion}
                                    speechLevel={speechLevel}
                                    panDeg={panDeg}
                                    tiltDeg={tiltDeg}
                                    caption={caption}
                                    cameraOnline={webcamOn || bridgeConnected}
                                    bridgeConnected={bridgeConnected}
                                    isCallActive={isListening}
                                    onCallButtonClick={toggleVoiceInput}
                                    onOpenPopout={openPopoutScreen}
                                />

                                {/* 360° Pan / 90° Tilt Hardware PTZ Controller */}
                                <div className="mt-4 w-full rounded-xl border border-slate-200/80 bg-white p-3.5">
                                    <div className="mb-2 flex items-center justify-between text-xs">
                                        <span className="font-semibold text-slate-700">
                                            360° Pan / 90° Tilt PTZ
                                        </span>
                                        <span className="font-mono text-[11px] text-slate-400">
                                            Pan {panDeg}° • Tilt {tiltDeg}°
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        <div />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handlePtz("up")}
                                            aria-label="Tilt up"
                                            className="h-8"
                                        >
                                            <ArrowUp className="h-3.5 w-3.5" />
                                        </Button>
                                        <div />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handlePtz("left")}
                                            aria-label="Pan left"
                                            className="h-8"
                                        >
                                            <ArrowLeft className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            onClick={() => handlePtz("center")}
                                            aria-label="Center camera"
                                            className="h-8 text-[11px]"
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handlePtz("right")}
                                            aria-label="Pan right"
                                            className="h-8"
                                        >
                                            <ArrowRight className="h-3.5 w-3.5" />
                                        </Button>
                                        <div />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handlePtz("down")}
                                            aria-label="Tilt down"
                                            className="h-8"
                                        >
                                            <ArrowDown className="h-3.5 w-3.5" />
                                        </Button>
                                        <div />
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* RIGHT COLUMN: See • Hear • Speak Console + Avatar Animation Studio */}
                        <section className="space-y-5 lg:col-span-7 xl:col-span-8">
                            {/* SEE + HEAR + SPEAK Live Interaction Card */}
                            <div className="grid gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs md:grid-cols-12">
                                {/* Camera Vision Feed ("SEE") */}
                                <div className="flex flex-col space-y-2.5 md:col-span-5">
                                    <div className="flex items-center justify-between">
                                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                            <Eye className="h-3.5 w-3.5 text-emerald-600" />
                                            Camera Eye (SEE)
                                        </span>
                                        <div className="flex rounded-lg bg-slate-100 p-0.5 text-[10px]">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setVisionSource("webcam")
                                                }
                                                className={`rounded-md px-2 py-0.5 font-medium ${
                                                    visionSource === "webcam"
                                                        ? "bg-white text-slate-900 shadow-2xs"
                                                        : "text-slate-500"
                                                }`}
                                            >
                                                Mac Cam
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setVisionSource("cctv")
                                                }
                                                className={`rounded-md px-2 py-0.5 font-medium ${
                                                    visionSource === "cctv"
                                                        ? "bg-white text-slate-900 shadow-2xs"
                                                        : "text-slate-500"
                                                }`}
                                            >
                                                Live CCTV
                                            </button>
                                        </div>
                                    </div>

                                    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                                        {visionSource === "webcam" ? (
                                            webcamOn ? (
                                                <video
                                                    ref={videoRef}
                                                    autoPlay
                                                    muted
                                                    playsInline
                                                    className="h-full w-full object-cover"
                                                />
                                            ) : (
                                                <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-slate-400">
                                                    <CameraOff className="h-6 w-6 opacity-60" />
                                                    <p className="text-[11px]">
                                                        Enable Mac webcam for
                                                        instant vision testing
                                                    </p>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="secondary"
                                                        onClick={toggleWebcam}
                                                        className="h-7 text-xs"
                                                    >
                                                        <Camera className="mr-1.5 h-3 w-3" />
                                                        Start Camera Eye
                                                    </Button>
                                                </div>
                                            )
                                        ) : (
                                            <div className="relative flex h-full flex-col items-center justify-center p-3 text-center text-slate-300">
                                                {bridgeConnected &&
                                                activeDevice ? (
                                                    /* biome-ignore lint/performance/noImgElement: MJPEG live CCTV stream */
                                                    <img
                                                        src={`${activeDevice.bridgeUrl.replace(/\/$/, "")}/mjpeg`}
                                                        alt="Live CCTV feed"
                                                        className="h-full w-full object-cover"
                                                    />
                                                ) : (
                                                    <div className="space-y-2">
                                                        <p className="text-xs font-medium text-white">
                                                            CCTV Stream Standby
                                                        </p>
                                                        <p className="text-[11px] text-slate-400">
                                                            Run{" "}
                                                            <code>
                                                                ./mac-setup.sh
                                                            </code>{" "}
                                                            on your Mac (
                                                            <code>
                                                                {activeDevice?.bridgeUrl ||
                                                                    "http://localhost:8765"}
                                                            </code>
                                                            ) or configure in{" "}
                                                            <strong>
                                                                Camera &amp; Mac
                                                            </strong>
                                                            .
                                                        </p>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="secondary"
                                                            disabled={
                                                                checkingBridge
                                                            }
                                                            onClick={() =>
                                                                void checkBridgeHealth(
                                                                    false,
                                                                )
                                                            }
                                                            className="h-7 text-xs"
                                                        >
                                                            {checkingBridge ? (
                                                                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                                                            ) : (
                                                                <Radio className="mr-1.5 h-3 w-3" />
                                                            )}
                                                            Connect Mac Bridge
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {webcamOn &&
                                            visionSource === "webcam" && (
                                                <button
                                                    type="button"
                                                    onClick={toggleWebcam}
                                                    className="absolute right-2 top-2 rounded-md bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-xs hover:bg-slate-900"
                                                >
                                                    Stop
                                                </button>
                                            )}
                                    </div>

                                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                                        <label className="inline-flex cursor-pointer items-center gap-1.5">
                                            <input
                                                type="checkbox"
                                                checked={attachVision}
                                                onChange={(e) =>
                                                    setAttachVision(
                                                        e.target.checked,
                                                    )
                                                }
                                                className="h-3.5 w-3.5 accent-slate-900"
                                            />
                                            Send camera frame with speech
                                        </label>
                                        {lastSnapshot && (
                                            <span className="font-mono text-[10px] text-emerald-600">
                                                Frame synced
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Live Voice + Conversation ("HEAR" + "SPEAK") */}
                                <div className="flex flex-col justify-between space-y-3 md:col-span-7">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="text-xs font-semibold text-slate-900">
                                                Live Companion Voice &amp; Chat
                                                (HEAR → SPEAK)
                                            </h3>
                                            <p className="text-[11px] text-slate-500">
                                                Brain:{" "}
                                                <strong className="text-slate-800">
                                                    {activeProvider?.name ||
                                                        "Not configured"}
                                                </strong>{" "}
                                                {activeProvider &&
                                                    !activeProvider.hasApiKey &&
                                                    activeProviderMeta?.requiresApiKey && (
                                                        <span className="text-amber-600">
                                                            (Demo mode — add key
                                                            in AI Providers)
                                                        </span>
                                                    )}
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => {
                                                if (!isMuted) stopSpeaking();
                                                setIsMuted((m) => !m);
                                            }}
                                            className="h-7 px-2 text-xs text-slate-600"
                                            title={
                                                isMuted
                                                    ? "Unmute companion voice"
                                                    : "Mute companion voice"
                                            }
                                        >
                                            {isMuted ? (
                                                <VolumeX className="h-3.5 w-3.5 text-rose-500" />
                                            ) : (
                                                <Volume2 className="h-3.5 w-3.5" />
                                            )}
                                        </Button>
                                    </div>

                                    {/* Mini live transcript */}
                                    <div className="h-36 space-y-2 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                                        {recentMessages.length === 0 ? (
                                            <div className="flex h-full items-center justify-center px-3 text-center text-xs text-slate-400">
                                                <p>
                                                    Press <strong>Talk</strong>{" "}
                                                    or send a message below to
                                                    hear &amp; see your CCTV
                                                    companion respond!
                                                </p>
                                            </div>
                                        ) : (
                                            recentMessages.map((msg) => (
                                                <div
                                                    key={msg.id}
                                                    className={`flex ${
                                                        msg.role === "user"
                                                            ? "justify-end"
                                                            : "justify-start"
                                                    }`}
                                                >
                                                    <div
                                                        className={`max-w-[85%] rounded-xl px-3 py-1.5 text-xs leading-relaxed ${
                                                            msg.role === "user"
                                                                ? "bg-slate-900 text-white"
                                                                : "border border-slate-200 bg-white text-slate-800"
                                                        }`}
                                                    >
                                                        {msg.content}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {/* Quick test prompts */}
                                    <div className="flex flex-wrap gap-1.5">
                                        {[
                                            "Halo! Apa kabar?",
                                            "Apa yang kamu lihat di kamera sekarang?",
                                            "What do you see on my desk?",
                                        ].map((q) => (
                                            <button
                                                key={q}
                                                type="button"
                                                disabled={isThinking}
                                                onClick={() =>
                                                    void sendCompanionMessage(q)
                                                }
                                                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 transition hover:border-slate-300 hover:bg-white disabled:opacity-50"
                                            >
                                                {q}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Voice + Text Input Bar */}
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            void sendCompanionMessage(
                                                promptInput,
                                            );
                                        }}
                                        className="flex items-center gap-2"
                                    >
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={toggleVoiceInput}
                                            className={`h-9 shrink-0 ${
                                                isListening
                                                    ? "bg-rose-600 text-white hover:bg-rose-700"
                                                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                                            }`}
                                        >
                                            {isListening ? (
                                                <>
                                                    <MicOff className="mr-1.5 h-3.5 w-3.5" />
                                                    Stop
                                                </>
                                            ) : (
                                                <>
                                                    <Mic className="mr-1.5 h-3.5 w-3.5" />
                                                    Talk
                                                </>
                                            )}
                                        </Button>
                                        <Input
                                            value={promptInput}
                                            onChange={(e) =>
                                                setPromptInput(e.target.value)
                                            }
                                            placeholder="Say or type something to your CCTV companion..."
                                            className="h-9 text-xs"
                                            disabled={isThinking}
                                        />
                                        <Button
                                            type="submit"
                                            size="sm"
                                            disabled={
                                                isThinking ||
                                                !promptInput.trim()
                                            }
                                            className="h-9 bg-slate-900 text-white hover:bg-slate-800"
                                        >
                                            {isThinking ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Send className="h-3.5 w-3.5" />
                                            )}
                                        </Button>
                                    </form>
                                </div>
                            </div>

                            {/* Avatar & Animation Preview Studio */}
                            <AvatarAnimationStudio
                                config={avatarConfig}
                                emotion={emotion}
                                onConfigChange={setAvatarConfig}
                                onEmotionPreview={(nextState) => {
                                    stopSpeaking();
                                    setEmotion(nextState);
                                    setCaption(
                                        `Previewing: ${nextState.toUpperCase()}`,
                                    );
                                    if (
                                        bridgeConnected &&
                                        activeDevice?.bridgeUrl
                                    ) {
                                        fetch(
                                            `${activeDevice.bridgeUrl.replace(/\/$/, "")}/avatar`,
                                            {
                                                method: "POST",
                                                headers: {
                                                    "Content-Type":
                                                        "application/json",
                                                },
                                                body: JSON.stringify({
                                                    ...avatarConfig,
                                                    emotion: nextState,
                                                }),
                                            },
                                        ).catch(() => {});
                                    }
                                }}
                                onSpeakSample={(phrase) =>
                                    speakWithLipSync(phrase, {
                                        nextEmotion: "happy",
                                    })
                                }
                                onSaveToDevice={handleSaveAvatarToDevice}
                                isSaving={isSavingAvatar}
                                onOpenPopout={openPopoutScreen}
                            />
                        </section>
                    </div>
                )}

                {activeTab === "providers" && (
                    <ProviderManagerPanel
                        providers={providers}
                        activeProviderId={activeProvider?.id ?? null}
                        onSelectActive={(id) => {
                            setActiveProviderId(id);
                            toast.success("Active AI model provider updated");
                        }}
                        onRefresh={refreshData}
                    />
                )}

                {activeTab === "hardware" && (
                    <HardwareSetupPanel
                        device={activeDevice}
                        onRefresh={refreshData}
                        onBridgeStatusChange={setBridgeConnected}
                    />
                )}

                {activeTab === "logs" && (
                    <ConversationLogsPanel
                        logs={logs}
                        onRefresh={refreshData}
                    />
                )}
            </main>
        </div>
    );
}
