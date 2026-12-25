"""
Real-time 240x320 Animated Avatar -> H.265/HEVC Annex-B -> iCSee AVTalk LCD Streamer.

Renders the selected companion avatar (Nayla Hijab, Momo Bot, Aura Orb, Kiko Buddy)
using Pillow, pipes raw RGB24 frames into FFmpeg (libx265 Annex-B, 10fps, zero-latency),
splits Access Units, and streams keyframes (0xFC) & inter-frames (0xFD) straight onto
the physical iCSee camera's built-in 240x320 screen over DVRIP port 34567.
"""

from __future__ import annotations

import asyncio
import math
import shutil
import time
from typing import Any

from PIL import Image, ImageDraw

from dvrip_avtalk import AvTalkProfile, DvripAvTalkClient

BG_MAP = {
    "sky": (191, 230, 255),
    "cream": (254, 243, 199),
    "mint": (167, 243, 208),
    "sunset": (254, 205, 211),
    "slate": (15, 23, 42),
}


def hex_to_rgb(hex_color: str, fallback: tuple[int, int, int] = (244, 114, 182)) -> tuple[int, int, int]:
    c = (hex_color or "").lstrip("#")
    if len(c) != 6:
        return fallback
    try:
        return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16))
    except ValueError:
        return fallback


def darken(rgb: tuple[int, int, int], factor: float = 0.82) -> tuple[int, int, int]:
    return tuple(max(0, min(255, int(v * factor))) for v in rgb)  # type: ignore[return-value]


def render_avatar_rgb24(
    width: int,
    height: int,
    t_sec: float,
    config: dict[str, Any],
    speaking: bool,
) -> bytes:
    """Draw one 240x320 animated avatar frame matching the dashboard preview."""
    bg = BG_MAP.get(str(config.get("bgTheme", "sky")), BG_MAP["sky"])
    accent = hex_to_rgb(str(config.get("accentColor", "#f472b6")))
    preset = str(config.get("preset", "hijab_companion"))
    speed = float(config.get("animationSpeed", 1.0) or 1.0)
    show_wifi = bool(config.get("showWifiHud", True))

    img = Image.new("RGB", (width, height), bg)
    draw = ImageDraw.Draw(img)

    cx = width // 2
    bob = int(math.sin(t_sec * 2.4 * speed) * (4 if speaking else 2))
    cy = int(height * 0.54) + bob

    blink_phase = (t_sec % 3.5) / 3.5
    blinking = 0.94 < blink_phase < 0.99
    mouth_open = (
        max(0.15, 0.55 + 0.35 * math.sin(t_sec * 15 * speed) + 0.15 * math.cos(t_sec * 23))
        if speaking
        else 0.0
    )

    if preset == "kawaii_bot":
        # Robot shell + OLED visor
        draw.line([(cx, cy - 82), (cx, cy - 108)], fill=(71, 85, 105), width=4)
        draw.ellipse([cx - 8, cy - 120, cx + 8, cy - 104], fill=accent)
        draw.rounded_rectangle([cx - 78, cy - 82, cx + 78, cy + 52], radius=32, fill=(255, 255, 255), outline=(203, 213, 225), width=3)
        draw.rounded_rectangle([cx - 64, cy - 66, cx + 64, cy + 36], radius=22, fill=(15, 23, 42))
        for side in (-1, 1):
            ex = cx + side * 28
            ey = cy - 26
            if blinking:
                draw.line([(ex - 12, ey), (ex + 12, ey)], fill=accent, width=4)
            else:
                draw.rounded_rectangle([ex - 10, ey - 14, ex + 10, ey + 14], radius=8, fill=accent)
        for i in range(7):
            bx = cx - 30 + i * 10
            bh = int(4 + mouth_open * 22 * (0.4 + 0.6 * abs(math.sin(t_sec * 14 + i))))
            draw.rounded_rectangle([bx - 3, cy + 14 - bh // 2, bx + 3, cy + 14 + bh // 2], radius=3, fill=accent)
    elif preset == "minimal_orb":
        r = int(58 + mouth_open * 12)
        draw.ellipse([cx - r - 14, cy - 10 - r - 14, cx + r + 14, cy - 10 + r + 14], outline=accent, width=2)
        draw.ellipse([cx - r, cy - 10 - r, cx + r, cy - 10 + r], fill=accent)
        for side in (-1, 1):
            ex = cx + side * 20
            ey = cy - 18
            if blinking:
                draw.line([(ex - 7, ey), (ex + 7, ey)], fill=(255, 255, 255), width=3)
            else:
                draw.ellipse([ex - 5, ey - 8, ex + 5, ey + 8], fill=(255, 255, 255))
        if mouth_open > 0.1:
            mh = int(4 + mouth_open * 10)
            draw.ellipse([cx - 10, cy + 6 - mh // 2, cx + 10, cy + 6 + mh // 2], fill=(255, 255, 255))
        else:
            draw.arc([cx - 10, cy - 2, cx + 10, cy + 14], 20, 160, fill=(255, 255, 255), width=3)
    else:
        # Default: Nayla Hijab companion (matching @bagusprasetyo.id Threads reference!)
        hijab_shade = darken(accent, 0.84)
        hijab_deep = darken(accent, 0.70)

        # White shoulders
        draw.ellipse([cx - 86, cy + 62, cx + 86, cy + 170], fill=(255, 255, 255), outline=(226, 232, 240), width=2)
        # Outer pink hijab hood + drape
        draw.ellipse([cx - 76, cy - 110, cx + 76, cy + 90], fill=accent)
        draw.polygon([(cx - 72, cy + 10), (cx + 72, cy + 10), (cx + 74, cy + 112), (cx - 74, cy + 112)], fill=accent)
        draw.pieslice([cx - 66, cy + 10, cx + 66, cy + 114], 0, 180, fill=hijab_shade)
        # Inner hijab frame
        draw.ellipse([cx - 58, cy - 82, cx + 58, cy + 48], fill=hijab_deep)
        # Face
        draw.ellipse([cx - 52, cy - 72, cx + 52, cy + 44], fill=(255, 230, 213))
        # Rosy cheeks
        draw.ellipse([cx - 40, cy - 4, cx - 20, cy + 8], fill=(252, 185, 198))
        draw.ellipse([cx + 20, cy - 4, cx + 40, cy + 8], fill=(252, 185, 198))

        # Eyes
        for side in (-1, 1):
            ex = cx + side * 22
            ey = cy - 16
            if blinking:
                draw.line([(ex - 9, ey), (ex + 9, ey)], fill=(30, 27, 36), width=3)
            else:
                draw.ellipse([ex - 10, ey - 11, ex + 10, ey + 11], fill=(255, 255, 255))
                draw.ellipse([ex - 7, ey - 7, ex + 7, ey + 7], fill=(30, 27, 36))
                draw.ellipse([ex - 4, ey - 5, ex - 1, ey - 2], fill=(255, 255, 255))

        # Lip-synced mouth
        my = cy + 18
        if mouth_open > 0.08:
            mh = int(4 + mouth_open * 16)
            mw = int(10 + mouth_open * 6)
            draw.ellipse([cx - mw, my - mh // 2, cx + mw, my + mh // 2], fill=(159, 18, 57))
            draw.ellipse([cx - mw // 2, my, cx + mw // 2, my + mh // 2], fill=(251, 113, 133))
        else:
            draw.arc([cx - 11, my - 10, cx + 11, my + 8], 20, 160, fill=(190, 18, 60), width=3)

        # Chin brooch
        draw.ellipse([cx - 4, cy + 47, cx + 4, cy + 55], fill=(255, 255, 255))

    # Top-left Wi-Fi HUD icon
    if show_wifi:
        ink = (255, 255, 255) if bg == BG_MAP["slate"] else (30, 41, 59)
        wx, wy = 24, 28
        draw.ellipse([wx - 2, wy - 2, wx + 2, wy + 2], fill=ink)
        for rad in (6, 11, 16):
            draw.arc([wx - rad, wy - rad, wx + rad, wy + rad], 220, 320, fill=ink, width=2)

    return img.tobytes()


def _is_hevc_keyframe(au_bytes: bytes) -> bool:
    """Check if an Annex-B HEVC access unit contains an IDR/CRA/VPS/SPS NALU."""
    idx = 0
    n = len(au_bytes)
    while idx < n - 4:
        if au_bytes[idx : idx + 4] == b"\x00\x00\x00\x01":
            nal_type = (au_bytes[idx + 4] >> 1) & 0x3F
            if nal_type in (19, 20, 21, 32, 33, 34):  # IDR / CRA / VPS / SPS / PPS
                return True
            idx += 4
        elif au_bytes[idx : idx + 3] == b"\x00\x00\x01":
            nal_type = (au_bytes[idx + 3] >> 1) & 0x3F
            if nal_type in (19, 20, 21, 32, 33, 34):
                return True
            idx += 3
        else:
            idx += 1
    return False


class AvTalkAvatarStreamer:
    """Encodes live 240x320 avatar frames via FFmpeg libx265 and streams them over iCSee AVTalk."""

    def __init__(self, client: DvripAvTalkClient, profile: AvTalkProfile):
        self.client = client
        self.profile = profile
        self.config: dict[str, Any] = {
            "preset": "hijab_companion",
            "accentColor": "#f472b6",
            "bgTheme": "sky",
            "animationSpeed": 1.0,
            "showWifiHud": True,
        }
        self.speaking: bool = False
        self._running: bool = False
        self._proc: asyncio.subprocess.Process | None = None
        self._tasks: list[asyncio.Task] = []

    def update_config(self, cfg: dict[str, Any]) -> None:
        self.config.update(cfg)

    def set_speaking(self, is_speaking: bool) -> None:
        self.speaking = is_speaking

    async def start(self) -> None:
        if self._running:
            return
        if not shutil.which("ffmpeg"):
            raise RuntimeError(
                "ffmpeg not found on PATH. Install it on Mac with: brew install ffmpeg"
            )

        self._running = True
        self._proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{self.profile.width}x{self.profile.height}",
            "-r",
            str(self.profile.fps),
            "-i",
            "pipe:0",
            "-c:v",
            "libx265",
            "-preset",
            "ultrafast",
            "-tune",
            "zerolatency",
            "-pix_fmt",
            "yuv420p",
            "-g",
            str(self.profile.fps),
            "-x265-params",
            "repeat-headers=1:bframes=0:scenecut=0:log-level=error",
            "-f",
            "hevc",
            "pipe:1",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        self._tasks = [
            asyncio.create_task(self._feed_frames()),
            asyncio.create_task(self._read_and_send_hevc()),
        ]

    async def _feed_frames(self) -> None:
        interval = 1.0 / max(1, self.profile.fps)
        t0 = time.monotonic()
        while self._running and self._proc and self._proc.stdin:
            t_sec = time.monotonic() - t0
            raw = render_avatar_rgb24(
                self.profile.width,
                self.profile.height,
                t_sec,
                self.config,
                self.speaking,
            )
            try:
                self._proc.stdin.write(raw)
                await self._proc.stdin.drain()
            except Exception:
                break
            await asyncio.sleep(interval)

    async def _read_and_send_hevc(self) -> None:
        """Read Annex-B HEVC stream from FFmpeg stdout, split access units, and push to AVTalk."""
        if not self._proc or not self._proc.stdout:
            return
        buf = bytearray()
        marker = b"\x00\x00\x00\x01"
        while self._running:
            chunk = await self._proc.stdout.read(16384)
            if not chunk:
                break
            buf.extend(chunk)

            # Group VPS+SPS+PPS+IDR into one keyframe AU; emit each non-header slice as an AU
            pos = buf.find(marker, 4)
            while pos != -1:
                nal_next = (buf[pos + 4] >> 1) & 0x3F if pos + 4 < len(buf) else 0
                # If next NALU starts a new picture (VPS=32 or non-header slice 0..21 after a previous slice)
                cur_au = bytes(buf[:pos])
                if nal_next == 32 or (nal_next <= 21 and not _starts_with_param_only(cur_au)):
                    del buf[:pos]
                    if cur_au:
                        await self.client.send_h265_frame(
                            cur_au, _is_hevc_keyframe(cur_au)
                        )
                    pos = buf.find(marker, 4)
                else:
                    pos = buf.find(marker, pos + 4)

    async def stop(self) -> None:
        self._running = False
        for t in self._tasks:
            t.cancel()
        self._tasks.clear()
        if self._proc:
            try:
                if self._proc.stdin:
                    self._proc.stdin.close()
                self._proc.terminate()
                await asyncio.wait_for(self._proc.wait(), timeout=2.0)
            except Exception:
                pass
            self._proc = None


def _starts_with_param_only(data: bytes) -> bool:
    """Return True if data contains only HEVC parameter sets (VPS/SPS/PPS/SEI) and no slice yet."""
    idx = 0
    n = len(data)
    has_slice = False
    while idx < n - 4:
        if data[idx : idx + 4] == b"\x00\x00\x00\x01":
            nal_type = (data[idx + 4] >> 1) & 0x3F
            if nal_type <= 21:
                has_slice = True
                break
            idx += 4
        else:
            idx += 1
    return not has_slice
