"""
CamBuddy Local Mac Companion Bridge (iCSee / Xiongmai DVRIP AVTalk + go2rtc)
Bridges the Better Auth Next.js Dashboard with your physical iCSee screen CCTV camera on LAN:
  - /health                        -> Bridge, camera IP, and AVTalk LCD streaming status
  - /probe?ip=...                  -> Safe LAN port probe (22, 23, 554, 8899, 34567)
  - /device/info                   -> Live iCSee DVRIP SystemInfo (firmware version, SoC, serial)
  - /avtalk/start                  -> Opens 3-socket DVRIP AVTalk + starts 240x320 H.265 avatar LCD stream
  - /avtalk/stop                   -> Cleanly stops AVTalk LCD stream & closes sockets
  - /snapshot                      -> Grabs live JPEG frame from go2rtc (dvrip://) or RTSP
  - /ptz/{direction}               -> Controls 360°/90° pan/tilt via DVRIP OPPTZControl
  - /avatar                        -> Updates live animated avatar appearance on the iCSee LCD
  - /speak                         -> Synthesizes 8 kHz G.711 A-law speech + lip-sync mouth to iCSee speaker/LCD
  - /firmware/*                    -> Automated iCSee stock firmware backup, SHA-256 verify, and safe restore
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
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from avatar_streamer import AvTalkAvatarStreamer
from dvrip_avtalk import (
    AvTalkProfile,
    DvripAvTalkClient,
    fetch_system_info,
    pcm16_8k_to_alaw_chunks,
)

CAMERA_PROTOCOL = os.getenv("CAMERA_PROTOCOL", "dvrip_avtalk")
CAMERA_IP = os.getenv("CAMERA_IP", "192.168.1.100")
CAMERA_USER = os.getenv("CAMERA_USER", "admin")
CAMERA_PASS = os.getenv("CAMERA_PASS", "")
DVRIP_PORT = int(os.getenv("DVRIP_PORT", "34567"))
RTSP_URL = os.getenv(
    "RTSP_URL",
    f"rtsp://{CAMERA_USER}:{CAMERA_PASS}@{CAMERA_IP}:554/user={CAMERA_USER}&password={CAMERA_PASS}&channel=1&stream=0.sdp?",
)
GO2RTC_URL = os.getenv("GO2RTC_URL", "http://localhost:1984").rstrip("/")
GO2RTC_STREAM = os.getenv("GO2RTC_STREAM", "icsee_companion")

BRIDGE_DIR = Path(__file__).resolve().parent
BACKUP_ROOT = BRIDGE_DIR / "backups"
BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
FW_SCRIPT = BRIDGE_DIR / "firmware_backup_restore.sh"

app = FastAPI(title="CamBuddy Local iCSee CCTV Companion Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

active_avatar: dict[str, Any] = {
    "preset": "hijab_companion",
    "accentColor": "#f472b6",
    "bgTheme": "sky",
    "animationSpeed": 1.0,
    "showWifiHud": True,
}
avtalk_client: DvripAvTalkClient | None = None
avatar_streamer: AvTalkAvatarStreamer | None = None


class AvTalkStartRequest(BaseModel):
    host: str = CAMERA_IP
    port: int = DVRIP_PORT
    username: str = CAMERA_USER
    password: str = CAMERA_PASS
    width: int = 240
    height: int = 320
    fps: int = 10


class SpeakPayload(BaseModel):
    text: str
    language: str = "id-ID"
    avatar: dict[str, Any] | None = None


class FirmwareBackupRequest(BaseModel):
    camera_ip: str = CAMERA_IP
    dvrip_port: int = DVRIP_PORT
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


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "protocol": CAMERA_PROTOCOL,
        "camera_ip": CAMERA_IP,
        "dvrip_port": DVRIP_PORT,
        "go2rtc_url": GO2RTC_URL,
        "avtalk_active": bool(avtalk_client and avatar_streamer),
        "avatar": active_avatar,
    }


@app.get("/probe")
async def probe_camera(ip: str = Query(default=CAMERA_IP)):
    """Safely check open ports on the iCSee camera without sending any exploits or firmware writes."""
    ports = {
        "ssh_22": check_tcp_port(ip, 22),
        "telnet_23": check_tcp_port(ip, 23),
        "rtsp_554": check_tcp_port(ip, 554),
        "onvif_8899": check_tcp_port(ip, 8899),
        "dvrip_34567": check_tcp_port(ip, 34567),
    }
    recommended = "dvrip_avtalk" if ports["dvrip_34567"] else "rtsp_onvif"
    return {"ip": ip, "ports": ports, "recommended_protocol": recommended}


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
    """Trigger the automated iCSee stock firmware backup flow and return verified manifest."""
    if FW_SCRIPT.exists():
        args = [
            "bash",
            str(FW_SCRIPT),
            "backup",
            "--ip",
            req.camera_ip,
            "--port",
            str(req.dvrip_port),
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
    """Fetch a live JPEG frame from go2rtc (dvrip://) or direct iCSee RTSP."""
    async with httpx.AsyncClient(timeout=4.0) as client:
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
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=5.0)
            if out and len(out) > 512:
                b64 = base64.b64encode(out).decode("ascii")
                return {"imageBase64": f"data:image/jpeg;base64,{b64}", "source": "rtsp"}
        except Exception:
            pass

    raise HTTPException(
        status_code=503,
        detail="Could not capture frame from go2rtc or iCSee RTSP.",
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

    return {
        "ok": False,
        "detail": "Start AVTalk LCD stream first to connect DVRIP PTZ control.",
    }


@app.post("/avatar")
async def update_avatar(payload: dict[str, Any]):
    global active_avatar
    active_avatar.update(payload)
    if avatar_streamer:
        avatar_streamer.update_config(active_avatar)
    return {"ok": True, "avatar": active_avatar}


@app.post("/speak")
async def speak(payload: SpeakPayload):
    """Synthesize speech into 8 kHz G.711 A-law and stream to the iCSee speaker + lip-sync LCD."""
    if payload.avatar:
        active_avatar.update(payload.avatar)
        if avatar_streamer:
            avatar_streamer.update_config(active_avatar)

    if avtalk_client and shutil.which("ffmpeg"):
        with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as tmp:
            aiff_path = tmp.name
        try:
            if platform.system() == "Darwin" and shutil.which("say"):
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
                    avatar_streamer.set_speaking(True)
                try:
                    for chunk in pcm16_8k_to_alaw_chunks(pcm):
                        await avtalk_client.send_alaw_audio(chunk)
                        await asyncio.sleep(0.04)
                finally:
                    if avatar_streamer:
                        avatar_streamer.set_speaking(False)
                return {"ok": True, "via": "dvrip_avtalk"}
        finally:
            if os.path.exists(aiff_path):
                os.remove(aiff_path)

    return {"ok": True, "via": "dashboard_audio"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("BRIDGE_PORT", "8765")))
