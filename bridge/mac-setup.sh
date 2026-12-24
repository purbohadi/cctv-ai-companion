#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo "  CamBuddy — V380 Pro / iCSee Mac Bridge Setup Helper"
echo "============================================================"
echo ""
echo "Reminder:"
echo "  - USB cable to Mac provides 5V power only (no USB webcam data)."
echo "  - Connect your V380 Pro to the same Wi-Fi network as your Mac."
echo "  - For your 16GB microSD card (FAT32), plug it into your Mac SD reader."
echo ""

read -r -p "Enter your camera LAN IP (e.g. 192.168.1.100): " CAM_IP
CAM_IP=${CAM_IP:-192.168.1.100}

echo ""
echo "[1/3] Safely probing open ports on $CAM_IP..."
for PORT in 554 8899 8800 9800 34567; do
  if nc -z -w 1 "$CAM_IP" "$PORT" 2>/dev/null; then
    echo "  ✅ Port $PORT is OPEN"
  else
    echo "  -- Port $PORT closed"
  fi
done

echo ""
echo "Port guide:"
echo "  554   = RTSP unlocked! (ceshi.ini worked or built-in RTSP)"
echo "  8899  = ONVIF PTZ available"
echo "  8800/9800 = V380 Pro Macrovideo protocol -> use PyanSofyan/V380Decoder or cimplesid/v380-mac"
echo "  34567 = iCSee/Xiongmai DVRIP -> supports direct AVTalk 240x320 screen streaming"

echo ""
read -r -p "Copy ceshi.ini to a mounted 16GB SD card now? (y/N): " COPY_SD
if [[ "${COPY_SD:-N}" =~ ^[Yy]$ ]]; then
  echo "Mounted volumes:"
  ls -1 /Volumes 2>/dev/null || true
  read -r -p "Enter exact SD card volume name under /Volumes/: " VOL_NAME
  if [[ -n "$VOL_NAME" && -d "/Volumes/$VOL_NAME" ]]; then
    cp "$(dirname "$0")/ceshi.ini" "/Volumes/$VOL_NAME/ceshi.ini"
    echo "✅ Copied ceshi.ini to /Volumes/$VOL_NAME/ceshi.ini"
    echo "   Next: Eject SD card -> Power off V380 Pro -> Insert SD -> Boot 3-5 min -> Remove SD & delete ceshi.ini."
  else
    echo "Volume not found, skipping copy."
  fi
fi

echo ""
echo "[2/3] Setting up Python virtual environment for companion_bridge.py..."
cd "$(dirname "$0")"
python3 -m venv .venv
source .venv/bin/activate
pip install -q -r requirements.txt

echo ""
echo "[3/3] Starting CamBuddy Mac Bridge on http://localhost:8765 ..."
echo "      (Optional: run 'docker compose up -d' in another tab to also launch go2rtc on :1984)"
CAMERA_IP="$CAM_IP" python companion_bridge.py
