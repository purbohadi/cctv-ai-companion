# CamBuddy Local Mac Bridge (Fullhan FH8616 RTSP + iCSee DVRIP AVTalk)

This folder runs on your **Mac** on the same Wi-Fi / hotspot network as your screen-equipped CCTV camera, connecting it directly to your deployed Better Auth Dashboard.

## Supported Hardware Families

1. **Fullhan `FH8616` (V380/V360 Pro screen PTZ cameras — auto-detected on port `8554`)**
   - **SEE (Live Video):** Direct `H.264` `1280×720` via `rtsp://admin:admin123456@<CAMERA_IP>:8554/profile0` relayed by `companion_bridge.py` at `http://localhost:8765/mjpeg` and `/snapshot` (no Docker required!).
   - **HEAR (Camera Mic):** `8 kHz` G.711 A-law (`pcm_alaw`) audio track included on the same RTSP stream.
   - **PTZ:** Standard ONVIF `ContinuousMove`/`Stop` on port `6688` (when ONVIF is enabled on the camera).
   - **SPEAK (Built-in Speaker):** Optional `8 kHz` mono AAC-ADTS playback via `/app/abin/playaudio` over owner-configured SSH key (`CAMERA_SSH_KEY`), with automatic fallback to Mac / browser speech.

2. **iCSee / Xiongmai (`DVRIP` AVTalk — auto-detected on port `34567`)**
   - Encodes the live `240×320` companion avatar as H.265 (`avatar_streamer.py`) and streams video (`0xFC`/`0xFD`) + `8 kHz` G.711 A-law speech (`0xFA`) directly to the camera's LCD and speaker over LAN TCP `34567`.

## Hardware FAQ (16GB microSD + Mac + USB Cable)

1. **USB cable connected to Mac:** Provides **5V power only** (no USB data/UVC). Connect your Mac and camera to the same Wi-Fi or iPhone Personal Hotspot.
2. **16GB microSD card & stock firmware safety:** Keep your 16GB card formatted as **MS-DOS (FAT32)**. CamBuddy **never modifies your camera's SPI flash** — RTSP (`8554`) and DVRIP (`34567`) are pure LAN protocols.

## Ready-to-Use Open-Source GitHub Stack Integrated

- **[Andymas82/QianNiao-FH8616-Camera-Research](https://github.com/Andymas82/QianNiao-FH8616-Camera-Research)** — Fullhan `FH8616` RTSP `8554` (`/profile0`), ONVIF `6688`, and `/app/abin/playaudio` audio research.
- **[fdd4s/FH8616_CCTV_Security_Camera](https://github.com/fdd4s/FH8616_CCTV_Security_Camera)** — Confirmed `FH8616` RTSP stream profile (`admin:admin123456@<IP>:8554/profile0`).
- **[voidnullvalue/Icsee-android](https://github.com/voidnullvalue/Icsee-android)** — Hardware-verified iCSee DVRIP + AVTalk specification (`240×320` H.265 screen + G.711 A-law speaker + PTZ).
- **[AlexxIT/go2rtc](https://github.com/AlexxIT/go2rtc)** — Optional WebRTC/MSE/RTSP/DVRIP relay (`docker compose up -d`).

## Quick Start on macOS

```bash
brew install ffmpeg   # Required for live /mjpeg relay, /snapshot, and AVTalk
cd bridge
chmod +x mac-setup.sh firmware_backup_restore.sh

# 1. Capture stock camera fingerprint & baseline backup (with 16GB SD optional)
./firmware_backup_restore.sh backup \
  --ip 172.20.10.3 \
  --user admin \
  --pass "admin123456" \
  --rtsp-port 8554 \
  --sd "/Volumes/NO_NAME"

# 2. Start the live Mac Bridge on http://localhost:8765 (auto-detects FH8616 vs iCSee)
./mac-setup.sh
```
