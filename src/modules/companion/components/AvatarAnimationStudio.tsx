"use client";

import {
    Check,
    ExternalLink,
    Palette,
    Play,
    Save,
    Sparkles,
    Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    ANIMATION_STATES,
    type AvatarAnimationConfig,
    type AvatarPreset,
    type CompanionEmotionState,
} from "@/modules/companion/models/companion.model";

interface AvatarAnimationStudioProps {
    config: AvatarAnimationConfig;
    emotion: CompanionEmotionState;
    onConfigChange: (next: AvatarAnimationConfig) => void;
    onEmotionPreview: (state: CompanionEmotionState) => void;
    onSpeakSample: (phrase: string) => void;
    onSaveToDevice: () => Promise<void>;
    isSaving: boolean;
    onOpenPopout: () => void;
}

const CHARACTER_OPTIONS: Array<{
    id: AvatarPreset;
    name: string;
    subtitle: string;
    defaultAccent: string;
    defaultBg: AvatarAnimationConfig["bgTheme"];
}> = [
    {
        id: "hijab_companion",
        name: "Nayla (Hijab)",
        subtitle: "Threads video style",
        defaultAccent: "#f472b6",
        defaultBg: "sky",
    },
    {
        id: "kawaii_bot",
        name: "Momo Bot",
        subtitle: "OLED equalizer face",
        defaultAccent: "#38bdf8",
        defaultBg: "slate",
    },
    {
        id: "minimal_orb",
        name: "Aura Orb",
        subtitle: "Voice waveform orb",
        defaultAccent: "#10b981",
        defaultBg: "slate",
    },
    {
        id: "warm_buddy",
        name: "Kiko Buddy",
        subtitle: "Desk headphone pal",
        defaultAccent: "#f59e0b",
        defaultBg: "cream",
    },
];

const ACCENT_SWATCHES = [
    { label: "Pink", value: "#f472b6" },
    { label: "Rose", value: "#fb7185" },
    { label: "Sky", value: "#38bdf8" },
    { label: "Emerald", value: "#10b981" },
    { label: "Amber", value: "#f59e0b" },
    { label: "Indigo", value: "#6366f1" },
];

const BG_OPTIONS: Array<{
    id: AvatarAnimationConfig["bgTheme"];
    label: string;
    swatch: string;
}> = [
    { id: "sky", label: "Sky", swatch: "bg-sky-200" },
    { id: "cream", label: "Cream", swatch: "bg-amber-100" },
    { id: "mint", label: "Mint", swatch: "bg-emerald-200" },
    { id: "sunset", label: "Blush", swatch: "bg-rose-200" },
    { id: "slate", label: "Night", swatch: "bg-slate-800" },
];

const TEST_PHRASES = [
    {
        label: "Test Bahasa Indonesia",
        text: "Halo! Aku Nayla, teman AI di layar CCTV kamu. Aku bisa lihat, dengar, dan ngobrol langsung dari sini!",
    },
    {
        label: "Test English Voice",
        text: "Hey there! I am live on your CCTV display. Ask me what I see through the camera anytime!",
    },
];

export function AvatarAnimationStudio({
    config,
    emotion,
    onConfigChange,
    onEmotionPreview,
    onSpeakSample,
    onSaveToDevice,
    isSaving,
    onOpenPopout,
}: AvatarAnimationStudioProps) {
    const update = (patch: Partial<AvatarAnimationConfig>) =>
        onConfigChange({ ...config, ...patch });

    return (
        <div className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Sparkles className="h-4 w-4 text-rose-500" />
                        Avatar & LCD Animation Studio
                    </h3>
                    <p className="text-xs text-slate-500">
                        Live preview updates the 1:1 CCTV screen and 240×320 broadcast popout immediately.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onOpenPopout}
                        className="h-8 text-xs"
                    >
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                        Popout Screen
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={onSaveToDevice}
                        disabled={isSaving}
                        className="h-8 bg-slate-900 text-xs text-white hover:bg-slate-800"
                    >
                        <Save className="mr-1.5 h-3.5 w-3.5" />
                        {isSaving ? "Saving..." : "Save to Camera"}
                    </Button>
                </div>
            </div>

            {/* 1. Character Selector */}
            <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Companion Character
                </Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {CHARACTER_OPTIONS.map((char) => {
                        const active = config.preset === char.id;
                        return (
                            <button
                                key={char.id}
                                type="button"
                                onClick={() =>
                                    update({
                                        preset: char.id,
                                        accentColor: char.defaultAccent,
                                        bgTheme: char.defaultBg,
                                        companionName: char.name.split(" ")[0],
                                    })
                                }
                                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                                    active
                                        ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                                        : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white"
                                }`}
                            >
                                <div className="flex w-full items-center justify-between">
                                    <span className="text-xs font-semibold">
                                        {char.name}
                                    </span>
                                    {active && <Check className="h-3.5 w-3.5" />}
                                </div>
                                <span
                                    className={`mt-0.5 text-[11px] ${
                                        active
                                            ? "text-slate-300"
                                            : "text-slate-500"
                                    }`}
                                >
                                    {char.subtitle}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 2. Animation State & Lip-Sync Tester */}
            <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Test Animation State
                </Label>
                <div className="flex flex-wrap gap-1.5">
                    {ANIMATION_STATES.map((state) => {
                        const active = emotion === state;
                        return (
                            <button
                                key={state}
                                type="button"
                                onClick={() => onEmotionPreview(state)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                                    active
                                        ? "border-rose-500 bg-rose-50 text-rose-700"
                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                            >
                                <Play className="h-3 w-3" />
                                {state}
                            </button>
                        );
                    })}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                    {TEST_PHRASES.map((item) => (
                        <Button
                            key={item.label}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onSpeakSample(item.text)}
                            className="h-8 border-emerald-200 bg-emerald-50/60 text-xs text-emerald-800 hover:bg-emerald-100/70"
                        >
                            <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                            {item.label} (Lip-Sync)
                        </Button>
                    ))}
                </div>
            </div>

            {/* 3. Colors, Background & Companion Name */}
            <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                    <Label className="text-xs text-slate-600">
                        Companion Name
                    </Label>
                    <Input
                        value={config.companionName}
                        onChange={(e) =>
                            update({ companionName: e.target.value })
                        }
                        placeholder="Nayla"
                        className="h-8 text-xs"
                    />
                </div>

                <div className="space-y-1.5">
                    <Label className="flex items-center gap-1 text-xs text-slate-600">
                        <Palette className="h-3.5 w-3.5" />
                        Hijab / Accent Color
                    </Label>
                    <div className="flex items-center gap-1.5">
                        {ACCENT_SWATCHES.map((sw) => (
                            <button
                                key={sw.value}
                                type="button"
                                title={sw.label}
                                onClick={() => update({ accentColor: sw.value })}
                                className={`h-6 w-6 rounded-full border-2 transition ${
                                    config.accentColor === sw.value
                                        ? "scale-110 border-slate-900"
                                        : "border-white shadow-xs"
                                }`}
                                style={{ backgroundColor: sw.value }}
                            />
                        ))}
                        <input
                            type="color"
                            value={config.accentColor}
                            onChange={(e) =>
                                update({ accentColor: e.target.value })
                            }
                            aria-label="Custom accent color"
                            className="h-6 w-6 cursor-pointer rounded border border-slate-200 p-0"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <Label className="text-xs text-slate-600">
                        LCD Background
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                        {BG_OPTIONS.map((bg) => (
                            <button
                                key={bg.id}
                                type="button"
                                onClick={() => update({ bgTheme: bg.id })}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                                    config.bgTheme === bg.id
                                        ? "border-slate-900 bg-slate-900 text-white"
                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                            >
                                <span
                                    className={`h-2.5 w-2.5 rounded-full border border-black/10 ${bg.swatch}`}
                                />
                                {bg.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* 4. Motion Sliders & LCD HUD Toggles */}
            <div className="grid gap-4 border-t border-slate-100 pt-3.5 sm:grid-cols-3">
                <label className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                        <span>Animation Speed</span>
                        <span className="font-mono text-slate-900">
                            {config.animationSpeed.toFixed(1)}×
                        </span>
                    </div>
                    <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        value={config.animationSpeed}
                        onChange={(e) =>
                            update({
                                animationSpeed: Number.parseFloat(
                                    e.target.value,
                                ),
                            })
                        }
                        className="w-full accent-slate-900"
                    />
                </label>

                <label className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                        <span>Mouth Lip-Sync</span>
                        <span className="font-mono text-slate-900">
                            {config.mouthSensitivity.toFixed(2)}×
                        </span>
                    </div>
                    <input
                        type="range"
                        min={0.6}
                        max={1.8}
                        step={0.05}
                        value={config.mouthSensitivity}
                        onChange={(e) =>
                            update({
                                mouthSensitivity: Number.parseFloat(
                                    e.target.value,
                                ),
                            })
                        }
                        className="w-full accent-slate-900"
                    />
                </label>

                <label className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                        <span>Blink Frequency</span>
                        <span className="font-mono text-slate-900">
                            {config.blinkRate.toFixed(1)}×
                        </span>
                    </div>
                    <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        value={config.blinkRate}
                        onChange={(e) =>
                            update({
                                blinkRate: Number.parseFloat(e.target.value),
                            })
                        }
                        className="w-full accent-slate-900"
                    />
                </label>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                        type="checkbox"
                        checked={config.showWifiHud}
                        onChange={(e) =>
                            update({ showWifiHud: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900"
                    />
                    Wi-Fi icon on LCD (reference video style)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                        type="checkbox"
                        checked={config.showClockHud}
                        onChange={(e) =>
                            update({ showClockHud: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900"
                    />
                    Clock overlay
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                        type="checkbox"
                        checked={config.showSubtitleBar}
                        onChange={(e) =>
                            update({ showSubtitleBar: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900"
                    />
                    Live subtitle bar
                </label>
            </div>
        </div>
    );
}
