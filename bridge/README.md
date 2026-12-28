# CamBuddy Local Mac Bridge (Fullhan FH8616 Linux `/dev/fb0` + RTSP + iCSee DVRIP AVTalk)

This folder runs on your **Mac** on the same Wi-Fi / hotspot network as your screen-equipped CCTV camera, connecting it directly to your deployed Better Auth Dashboard.

## Supported Hardware Families

1. **Fullhan `FH8616` (QianNiao `AOC-7904-D11` / V360 Pro / V380 Pro — auto-detected on port `8554`)**
   - **SEE (Live Video):** Direct `H.264` `1280×720` via `rtsp://admin:admin123456@<CAMERA_IP>:8554/profile0` relayed by `companion_bridge.py` at `http://localhost:8765/mjpeg` and `/snapshot` (no Docker required!).
   - **HEAR (Camera Mic):** `8 kHz` G.711 A-law (`pcm_alaw`) audio track on the same RTSP stream.
   - **NATIVE LCD ANIMATION (`/dev/fb0` via `fh8616_lcd_streamer.py`):** On a locally unlocked Linux `FH8616` camera with your owner-installed Dropbear SSH public key (`CAMERA_SSH_KEY`), probes `/dev/fb0` (`240×320` RGB565 / 32bpp) and streams live animated companion expressions (`idle`, `speaking`, `happy`, `laughing`, `sad`, `surprised`) directly to the physical 2.8" LCD via RAM (`/tmp`), with **zero OBS and zero BlackHole**.
   - **SPEAK (Built-in Speaker):** Streams `8 kHz` mono AAC-ADTS speech directly to `/app/abin/playaudio` over your owner SSH key (`CAMERA_SSH_KEY`), synchronized with live mouth lip-sync on `/dev/fb0`.
   - **PTZ:** Standard ONVIF `ContinuousMove`/`Stop` on port `6688` (when ONVIF is enabled on the camera).

2. **iCSee / Xiongmai (`DVRIP` AVTalk — auto-detected on port `34567`)**
   - Encodes the live `240×320` companion avatar as H.265 (`avatar_streamer.py`) and streams video (`0xFC`/`0xFD`) + `8 kHz` G.711 A-law speech (`0xFA`) directly to the camera's LCD and speaker over LAN TCP `34567`.

## Safe Hardware Setup for Locally-Unlocked `FH8616` Linux (CH341A + 3.3V UART)

1. **Always back up your stock SPI NOR flash first** before making any hardware change:
   ```bash
   brew install flashrom
   ./firmware_backup_restore.sh ch341a-backup
   ```
   *(Double-reads the 8MB/16MB SPI chip via a CH341A USB programmer + SOIC-8 clip and verifies identical SHA-256 checksums so stock firmware is 100% recoverable.)*
2. **Inspect your device's Linux console** with a 3.3V USB-to-TTL UART adapter (115200 8N1) on the board's TX/RX/GND pads, verify `/dev/fb0` and `/app/abin/playaudio`, and install your own authorized **Dropbear SSH** binary + public key on your FAT32 16GB microSD card (e.g., listening on port `2222`).
3. **Start the bridge with your owner SSH key:**
   ```bash
   CAMERA_PROTOCOL=fh8616_rtsp \
   CAMERA_IP=172.20.10.3 \
   CAMERA_SSH_PORT=2222 \
   CAMERA_SSH_KEY=~/.ssh/fh8616_ed25519 \
   ./mac-setup.sh
   ```
   Then click **Stream Avatar to Linux LCD (/dev/fb0)** in the dashboard (or test standalone via `python3 fh8616_lcd_streamer.py --ip 172.20.10.3 --port 2222 --key ~/.ssh/fh8616_ed25519`).

## Quick Start on macOS

```bash
brew install ffmpeg   # Required for live /mjpeg relay, /snapshot, /app/abin/playaudio AAC, and AVTalk
cd bridge
chmod +x mac-setup.sh firmware_backup_restore.sh

# 1. Capture stock camera fingerprint & baseline backup
./firmware_backup_restore.sh backup \
  --ip 172.20.10.3 \
  --user admin \
  --pass "admin123456" \
  --rtsp-port 8554 \
  --sd "/Volumes/NO_NAME"

# 2. Start the live Mac Bridge on http://localhost:8765
./mac-setup.sh
```
