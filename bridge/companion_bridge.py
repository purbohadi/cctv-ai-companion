"""
CamBuddy Local Mac Companion Bridge (Fullhan FH8616 RTSP/ONVIF + iCSee DVRIP AVTalk + go2rtc)
Bridges the Better Auth Cloudflare Dashboard with your physical CCTV camera on LAN:
  - /health                        -> Bridge, camera IP, protocol, and stream status
  - /probe?ip=...                  -> Safe LAN port probe (22, 23, 554, 1300, 6688, 8554, 34567)
  - /mjpeg                         -> Live MJPEG video relay straight from FH8616 RTSP (no Docker needed!)
  - /snapshot                      -> Grabs live JPEG frame from go2rtc or FH8616 RTSP via ffmpeg
  - /ptz/{direction}               -> Controls PTZ via ONVIF (:6688) or DVRIP OPPTZControl (:34567)
  - /avtalk/start & /avtalk/stop   -> Live 240x320 H.265 avatar stream for iCSee DVRIP cameras
  - /avatar                        -> Updates active animated companion avatar appearance
  - /speak                         -> Synthesizes TTS speech to camera speaker (AVTalk / SSH playaudio) or Mac
  - /firmware/*                    -> Automated stock firmware backup, SHA-256 verify, and safe restore
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import platform
import shutil
import socket
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from avatar_streamer import AvTalkAvatarStreamer
from dvrip_avtalk import (
    AvTalkProfile,
    DvripAvTalkClient,
    fetch_system_info,
    pcm16_8k_to_alaw_chunks,
)
from fh8616_lcd_streamer import Fh8616LinuxLcdStreamer

CAMERA_PROTOCOL = os.getenv("CAMERA_PROTOCOL", "fh8616_rtsp")
CAMERA_IP = os.getenv("CAMERA_IP", "172.20.10.3")
CAMERA_USER = os.getenv("CAMERA_USER", "admin")
CAMERA_PASS = os.getenv(
    "CAMERA_PASS", "admin123456" if CAMERA_PROTOCOL == "fh8616_rtsp" else ""
)
RTSP_PORT = int(
    os.getenv("RTSP_PORT", "8554" if CAMERA_PROTOCOL == "fh8616_rtsp" else "554")
)
RTSP_PATH = os.getenv(
    "RTSP_PATH",
    "/profile0"
    if CAMERA_PROTOCOL == "fh8616_rtsp"
    else f"/user={CAMERA_USER}&password={CAMERA_PASS}&channel=1&stream=0.sdp?",
)
ONVIF_PORT = int(os.getenv("ONVIF_PORT", "6688"))
DVRIP_PORT = int(os.getenv("DVRIP_PORT", "34567"))
RTSP_URL = os.getenv(
    "RTSP_URL",
    f"rtsp://{CAMERA_USER}:{CAMERA_PASS}@{CAMERA_IP}:{RTSP_PORT}{RTSP_PATH}",
)
GO2RTC_URL = os.getenv("GO2RTC_URL", "http://localhost:1984").rstrip("/")
GO2RTC_STREAM = os.getenv(
    "GO2RTC_STREAM",
    "fh8616_companion" if CAMERA_PROTOCOL == "fh8616_rtsp" else "icsee_companion",
)
# Owner-installed SSH key & port (e.g. Dropbear on port 2222) for /dev/fb0 LCD & /app/abin/playaudio
CAMERA_SSH_PORT = int(os.getenv("CAMERA_SSH_PORT", "2222"))
CAMERA_SSH_USER = os.getenv("CAMERA_SSH_USER", "root")
CAMERA_SSH_KEY = os.getenv("CAMERA_SSH_KEY", "")
CAMERA_FB_DEVICE = os.getenv("CAMERA_FB_DEVICE", "/dev/fb0")

BRIDGE_DIR = Path(__file__).resolve().parent
BACKUP_ROOT = BRIDGE_DIR / "backups"
BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
FW_SCRIPT = BRIDGE_DIR / "firmware_backup_restore.sh"

app = FastAPI(title="CamBuddy Local CCTV Companion Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_private_network_headers(request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    response.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
    return response

active_avatar: dict[str, Any] = {
    "preset": "hijab_companion",
    "accentColor": "#f472b6",
    "bgTheme": "sky",
    "animationSpeed": 1.0,
    "showWifiHud": True,
    "emotion": "idle",
}
avtalk_client: DvripAvTalkClient | None = None
avatar_streamer: AvTalkAvatarStreamer | None = None
lcd_streamer: Fh8616LinuxLcdStreamer | None = None


class AvTalkStartRequest(BaseModel):
    host: str = CAMERA_IP
    port: int = DVRIP_PORT
    username: str = CAMERA_USER
    password: str = CAMERA_PASS
    width: int = 240
    height: int = 320
    fps: int = 10


class LinuxLcdStartRequest(BaseModel):
    host: str = CAMERA_IP
    ssh_port: int = CAMERA_SSH_PORT
    ssh_user: str = CAMERA_SSH_USER
    ssh_key: str = CAMERA_SSH_KEY
    fb_device: str = CAMERA_FB_DEVICE
    fps: int = 8


class SpeakPayload(BaseModel):
    text: str
    language: str = "id-ID"
    emotion: str = "speaking"
    avatar: dict[str, Any] | None = None


class FirmwareBackupRequest(BaseModel):
    camera_ip: str = CAMERA_IP
    dvrip_port: int = DVRIP_PORT
    rtsp_port: int = RTSP_PORT
    camera_user: str = CAMERA_USER
    camera_pass: str = CAMERA_PASS
    sd_volume: str = ""
    telnet_user: str = "root"
    telnet_pass: str = ""


class FirmwareRestoreRequest(BaseModel):
    camera_ip: str = CAMERA_IP
    sd_volume: str = ""
    dry_run: bool = True
    include_bootloader: bool = False


def check_tcp_port(ip: str, port: int, timeout: float = 0.8) -> bool:
    try:
        with socket.create_connection((ip, port), timeout=timeout):
            return True
    except OSError:
        return False


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def safe_backup_dir(backup_id: str) -> Path:
    if "/" in backup_id or "\\" in backup_id or ".." in backup_id:
        raise HTTPException(status_code=400, detail="Invalid backup_id")
    target = (BACKUP_ROOT / backup_id).resolve()
    if not str(target).startswith(str(BACKUP_ROOT.resolve())) or not target.is_dir():
        raise HTTPException(status_code=404, detail="Backup not found")
    return target


async def send_onvif_ptz(direction: str) -> bool:
    """Send ONVIF ContinuousMove/Stop SOAP command to Fullhan FH8616 ONVIF port 6688."""
    url = f"http://{CAMERA_IP}:{ONVIF_PORT}/onvif/ptz_service"
    vel_map = {
        "left": (-0.35, 0.0),
        "right": (0.35, 0.0),
        "up": (0.0, 0.35),
        "down": (0.0, -0.35),
    }
    if direction in vel_map:
        vx, vy = vel_map[direction]
        move_xml = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" '
            'xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl" '
            'xmlns:tt="http://www.onvif.org/ver10/schema"><s:Body>'
            "<tptz:ContinuousMove><tptz:ProfileToken>PROFILE_000</tptz:ProfileToken>"
            f'<tptz:Velocity><tt:PanTilt x="{vx}" y="{vy}"/></tptz:Velocity>'
            "<tptz:Timeout>PT1S</tptz:Timeout></tptz:ContinuousMove>"
            "</s:Body></s:Envelope>"
        )
        stop_xml = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" '
            'xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl"><s:Body>'
            "<tptz:Stop><tptz:ProfileToken>PROFILE_000</tptz:ProfileToken>"
            "<tptz:PanTilt>true</tptz:PanTilt><tptz:Zoom>false</tptz:Zoom>"
            "</tptz:Stop></s:Body></s:Envelope>"
        )
        auth = httpx.DigestAuth(CAMERA_USER, CAMERA_PASS)
        async with httpx.AsyncClient(timeout=2.5, auth=auth) as client:
            res = await client.post(
                url,
                content=move_xml,
                headers={"Content-Type": "application/soap+xml; charset=utf-8"},
            )
            if res.status_code < 400:
                await asyncio.sleep(0.45)
                await client.post(
                    url,
                    content=stop_xml,
                    headers={"Content-Type": "application/soap+xml; charset=utf-8"},
                )
                return True
    return False


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "protocol": CAMERA_PROTOCOL,
        "camera_ip": CAMERA_IP,
        "rtsp_port": RTSP_PORT,
        "dvrip_port": DVRIP_PORT,
        "go2rtc_url": GO2RTC_URL,
        "avtalk_active": bool(avtalk_client and avatar_streamer),
        "lcd_active": bool(lcd_streamer and lcd_streamer._running),
        "ssh_configured": bool(CAMERA_SSH_KEY and os.path.exists(os.path.expanduser(CAMERA_SSH_KEY))),
        "avatar": active_avatar,
    }


@app.get("/probe")
async def probe_camera(ip: str = Query(default=CAMERA_IP)):
    """Safely check open ports on the camera without sending any exploits or firmware writes."""
    ports = {
        "ssh_22": check_tcp_port(ip, 22),
        "telnet_23": check_tcp_port(ip, 23),
        "rtsp_554": check_tcp_port(ip, 554),
        "fh8616_1300": check_tcp_port(ip, 1300),
        "onvif_6688": check_tcp_port(ip, 6688),
        "rtsp_8554": check_tcp_port(ip, 8554),
        "onvif_8899": check_tcp_port(ip, 8899),
        "dvrip_34567": check_tcp_port(ip, 34567),
    }
    recommended = "fh8616_rtsp" if ports["rtsp_8554"] else (
        "dvrip_avtalk" if ports["dvrip_34567"] else "rtsp_onvif"
    )
    return {"ip": ip, "ports": ports, "recommended_protocol": recommended}


@app.get("/mjpeg")
async def mjpeg_stream():
    """Live MJPEG video relay straight from RTSP via ffmpeg (works without Docker/go2rtc)."""
    if not shutil.which("ffmpeg"):
        raise HTTPException(
            status_code=503, detail="ffmpeg required for /mjpeg relay (brew install ffmpeg)"
        )

    async def frame_generator():
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-rtsp_transport",
            "tcp",
            "-i",
            RTSP_URL,
            "-vf",
            "fps=8,scale=640:-2",
            "-q:v",
            "6",
            "-f",
            "mpjpeg",
            "pipe:1",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            assert proc.stdout is not None
            while True:
                chunk = await proc.stdout.read(16384)
                if not chunk:
                    break
                yield chunk
        finally:
            try:
                proc.terminate()
                await asyncio.wait_for(proc.wait(), timeout=2.0)
            except Exception:
                pass

    return StreamingResponse(
        frame_generator(),
        media_type="multipart/x-mixed-replace; boundary=ffmpeg",
    )


@app.get("/device/info")
async def device_info(
    ip: str = Query(default=CAMERA_IP),
    port: int = Query(default=DVRIP_PORT),
    username: str = Query(default=CAMERA_USER),
    password: str = Query(default=CAMERA_PASS),
):
    try:
        info = await fetch_system_info(ip, port, username, password)
        return {"ok": True, "system_info": info}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"DVRIP SystemInfo failed: {exc}")


@app.post("/avtalk/start")
async def start_avtalk(req: AvTalkStartRequest):
    global avtalk_client, avatar_streamer
    if avtalk_client or avatar_streamer:
        await stop_avtalk()

    profile = AvTalkProfile(width=req.width, height=req.height, fps=req.fps)
    client = DvripAvTalkClient(
        host=req.host,
        port=req.port,
        username=req.username,
        password=req.password,
        profile=profile,
    )
    try:
        await client.connect()
        streamer = AvTalkAvatarStreamer(client, profile)
        streamer.update_config(active_avatar)
        await streamer.start()
        avtalk_client = client
        avatar_streamer = streamer
        return {"ok": True, "avtalk_active": True, "target": f"{req.host}:{req.port}"}
    except Exception as exc:
        await client.close()
        raise HTTPException(status_code=502, detail=f"AVTalk start failed: {exc}")


@app.post("/avtalk/stop")
async def stop_avtalk():
    global avtalk_client, avatar_streamer
    if avatar_streamer:
        await avatar_streamer.stop()
        avatar_streamer = None
    if avtalk_client:
        await avtalk_client.close()
        avtalk_client = None
    return {"ok": True, "avtalk_active": False}


@app.post("/lcd/start")
async def start_linux_lcd(req: LinuxLcdStartRequest):
    """Stream animated avatar frames straight to an unlocked Linux CCTV /dev/fb0 over owner SSH."""
    global lcd_streamer
    if lcd_streamer:
        await lcd_streamer.stop()
        lcd_streamer = None

    ssh_key = (req.ssh_key or CAMERA_SSH_KEY).strip()
    if not ssh_key:
        raise HTTPException(
            status_code=400,
            detail=(
                "CAMERA_SSH_KEY is not set. Start mac-setup.sh with "
                "CAMERA_SSH_KEY=~/.ssh/fh8616_ed25519 CAMERA_SSH_PORT=2222 after unlocking local SSH."
            ),
        )

    streamer = Fh8616LinuxLcdStreamer(
        host=req.host,
        ssh_port=req.ssh_port,
        ssh_user=req.ssh_user,
        ssh_key=ssh_key,
        fb_device=req.fb_device,
        fps=req.fps,
    )
    streamer.update_config(active_avatar)
    try:
        spec = await streamer.start()
        lcd_streamer = streamer
        return {
            "ok": True,
            "lcd_active": True,
            "target": f"{req.ssh_user}@{req.host}:{req.ssh_port} ({spec.fb_device})",
            "resolution": f"{spec.width}x{spec.height}@{spec.bpp}bpp",
            "fps": spec.fps,
        }
    except Exception as exc:
        await streamer.stop()
        raise HTTPException(status_code=502, detail=f"Linux /dev/fb0 LCD start failed: {exc}")


@app.post("/lcd/stop")
async def stop_linux_lcd():
    global lcd_streamer
    if lcd_streamer:
        await lcd_streamer.stop()
        lcd_streamer = None
    return {"ok": True, "lcd_active": False}


@app.get("/lcd/status")
async def linux_lcd_status():
    if not lcd_streamer:
        return {"active": False}
    return lcd_streamer.status()


@app.get("/firmware/backups")
async def list_firmware_backups():
    items = []
    for child in sorted(BACKUP_ROOT.iterdir(), reverse=True):
        if not child.is_dir():
            continue
        manifest_file = child / "manifest.json"
        if manifest_file.exists():
            try:
                manifest = json.loads(manifest_file.read_text())
            except Exception:
                manifest = {"backup_id": child.name}
        else:
            manifest = {"backup_id": child.name}
        manifest["has_checksums"] = (child / "SHA256SUMS.txt").exists()
        manifest["path"] = str(child)
        items.append(manifest)
    return {"backups": items}


@app.post("/firmware/backup")
async def run_firmware_backup(req: FirmwareBackupRequest):
    if FW_SCRIPT.exists():
        args = [
            "bash",
            str(FW_SCRIPT),
            "backup",
            "--ip",
            req.camera_ip,
            "--port",
            str(req.dvrip_port),
            "--rtsp-port",
            str(req.rtsp_port),
            "--user",
            req.camera_user,
            "--pass",
            req.camera_pass,
        ]
        if req.sd_volume.strip():
            args.extend(["--sd", req.sd_volume.strip()])
        if req.telnet_user.strip():
            args.extend(["--telnet-user", req.telnet_user.strip()])
        if req.telnet_pass:
            args.extend(["--telnet-pass", req.telnet_pass])

        proc = await asyncio.create_subprocess_exec(
            *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=45.0)
        log_text = out.decode("utf-8", errors="ignore")
        if proc.returncode != 0:
            raise HTTPException(status_code=500, detail=log_text[-800:])

        backups = (await list_firmware_backups())["backups"]
        return {
            "ok": True,
            "latest": backups[0] if backups else None,
            "log": log_text,
        }

    raise HTTPException(status_code=500, detail="firmware_backup_restore.sh not found")


@app.post("/firmware/verify/{backup_id}")
async def verify_firmware_backup(backup_id: str):
    target = safe_backup_dir(backup_id)
    checksum_file = target / "SHA256SUMS.txt"
    if not checksum_file.exists():
        raise HTTPException(status_code=404, detail="SHA256SUMS.txt missing")

    verified = 0
    mismatches = []
    for line in checksum_file.read_text().splitlines():
        line = line.strip()
        if not line:
            continue
        expected, rel_path = line.split(None, 1)
        rel_path = rel_path.lstrip("*").strip()
        fpath = (target / rel_path).resolve()
        if not fpath.exists():
            mismatches.append(f"Missing: {rel_path}")
            continue
        actual = sha256_file(fpath)
        if actual != expected:
            mismatches.append(f"Hash mismatch: {rel_path}")
        else:
            verified += 1

    return {
        "ok": len(mismatches) == 0 and verified > 0,
        "verified_files": verified,
        "mismatches": mismatches,
    }


@app.post("/firmware/restore/{backup_id}")
async def restore_firmware_backup(backup_id: str, req: FirmwareRestoreRequest):
    target = safe_backup_dir(backup_id)
    check = await verify_firmware_backup(backup_id)
    if not check["ok"]:
        raise HTTPException(
            status_code=400,
            detail=f"SHA-256 verification failed before restore: {check['mismatches']}",
        )

    args = ["bash", str(FW_SCRIPT), "restore", str(target), "--ip", req.camera_ip]
    if req.sd_volume.strip():
        args.extend(["--sd", req.sd_volume.strip()])
    if req.dry_run:
        args.append("--dry-run")
    if req.include_bootloader:
        args.append("--include-bootloader")

    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    out, _ = await asyncio.wait_for(proc.communicate(), timeout=45.0)
    log_text = out.decode("utf-8", errors="ignore")
    if proc.returncode != 0:
        raise HTTPException(status_code=500, detail=log_text[-800:])

    return {"ok": True, "dry_run": req.dry_run, "log": log_text}


@app.get("/snapshot")
async def snapshot():
    """Fetch a live 1280x720 JPEG frame from go2rtc or directly from FH8616 RTSP via ffmpeg."""
    async with httpx.AsyncClient(timeout=3.0) as client:
        url = f"{GO2RTC_URL}/api/frame.jpeg?src={GO2RTC_STREAM}"
        try:
            res = await client.get(url)
            if res.status_code == 200 and len(res.content) > 512:
                b64 = base64.b64encode(res.content).decode("ascii")
                return {"imageBase64": f"data:image/jpeg;base64,{b64}", "source": url}
        except Exception:
            pass

    if shutil.which("ffmpeg"):
        try:
            proc = await asyncio.create_subprocess_exec(
                "ffmpeg",
                "-y",
                "-rtsp_transport",
                "tcp",
                "-i",
                RTSP_URL,
                "-frames:v",
                "1",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "pipe:1",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=6.0)
            if out and len(out) > 512:
                b64 = base64.b64encode(out).decode("ascii")
                return {"imageBase64": f"data:image/jpeg;base64,{b64}", "source": "rtsp"}
        except Exception:
            pass

    raise HTTPException(
        status_code=503,
        detail="Could not capture frame from go2rtc or RTSP.",
    )


@app.post("/ptz/{direction}")
async def ptz(direction: str):
    if direction not in {"left", "right", "up", "down", "center", "stop"}:
        raise HTTPException(status_code=400, detail="Unsupported PTZ direction")

    if avtalk_client:
        await avtalk_client.send_ptz(direction)
        if direction in {"left", "right", "up", "down"}:
            await asyncio.sleep(0.35)
            await avtalk_client.send_ptz("stop")
        return {"ok": True, "via": "dvrip_avtalk", "direction": direction}

    if check_tcp_port(CAMERA_IP, ONVIF_PORT, timeout=0.5):
        if await send_onvif_ptz(direction):
            return {"ok": True, "via": f"onvif_{ONVIF_PORT}", "direction": direction}

    return {
        "ok": False,
        "detail": f"PTZ transport unavailable (ONVIF :{ONVIF_PORT} closed and AVTalk not active).",
    }


@app.post("/avatar")
async def update_avatar(payload: dict[str, Any]):
    global active_avatar
    active_avatar.update(payload)
    if avatar_streamer:
        avatar_streamer.update_config(active_avatar)
    if lcd_streamer:
        lcd_streamer.update_config(active_avatar)
    return {"ok": True, "avatar": active_avatar}


@app.post("/speak")
async def speak(payload: SpeakPayload):
    """Synthesize speech and play through iCSee AVTalk, FH8616 /app/abin/playaudio (SSH), or dashboard."""
    if payload.avatar:
        active_avatar.update(payload.avatar)
    if payload.emotion:
        active_avatar["emotion"] = payload.emotion
    if avatar_streamer:
        avatar_streamer.update_config(active_avatar)
    if lcd_streamer:
        lcd_streamer.update_config(active_avatar)

    if shutil.which("ffmpeg") and platform.system() == "Darwin" and shutil.which("say"):
        # 1. iCSee DVRIP AVTalk speaker
        if avtalk_client:
            with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as tmp:
                aiff_path = tmp.name
            try:
                subprocess.run(["say", "-o", aiff_path, payload.text], check=True)
                pcm = subprocess.check_output(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        aiff_path,
                        "-ar",
                        "8000",
                        "-ac",
                        "1",
                        "-f",
                        "s16le",
                        "pipe:1",
                    ],
                    stderr=subprocess.DEVNULL,
                )
                if avatar_streamer:
                    avatar_streamer.set_speaking(True, emotion=payload.emotion)
                try:
                    for chunk in pcm16_8k_to_alaw_chunks(pcm):
                        await avtalk_client.send_alaw_audio(chunk)
                        await asyncio.sleep(0.04)
                finally:
                    if avatar_streamer:
                        avatar_streamer.set_speaking(False, emotion=payload.emotion if payload.emotion in ("happy", "laughing", "sad", "surprised") else "idle")
                return {"ok": True, "via": "dvrip_avtalk"}
            finally:
                if os.path.exists(aiff_path):
                    os.remove(aiff_path)

        # 2. Fullhan FH8616 built-in speaker via owner-configured SSH + /app/abin/playaudio (8kHz AAC-ADTS)
        ssh_key_path = os.path.expanduser(CAMERA_SSH_KEY) if CAMERA_SSH_KEY else ""
        if ssh_key_path and os.path.exists(ssh_key_path):
            with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as tmp1, tempfile.NamedTemporaryFile(
                suffix=".aac", delete=False
            ) as tmp2:
                aiff_path, aac_path = tmp1.name, tmp2.name
            try:
                subprocess.run(["say", "-o", aiff_path, payload.text], check=True)
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        aiff_path,
                        "-ar",
                        "8000",
                        "-ac",
                        "1",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "24k",
                        "-f",
                        "adts",
                        aac_path,
                    ],
                    check=True,
                    stderr=subprocess.DEVNULL,
                )
                if lcd_streamer:
                    lcd_streamer.set_speaking(True, emotion=payload.emotion)
                try:
                    with open(aac_path, "rb") as aac_f:
                        subprocess.run(
                            [
                                "ssh",
                                "-T",
                                "-i",
                                ssh_key_path,
                                "-p",
                                str(CAMERA_SSH_PORT),
                                f"{CAMERA_SSH_USER}@{CAMERA_IP}",
                                "cat > /tmp/cambuddy_tts.aac && /app/abin/playaudio /tmp/cambuddy_tts.aac",
                            ],
                            stdin=aac_f,
                            check=True,
                            timeout=20,
                        )
                finally:
                    if lcd_streamer:
                        rest_emo = (
                            payload.emotion
                            if payload.emotion in ("happy", "laughing", "sad", "surprised")
                            else "idle"
                        )
                        lcd_streamer.set_speaking(False, emotion=rest_emo)
                return {"ok": True, "via": "fh8616_playaudio"}
            finally:
                for p in (aiff_path, aac_path):
                    if os.path.exists(p):
                        os.remove(p)

    # Even when speech plays on dashboard speakers, animate lip-sync on /dev/fb0 if active
    if lcd_streamer and lcd_streamer._running:
        est_sec = max(1.6, min(6.0, len(payload.text) * 0.055))
        lcd_streamer.set_speaking(True, emotion=payload.emotion)

        async def _clear_speaking():
            await asyncio.sleep(est_sec)
            if lcd_streamer:
                rest_emo = (
                    payload.emotion
                    if payload.emotion in ("happy", "laughing", "sad", "surprised")
                    else "idle"
                )
                lcd_streamer.set_speaking(False, emotion=rest_emo)

        asyncio.create_task(_clear_speaking())

    return {"ok": True, "via": "dashboard_audio"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("BRIDGE_PORT", "8765")))
