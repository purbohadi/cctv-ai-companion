"use client";

import {
    CheckCircle2,
    Cpu,
    Eye,
    KeyRound,
    Loader2,
    Plus,
    Radio,
    Star,
    Trash2,
    Zap,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    AI_PROVIDER_TYPES,
    type AiProviderType,
    PROVIDER_CATALOG,
    type SafeAiProvider,
} from "@/modules/companion/models/companion.model";

interface ProviderManagerPanelProps {
    providers: SafeAiProvider[];
    activeProviderId: string | null;
    onSelectActive: (id: string) => void;
    onRefresh: () => Promise<void>;
}

interface ProviderFormState {
    id?: string;
    name: string;
    providerType: AiProviderType;
    transportMode: "realtime" | "turn_based";
    apiKey: string;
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
}

const DEFAULT_SYSTEM_PROMPT =
    "Kamu adalah Nayla, AI companion ramah yang hidup di layar CCTV V380 Pro. Kamu bisa melihat melalui kamera, mendengar suara, dan berbicara balik singkat & natural (1-3 kalimat). Saat frame kamera dikirim, komentari secara hangat apa yang kamu lihat.";

function emptyForm(type: AiProviderType = "gemini"): ProviderFormState {
    const meta = PROVIDER_CATALOG[type];
    return {
        name: `${meta.shortLabel} (${meta.defaultModel})`,
        providerType: type,
        transportMode: meta.supportsRealtime ? "realtime" : "turn_based",
        apiKey: "",
        baseUrl: meta.defaultBaseUrl,
        model: meta.defaultModel,
        sttProvider: type === "ollama" ? "local_whisper" : "browser",
        ttsProvider: meta.defaultTts,
        voice: meta.defaultVoice,
        language: "id-ID",
        systemPrompt: DEFAULT_SYSTEM_PROMPT,
        temperature: 0.7,
        visionIntervalSec: 5,
        isDefault: false,
    };
}

export function ProviderManagerPanel({
    providers,
    activeProviderId,
    onSelectActive,
    onRefresh,
}: ProviderManagerPanelProps) {
    const [editing, setEditing] = useState<ProviderFormState | null>(null);
    const [saving, setSaving] = useState(false);
    const [testingId, setTestingId] = useState<string | null>(null);
    const [testResults, setTestResults] = useState<
        Record<string, { ok: boolean; message: string; sample?: string }>
    >({});

    const startNew = (type: AiProviderType = "gemini") => {
        setEditing(emptyForm(type));
    };

    const startEdit = (p: SafeAiProvider) => {
        setEditing({
            id: p.id,
            name: p.name,
            providerType: p.providerType,
            transportMode: p.transportMode,
            apiKey: "",
            baseUrl: p.baseUrl,
            model: p.model,
            sttProvider: p.sttProvider,
            ttsProvider: p.ttsProvider,
            voice: p.voice,
            language: p.language,
            systemPrompt: p.systemPrompt,
            temperature: p.temperature,
            visionIntervalSec: p.visionIntervalSec,
            isDefault: p.isDefault,
        });
    };

    const handleTypeSwitch = (nextType: AiProviderType) => {
        if (!editing) return;
        const meta = PROVIDER_CATALOG[nextType];
        setEditing({
            ...editing,
            providerType: nextType,
            name: editing.id
                ? editing.name
                : `${meta.shortLabel} (${meta.defaultModel})`,
            baseUrl: meta.defaultBaseUrl,
            model: meta.defaultModel,
            transportMode: meta.supportsRealtime ? "realtime" : "turn_based",
            voice: meta.defaultVoice,
            ttsProvider: meta.defaultTts,
        });
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editing) return;
        setSaving(true);
        try {
            const url = editing.id
                ? `/api/companion/providers/${editing.id}`
                : "/api/companion/providers";
            const method = editing.id ? "PATCH" : "POST";
            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(editing),
            });
            const data = (await res.json()) as {
                error?: string;
                provider?: SafeAiProvider;
            };
            if (!res.ok) {
                throw new Error(data.error || "Failed to save provider");
            }
            toast.success(
                editing.id ? "AI provider updated" : "AI provider created",
            );
            setEditing(null);
            await onRefresh();
            if (data.provider?.id) {
                onSelectActive(data.provider.id);
            }
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : "Could not save provider",
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        try {
            const res = await fetch(`/api/companion/providers/${id}`, {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Delete failed");
            toast.success("Provider deleted");
            await onRefresh();
        } catch {
            toast.error("Failed to delete provider");
        }
    };

    const handleSetDefault = async (id: string) => {
        try {
            const res = await fetch(`/api/companion/providers/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isDefault: true }),
            });
            if (!res.ok) throw new Error("Update failed");
            onSelectActive(id);
            toast.success("Default AI provider updated");
            await onRefresh();
        } catch {
            toast.error("Could not set default provider");
        }
    };

    const handleTest = async (id: string) => {
        setTestingId(id);
        try {
            const res = await fetch("/api/companion/providers/test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ providerId: id }),
            });
            const data = (await res.json()) as {
                ok: boolean;
                message: string;
                sample?: string;
            };
            setTestResults((prev) => ({ ...prev, [id]: data }));
            if (data.ok) {
                toast.success(data.message);
            } else {
                toast.error(data.message);
            }
        } catch {
            toast.error("Connection test failed");
        } finally {
            setTestingId(null);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header & Quick Add Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <Cpu className="h-4.5 w-4.5 text-slate-700" />
                        Configurable AI Model Providers
                    </h2>
                    <p className="text-xs text-slate-500">
                        Switch your CCTV companion&apos;s brain anytime between Gemini Live, OpenAI, Claude, OpenRouter, Groq, local Ollama on Mac, or any OpenAI-compatible API.
                    </p>
                </div>
                <Button
                    type="button"
                    onClick={() => startNew("gemini")}
                    className="bg-slate-900 text-white hover:bg-slate-800"
                    size="sm"
                >
                    <Plus className="mr-1.5 h-4 w-4" />
                    Add AI Provider
                </Button>
            </div>

            {/* Editor Drawer / Card */}
            {editing && (
                <form
                    onSubmit={handleSave}
                    className="space-y-4 rounded-2xl border border-slate-300 bg-white p-5 shadow-sm"
                >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                            {editing.id
                                ? "Edit AI Provider Profile"
                                : "New AI Provider Profile"}
                        </h3>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditing(null)}
                        >
                            Cancel
                        </Button>
                    </div>

                    {/* Provider Type Selector Pills */}
                    <div className="space-y-1.5">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Model Provider
                        </Label>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                            {AI_PROVIDER_TYPES.map((type) => {
                                const meta = PROVIDER_CATALOG[type];
                                const active = editing.providerType === type;
                                return (
                                    <button
                                        key={type}
                                        type="button"
                                        onClick={() => handleTypeSwitch(type)}
                                        className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                                            active
                                                ? "border-slate-900 bg-slate-900 text-white"
                                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-white"
                                        }`}
                                    >
                                        {meta.shortLabel}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-xs text-slate-500">
                            {PROVIDER_CATALOG[editing.providerType].description}
                        </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs">Profile Name</Label>
                            <Input
                                required
                                value={editing.name}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        name: e.target.value,
                                    })
                                }
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">Model ID</Label>
                            <Input
                                required
                                value={editing.model}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        model: e.target.value,
                                    })
                                }
                                placeholder="gemini-2.5-flash"
                            />
                            <div className="flex flex-wrap gap-1 pt-0.5">
                                {PROVIDER_CATALOG[
                                    editing.providerType
                                ].suggestedModels.map((m) => (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() =>
                                            setEditing({ ...editing, model: m })
                                        }
                                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-200"
                                    >
                                        {m}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                API Key{" "}
                                {editing.id
                                    ? "(leave blank to keep existing)"
                                    : PROVIDER_CATALOG[editing.providerType]
                                            .requiresApiKey
                                      ? "(required for live calls)"
                                      : "(optional for local)"}
                            </Label>
                            <Input
                                type="password"
                                value={editing.apiKey}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        apiKey: e.target.value,
                                    })
                                }
                                placeholder={
                                    editing.providerType === "ollama"
                                        ? "Not required for local Ollama"
                                        : "Paste provider API key"
                                }
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">Base URL</Label>
                            <Input
                                value={editing.baseUrl}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        baseUrl: e.target.value,
                                    })
                                }
                                placeholder="https://..."
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                Transport / Voice Pipeline
                            </Label>
                            <select
                                value={editing.transportMode}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        transportMode: e.target.value as
                                            | "realtime"
                                            | "turn_based",
                                    })
                                }
                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                            >
                                <option value="realtime">
                                    Realtime Multimodal (Gemini Live / OpenAI Realtime)
                                </option>
                                <option value="turn_based">
                                    Turn-Based (STT → Vision LLM → TTS)
                                </option>
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1.5">
                                <Label className="text-xs">TTS Engine</Label>
                                <select
                                    value={editing.ttsProvider}
                                    onChange={(e) =>
                                        setEditing({
                                            ...editing,
                                            ttsProvider: e.target.value,
                                        })
                                    }
                                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 py-1 text-xs shadow-xs"
                                >
                                    <option value="browser">
                                        Browser Web Speech
                                    </option>
                                    <option value="openai">OpenAI TTS</option>
                                    <option value="edge_tts">
                                        Edge TTS (Mac Bridge)
                                    </option>
                                    <option value="gemini">
                                        Gemini Live Audio
                                    </option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">Voice</Label>
                                <Input
                                    value={editing.voice}
                                    onChange={(e) =>
                                        setEditing({
                                            ...editing,
                                            voice: e.target.value,
                                        })
                                    }
                                    placeholder="Aoede / nova"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">Spoken Language</Label>
                            <select
                                value={editing.language}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        language: e.target.value,
                                    })
                                }
                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                            >
                                <option value="id-ID">
                                    Bahasa Indonesia (id-ID)
                                </option>
                                <option value="en-US">English (en-US)</option>
                                <option value="ms-MY">
                                    Bahasa Melayu (ms-MY)
                                </option>
                                <option value="ja-JP">Japanese (ja-JP)</option>
                            </select>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                Temperature ({editing.temperature.toFixed(1)})
                            </Label>
                            <input
                                type="range"
                                min={0}
                                max={1.5}
                                step={0.1}
                                value={editing.temperature}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        temperature: Number.parseFloat(
                                            e.target.value,
                                        ),
                                    })
                                }
                                className="mt-2 w-full accent-slate-900"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                Vision Snapshot Cadence (sec)
                            </Label>
                            <Input
                                type="number"
                                min={1}
                                max={60}
                                value={editing.visionIntervalSec}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        visionIntervalSec:
                                            Number.parseInt(e.target.value, 10) ||
                                            5,
                                    })
                                }
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            Companion Persona / System Prompt
                        </Label>
                        <Textarea
                            rows={3}
                            value={editing.systemPrompt}
                            onChange={(e) =>
                                setEditing({
                                    ...editing,
                                    systemPrompt: e.target.value,
                                })
                            }
                        />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                            <input
                                type="checkbox"
                                checked={editing.isDefault}
                                onChange={(e) =>
                                    setEditing({
                                        ...editing,
                                        isDefault: e.target.checked,
                                    })
                                }
                                className="h-4 w-4 accent-slate-900"
                            />
                            Set as default companion AI provider
                        </label>
                        <Button
                            type="submit"
                            disabled={saving}
                            className="bg-slate-900 text-white hover:bg-slate-800"
                        >
                            {saving ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Saving...
                                </>
                            ) : (
                                "Save Provider"
                            )}
                        </Button>
                    </div>
                </form>
            )}

            {/* Saved Providers Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {providers.map((p) => {
                    const meta =
                        PROVIDER_CATALOG[p.providerType] ||
                        PROVIDER_CATALOG.openai_compatible;
                    const isActive = p.id === activeProviderId;
                    const testResult = testResults[p.id];
                    return (
                        <div
                            key={p.id}
                            className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs transition ${
                                isActive
                                    ? "border-slate-900 ring-1 ring-slate-900/10"
                                    : "border-slate-200 hover:border-slate-300"
                            }`}
                        >
                            <div className="space-y-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-1.5">
                                            <h3 className="text-sm font-semibold text-slate-900">
                                                {p.name}
                                            </h3>
                                            {p.isDefault && (
                                                <Badge
                                                    variant="secondary"
                                                    className="bg-emerald-50 text-[10px] text-emerald-700"
                                                >
                                                    Default
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                            {meta.shortLabel} • {p.model}
                                        </p>
                                    </div>
                                    <Badge
                                        variant="outline"
                                        className="text-[10px] capitalize"
                                    >
                                        {p.transportMode.replace("_", " ")}
                                    </Badge>
                                </div>

                                <div className="flex flex-wrap gap-1.5 text-[11px]">
                                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                                        <Eye className="h-3 w-3" />
                                        Vision {p.visionIntervalSec}s
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                                        <Radio className="h-3 w-3" />
                                        {p.voice} ({p.language})
                                    </span>
                                    <span
                                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                                            p.hasApiKey || !meta.requiresApiKey
                                                ? "bg-emerald-50 text-emerald-700"
                                                : "bg-amber-50 text-amber-700"
                                        }`}
                                    >
                                        <KeyRound className="h-3 w-3" />
                                        {p.hasApiKey
                                            ? p.apiKeyPreview
                                            : meta.requiresApiKey
                                              ? "Demo mode (no key)"
                                              : "Local / No key needed"}
                                    </span>
                                </div>

                                <p className="line-clamp-2 text-xs text-slate-500">
                                    {p.systemPrompt}
                                </p>

                                {testResult && (
                                    <div
                                        className={`rounded-lg px-2.5 py-2 text-xs ${
                                            testResult.ok
                                                ? "bg-emerald-50 text-emerald-800"
                                                : "bg-rose-50 text-rose-800"
                                        }`}
                                    >
                                        <div className="font-medium">
                                            {testResult.message}
                                        </div>
                                        {testResult.sample && (
                                            <div className="mt-0.5 opacity-80">
                                                &ldquo;{testResult.sample}&rdquo;
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={
                                            isActive ? "default" : "outline"
                                        }
                                        onClick={() => onSelectActive(p.id)}
                                        className="h-7 text-xs"
                                    >
                                        {isActive ? (
                                            <>
                                                <CheckCircle2 className="mr-1 h-3 w-3" />
                                                Active
                                            </>
                                        ) : (
                                            "Use Now"
                                        )}
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleTest(p.id)}
                                        disabled={testingId === p.id}
                                        className="h-7 text-xs"
                                    >
                                        {testingId === p.id ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                            <>
                                                <Zap className="mr-1 h-3 w-3" />
                                                Test
                                            </>
                                        )}
                                    </Button>
                                </div>

                                <div className="flex items-center gap-1">
                                    {!p.isDefault && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            title="Set as default"
                                            onClick={() =>
                                                handleSetDefault(p.id)
                                            }
                                            className="h-7 px-2 text-xs text-slate-600"
                                        >
                                            <Star className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => startEdit(p)}
                                        className="h-7 px-2 text-xs text-slate-600"
                                    >
                                        Edit
                                    </Button>
                                    {providers.length > 1 && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => handleDelete(p.id)}
                                            className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
