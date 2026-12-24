"use client";

import { Cpu, Eye, Mic, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { CctvHardwareReplica } from "@/modules/companion/components/CctvHardwareReplica";
import {
    type CompanionEmotionState,
    DEFAULT_AVATAR_CONFIG,
} from "@/modules/companion/models/companion.model";

export function AuthCompanionShowcase() {
    const [emotion, setEmotion] = useState<CompanionEmotionState>("speaking");

    useEffect(() => {
        const states: CompanionEmotionState[] = [
            "speaking",
            "happy",
            "listening",
            "idle",
        ];
        let idx = 0;
        const timer = window.setInterval(() => {
            idx = (idx + 1) % states.length;
            setEmotion(states[idx]);
        }, 3200);
        return () => window.clearInterval(timer);
    }, []);

    return (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50 p-6 shadow-xs lg:p-8">
            <div className="mb-2 text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                    V380 Pro &amp; iCSee Screen CCTV
                </span>
                <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
                    Turn your screen CCTV into a talking AI companion
                </h2>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                    See through the 360° camera, hear through the mic, speak and
                    animate on its built-in LCD — powered by any AI model
                    provider you choose.
                </p>
            </div>

            <div className="my-1">
                <CctvHardwareReplica
                    config={DEFAULT_AVATAR_CONFIG}
                    emotion={emotion}
                    speechLevel={emotion === "speaking" ? 0.65 : 0}
                    panDeg={emotion === "listening" ? 18 : emotion === "happy" ? -12 : 0}
                    tiltDeg={emotion === "happy" ? 6 : 0}
                    caption={
                        emotion === "speaking"
                            ? "Halo! Siap menemani harimu!"
                            : emotion === "listening"
                              ? "Listening through CCTV mic..."
                              : "CamBuddy Live Preview"
                    }
                    compact
                />
            </div>

            <div className="grid w-full max-w-sm grid-cols-2 gap-2 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2">
                    <Eye className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Live Vision Feed</span>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2">
                    <Mic className="h-3.5 w-3.5 text-sky-600" />
                    <span>2-Way Voice Talk</span>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2">
                    <Volume2 className="h-3.5 w-3.5 text-rose-500" />
                    <span>Lip-Sync LCD Avatar</span>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2">
                    <Cpu className="h-3.5 w-3.5 text-amber-600" />
                    <span>7+ AI Providers</span>
                </div>
            </div>
        </div>
    );
}
