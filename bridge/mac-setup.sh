#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo "  CamBuddy — iCSee DVRIP AVTalk Mac Bridge Setup"
echo "============================================================"
echo ""
echo "Reminder:"
echo "  - USB cable provides 5V power only; pair camera via the iCSee app on the same Wi-Fi as your Mac."
echo "  - iCSee exposes DVRIP on TCP port 34567 natively (no SD card hack needed!)."
echo ""

CAM_IP="${CAMERA_IP:-}"
if [[ -z "$CAM_IP" ]]; then
  read -r -p "Enter your iCSee camera LAN IP (e.g. 192.168.1.100): " CAM_IP
fi
CAM_IP="${CAM_IP:-192.168.1.100}"
CAM_USER="${CAMERA_USER:-admin}"
CAM_PASS="${CAMERA_PASS:-}"

echo ""
echo "[1/4] Checking ffmpeg (required for 240x320 H.265 AVTalk screen encoding)..."
if command -v ffmpeg >/dev/null 2>&1; then
  echo "  ✅ ffmpeg found: $(command -v ffmpeg)"
else
  echo "  ⚠️  ffmpeg not found! Install it on macOS with: brew install ffmpeg"
fi

echo ""
echo "[2/4] Probing iCSee LAN ports on $CAM_IP..."
for PORT in 34567 554 8899 23; do
  if nc -z -w 1 "$CAM_IP" "$PORT" 2>/dev/null; then
    echo "  ✅ Port $PORT is OPEN"
  else
    echo "  -- Port $PORT closed"
  fi
done
echo "  Port 34567 = iCSee DVRIP (AVTalk 240x320 LCD screen + speaker + PTZ + SystemInfo)"
echo "  Port 554   = RTSP live video"

echo ""
echo "[3/4] Setting up Python virtual environment (FastAPI + Pillow + DVRIP AVTalk)..."
cd "$(dirname "$0")"
python3 -m venv .venv
source .venv/bin/activate
pip install -q -r requirements.txt

echo ""
echo "[4/4] Starting CamBuddy iCSee Bridge on http://localhost:8765 ..."
echo "      (Optional: run 'docker compose up -d' in another tab to launch go2rtc on :1984)"
CAMERA_PROTOCOL="dvrip_avtalk" CAMERA_IP="$CAM_IP" CAMERA_USER="$CAM_USER" CAMERA_PASS="$CAM_PASS" python companion_bridge.py
