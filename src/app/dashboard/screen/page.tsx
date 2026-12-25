"use client";

import { useEffect, useRef, useState } from "react";
import { renderAvatarFrame } from "@/modules/companion/components/CctvHardwareReplica";
import {
    type AvatarAnimationConfig,
    type CompanionEmotionState,
    DEFAULT_AVATAR_CONFIG,
} from "@/modules/companion/models/companion.model";

const AVATAR_STORAGE_KEY = "cambuddy.avatar.config.v1";

/**
 * Clean, chrome-free 240x320 LCD broadcast view synced in real time with the main dashboard.
 * Point macOS OBS Virtual Camera or a window capture straight at this popout to mirror
 * your live animated talking companion onto the V380 Pro video-call screen.
 */
export default function CompanionLcdPopoutPage() {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [state, setState] = useState<{
        config: AvatarAnimationConfig;
        emotion: CompanionEmotionState;
        speechLevel: number;
        caption: string;
    }>({
        config: DEFAULT_AVATAR_CONFIG,
        emotion: "idle",
        speechLevel: 0,
        caption: "",
    });

    const stateRef = useRef(state);
    stateRef.current = state;

    useEffect(() => {
        try {
            const raw = localStorage.getItem(AVATAR_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<AvatarAnimationConfig>;
                setState((prev) => ({
                    ...prev,
                    config: { ...prev.config, ...parsed },
                }));
            }
        } catch {
            // ignore
        }

        if (typeof BroadcastChannel === "undefined") return;
        const ch = new BroadcastChannel("cambuddy-lcd-sync");
        ch.onmessage = (ev: MessageEvent) => {
            const msg = ev.data as {
                type?: string;
                config?: AvatarAnimationConfig;
                emotion?: CompanionEmotionState;
                speechLevel?: number;
                caption?: string;
            };
            if (msg?.type === "state") {
                setState((prev) => ({
                    config: msg.config ?? prev.config,
                    emotion: msg.emotion ?? prev.emotion,
                    speechLevel: msg.speechLevel ?? prev.speechLevel,
                    caption: msg.caption ?? prev.caption,
                }));
            }
        };
        return () => ch.close();
    }, []);

    useEffect(() => {
        let rafId = 0;
        const start = performance.now();
        const loop = (now: number) => {
            const canvas = canvasRef.current;
            const ctx = canvas?.getContext("2d");
            if (ctx) {
                const tSec = (now - start) / 1000;
                const s = stateRef.current;
                const mouth =
                    s.speechLevel > 0.04
                        ? s.speechLevel
                        : s.emotion === "speaking"
                          ? Math.max(
                                0.08,
                                0.5 +
                                    0.32 *
                                        Math.sin(
                                            tSec * 14 * s.config.animationSpeed,
                                        ) +
                                    0.18 *
                                        Math.sin(
                                            tSec * 23 * s.config.animationSpeed,
                                        ),
                            )
                          : 0;
                renderAvatarFrame(
                    ctx,
                    tSec,
                    s.config,
                    s.emotion,
                    mouth,
                    s.caption,
                );
            }
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafId);
    }, []);

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-black p-2">
            <canvas
                ref={canvasRef}
                width={240}
                height={320}
                className="h-[min(92vh,480px)] w-auto rounded-xl shadow-2xl"
            />
            <p className="mt-2 font-mono text-[10px] text-slate-400">
                240×320 Broadcast LCD • Synced with CamBuddy Dashboard
            </p>
        </div>
    );
}
