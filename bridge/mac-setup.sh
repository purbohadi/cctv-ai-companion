#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo "  CamBuddy — Mac Bridge Setup (Fullhan FH8616 & iCSee)"
echo "============================================================"
echo ""

CAM_IP="${CAMERA_IP:-}"
if [[ -z "$CAM_IP" ]]; then
  read -r -p "Enter your camera LAN IP (e.g. 172.20.10.3): " CAM_IP
fi
CAM_IP="${CAM_IP:-172.20.10.3}"

echo ""
echo "[1/4] Checking ffmpeg..."
if command -v ffmpeg >/dev/null 2>&1; then
  echo "  ✅ ffmpeg found: $(command -v ffmpeg)"
else
  echo "  ⚠️  ffmpeg not found! Install it on macOS with: brew install ffmpeg"
fi

echo ""
echo "[2/4] Auto-detecting camera protocol on $CAM_IP..."
OPEN_8554="false"
OPEN_34567="false"
for PORT in 23 554 1300 6688 8554 34567; do
  if nc -z -w 1 "$CAM_IP" "$PORT" 2>/dev/null; then
    echo "  ✅ Port $PORT OPEN"
    [[ "$PORT" == "8554" ]] && OPEN_8554="true"
    [[ "$PORT" == "34567" ]] && OPEN_34567="true"
  else
    echo "  -- Port $PORT closed"
  fi
done

if [[ -z "${CAMERA_PROTOCOL:-}" ]]; then
  if [[ "$OPEN_8554" == "true" ]]; then
    CAMERA_PROTOCOL="fh8616_rtsp"
  elif [[ "$OPEN_34567" == "true" ]]; then
    CAMERA_PROTOCOL="dvrip_avtalk"
  else
    CAMERA_PROTOCOL="fh8616_rtsp"
  fi
fi

if [[ "$CAMERA_PROTOCOL" == "fh8616_rtsp" ]]; then
  RTSP_PORT="${RTSP_PORT:-8554}"
  RTSP_PATH="${RTSP_PATH:-/profile0}"
  CAM_USER="${CAMERA_USER:-admin}"
  CAM_PASS="${CAMERA_PASS:-admin123456}"
else
  RTSP_PORT="${RTSP_PORT:-554}"
  RTSP_PATH="${RTSP_PATH:-/user=admin&password=&channel=1&stream=0.sdp?}"
  CAM_USER="${CAMERA_USER:-admin}"
  CAM_PASS="${CAMERA_PASS:-}"
fi

echo "  Selected mode: $CAMERA_PROTOCOL (RTSP :$RTSP_PORT$RTSP_PATH)"

echo ""
echo "[3/4] Setting up Python virtual environment..."
cd "$(dirname "$0")"
python3 -m venv .venv
source .venv/bin/activate
pip install -q -r requirements.txt

echo ""
echo "[4/4] Starting CamBuddy Mac Bridge on http://localhost:8765 ..."
echo "      Live video relay: http://localhost:8765/mjpeg"
echo "      Live snapshot:    http://localhost:8765/snapshot"
CAMERA_PROTOCOL="$CAMERA_PROTOCOL" \
CAMERA_IP="$CAM_IP" \
RTSP_PORT="$RTSP_PORT" \
RTSP_PATH="$RTSP_PATH" \
CAMERA_USER="$CAM_USER" \
CAMERA_PASS="$CAM_PASS" \
python companion_bridge.py
