"use client";

import {
    AlertTriangle,
    CheckCircle2,
    Copy,
    Download,
    ExternalLink,
    HardDrive,
    Laptop,
    Loader2,
    MonitorPlay,
    Save,
    Square,
    Terminal,
    Usb,
    Wifi,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FirmwareSafetyPanel } from "@/modules/companion/components/FirmwareSafetyPanel";
import type {
    CameraProtocol,
    SafeCctvDevice,
} from "@/modules/companion/models/companion.model";

interface HardwareSetupPanelProps {
    device: SafeCctvDevice | null;
    onRefresh: () => Promise<void>;
    onBridgeStatusChange: (connected: boolean) => void;
}

const GITHUB_STACK = [
    {
        name: "Andymas82/QianNiao-FH8616-Camera-Research",
        role: "Verified Fullhan FH8616 local control: RTSP :8554/profile0 (1280×720 H.264 + 8kHz pcm_alaw mic), ONVIF PTZ :6688, & AAC speaker playback",
        url: "https://github.com/Andymas82/QianNiao-FH8616-Camera-Research",
        tag: "FH8616 Native",
    },
    {
        name: "AlexxIT/go2rtc",
        role: "Zero-latency WebRTC / MSE / MJPEG / RTSP / DVRIP streaming server for FH8616 & iCSee cameras",
        url: "https://github.com/AlexxIT/go2rtc",
        tag: "Media Hub",
    },
    {
        name: "voidnullvalue/Icsee-android",
        role: "Hardware-verified iCSee DVRIP + AVTalk protocol (240×320 H.265 screen + G.711 A-law speaker + PTZ)",
        url: "https://github.com/voidnullvalue/Icsee-android",
        tag: "iCSee AVTalk",
    },
    {
        name: "fdd4s/FH8616_CCTV_Security_Camera",
        role: "Fullhan FH8616 RTSP (:8554/profile0) capture & continuous recording scripts",
        url: "https://github.com/fdd4s/FH8616_CCTV_Security_Camera",
        tag: "FH8616 RTSP",
    },
];

export function HardwareSetupPanel({
    device,
    onRefresh,
    onBridgeStatusChange,
}: HardwareSetupPanelProps) {
    const [form, setForm] = useState({
        name: device?.name ?? "Desk FH8616 Companion",
        modelName: device?.modelName ?? "Fullhan FH8616 360° PTZ Video-Call",
        protocol: (device?.protocol ?? "fh8616_rtsp") as CameraProtocol,
        v380DeviceId: device?.v380DeviceId ?? "",
        hostIp: device?.hostIp ?? "172.20.10.3",
        dvripPort: device?.dvripPort ?? 34567,
        onvifPort: device?.onvifPort ?? 6688,
        rtspPort: device?.rtspPort ?? 8554,
        rtspPath: device?.rtspPath ?? "/profile0",
        username: device?.username ?? "admin",
        password: "",
        v380DecoderUrl: device?.v380DecoderUrl ?? "http://localhost:1984",
        bridgeUrl: device?.bridgeUrl ?? "http://localhost:8765",
        go2rtcUrl: device?.go2rtcUrl ?? "http://localhost:1984",
        go2rtcStream: device?.go2rtcStream ?? "fh8616_companion",
        screenWidth: device?.screenWidth ?? 240,
        screenHeight: device?.screenHeight ?? 320,
        screenFps: device?.screenFps ?? 10,
    });
    const [saving, setSaving] = useState(false);
    const [probing, setProbing] = useState(false);
    const [avtalkRunning, setAvtalkRunning] = useState(false);
    const [togglingAvtalk, setTogglingAvtalk] = useState(false);
    const [bridgeHealth, setBridgeHealth] = useState<string | null>(null);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!device) return;
        setSaving(true);
        try {
            const res = await fetch(`/api/companion/devices/${device.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form),
            });
            if (!res.ok) throw new Error("Failed to update device");
            toast.success("iCSee hardware settings saved");
            await onRefresh();
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : "Failed to save settings",
            );
        } finally {
            setSaving(false);
        }
    };

    const downloadFile = (filename: string, content: string) => {
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Downloaded ${filename}`);
    };

    const copyText = async (label: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`Copied ${label}`);
        } catch {
            toast.error("Clipboard access blocked");
        }
    };

    const handleProbeBridge = async () => {
        setProbing(true);
        setBridgeHealth(null);
        try {
            const res = await fetch(
                `${form.bridgeUrl.replace(/\/$/, "")}/health`,
            );
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as {
                status?: string;
                protocol?: string;
                camera_ip?: string;
                avtalk_active?: boolean;
            };
            onBridgeStatusChange(true);
            setAvtalkRunning(Boolean(json.avtalk_active));
            setBridgeHealth(
                `Connected! Bridge status: ${json.status || "ok"} (${json.protocol || "dvrip_avtalk"} → ${json.camera_ip || form.hostIp}:${form.dvripPort}) • AVTalk LCD: ${json.avtalk_active ? "STREAMING" : "Standby"}`,
            );
            toast.success("Local Mac iCSee bridge is online!");
        } catch {
            onBridgeStatusChange(false);
            setBridgeHealth(
                `Could not reach ${form.bridgeUrl}. Start the bridge on your Mac with: cd bridge && ./mac-setup.sh`,
            );
        } finally {
            setProbing(false);
        }
    };

    const handleToggleAvtalk = async () => {
        setTogglingAvtalk(true);
        const base = form.bridgeUrl.replace(/\/$/, "");
        try {
            const isLinuxFb = form.protocol === "fh8616_rtsp";
            const endpoint = isLinuxFb
                ? avtalkRunning
                    ? "/lcd/stop"
                    : "/lcd/start"
                : avtalkRunning
                  ? "/avtalk/stop"
                  : "/avtalk/start";
            const payload = isLinuxFb
                ? {
                      host: form.hostIp,
                      fps: Math.min(12, Math.max(4, form.screenFps || 8)),
                  }
                : {
                      host: form.hostIp,
                      port: form.dvripPort,
                      username: form.username,
                      password: form.password,
                      width: form.screenWidth,
                      height: form.screenHeight,
                      fps: form.screenFps,
                  };
            const res = await fetch(`${base}${endpoint}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const data = (await res.json()) as {
                ok?: boolean;
                avtalk_active?: boolean;
                lcd_active?: boolean;
                detail?: string;
            };
            if (!res.ok) {
                throw new Error(data.detail || "LCD stream request failed");
            }
            const nextState = Boolean(
                isLinuxFb ? data.lcd_active : data.avtalk_active,
            );
            setAvtalkRunning(nextState);
            toast.success(
                nextState
                    ? isLinuxFb
                        ? "Linux /dev/fb0 LCD live! Streaming animated avatar over SSH"
                        : "AVTalk live! Streaming 240×320 H.265 avatar to iCSee screen"
                    : "Camera LCD stream stopped",
            );
        } catch (err) {
            toast.error(
                err instanceof Error
                    ? err.message
                    : "Could not start camera LCD stream — check Mac bridge & SSH key / camera IP",
            );
        } finally {
            setTogglingAvtalk(false);
        }
    };

    const passForYaml =
        form.password || (form.protocol === "fh8616_rtsp" ? "admin123456" : "");
    const generatedGo2rtcYaml =
        form.protocol === "fh8616_rtsp"
            ? `# Auto-generated go2rtc.yaml for ${form.name} (Fullhan FH8616 RTSP :${form.rtspPort})
api:
  listen: ":1984"
  origin: "*"

streams:
  ${form.go2rtcStream}:
    - rtsp://${form.username}:${passForYaml}@${form.hostIp}:${form.rtspPort}${form.rtspPath}
`
            : `# Auto-generated go2rtc.yaml for ${form.name} (iCSee / Xiongmai DVRIP)
api:
  listen: ":1984"
  origin: "*"

streams:
  ${form.go2rtcStream}:
    - dvrip://${form.username}:${passForYaml}@${form.hostIp}:${form.dvripPort}
    - dvrip://${form.username}:${passForYaml}@${form.hostIp}:${form.dvripPort}?backchannel=1
    - rtsp://${form.username}:${passForYaml}@${form.hostIp}:${form.rtspPort}${form.rtspPath}
`;

    const generatedMacLaunchCmd = `cd bridge && CAMERA_PROTOCOL=${form.protocol} CAMERA_IP=${form.hostIp} RTSP_PORT=${form.rtspPort} RTSP_PATH="${form.rtspPath}" CAMERA_USER=${form.username} CAMERA_PASS="${passForYaml}" ./mac-setup.sh`;

    return (
        <div className="space-y-6">
            {/* Hardware Guide for iCSee + 16GB SD + Mac + USB Cable */}
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Usb className="h-4 w-4 text-sky-600" />
                        1. iCSee App + Mac Wi-Fi
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        Plug the USB cable for{" "}
                        <strong className="text-slate-900">
                            5V power only
                        </strong>{" "}
                        and pair the camera to your home Wi-Fi using the{" "}
                        <strong className="text-slate-900">iCSee app</strong>{" "}
                        (same Wi-Fi as your Mac). iCSee exposes{" "}
                        <code>DVRIP :34567</code> natively over LAN for direct{" "}
                        <strong>AVTalk</strong> screen + speaker streaming!
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <HardDrive className="h-4 w-4 text-emerald-600" />
                        2. Your 16GB microSD Card
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        <strong className="text-slate-900">
                            No SD hack needed for iCSee!
                        </strong>{" "}
                        DVRIP port <code>34567</code> and RTSP work natively
                        without <code>ceshi.ini</code>. Format your 16GB microSD
                        card as <code>MS-DOS (FAT32)</code> for local recordings
                        and verified stock firmware MTD dumps if Telnet is open.
                    </p>
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        3. Safe iCSee Firmware Rule
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-amber-900/90">
                        <strong>Keep stock iCSee firmware</strong> (update only
                        inside the official <strong>iCSee</strong> app). Do NOT
                        flash random third-party <code>.bin</code> files onto a
                        screen camera — GK7201 / XM530V200 SPI LCD drivers vary
                        by board and wrong firmware can brick the display.
                    </p>
                </div>
            </div>

            {/* Camera Hardware Configuration Form */}
            <form
                onSubmit={handleSave}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                            <Wifi className="h-4 w-4 text-emerald-600" />
                            iCSee Camera &amp; DVRIP AVTalk Configuration
                        </h3>
                        <p className="text-xs text-slate-500">
                            Streams animated 240×320 H.265 avatar video + 8 kHz
                            G.711 A-law speech straight to your iCSee
                            camera&apos;s LCD screen and speaker over TCP{" "}
                            <code>34567</code>.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleProbeBridge}
                            disabled={probing}
                        >
                            {probing ? (
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Laptop className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            Test Mac Bridge
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleToggleAvtalk}
                            disabled={togglingAvtalk}
                            className={
                                avtalkRunning
                                    ? "bg-rose-600 text-white hover:bg-rose-700"
                                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                            }
                        >
                            {togglingAvtalk ? (
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : avtalkRunning ? (
                                <Square className="mr-1.5 h-3.5 w-3.5" />
                            ) : (
                                <MonitorPlay className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {avtalkRunning
                                ? form.protocol === "fh8616_rtsp"
                                    ? "Stop Linux /dev/fb0 LCD"
                                    : "Stop AVTalk LCD"
                                : form.protocol === "fh8616_rtsp"
                                  ? "Stream Avatar to Linux LCD (/dev/fb0)"
                                  : "Stream Avatar to iCSee LCD"}
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            disabled={saving}
                            className="bg-slate-900 text-white hover:bg-slate-800"
                        >
                            <Save className="mr-1.5 h-3.5 w-3.5" />
                            {saving ? "Saving..." : "Save Hardware Config"}
                        </Button>
                    </div>
                </div>

                {bridgeHealth && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                        {bridgeHealth}
                    </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                        <Label className="text-xs">Camera Name</Label>
                        <Input
                            value={form.name}
                            onChange={(e) =>
                                setForm({ ...form, name: e.target.value })
                            }
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Protocol / Firmware</Label>
                        <select
                            value={form.protocol}
                            onChange={(e) => {
                                const p = e.target.value as CameraProtocol;
                                setForm({
                                    ...form,
                                    protocol: p,
                                    rtspPort: p === "fh8616_rtsp" ? 8554 : 554,
                                    onvifPort: p === "fh8616_rtsp" ? 6688 : 8899,
                                    rtspPath:
                                        p === "fh8616_rtsp"
                                            ? "/profile0"
                                            : p === "dvrip_avtalk"
                                              ? "/user=admin&password=&channel=1&stream=0.sdp?"
                                              : "/live/ch00_0",
                                    go2rtcStream:
                                        p === "fh8616_rtsp"
                                            ? "fh8616_companion"
                                            : "icsee_companion",
                                });
                            }}
                            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-xs"
                        >
                            <option value="fh8616_rtsp">
                                Fullhan FH8616 (RTSP :8554/profile0 + ONVIF :6688)
                            </option>
                            <option value="dvrip_avtalk">
                                iCSee / Xiongmai (DVRIP 34567 + AVTalk LCD)
                            </option>
                            <option value="go2rtc_webrtc">
                                go2rtc WebRTC Relay
                            </option>
                            <option value="rtsp_onvif">
                                Generic RTSP + ONVIF
                            </option>
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Camera LAN IP</Label>
                        <Input
                            value={form.hostIp}
                            onChange={(e) =>
                                setForm({ ...form, hostIp: e.target.value })
                            }
                            placeholder="172.20.10.3"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            {form.protocol === "fh8616_rtsp"
                                ? "RTSP Port (FH8616: 8554)"
                                : "DVRIP TCP Port (34567)"}
                        </Label>
                        {form.protocol === "fh8616_rtsp" ? (
                            <Input
                                type="number"
                                value={form.rtspPort}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        rtspPort:
                                            Number.parseInt(
                                                e.target.value,
                                                10,
                                            ) || 8554,
                                    })
                                }
                            />
                        ) : (
                            <Input
                                type="number"
                                value={form.dvripPort}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        dvripPort:
                                            Number.parseInt(
                                                e.target.value,
                                                10,
                                            ) || 34567,
                                    })
                                }
                            />
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            iCSee Username (default: admin)
                        </Label>
                        <Input
                            value={form.username}
                            onChange={(e) =>
                                setForm({ ...form, username: e.target.value })
                            }
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            iCSee Password{" "}
                            {device?.hasPassword
                                ? "(saved)"
                                : "(blank if default)"}
                        </Label>
                        <Input
                            type="password"
                            value={form.password}
                            onChange={(e) =>
                                setForm({ ...form, password: e.target.value })
                            }
                            placeholder="iCSee app password (or leave blank)"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">RTSP Path (Port 554)</Label>
                        <Input
                            value={form.rtspPath}
                            onChange={(e) =>
                                setForm({ ...form, rtspPath: e.target.value })
                            }
                            placeholder="/user=admin&password=&channel=1&stream=0.sdp?"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Local Mac Bridge URL</Label>
                        <Input
                            value={form.bridgeUrl}
                            onChange={(e) =>
                                setForm({ ...form, bridgeUrl: e.target.value })
                            }
                            placeholder="http://localhost:8765"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">go2rtc Server URL</Label>
                        <Input
                            value={form.go2rtcUrl}
                            onChange={(e) =>
                                setForm({ ...form, go2rtcUrl: e.target.value })
                            }
                            placeholder="http://localhost:1984"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">go2rtc Stream Name</Label>
                        <Input
                            value={form.go2rtcStream}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    go2rtcStream: e.target.value,
                                })
                            }
                        />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                        <Label className="text-xs">
                            AVTalk LCD Screen Spec (W × H @ FPS)
                        </Label>
                        <div className="flex items-center gap-1.5">
                            <Input
                                type="number"
                                value={form.screenWidth}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        screenWidth:
                                            Number.parseInt(
                                                e.target.value,
                                                10,
                                            ) || 240,
                                    })
                                }
                                className="h-9 text-xs"
                            />
                            <span className="text-xs text-slate-400">×</span>
                            <Input
                                type="number"
                                value={form.screenHeight}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        screenHeight:
                                            Number.parseInt(
                                                e.target.value,
                                                10,
                                            ) || 320,
                                    })
                                }
                                className="h-9 text-xs"
                            />
                            <span className="text-xs text-slate-400">@</span>
                            <Input
                                type="number"
                                value={form.screenFps}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        screenFps:
                                            Number.parseInt(
                                                e.target.value,
                                                10,
                                            ) || 10,
                                    })
                                }
                                className="h-9 text-xs"
                            />
                            <span className="text-xs text-slate-500">fps</span>
                        </div>
                    </div>
                </div>
            </form>

            {/* Ready-to-Use iCSee GitHub Stack & Auto-Generated Mac Commands */}
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <h3 className="text-sm font-semibold text-slate-900">
                        Ready-to-Use Open-Source iCSee GitHub Stack
                    </h3>
                    <div className="space-y-2.5">
                        {GITHUB_STACK.map((repo) => (
                            <a
                                key={repo.name}
                                href={repo.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-slate-300 hover:bg-white"
                            >
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-xs font-semibold text-slate-900">
                                            {repo.name}
                                        </span>
                                        <Badge
                                            variant="secondary"
                                            className="text-[10px]"
                                        >
                                            {repo.tag}
                                        </Badge>
                                    </div>
                                    <p className="mt-1 text-xs text-slate-600">
                                        {repo.role}
                                    </p>
                                </div>
                                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            </a>
                        ))}
                    </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                            <Terminal className="h-4 w-4 text-slate-700" />
                            Generated Mac Commands &amp; go2rtc.yaml
                        </h3>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                                downloadFile("go2rtc.yaml", generatedGo2rtcYaml)
                            }
                            className="h-7 text-xs"
                        >
                            <Download className="mr-1 h-3 w-3" />
                            go2rtc.yaml
                        </Button>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                            <span>
                                1. Start iCSee AVTalk Bridge on your Mac
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    copyText(
                                        "Mac bridge command",
                                        generatedMacLaunchCmd,
                                    )
                                }
                                className="inline-flex items-center gap-1 text-slate-700 hover:underline"
                            >
                                <Copy className="h-3 w-3" /> Copy
                            </button>
                        </div>
                        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                            {generatedMacLaunchCmd}
                        </pre>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                            <span>2. Generated go2rtc.yaml (Native DVRIP)</span>
                            <button
                                type="button"
                                onClick={() =>
                                    copyText("go2rtc.yaml", generatedGo2rtcYaml)
                                }
                                className="inline-flex items-center gap-1 text-slate-700 hover:underline"
                            >
                                <Copy className="h-3 w-3" /> Copy
                            </button>
                        </div>
                        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                            {generatedGo2rtcYaml}
                        </pre>
                    </div>

                    <div className="flex items-start gap-2 rounded-xl bg-emerald-50/80 p-3 text-xs text-emerald-900">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>
                            <strong>Live Mac Bridge Streaming:</strong> Install{" "}
                            <code>ffmpeg</code> on your Mac (
                            <code>brew install ffmpeg</code>) so the bridge
                            relays live Fullhan FH8616{" "}
                            <code>:{form.rtspPort}</code> video &amp; snapshots
                            to your dashboard (no Docker required) and supports
                            240×320 H.265 AVTalk on iCSee cameras!
                        </span>
                    </div>
                </div>
            </div>

            {/* Automated Stock CCTV Firmware Backup & Restore Flow */}
            <FirmwareSafetyPanel
                cameraIp={form.hostIp}
                bridgeUrl={form.bridgeUrl}
                username={form.username}
                password={form.password}
                dvripPort={form.dvripPort}
                rtspPort={form.rtspPort}
            />
        </div>
    );
}
