# CamBuddy Local Mac Bridge (iCSee / Xiongmai DVRIP AVTalk + go2rtc)

This folder runs on your **Mac** on the same Wi-Fi network as your **iCSee** screen-equipped CCTV camera, connecting it directly to your deployed Better Auth Dashboard.

## Hardware FAQ (iCSee + 16GB microSD + Mac + USB Cable)

1. **USB cable connected to Mac:** Provides **5V power only**. Pair the camera to your home Wi-Fi using the **iCSee** app on the same Wi-Fi as your Mac.
2. **Direct AVTalk over LAN (TCP `34567`):** iCSee / Xiongmai cameras expose **DVRIP on port `34567`** natively on LAN — no SD card hack (`ceshi.ini`) is needed! Using the hardware-verified **AVTalk** protocol (`dvrip_avtalk.py` + `avatar_streamer.py`), your Mac encodes the live animated `240×320` companion avatar as H.265 and streams both video (`0xFC`/`0xFD`) and `8 kHz` G.711 A-law speech (`0xFA`) straight to the camera's built-in LCD and speaker.
3. **16GB microSD card & stock firmware safety:** Format your 16GB card as **MS-DOS (FAT32)** for local recordings and automated backup dumps. CamBuddy **never writes to your camera's SPI flash** — keep stock iCSee firmware and update only inside the official **iCSee** app.

## Ready-to-Use GitHub Stack Integrated

- **[voidnullvalue/Icsee-android](https://github.com/voidnullvalue/Icsee-android)** — Hardware-verified iCSee DVRIP + AVTalk specification (`240×320` H.265 screen + G.711 A-law speaker + PTZ) ported into `dvrip_avtalk.py` & `avatar_streamer.py`.
- **[AlexxIT/go2rtc](https://github.com/AlexxIT/go2rtc)** — Native `dvrip://` live video + two-way audio relay (`docker compose up -d`).
- **[dbuezas/icsee-ptz](https://github.com/dbuezas/icsee-ptz)** — iCSee/Xiongmai LAN discovery, Sofia password hash, and Wi-Fi QR setup.
- **[OpenIPC/python-dvr](https://github.com/OpenIPC/python-dvr)** — Xiongmai DVRIP config & device inspection reference.

## Quick Start on macOS

```bash
brew install ffmpeg   # Needed for 240x320 H.265 AVTalk encoding
cd bridge
chmod +x mac-setup.sh firmware_backup_restore.sh

# 1. Backup your iCSee stock SystemInfo + baseline first
./firmware_backup_restore.sh backup --ip <CAMERA_IP> --user admin --pass "<PASSWORD>"

# 2. Start the live iCSee AVTalk Bridge on http://localhost:8765
./mac-setup.sh
```
