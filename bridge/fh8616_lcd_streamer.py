"""
Native Locally-Unlocked Linux LCD Framebuffer (/dev/fb0) Streamer for Fullhan FH8616 CCTV.

Connects to an owner-authorized SSH server running on the camera (for example,
owner-installed Dropbear via UART/CH341A hardware console), probes /dev/fb0
dimensions and pixel format (RGB565 16bpp or BGRA 32bpp), and streams live
240x320 animated companion avatar frames directly to /dev/fb0 in RAM (/tmp)
without writing to flash or stopping the camera's apollo watchdog.

No OBS, no BlackHole, and no vendor cloud app required.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import time
from dataclasses import dataclass
from typing import Any

from avatar_streamer import render_avatar_rgb24, rgb24_to_rgb565


def rgb24_to_bgra32(rgb24: bytes) -> bytes:
    """Convert raw RGB24 bytes to 32-bit BGRA little-endian for 32bpp Linux framebuffers."""
    out = bytearray((len(rgb24) // 3) * 4)
    j = 0
    for i in range(0, len(rgb24), 3):
        out[j] = rgb24[i + 2]
        out[j + 1] = rgb24[i + 1]
        out[j + 2] = rgb24[i]
        out[j + 3] = 255
        j += 4
    return bytes(out)


@dataclass
class FbDeviceSpec:
    fb_device: str = "/dev/fb0"
    width: int = 240
    height: int = 320
    bpp: int = 16
    fps: int = 8

    @property
    def frame_bytes(self) -> int:
        return self.width * self.height * (self.bpp // 8)


class Fh8616LinuxLcdStreamer:
    """Streams live animated avatar frames directly to an unlocked Linux CCTV /dev/fb0 over SSH."""

    def __init__(
        self,
        host: str,
        ssh_port: int = 2222,
        ssh_user: str = "root",
        ssh_key: str = "",
        fb_device: str = "/dev/fb0",
        fps: int = 8,
    ) -> None:
        self.host = host
        self.ssh_port = ssh_port
        self.ssh_user = ssh_user
        self.ssh_key = os.path.expanduser(ssh_key) if ssh_key else ""
        self.spec = FbDeviceSpec(fb_device=fb_device, fps=max(1, min(15, fps)))
        self.config: dict[str, Any] = {
            "preset": "hijab_companion",
            "accentColor": "#f472b6",
            "bgTheme": "sky",
            "animationSpeed": 1.0,
            "showWifiHud": True,
        }
        self.speaking: bool = False
        self.emotion: str = "idle"
        self._running: bool = False
        self._proc: asyncio.subprocess.Process | None = None
        self._task: asyncio.Task | None = None
        self.frames_sent: int = 0
        self.last_error: str = ""

    def _ssh_base_args(self) -> list[str]:
        args = [
            "ssh",
            "-T",
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=5",
            "-o",
            "ServerAliveInterval=10",
            "-o",
            "ServerAliveCountMax=3",
            "-p",
            str(self.ssh_port),
        ]
        if self.ssh_key:
            args.extend(["-i", self.ssh_key])
        args.append(f"{self.ssh_user}@{self.host}")
        return args

    def update_config(self, cfg: dict[str, Any]) -> None:
        self.config.update(cfg)
        if "emotion" in cfg and cfg["emotion"]:
            self.emotion = str(cfg["emotion"])

    def set_emotion(self, emotion: str) -> None:
        self.emotion = str(emotion or "idle")

    def set_speaking(self, is_speaking: bool, emotion: str | None = None) -> None:
        self.speaking = is_speaking
        if emotion is not None:
            self.emotion = emotion

    async def probe_framebuffer(self) -> FbDeviceSpec:
        """Read-only probe of /dev/fb0 resolution & bits_per_pixel on the camera."""
        if self.ssh_key and not os.path.exists(self.ssh_key):
            raise FileNotFoundError(
                f"SSH private key not found: {self.ssh_key}. Set CAMERA_SSH_KEY to your owner key."
            )

        fb_name = os.path.basename(self.spec.fb_device)
        probe_cmd = (
            f"[ -e {self.spec.fb_device} ] || {{ echo NO_FB; exit 2; }}; "
            f"SZ=$(cat /sys/class/graphics/{fb_name}/virtual_size 2>/dev/null || echo 240,320); "
            f"BPP=$(cat /sys/class/graphics/{fb_name}/bits_per_pixel 2>/dev/null || echo 16); "
            f"echo \"FB_OK:$SZ:$BPP\""
        )
        proc = await asyncio.create_subprocess_exec(
            *self._ssh_base_args(),
            probe_cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        out_b, err_b = await asyncio.wait_for(proc.communicate(), timeout=8.0)
        out = out_b.decode("utf-8", errors="ignore").strip()
        err = err_b.decode("utf-8", errors="ignore").strip()

        if proc.returncode != 0 or "FB_OK:" not in out:
            raise RuntimeError(
                f"Could not probe {self.spec.fb_device} on {self.host}:{self.ssh_port}: "
                f"{out or err or 'SSH connection failed'}"
            )

        marker = out.split("FB_OK:", 1)[1].splitlines()[0].strip()
        parts = marker.split(":")
        size_part = parts[0] if len(parts) > 0 else "240,320"
        bpp_part = parts[1] if len(parts) > 1 else "16"

        w, h = 240, 320
        if "," in size_part:
            sw, sh = size_part.split(",", 1)
            w, h = int(sw.strip() or 240), int(sh.strip() or 320)
        bpp = int(bpp_part.strip() or 16)
        if bpp not in (16, 32):
            bpp = 16

        self.spec = FbDeviceSpec(
            fb_device=self.spec.fb_device,
            width=w,
            height=h,
            bpp=bpp,
            fps=self.spec.fps,
        )
        return self.spec

    async def start(self) -> FbDeviceSpec:
        if self._running:
            return self.spec

        spec = await self.probe_framebuffer()
        frame_bytes = spec.frame_bytes

        # BusyBox-compatible atomic frame writer in RAM (/tmp):
        # head -c guarantees exact byte reads from the SSH pipe; cat writes at /dev/fb0 offset 0.
        remote_loop = (
            f"trap 'rm -f /tmp/.cambuddy_fb' EXIT; "
            f"while true; do "
            f"head -c {frame_bytes} > /tmp/.cambuddy_fb; "
            f"[ \"$(wc -c < /tmp/.cambuddy_fb)\" -eq {frame_bytes} ] || break; "
            f"cat /tmp/.cambuddy_fb > {spec.fb_device}; "
            f"done"
        )

        self._running = True
        self.frames_sent = 0
        self.last_error = ""
        self._proc = await asyncio.create_subprocess_exec(
            *self._ssh_base_args(),
            remote_loop,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
        self._task = asyncio.create_task(self._stream_loop())
        return spec

    async def _stream_loop(self) -> None:
        interval = 1.0 / max(1, self.spec.fps)
        t0 = time.monotonic()
        while self._running and self._proc and self._proc.stdin:
            t_sec = time.monotonic() - t0
            rgb24 = render_avatar_rgb24(
                self.spec.width,
                self.spec.height,
                t_sec,
                self.config,
                self.speaking,
                self.emotion,
            )
            frame = rgb24_to_bgra32(rgb24) if self.spec.bpp == 32 else rgb24_to_rgb565(rgb24)
            try:
                self._proc.stdin.write(frame)
                await self._proc.stdin.drain()
                self.frames_sent += 1
            except Exception as exc:
                self.last_error = str(exc)
                self._running = False
                break
            await asyncio.sleep(interval)

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except Exception:
                pass
            self._task = None
        if self._proc:
            try:
                if self._proc.stdin:
                    self._proc.stdin.close()
                self._proc.terminate()
                await asyncio.wait_for(self._proc.wait(), timeout=2.0)
            except Exception:
                pass
            self._proc = None

    def status(self) -> dict[str, Any]:
        return {
            "active": self._running,
            "host": self.host,
            "ssh_port": self.ssh_port,
            "fb_device": self.spec.fb_device,
            "width": self.spec.width,
            "height": self.spec.height,
            "bpp": self.spec.bpp,
            "fps": self.spec.fps,
            "emotion": self.emotion,
            "speaking": self.speaking,
            "frames_sent": self.frames_sent,
            "last_error": self.last_error,
        }


async def _cli_main() -> None:
    parser = argparse.ArgumentParser(
        description="Stream live animated AI avatar directly to unlocked Linux CCTV /dev/fb0 over SSH."
    )
    parser.add_argument("--ip", default=os.getenv("CAMERA_IP", "172.20.10.3"))
    parser.add_argument("--port", type=int, default=int(os.getenv("CAMERA_SSH_PORT", "2222")))
    parser.add_argument("--user", default=os.getenv("CAMERA_SSH_USER", "root"))
    parser.add_argument("--key", default=os.getenv("CAMERA_SSH_KEY", ""))
    parser.add_argument("--fb", default="/dev/fb0")
    parser.add_argument("--fps", type=int, default=8)
    parser.add_argument("--emotion", default="idle")
    args = parser.parse_args()

    streamer = Fh8616LinuxLcdStreamer(
        host=args.ip,
        ssh_port=args.port,
        ssh_user=args.user,
        ssh_key=args.key,
        fb_device=args.fb,
        fps=args.fps,
    )
    streamer.set_emotion(args.emotion)
    spec = await streamer.start()
    print(
        f"✅ Streaming {spec.width}x{spec.height} ({spec.bpp}bpp @ {spec.fps}fps) to "
        f"{args.user}@{args.ip}:{args.port} {spec.fb_device}. Press Ctrl+C to stop."
    )
    try:
        while streamer._running:
            await asyncio.sleep(1.0)
    except KeyboardInterrupt:
        pass
    finally:
        await streamer.stop()


if __name__ == "__main__":
    asyncio.run(_cli_main())
