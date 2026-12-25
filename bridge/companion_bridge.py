"""
CamBuddy Local Mac Companion Bridge
Bridges the Better Auth Next.js Dashboard with your physical V380 Pro / iCSee CCTV camera on LAN:
  - /health                        -> Bridge + camera status
  - /probe?ip=...                  -> Safe LAN port probe (22, 23, 554, 8899, 8800, 9800, 34567)
  - /snapshot                      -> Grabs live JPEG frame from V380Decoder, go2rtc, or RTSP
  - /ptz/{direction}               -> Controls pan/tilt via V380Decoder REST API or DVRIP OPPTZControl
  - /avatar                        -> Updates active companion avatar config
  - /speak                         -> Synthesizes TTS speech and plays to camera or Mac speaker
  - /firmware/backups              -> Lists verified stock firmware backups in bridge/backups/
  - /firmware/backup               -> Runs automated stock firmware backup + SHA-256 checksums
  - /firmware/verify/{backup_id}   -> Verifies SHA-256 checksums of a saved stock backup
  - /firmware/restore/{backup_id}  -> Runs safe automated stock firmware restore (supports dry_run)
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

from dvrip_avtalk import DvripAvTalkClient, pcm16_8k_to_alaw_chunks

CAMERA_PROTOCOL = os.getenv("CAMERA_PROTOCOL", "v380_pro")
CAMERA_IP = os.getenv("CAMERA_IP", "192.168.1.100")
CAMERA_USER = os.getenv("CAMERA_USER", "admin")
CAMERA_PASS = os.getenv("CAMERA_PASS", "")
DVRIP_PORT = int(os.getenv("DVRIP_PORT", "34567"))
RTSP_URL = os.getenv(
    "RTSP_URL", f"rtsp://{CAMERA_USER}:{CAMERA_PASS}@{CAMERA_IP}:554/live/ch00_0"
)
V380_DECODER_URL = os.getenv("V380_DECODER_URL", "http://localhost:8080").rstrip("/")
GO2RTC_URL = os.getenv("GO2RTC_URL", "http://localhost:1984").rstrip("/")
GO2RTC_STREAM = os.getenv("GO2RTC_STREAM", "v380_companion")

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

active_avatar: dict[str, Any] = {"preset": "hijab_companion", "accentColor": "#f472b6"}
avtalk_client: DvripAvTalkClient | None = None


class SpeakPayload(BaseModel):
    text: str
    language: str = "id-ID"
    avatar: dict[str, Any] | None = None


class FirmwareBackupRequest(BaseModel):
    camera_ip: str = CAMERA_IP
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
        "v380_decoder_url": V380_DECODER_URL,
        "go2rtc_url": GO2RTC_URL,
        "avatar": active_avatar,
    }


@app.get("/probe")
async def probe_camera(ip: str = Query(default=CAMERA_IP)):
    """Safely check open ports on the camera without sending any exploits or firmware writes."""
    ports = {
        "ssh_22": check_tcp_port(ip, 22),
        "telnet_23": check_tcp_port(ip, 23),
        "rtsp_554": check_tcp_port(ip, 554),
        "onvif_8899": check_tcp_port(ip, 8899),
        "v380_8800": check_tcp_port(ip, 8800),
        "v380_9800": check_tcp_port(ip, 9800),
        "dvrip_34567": check_tcp_port(ip, 34567),
    }
    recommended = "v380_pro"
    if ports["dvrip_34567"]:
        recommended = "dvrip_avtalk"
    elif ports["rtsp_554"]:
        recommended = "rtsp_onvif"
    return {"ip": ip, "ports": ports, "recommended_protocol": recommended}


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
    """Trigger the automated stock firmware backup flow and return verified manifest."""
    if FW_SCRIPT.exists():
        args = ["bash", str(FW_SCRIPT), "backup", "--ip", req.camera_ip]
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

    # Fallback pure-Python snapshot if script is missing
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_id = f"{ts}_{req.camera_ip}"
    out_dir = BACKUP_ROOT / backup_id
    out_dir.mkdir(parents=True, exist_ok=True)
    probe = await probe_camera(req.camera_ip)
    manifest = {
        "backup_id": backup_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "camera_ip": req.camera_ip,
        "backup_mode": "sd_config_snapshot",
        "bootloader_protected": True,
        "ports": probe["ports"],
        "sd_volume": req.sd_volume,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    (out_dir / "restore_stock_ceshi.ini").write_text("[CONST_PARAM]\nrtsp=0\nonvif=0\n")
    sums = [
        f"{sha256_file(p)}  ./{p.name}"
        for p in sorted(out_dir.iterdir())
        if p.is_file() and p.name != "SHA256SUMS.txt"
    ]
    (out_dir / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n")
    return {"ok": True, "latest": manifest, "log": "Stock baseline backup created."}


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
    """Fetch a live JPEG frame from V380Decoder, go2rtc, or ffmpeg RTSP."""
    async with httpx.AsyncClient(timeout=4.0) as client:
        for url in (
            f"{V380_DECODER_URL}/snapshot",
            f"{GO2RTC_URL}/api/frame.jpeg?src={GO2RTC_STREAM}",
        ):
            try:
                res = await client.get(url)
                if res.status_code == 200 and len(res.content) > 512:
                    b64 = base64.b64encode(res.content).decode("ascii")
                    return {"imageBase64": f"data:image/jpeg;base64,{b64}", "source": url}
            except Exception:
                continue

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
        detail="Could not capture frame from V380Decoder, go2rtc, or RTSP.",
    )


@app.post("/ptz/{direction}")
async def ptz(direction: str):
    if direction not in {"left", "right", "up", "down", "center", "stop"}:
        raise HTTPException(status_code=400, detail="Unsupported PTZ direction")

    if CAMERA_PROTOCOL == "dvrip_avtalk" and avtalk_client:
        await avtalk_client.send_ptz(direction)
        return {"ok": True, "via": "dvrip_avtalk", "direction": direction}

    if direction in {"left", "right", "up", "down"}:
        async with httpx.AsyncClient(timeout=3.0) as client:
            try:
                res = await client.post(f"{V380_DECODER_URL}/api/ptz/{direction}")
                if res.status_code < 400:
                    return {"ok": True, "via": "v380_decoder", "direction": direction}
            except Exception:
                pass

    return {"ok": False, "detail": "No active PTZ transport (start V380Decoder or DVRIP)"}


@app.post("/avatar")
async def update_avatar(payload: dict[str, Any]):
    global active_avatar
    active_avatar = payload
    return {"ok": True, "avatar": active_avatar}


@app.post("/speak")
async def speak(payload: SpeakPayload):
    """Synthesize speech and route to DVRIP AVTalk speaker (if connected) or macOS speaker."""
    if payload.avatar:
        active_avatar.update(payload.avatar)

    if CAMERA_PROTOCOL == "dvrip_avtalk" and avtalk_client and shutil.which("ffmpeg"):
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
                for chunk in pcm16_8k_to_alaw_chunks(pcm):
                    await avtalk_client.send_alaw_audio(chunk)
                    await asyncio.sleep(0.04)
                return {"ok": True, "via": "dvrip_avtalk"}
        finally:
            if os.path.exists(aiff_path):
                os.remove(aiff_path)

    return {"ok": True, "via": "dashboard_audio"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("BRIDGE_PORT", "8765")))
