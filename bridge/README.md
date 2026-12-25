# CamBuddy Local Mac Bridge (V380 Pro + iCSee + go2rtc)

This folder runs on your **Mac** on the same Wi-Fi network as your screen-equipped CCTV camera, connecting your physical camera to the Better Auth Next.js Dashboard.

## Hardware FAQ (V380 Pro + 16GB microSD + Mac + USB Cable)

1. **USB cable connected to Mac:** On V380 Pro video-call cameras, the USB port is **5V power only** — it does not expose a USB webcam or mass-storage interface. All camera control and media happen over **Wi-Fi / LAN**.
2. **16GB microSD card:** 16GB formatted as **FAT32 (`MS-DOS FAT`)** is the ideal size. Copy `ceshi.ini` to the root of the SD card using a Mac card reader, boot the camera for 3–5 minutes, then power off and delete `ceshi.ini` to unlock local RTSP (`rtsp://admin:pass@IP:554/live/ch00_0`) + ONVIF (`8899`) on supported V380 Pro firmware.
3. **Firmware safety:** Update firmware **only** inside the official **V380 Pro** mobile app. Never flash generic third-party `.bin` firmware onto a screen-equipped V380 Pro, because SPI LCD panel drivers vary by SoC and mismatched firmware can brick the display.

## Ready-to-Use GitHub Stack Integrated

- **[PyanSofyan/V380Decoder](https://github.com/PyanSofyan/V380Decoder)** — Decodes newer encrypted V380 Pro streams and exposes RTSP (`:8554/live`), MJPEG (`:8080/mjpeg`), Snapshots (`:8080/snapshot`), ONVIF, and PTZ REST API.
- **[cimplesid/v380-mac](https://github.com/cimplesid/v380-mac)** — Native macOS OpenV380 app with live view, two-way talk, and PTZ for V380 Pro and iCSee cameras.
- **[AlexxIT/go2rtc](https://github.com/AlexxIT/go2rtc)** — Ultra-low-latency WebRTC / MSE / RTSP / DVRIP relay (`docker compose up -d`).
- **[voidnullvalue/Icsee-android](https://github.com/voidnullvalue/Icsee-android)** — Hardware-verified DVRIP AVTalk specification ported into `dvrip_avtalk.py` for cameras that expose TCP port `34567`.

## Quick Start on macOS

```bash
cd bridge
chmod +x mac-setup.sh
./mac-setup.sh
```

To mirror your live animated companion face onto the V380 Pro screen during a video call from your Mac, click **240×320 Popout** in the dashboard (`/dashboard/screen`) and capture it with **OBS Virtual Camera** (or stream natively via `dvrip_avtalk.py` if your camera exposes port `34567`).
