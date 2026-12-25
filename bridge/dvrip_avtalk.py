"""
Hardware-verified DVRIP + AVTalk + PTZ + SystemInfo client for iCSee / Xiongmai screen cameras.
Protocol specification faithfully ported from:
  - voidnullvalue/Icsee-android (AVTALK.md, AvTalkClient.kt, AvTalkFrameEncoder.kt, SofiaHash.kt)
  - @jericjan reverse-engineered AVTalk reference (Issue #6)

Sends 240x320 H.265/HEVC Annex-B frames (0xFC keyframes / 0xFD inter-frames) and
8 kHz G.711 A-law 320-byte audio frames (0xFA) directly to compatible iCSee screen cameras
over TCP port 34567.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import struct
import sys
import time
from dataclasses import dataclass

DVRIP_MAGIC = 0xFF
DVRIP_HEADER_LEN = 20

MSG_LOGIN_REQ = 1000
MSG_LOGIN_RESP = 1001
MSG_KEEPALIVE = 1006
MSG_SYSINFO_REQ = 1020
MSG_SYSINFO_RESP = 1021
MSG_DECODER_QUERY = 1360
MSG_DECODER_RESP = 1361
MSG_PTZ_CONTROL = 1400
MSG_OPMONITOR_REQ = 1413
MSG_OPMONITOR_RESP = 1414
MSG_AVTALK_CTRL_REQ = 1415
MSG_AVTALK_CTRL_RESP = 1416
MSG_AVTALK_CLAIM_REQ = 1417
MSG_AVTALK_CLAIM_RESP = 1418
MSG_AVTALK_MEDIA = 1419

SOFIA_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def sofia_hash(password: str) -> str:
    """Xiongmai / Sofia mod-62 MD5 password hash (empty password -> 'tlJwpbo6')."""
    digest = hashlib.md5(password.encode("utf-8")).digest()
    out = []
    for i in range(8):
        out.append(SOFIA_CHARS[(digest[2 * i] + digest[2 * i + 1]) % 62])
    return "".join(out)


def _linear_to_alaw_sample(sample: int) -> int:
    """Pure-Python G.711 A-law encoder (works on Python 3.12 and 3.13+ without audioop)."""
    if sample >= 0:
        sign = 0x80
    else:
        sign = 0x00
        sample = -sample
    if sample > 32767:
        sample = 32767
    if sample >= 256:
        exponent = 7
        mask = 0x4000
        while exponent > 1 and not (sample & mask):
            exponent -= 1
            mask >>= 1
        mantissa = (sample >> (exponent + 3)) & 0x0F
        alaw = sign | (exponent << 4) | mantissa
    else:
        alaw = sign | (sample >> 4)
    return alaw ^ 0x55


def pcm16_8k_to_alaw_chunks(pcm16_8k: bytes) -> list[bytes]:
    """Convert 16-bit mono 8kHz little-endian PCM into 320-byte (40ms) G.711 A-law chunks."""
    count = len(pcm16_8k) // 2
    samples = struct.unpack(f"<{count}h", pcm16_8k[: count * 2])
    alaw = bytes(_linear_to_alaw_sample(s) for s in samples)
    chunks = []
    for i in range(0, len(alaw), 320):
        chunk = alaw[i : i + 320]
        if len(chunk) < 320:
            chunk = chunk.ljust(320, b"\xd5")
        chunks.append(chunk)
    return chunks


def encode_dvrip_frame(
    session_id: int,
    sequence: int,
    message_id: int,
    payload: bytes,
    frame_type: int = 0x01,
) -> bytes:
    header = struct.pack(
        "<BBHIIHHI",
        DVRIP_MAGIC,
        frame_type,
        0,
        session_id & 0xFFFFFFFF,
        sequence & 0xFFFFFFFF,
        0,
        message_id & 0xFFFF,
        len(payload),
    )
    return header + payload


async def read_dvrip_frame(reader: asyncio.StreamReader) -> tuple[int, int, int, bytes]:
    header = await reader.readexactly(DVRIP_HEADER_LEN)
    magic, _ftype, _r1, session_id, seq, _r2, msg_id, length = struct.unpack(
        "<BBHIIHHI", header
    )
    if magic != DVRIP_MAGIC:
        raise RuntimeError(f"Invalid DVRIP magic: 0x{magic:02x}")
    payload = await reader.readexactly(length)
    return session_id, seq, msg_id, payload


@dataclass
class AvTalkProfile:
    width: int = 240
    height: int = 320
    fps: int = 10
    channel: int = 0
    pro_type: int = 0
    use_ext: int = -1
    media_type: int = 0
    video_codec_id: int = 3
    audio_codec_id: int = 14
    sample_rate: int = 8000


def wrap_h265_keyframe(
    annex_b: bytes, profile: AvTalkProfile, unix_sec: int | None = None
) -> bytes:
    ts = int(unix_sec if unix_sec is not None else time.time()) & 0xFFFFFFFF
    hdr = struct.pack(
        "<BBBBBBBBII",
        0x00,
        0x00,
        0x01,
        0xFC,
        profile.video_codec_id,
        profile.fps,
        profile.width // 8,
        profile.height // 8,
        ts,
        len(annex_b),
    )
    return hdr + annex_b


def wrap_h265_interframe(annex_b: bytes) -> bytes:
    hdr = struct.pack("<BBBBI", 0x00, 0x00, 0x01, 0xFD, len(annex_b))
    return hdr + annex_b


def wrap_alaw_chunk(alaw_320: bytes, profile: AvTalkProfile) -> bytes:
    if len(alaw_320) != 320:
        alaw_320 = alaw_320.ljust(320, b"\xd5")[:320]
    hdr = struct.pack(
        "<BBBBBBH",
        0x00,
        0x00,
        0x01,
        0xFA,
        profile.audio_codec_id,
        2,  # rateIdx=2 -> 8000 Hz
        len(alaw_320),
    )
    return hdr + alaw_320


class DvripAvTalkClient:
    """Three-socket DVRIP AVTalk session (Control + OPMonitor + Media Uplink)."""

    def __init__(
        self,
        host: str,
        port: int = 34567,
        username: str = "admin",
        password: str = "",
        profile: AvTalkProfile | None = None,
    ):
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.profile = profile or AvTalkProfile()
        self.session_id: int = 0
        self._seq: int = 1
        self._ctrl: tuple[asyncio.StreamReader, asyncio.StreamWriter] | None = None
        self._mon: tuple[asyncio.StreamReader, asyncio.StreamWriter] | None = None
        self._media: tuple[asyncio.StreamReader, asyncio.StreamWriter] | None = None
        self._keepalive_task: asyncio.Task | None = None
        self._drain_task: asyncio.Task | None = None
        self._media_lock = asyncio.Lock()

    def _sid10(self) -> str:
        return f"0x{self.session_id:010x}"

    def _sid8(self) -> str:
        return f"0x{self.session_id:08x}"

    async def _request(
        self,
        conn: tuple[asyncio.StreamReader, asyncio.StreamWriter],
        msg_id: int,
        resp_id: int,
        body: dict,
        seq_override: int | None = None,
    ) -> dict:
        reader, writer = conn
        seq = seq_override if seq_override is not None else self._seq
        if seq_override is None:
            self._seq += 1
        payload = json.dumps(body, separators=(",", ":")).encode("utf-8") + b"\x00"
        writer.write(encode_dvrip_frame(self.session_id, seq, msg_id, payload))
        await writer.drain()

        while True:
            sid, _rseq, rmsg, rpayload = await asyncio.wait_for(
                read_dvrip_frame(reader), timeout=6.0
            )
            if rmsg == resp_id:
                if msg_id == MSG_LOGIN_REQ and sid:
                    self.session_id = sid
                text = rpayload.rstrip(b"\x00\n\r ").decode("utf-8", errors="ignore")
                return json.loads(text) if text.startswith("{") else {"raw": text}

    async def connect(self) -> None:
        self._ctrl = await asyncio.open_connection(self.host, self.port)
        login_resp = await self._request(
            self._ctrl,
            MSG_LOGIN_REQ,
            MSG_LOGIN_RESP,
            {
                "EncryptType": "MD5",
                "LoginType": "DVRIP-Web",
                "PassWord": sofia_hash(self.password),
                "UserName": self.username,
            },
        )
        if login_resp.get("Ret") != 100:
            raise RuntimeError(f"DVRIP login failed: {login_resp}")
        if not self.session_id and "SessionID" in login_resp:
            self.session_id = int(str(login_resp["SessionID"]), 16)

        # OPMonitor Claim+Start (seq=24) — required by tested iCSee AVTalk cameras
        self._mon = await asyncio.open_connection(self.host, self.port)
        await self._request(
            self._mon,
            MSG_OPMONITOR_REQ,
            MSG_OPMONITOR_RESP,
            {
                "Name": "OPMonitor",
                "OPMonitor": {
                    "Action": "Claim",
                    "Action1": "Start",
                    "Parameter": {
                        "Channel": self.profile.channel,
                        "CombinMode": "NONE",
                        "StreamType": "Main",
                        "TransMode": "TCP",
                    },
                },
                "SessionID": self._sid10(),
            },
            seq_override=24,
        )
        # Drain incoming OPMonitor media frames so TCP receive window stays open
        self._drain_task = asyncio.create_task(self._drain_monitor())

        # AVTalk Media Claim (seq=24)
        self._media = await asyncio.open_connection(self.host, self.port)
        await self._request(
            self._media,
            MSG_AVTALK_CLAIM_REQ,
            MSG_AVTALK_CLAIM_RESP,
            {
                "Name": "AVTalk",
                "AVTalk": {
                    "Action": "Claim",
                    "Channel": self.profile.channel,
                    "ProType": self.profile.pro_type,
                    "Video": {
                        "Enc": "H265",
                        "W": self.profile.width,
                        "H": self.profile.height,
                        "FPS": self.profile.fps,
                    },
                    "Audio": {
                        "Enc": "g711a",
                        "SB": 16,
                        "SR": self.profile.sample_rate,
                    },
                },
                "SessionID": self._sid10(),
            },
            seq_override=24,
        )

        # AVTalk Start on control socket
        await self._request(
            self._ctrl,
            MSG_AVTALK_CTRL_REQ,
            MSG_AVTALK_CTRL_RESP,
            {
                "Name": "AVTalk",
                "SessionID": self._sid8(),
                "AVTalk": {
                    "Action": "Start",
                    "Channel": self.profile.channel,
                    "ProType": self.profile.pro_type,
                    "UseExt": self.profile.use_ext,
                    "mediatype": self.profile.media_type,
                    "Video": {
                        "Enc": "H265",
                        "W": self.profile.width,
                        "H": self.profile.height,
                        "FPS": self.profile.fps,
                    },
                    "Audio": {
                        "Enc": "g711a",
                        "SB": 16,
                        "SR": self.profile.sample_rate,
                    },
                },
            },
        )
        self._keepalive_task = asyncio.create_task(self._keepalive_loop())

    async def _drain_monitor(self) -> None:
        while self._mon:
            try:
                reader, _ = self._mon
                data = await reader.read(8192)
                if not data:
                    break
            except Exception:
                break

    async def _keepalive_loop(self) -> None:
        while self._ctrl:
            try:
                _, writer = self._ctrl
                payload = (
                    json.dumps(
                        {"Name": "KeepAlive", "SessionID": self._sid10()},
                        separators=(",", ":"),
                    ).encode("utf-8")
                    + b"\x00"
                )
                writer.write(
                    encode_dvrip_frame(
                        self.session_id, self._seq, MSG_KEEPALIVE, payload
                    )
                )
                self._seq += 1
                await writer.drain()
            except Exception:
                break
            await asyncio.sleep(2.0)

    async def send_alaw_audio(self, alaw_320: bytes) -> None:
        async with self._media_lock:
            if not self._media:
                raise RuntimeError("AVTalk media socket not connected")
            _, writer = self._media
            payload = wrap_alaw_chunk(alaw_320, self.profile)
            writer.write(
                encode_dvrip_frame(self.session_id, 0, MSG_AVTALK_MEDIA, payload)
            )
            await writer.drain()

    async def send_h265_frame(self, annex_b: bytes, is_keyframe: bool) -> None:
        async with self._media_lock:
            if not self._media:
                raise RuntimeError("AVTalk media socket not connected")
            _, writer = self._media
            payload = (
                wrap_h265_keyframe(annex_b, self.profile)
                if is_keyframe
                else wrap_h265_interframe(annex_b)
            )
            writer.write(
                encode_dvrip_frame(self.session_id, 0, MSG_AVTALK_MEDIA, payload)
            )
            await writer.drain()

    async def send_ptz(self, direction: str, step: int = 5) -> None:
        """Send OPPTZControl command (DirectionLeft/Right/Up/Down or stop)."""
        if not self._ctrl:
            return
        cmd_map = {
            "left": "DirectionLeft",
            "right": "DirectionRight",
            "up": "DirectionUp",
            "down": "DirectionDown",
        }
        is_stop = direction in {"stop", "center"}
        cmd = "DirectionUp" if is_stop else cmd_map.get(direction, "DirectionUp")
        preset = -1 if is_stop else 0
        body = {
            "Name": "OPPTZControl",
            "SessionID": f"0x{self.session_id:08X}",
            "OPPTZControl": {
                "Command": cmd,
                "Parameter": {
                    "AUX": {"Number": 0, "Status": "On"},
                    "Channel": self.profile.channel,
                    "MenuOpts": "Enter",
                    "Pattern": "Start",
                    "Preset": preset,
                    "Step": step,
                    "Tour": 0,
                },
            },
        }
        _, writer = self._ctrl
        payload = json.dumps(body, separators=(",", ":")).encode("utf-8") + b"\x00"
        writer.write(
            encode_dvrip_frame(self.session_id, self._seq, MSG_PTZ_CONTROL, payload)
        )
        self._seq += 1
        await writer.drain()

    async def close(self) -> None:
        if self._ctrl and self.session_id:
            try:
                await self._request(
                    self._ctrl,
                    MSG_AVTALK_CTRL_REQ,
                    MSG_AVTALK_CTRL_RESP,
                    {
                        "Name": "AVTalk",
                        "SessionID": self._sid8(),
                        "AVTalk": {
                            "Action": "Stop",
                            "Channel": self.profile.channel,
                            "ProType": self.profile.pro_type,
                            "UseExt": self.profile.use_ext,
                            "mediatype": self.profile.media_type,
                            "Video": {
                                "Enc": "H265",
                                "W": self.profile.width,
                                "H": self.profile.height,
                                "FPS": self.profile.fps,
                            },
                            "Audio": {
                                "Enc": "g711a",
                                "SB": 16,
                                "SR": self.profile.sample_rate,
                            },
                        },
                    },
                )
            except Exception:
                pass
        for task in (self._keepalive_task, self._drain_task):
            if task:
                task.cancel()
        for conn in (self._media, self._mon, self._ctrl):
            if conn:
                _, writer = conn
                writer.close()
        self._media = self._mon = self._ctrl = None


async def fetch_system_info(
    host: str, port: int = 34567, username: str = "admin", password: str = ""
) -> dict:
    """Query iCSee/Xiongmai SystemInfo (firmware version, SoC hardware ID, serial number)."""
    reader, writer = await asyncio.wait_for(
        asyncio.open_connection(host, port), timeout=4.0
    )
    try:
        login_payload = (
            json.dumps(
                {
                    "EncryptType": "MD5",
                    "LoginType": "DVRIP-Web",
                    "PassWord": sofia_hash(password),
                    "UserName": username,
                },
                separators=(",", ":"),
            ).encode("utf-8")
            + b"\x00"
        )
        writer.write(encode_dvrip_frame(0, 1, MSG_LOGIN_REQ, login_payload))
        await writer.drain()

        sid, _seq, msg_id, rpayload = await asyncio.wait_for(
            read_dvrip_frame(reader), timeout=5.0
        )
        login_json = json.loads(
            rpayload.rstrip(b"\x00\n\r ").decode("utf-8", errors="ignore")
        )
        if msg_id != MSG_LOGIN_RESP or login_json.get("Ret") != 100:
            raise RuntimeError(f"DVRIP login rejected: {login_json}")
        if not sid and "SessionID" in login_json:
            sid = int(str(login_json["SessionID"]), 16)

        info_payload = (
            json.dumps(
                {"Name": "SystemInfo", "SessionID": f"0x{sid:08x}"},
                separators=(",", ":"),
            ).encode("utf-8")
            + b"\x00"
        )
        writer.write(encode_dvrip_frame(sid, 2, MSG_SYSINFO_REQ, info_payload))
        await writer.drain()

        while True:
            _s2, _q2, rmsg, ipayload = await asyncio.wait_for(
                read_dvrip_frame(reader), timeout=5.0
            )
            if rmsg == MSG_SYSINFO_RESP:
                return json.loads(
                    ipayload.rstrip(b"\x00\n\r ").decode("utf-8", errors="ignore")
                )
    finally:
        writer.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="iCSee DVRIP SystemInfo & PTZ helper")
    parser.add_argument("--sysinfo", action="store_true")
    parser.add_argument("--ip", required=True)
    parser.add_argument("--port", type=int, default=34567)
    parser.add_argument("--user", default="admin")
    parser.add_argument("--password", default="")
    args = parser.parse_args()

    if args.sysinfo:
        try:
            info = asyncio.run(
                fetch_system_info(args.ip, args.port, args.user, args.password)
            )
            print(json.dumps(info, indent=2))
        except Exception as exc:
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
            sys.exit(1)
