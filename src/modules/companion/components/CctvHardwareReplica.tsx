"use client";

import { ExternalLink, Phone, Radio, Volume2 } from "lucide-react";
import { useEffect, useRef } from "react";
import type {
    AvatarAnimationConfig,
    CompanionEmotionState,
} from "@/modules/companion/models/companion.model";

export interface CctvHardwareReplicaProps {
    config: AvatarAnimationConfig;
    emotion: CompanionEmotionState;
    /** 0..1 instantaneous audio / speech amplitude driving mouth lip-sync */
    speechLevel: number;
    /** Current pan angle in degrees (-180..180) for the 360° top camera head */
    panDeg: number;
    /** Current tilt angle in degrees (-45..45) for the 90° vertical tilt */
    tiltDeg: number;
    /** Live spoken caption displayed along the bottom of the LCD */
    caption?: string;
    /** Whether camera eye / vision input is active */
    cameraOnline?: boolean;
    /** Whether the local Mac bridge is connected */
    bridgeConnected?: boolean;
    /** Click handler for the physical video-call button on the CCTV base */
    onCallButtonClick?: () => void;
    /** Whether a live voice call / listening session is active */
    isCallActive?: boolean;
    /** Compact mode for auth screen preview */
    compact?: boolean;
    /** Optional callback exposing the 240x320 LCD canvas element */
    onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
    /** Optional popout button handler */
    onOpenPopout?: () => void;
}

const BG_PALETTES: Record<
    AvatarAnimationConfig["bgTheme"],
    { top: string; bottom: string; glow: string; darkText: boolean }
> = {
    sky: {
        top: "#bfe6ff",
        bottom: "#e0f2fe",
        glow: "#ffffff",
        darkText: true,
    },
    cream: {
        top: "#fef3c7",
        bottom: "#fffbeb",
        glow: "#fde68a",
        darkText: true,
    },
    mint: {
        top: "#a7f3d0",
        bottom: "#ecfdf5",
        glow: "#6ee7b7",
        darkText: true,
    },
    sunset: {
        top: "#fecdd3",
        bottom: "#fff1f2",
        glow: "#fda4af",
        darkText: true,
    },
    slate: {
        top: "#0f172a",
        bottom: "#1e293b",
        glow: "#38bdf8",
        darkText: false,
    },
};

function drawWifiIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";

    ctx.beginPath();
    ctx.arc(x, y + 7, 1.8, 0, Math.PI * 2);
    ctx.fill();

    for (const r of [6, 10.5, 15]) {
        ctx.beginPath();
        ctx.arc(x, y + 7, r, -Math.PI * 0.78, -Math.PI * 0.22);
        ctx.stroke();
    }
    ctx.restore();
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function darkenHex(hex: string, factor = 0.8): string {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return "#db2777";
    const r = Math.max(
        0,
        Math.min(255, Math.round(Number.parseInt(clean.slice(0, 2), 16) * factor)),
    );
    const g = Math.max(
        0,
        Math.min(255, Math.round(Number.parseInt(clean.slice(2, 4), 16) * factor)),
    );
    const b = Math.max(
        0,
        Math.min(255, Math.round(Number.parseInt(clean.slice(4, 6), 16) * factor)),
    );
    return `rgb(${r}, ${g}, ${b})`;
}

export function renderAvatarFrame(
    ctx: CanvasRenderingContext2D,
    tSec: number,
    config: AvatarAnimationConfig,
    emotion: CompanionEmotionState,
    mouthOpen: number,
    caption?: string,
) {
    const W = 240;
    const H = 320;
    const palette = BG_PALETTES[config.bgTheme] || BG_PALETTES.sky;

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, palette.top);
    bgGrad.addColorStop(1, palette.bottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle ambient halo behind character
    const pulse =
        emotion === "speaking" || emotion === "listening"
            ? 1 + mouthOpen * 0.12 + Math.sin(tSec * 4) * 0.03
            : 1 + Math.sin(tSec * 1.8) * 0.025;
    const halo = ctx.createRadialGradient(
        W / 2,
        H * 0.5,
        12,
        W / 2,
        H * 0.5,
        118 * pulse,
    );
    halo.addColorStop(0, `${palette.glow}aa`);
    halo.addColorStop(1, `${palette.glow}00`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // Compute universal blink & head bob
    const blinkPeriod = 3.6 / Math.max(0.4, config.blinkRate);
    const blinkPhase = (tSec % blinkPeriod) / blinkPeriod;
    const isBlinking =
        emotion === "sleepy"
            ? true
            : blinkPhase > 0.945 && blinkPhase < 0.99;
    const bobY =
        Math.sin(tSec * 2.4 * config.animationSpeed) *
        (emotion === "happy" ? 5.5 : emotion === "speaking" ? 3.5 : 2.2);
    const headTilt =
        emotion === "thinking"
            ? -0.055 + Math.sin(tSec * 1.4) * 0.02
            : emotion === "listening"
              ? 0.045 + Math.sin(tSec * 2.2) * 0.015
              : Math.sin(tSec * 1.1 * config.animationSpeed) * 0.018;
    const eyeLookX =
        emotion === "thinking"
            ? 4.5 * Math.sin(tSec * 1.3)
            : emotion === "listening"
              ? 0
              : Math.sin(tSec * 0.7) * 1.6;
    const eyeLookY = emotion === "thinking" ? -3.5 : 0;

    ctx.save();
    ctx.translate(W / 2, H * 0.55 + bobY);
    ctx.rotate(headTilt);

    if (config.preset === "hijab_companion") {
        // Inspired by @bagusprasetyo.id's Threads video: friendly 2D companion in customizable hijab & crisp white top
        const hijabMain = config.accentColor || "#f472b6";
        const hijabShade = darkenHex(hijabMain, 0.84);
        const hijabDeep = darkenHex(hijabMain, 0.7);

        // White shoulders / top
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, 120, 86, 56, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Outer Hijab hood & drape
        ctx.fillStyle = hijabMain;
        ctx.beginPath();
        ctx.moveTo(-74, 118);
        ctx.bezierCurveTo(-84, 30, -82, -108, 0, -112);
        ctx.bezierCurveTo(82, -108, 84, 30, 74, 118);
        ctx.quadraticCurveTo(0, 136, -74, 118);
        ctx.closePath();
        ctx.fill();

        // Soft Hijab drape fold across chest
        ctx.fillStyle = hijabShade;
        ctx.beginPath();
        ctx.moveTo(-66, 48);
        ctx.quadraticCurveTo(0, 96, 66, 48);
        ctx.quadraticCurveTo(56, 108, 0, 114);
        ctx.quadraticCurveTo(-56, 108, -66, 48);
        ctx.closePath();
        ctx.fill();

        // Inner hijab shadow rim
        ctx.fillStyle = hijabDeep;
        ctx.beginPath();
        ctx.ellipse(0, -16, 59, 66, 0, 0, Math.PI * 2);
        ctx.fill();

        // Face shape
        ctx.fillStyle = "#ffe6d5";
        ctx.beginPath();
        ctx.ellipse(0, -14, 53, 59, 0, 0, Math.PI * 2);
        ctx.fill();

        // Rosy cheeks
        ctx.fillStyle =
            emotion === "happy" || emotion === "laughing"
                ? "rgba(244, 114, 182, 0.48)"
                : emotion === "sad"
                  ? "rgba(148, 163, 184, 0.2)"
                  : "rgba(251, 113, 133, 0.25)";
        ctx.beginPath();
        ctx.ellipse(-30, 2, 10.5, 6, 0, 0, Math.PI * 2);
        ctx.ellipse(30, 2, 10.5, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Eyebrows
        ctx.strokeStyle = "#5b3a29";
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        const browOffset =
            emotion === "surprised"
                ? -5
                : emotion === "thinking"
                  ? -2.5
                  : emotion === "sad"
                    ? 2
                    : 0;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            if (emotion === "sad") {
                // Inner corners raised, outer corners drooped (sad/worried look)
                ctx.moveTo(side * 13, -39);
                ctx.quadraticCurveTo(side * 24, -36, side * 35, -31);
            } else {
                ctx.moveTo(side * 14, -36 + browOffset);
                ctx.quadraticCurveTo(
                    side * 24,
                    -41 +
                        browOffset +
                        (emotion === "thinking" && side === 1 ? -4 : 0),
                    side * 34,
                    -35 + browOffset,
                );
            }
            ctx.stroke();
        }

        // Eyes
        for (const side of [-1, 1]) {
            const ex = side * 23;
            const ey = -16;
            if (emotion === "happy" || emotion === "laughing") {
                ctx.strokeStyle = "#1e1b24";
                ctx.lineWidth = emotion === "laughing" ? 3.8 : 3.2;
                ctx.beginPath();
                ctx.arc(
                    ex,
                    ey + (emotion === "laughing" ? 4 : 3),
                    emotion === "laughing" ? 10 : 9,
                    Math.PI * 1.12,
                    Math.PI * 1.88,
                );
                ctx.stroke();
            } else if (isBlinking) {
                ctx.strokeStyle = "#1e1b24";
                ctx.lineWidth = 2.8;
                ctx.beginPath();
                ctx.moveTo(ex - 9, ey);
                ctx.quadraticCurveTo(ex, ey + 4, ex + 9, ey);
                ctx.stroke();
            } else {
                // Eye white
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.ellipse(ex, ey, 10.5, 11.5, 0, 0, Math.PI * 2);
                ctx.fill();

                // Pupil
                ctx.fillStyle = "#1e1b24";
                ctx.beginPath();
                ctx.arc(
                    ex + eyeLookX,
                    ey + eyeLookY + (emotion === "sad" ? 2 : 0),
                    7.2,
                    0,
                    Math.PI * 2,
                );
                ctx.fill();

                // Catchlights (extra glistening tear shine when sad)
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(ex + eyeLookX - 2.6, ey + eyeLookY - 3, 2.6, 0, Math.PI * 2);
                ctx.arc(ex + eyeLookX + 2.8, ey + eyeLookY + 2.4, 1.3, 0, Math.PI * 2);
                ctx.fill();
                if (emotion === "sad") {
                    ctx.fillStyle = "rgba(56, 189, 248, 0.72)";
                    ctx.beginPath();
                    ctx.ellipse(ex + side * 4, ey + 9.5, 3.2, 2.1, 0, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Upper lash line
                ctx.strokeStyle = "#1e1b24";
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(ex, ey + 1, 11, Math.PI * 1.12, Math.PI * 1.88);
                ctx.stroke();
            }
        }

        // Cute small nose
        ctx.fillStyle = "#eab99f";
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.fill();

        // Lip-synced mouth
        const my = 18;
        if (mouthOpen > 0.08) {
            const openH = Math.min(20, 4 + mouthOpen * 19 * config.mouthSensitivity);
            const openW = Math.min(18, 10 + mouthOpen * 7);
            ctx.fillStyle = "#9f1239";
            ctx.beginPath();
            if (emotion === "sad") {
                // Slightly smaller downward-curved open sad mouth
                ctx.ellipse(0, my + 2, openW * 0.85, openH * 0.7, 0, 0, Math.PI * 2);
            } else {
                ctx.ellipse(0, my, openW, openH, 0, 0, Math.PI * 2);
            }
            ctx.fill();
            // Tongue
            ctx.fillStyle = "#fb7185";
            ctx.beginPath();
            ctx.ellipse(0, my + openH * 0.42, openW * 0.58, openH * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
            // Upper teeth hint (hidden when sad)
            if (emotion !== "sad") {
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.ellipse(0, my - openH * 0.65, openW * 0.55, Math.min(3.5, openH * 0.22), 0, 0, Math.PI * 2);
                ctx.fill();
            }
        } else if (emotion === "sad") {
            // Downward frown arc
            ctx.strokeStyle = "#9f1239";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(0, my + 10, 10, Math.PI * 1.18, Math.PI * 1.82);
            ctx.stroke();
        } else if (emotion === "laughing") {
            // Wide cheerful laughing mouth
            ctx.fillStyle = "#9f1239";
            ctx.beginPath();
            ctx.arc(0, my - 3, 14, 0, Math.PI);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(-10, my - 3, 20, 3.5);
        } else if (emotion === "surprised") {
            ctx.fillStyle = "#be123c";
            ctx.beginPath();
            ctx.ellipse(0, my, 6.5, 8.5, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (emotion === "thinking") {
            ctx.strokeStyle = "#9f1239";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(-8, my + 1);
            ctx.quadraticCurveTo(0, my - 2, 8, my + 2);
            ctx.stroke();
        } else {
            ctx.strokeStyle = "#be123c";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(0, my - 5, 11, Math.PI * 0.18, Math.PI * 0.82);
            ctx.stroke();
        }

        // Small pin brooch under chin
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 51, 4.2, 0, Math.PI * 2);
        ctx.fill();
    } else if (config.preset === "kawaii_bot") {
        const accent = config.accentColor || "#38bdf8";

        // Antenna
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, -82);
        ctx.lineTo(0, -108);
        ctx.stroke();

        ctx.fillStyle =
            emotion === "listening" || emotion === "speaking"
                ? accent
                : "#94a3b8";
        ctx.beginPath();
        ctx.arc(0, -112, 8 + mouthOpen * 3, 0, Math.PI * 2);
        ctx.fill();

        // Robot head shell
        ctx.fillStyle = "#ffffff";
        drawRoundedRect(ctx, -78, -82, 156, 134, 34);
        ctx.fill();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Dark OLED visor
        ctx.fillStyle = "#0f172a";
        drawRoundedRect(ctx, -64, -66, 128, 102, 22);
        ctx.fill();

        // Glowing LED eyes
        ctx.fillStyle = accent;
        ctx.strokeStyle = accent;
        for (const side of [-1, 1]) {
            const ex = side * 28 + eyeLookX;
            const ey = -26 + eyeLookY;
            if (emotion === "happy") {
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.arc(ex, ey + 6, 12, Math.PI * 1.1, Math.PI * 1.9);
                ctx.stroke();
            } else if (isBlinking) {
                ctx.lineWidth = 4.5;
                ctx.beginPath();
                ctx.moveTo(ex - 12, ey);
                ctx.lineTo(ex + 12, ey);
                ctx.stroke();
            } else {
                drawRoundedRect(ctx, ex - 10, ey - 14, 20, 28, 9);
                ctx.fill();
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(ex - 3, ey - 6, 3.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = accent;
            }
        }

        // Equalizer mouth bars
        const bars = 7;
        for (let i = 0; i < bars; i++) {
            const bx = -30 + i * 10;
            const wave =
                mouthOpen > 0.06
                    ? (0.35 +
                          0.65 *
                              Math.abs(
                                  Math.sin(tSec * 14 + i * 0.9),
                              )) *
                      mouthOpen *
                      26 *
                      config.mouthSensitivity
                    : 4 + Math.sin(tSec * 3 + i) * 1.5;
            const bh = Math.max(4, Math.min(28, wave));
            ctx.fillStyle = accent;
            drawRoundedRect(ctx, bx - 3, 14 - bh / 2, 6, bh, 3);
            ctx.fill();
        }
    } else if (config.preset === "minimal_orb") {
        const accent = config.accentColor || "#10b981";
        const rBase = 62 + mouthOpen * 14 * config.mouthSensitivity;

        // Concentric audio rings
        for (let i = 1; i <= 3; i++) {
            ctx.strokeStyle = accent;
            ctx.globalAlpha = Math.max(0.06, 0.28 - i * 0.07 + mouthOpen * 0.18);
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(
                0,
                -10,
                rBase + i * (12 + Math.sin(tSec * 3.5 + i) * 3),
                0,
                Math.PI * 2,
            );
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Core gradient orb
        const orbGrad = ctx.createRadialGradient(-18, -32, 8, 0, -10, rBase);
        orbGrad.addColorStop(0, "#ffffff");
        orbGrad.addColorStop(0.35, accent);
        orbGrad.addColorStop(1, darkenHex(accent, 0.55));
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(0, -10, rBase, 0, Math.PI * 2);
        ctx.fill();

        // Minimalist expressive face
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#ffffff";
        for (const side of [-1, 1]) {
            const ex = side * 20 + eyeLookX;
            const ey = -18 + eyeLookY;
            if (isBlinking) {
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(ex - 7, ey);
                ctx.lineTo(ex + 7, ey);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.ellipse(ex, ey, 5.5, 8.5, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        if (mouthOpen > 0.08) {
            ctx.beginPath();
            ctx.ellipse(
                0,
                8,
                8 + mouthOpen * 6,
                4 + mouthOpen * 10 * config.mouthSensitivity,
                0,
                0,
                Math.PI * 2,
            );
            ctx.fill();
        } else {
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 3, 9, Math.PI * 0.18, Math.PI * 0.82);
            ctx.stroke();
        }
    } else {
        // warm_buddy — cheerful desk mascot with headphones
        const accent = config.accentColor || "#f59e0b";

        // Headphone band
        ctx.strokeStyle = darkenHex(accent, 0.8);
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(0, -16, 70, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();

        // Ear cups
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, -78, -34, 18, 40, 8);
        ctx.fill();
        drawRoundedRect(ctx, 60, -34, 18, 40, 8);
        ctx.fill();

        // Mascot head
        ctx.fillStyle = "#fff7ed";
        ctx.beginPath();
        ctx.arc(0, -12, 60, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fed7aa";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Eyes
        for (const side of [-1, 1]) {
            const ex = side * 22 + eyeLookX;
            const ey = -18 + eyeLookY;
            if (isBlinking) {
                ctx.strokeStyle = "#1e293b";
                ctx.lineWidth = 3.2;
                ctx.beginPath();
                ctx.moveTo(ex - 9, ey);
                ctx.lineTo(ex + 9, ey);
                ctx.stroke();
            } else {
                ctx.fillStyle = "#1e293b";
                ctx.beginPath();
                ctx.arc(ex, ey, 8.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(ex - 3, ey - 3, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Cheeks
        ctx.fillStyle = "rgba(251, 146, 60, 0.35)";
        ctx.beginPath();
        ctx.ellipse(-34, 0, 9, 5.5, 0, 0, Math.PI * 2);
        ctx.ellipse(34, 0, 9, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Mouth
        if (mouthOpen > 0.08) {
            ctx.fillStyle = "#ea580c";
            ctx.beginPath();
            ctx.ellipse(
                0,
                14,
                12 + mouthOpen * 5,
                5 + mouthOpen * 14 * config.mouthSensitivity,
                0,
                0,
                Math.PI * 2,
            );
            ctx.fill();
        } else {
            ctx.strokeStyle = "#c2410c";
            ctx.lineWidth = 3.2;
            ctx.beginPath();
            ctx.arc(0, 8, 12, Math.PI * 0.15, Math.PI * 0.85);
            ctx.stroke();
        }
    }

    ctx.restore();

    // Listening / Thinking visual cues
    if (emotion === "thinking") {
        for (let i = 0; i < 3; i++) {
            const yOff = Math.sin(tSec * 5 + i * 0.9) * 3.5;
            ctx.fillStyle = palette.darkText
                ? "rgba(15, 23, 42, 0.55)"
                : "rgba(248, 250, 252, 0.75)";
            ctx.beginPath();
            ctx.arc(174 + i * 13, 62 + yOff, 3.8, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (emotion === "listening") {
        ctx.save();
        ctx.strokeStyle = "#10b981";
        ctx.lineWidth = 2.5;
        const ringR = 10 + ((tSec * 18) % 16);
        ctx.globalAlpha = Math.max(0, 1 - (ringR - 10) / 16);
        ctx.beginPath();
        ctx.arc(W - 26, 26, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#10b981";
        ctx.beginPath();
        ctx.arc(W - 26, 26, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // Top-left Wi-Fi HUD icon (just like the Threads video LCD!)
    if (config.showWifiHud) {
        drawWifiIcon(
            ctx,
            24,
            22,
            palette.darkText ? "rgba(15, 23, 42, 0.78)" : "rgba(255, 255, 255, 0.9)",
        );
    }

    // Optional top-right clock
    if (config.showClockHud) {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        ctx.fillStyle = palette.darkText
            ? "rgba(15, 23, 42, 0.72)"
            : "rgba(255, 255, 255, 0.85)";
        ctx.font = "600 12px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "right";
        ctx.fillText(`${hh}:${mm}`, W - 14, 27);
    }

    // Bottom live subtitle / status strip on the 240x320 LCD
    if (config.showSubtitleBar) {
        const label =
            caption && caption.trim().length > 0
                ? caption.trim()
                : `${config.companionName} • ${emotion.toUpperCase()}`;
        const truncated =
            label.length > 34 ? `${label.slice(0, 33)}…` : label;
        ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
        drawRoundedRect(ctx, 10, H - 34, W - 20, 24, 10);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "500 11px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(truncated, W / 2, H - 18);
    }
}

export function CctvHardwareReplica({
    config,
    emotion,
    speechLevel,
    panDeg,
    tiltDeg,
    caption,
    cameraOnline = true,
    bridgeConnected = false,
    onCallButtonClick,
    isCallActive = false,
    compact = false,
    onCanvasReady,
    onOpenPopout,
}: CctvHardwareReplicaProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const propsRef = useRef({ config, emotion, speechLevel, caption });
    propsRef.current = { config, emotion, speechLevel, caption };

    useEffect(() => {
        onCanvasReady?.(canvasRef.current);
        return () => onCanvasReady?.(null);
    }, [onCanvasReady]);

    useEffect(() => {
        let rafId = 0;
        const start = performance.now();

        const loop = (now: number) => {
            const canvas = canvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext("2d");
                if (ctx) {
                    const tSec = (now - start) / 1000;
                    const {
                        config: c,
                        emotion: emo,
                        speechLevel: lvl,
                        caption: cap,
                    } = propsRef.current;

                    // When emotion is "speaking", synthesize natural syllable cadence if live audio level is idle
                    const effectiveMouth =
                        lvl > 0.04
                            ? lvl
                            : emo === "speaking"
                              ? Math.max(
                                    0.08,
                                    0.5 +
                                        0.32 * Math.sin(tSec * 14 * c.animationSpeed) +
                                        0.18 * Math.sin(tSec * 23 * c.animationSpeed),
                                )
                              : 0;

                    renderAvatarFrame(ctx, tSec, c, emo, effectiveMouth, cap);
                }
            }
            rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafId);
    }, []);

    // Clamp visual CSS rotation of the spherical PTZ head
    const clampedPan = Math.max(-42, Math.min(42, panDeg * 0.4));
    const clampedTilt = Math.max(-24, Math.min(24, tiltDeg * 0.6));

    const statusLedColor =
        emotion === "speaking"
            ? "bg-rose-500 shadow-[0_0_8px_#f43f5e]"
            : emotion === "listening"
              ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
              : emotion === "thinking"
                ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                : cameraOnline
                  ? "bg-sky-400 shadow-[0_0_8px_#38bdf8]"
                  : "bg-slate-500";

    const scaleClass = compact ? "scale-[0.82] origin-top" : "";

    return (
        <div
            className={`relative flex flex-col items-center select-none ${scaleClass}`}
            data-testid="cctv-hardware-replica"
        >
            {/* Clean non-overlapping popout control above the dome */}
            {onOpenPopout && !compact && (
                <div className="mb-2 flex w-full justify-end">
                    <button
                        type="button"
                        onClick={onOpenPopout}
                        title="Open clean 240×320 broadcast screen for OBS Virtual Camera / Mac capture"
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
                    >
                        <ExternalLink className="h-3 w-3" />
                        240×320 Popout
                    </button>
                </div>
            )}

            {/* Antenna nub on top of spherical PTZ head */}
            <div className="h-3 w-2 rounded-t-full bg-gradient-to-b from-slate-700 to-slate-800 shadow-xs" />

            {/* 360° Pan / 90° Tilt Spherical Camera Head */}
            <div className="relative z-10 flex h-36 w-36 items-center justify-center rounded-full border border-slate-200/90 bg-gradient-to-br from-white via-slate-50 to-slate-200 shadow-[0_14px_28px_-10px_rgba(15,23,42,0.22),inset_0_4px_10px_rgba(255,255,255,0.95)]">
                {/* Horizontal seam line on dome */}
                <div className="pointer-events-none absolute inset-x-2 top-1/2 h-px bg-slate-300/60" />

                {/* Rotating inner optical face */}
                <div
                    className="relative flex h-24 w-20 flex-col items-center justify-center rounded-[2.2rem] bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 shadow-[inset_0_2px_6px_rgba(255,255,255,0.18)] transition-transform duration-300 ease-out"
                    style={{
                        transform: `translate(${clampedPan * 0.35}px, ${-clampedTilt * 0.35}px) rotateY(${clampedPan}deg) rotateX(${clampedTilt}deg)`,
                    }}
                >
                    {/* 6 IR + Warm White LED ring diodes */}
                    <div className="pointer-events-none absolute inset-0">
                        <span className="absolute left-3.5 top-3 h-2.5 w-2.5 rounded-full bg-slate-600/80 ring-1 ring-slate-500/40" />
                        <span className="absolute right-3.5 top-3 h-2.5 w-2.5 rounded-full bg-slate-600/80 ring-1 ring-slate-500/40" />
                        <span className="absolute left-2 top-9 h-2.5 w-2.5 rounded-full bg-amber-200/75 ring-1 ring-amber-300/50" />
                        <span className="absolute right-2 top-9 h-2.5 w-2.5 rounded-full bg-amber-200/75 ring-1 ring-amber-300/50" />
                        <span className="absolute bottom-5 left-3.5 h-2.5 w-2.5 rounded-full bg-slate-600/80 ring-1 ring-slate-500/40" />
                        <span className="absolute bottom-5 right-3.5 h-2.5 w-2.5 rounded-full bg-slate-600/80 ring-1 ring-slate-500/40" />
                    </div>

                    {/* Multi-coated optical camera lens */}
                    <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-slate-800 to-black ring-2 ring-slate-700/80">
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-tr from-blue-950 via-indigo-900 to-sky-700">
                            <div className="h-2.5 w-2.5 rounded-full bg-slate-950 ring-1 ring-sky-400/50" />
                            <div className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-white/75" />
                        </div>
                    </div>

                    {/* Live status indicator LED + mic pinhole */}
                    <div className="mt-2.5 flex items-center gap-1.5">
                        <span
                            className={`h-2 w-2 rounded-full transition-colors ${statusLedColor}`}
                        />
                        <span className="h-1 w-1 rounded-full bg-slate-600" />
                    </div>
                </div>
            </div>

            {/* Neck swivel pedestal */}
            <div className="-mt-2 h-4 w-20 rounded-b-lg bg-gradient-to-b from-slate-200 to-slate-300/90 shadow-inner" />

            {/* Lower Rectangular White Body Housing the Built-In LCD Screen */}
            <div className="relative -mt-1 flex w-64 flex-col items-center rounded-[1.85rem] border border-slate-200/95 bg-gradient-to-b from-white via-slate-50 to-slate-100 p-4 pt-4 shadow-[0_24px_48px_-16px_rgba(15,23,42,0.22),inset_0_2px_4px_rgba(255,255,255,0.95)]">
                {/* Top hardware call & quick indicator strip */}
                <div className="mb-2.5 flex w-full items-center justify-between px-2 text-[10px] font-medium tracking-wide text-slate-400">
                    <span className="inline-flex items-center gap-1">
                        <Radio className="h-3 w-3 text-emerald-500" />
                        {bridgeConnected ? "BRIDGE LIVE" : "1:1 LIVE REPLICA"}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                        {panDeg}° / {tiltDeg}°
                    </span>
                </div>

                {/* Black glossy LCD bezel housing the 240x320 animated companion canvas */}
                <div className="relative overflow-hidden rounded-[1.15rem] bg-slate-950 p-2 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85),0_2px_6px_rgba(15,23,42,0.12)] ring-1 ring-slate-800">
                    <canvas
                        ref={canvasRef}
                        width={240}
                        height={320}
                        className="block h-[240px] w-[180px] rounded-[0.8rem] bg-sky-100 object-cover"
                        data-testid="cctv-lcd-canvas"
                    />
                    {/* Subtle glass reflection sheen */}
                    <div className="pointer-events-none absolute inset-2 rounded-[0.8rem] bg-gradient-to-tr from-transparent via-white/[0.04] to-white/[0.14]" />
                </div>

                {/* Front physical one-click video call button + speaker grille */}
                <div className="mt-3.5 flex w-full items-center justify-between px-2">
                    {/* Speaker grille dots */}
                    <div
                        className="grid grid-cols-5 gap-1 opacity-55"
                        aria-hidden="true"
                    >
                        {Array.from({ length: 10 }).map((_, idx) => (
                            <span
                                key={idx}
                                className={`h-1 w-1 rounded-full ${
                                    emotion === "speaking"
                                        ? "bg-rose-400"
                                        : "bg-slate-400"
                                }`}
                            />
                        ))}
                    </div>

                    {/* Interactive physical Video Call button on chassis */}
                    <button
                        type="button"
                        onClick={onCallButtonClick}
                        title={
                            isCallActive
                                ? "End live companion call"
                                : "Press physical call button to talk"
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-xs transition active:scale-95 ${
                            isCallActive
                                ? "bg-rose-600 text-white hover:bg-rose-700"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                    >
                        <Phone className="h-3.5 w-3.5" />
                        {isCallActive ? "End" : "Talk"}
                    </button>

                    {/* Audio status icon */}
                    <div className="flex items-center gap-1 text-slate-400">
                        <Volume2
                            className={`h-4 w-4 transition-colors ${
                                emotion === "speaking"
                                    ? "text-rose-500 animate-pulse"
                                    : "text-slate-400"
                            }`}
                        />
                    </div>
                </div>
            </div>

            {/* Soft desk contact shadow */}
            <div className="mt-1.5 h-3 w-52 rounded-full bg-slate-900/12 blur-md" />
        </div>
    );
}
