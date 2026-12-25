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
    Save,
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
        name: "PyanSofyan/V380Decoder",
        role: "V380 Pro Encrypted Stream Decoder → RTSP + ONVIF + PTZ REST API",
        url: "https://github.com/PyanSofyan/V380Decoder",
        tag: "V380 Pro Core",
    },
    {
        name: "cimplesid/v380-mac",
        role: "OpenV380 native macOS app with live view, two-way talk & PTZ (V380 Pro + iCSee)",
        url: "https://github.com/cimplesid/v380-mac",
        tag: "macOS Native",
    },
    {
        name: "AlexxIT/go2rtc",
        role: "Zero-latency WebRTC / MSE / RTSP / DVRIP camera streaming server",
        url: "https://github.com/AlexxIT/go2rtc",
        tag: "Media Hub",
    },
    {
        name: "voidnullvalue/Icsee-android",
        role: "Hardware-verified DVRIP AVTalk protocol (240×320 H.265 screen + G.711 A-law speaker)",
        url: "https://github.com/voidnullvalue/Icsee-android",
        tag: "AVTalk Spec",
    },
];

const CESHI_INI_CONTENT = `[CONST_PARAM]
rtsp=1
onvif=1
`;

export function HardwareSetupPanel({
    device,
    onRefresh,
    onBridgeStatusChange,
}: HardwareSetupPanelProps) {
    const [form, setForm] = useState({
        name: device?.name ?? "Desk V380 Pro Companion",
        modelName:
            device?.modelName ?? "SMARTCOM / V380 Pro 360° PTZ Video-Call",
        protocol: (device?.protocol ?? "v380_pro") as CameraProtocol,
        v380DeviceId: device?.v380DeviceId ?? "",
        hostIp: device?.hostIp ?? "192.168.1.100",
        dvripPort: device?.dvripPort ?? 34567,
        onvifPort: device?.onvifPort ?? 8899,
        rtspPort: device?.rtspPort ?? 554,
        rtspPath: device?.rtspPath ?? "/live/ch00_0",
        username: device?.username ?? "admin",
        password: "",
        v380DecoderUrl: device?.v380DecoderUrl ?? "http://localhost:8080",
        bridgeUrl: device?.bridgeUrl ?? "http://localhost:8765",
        go2rtcUrl: device?.go2rtcUrl ?? "http://localhost:1984",
        go2rtcStream: device?.go2rtcStream ?? "v380_companion",
        screenWidth: device?.screenWidth ?? 240,
        screenHeight: device?.screenHeight ?? 320,
        screenFps: device?.screenFps ?? 10,
    });
    const [saving, setSaving] = useState(false);
    const [probing, setProbing] = useState(false);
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
            toast.success("Camera hardware settings saved");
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
            };
            onBridgeStatusChange(true);
            setBridgeHealth(
                `Connected! Bridge status: ${json.status || "ok"} (${json.protocol || form.protocol} → ${json.camera_ip || form.hostIp})`,
            );
            toast.success("Local Mac bridge is online!");
        } catch {
            onBridgeStatusChange(false);
            setBridgeHealth(
                `Could not reach ${form.bridgeUrl}. Start the bridge on your Mac with: cd bridge && ./mac-setup.sh`,
            );
        } finally {
            setProbing(false);
        }
    };

    const rtspSource =
        form.protocol === "v380_pro"
            ? `rtsp://host.docker.internal:8554/live`
            : form.protocol === "dvrip_avtalk"
              ? `dvrip://${form.username}:${form.password || "<PASSWORD>"}@${form.hostIp}:${form.dvripPort}`
              : `rtsp://${form.username}:${form.password || "<PASSWORD>"}@${form.hostIp}:${form.rtspPort}${form.rtspPath}`;

    const generatedGo2rtcYaml = `# Auto-generated go2rtc.yaml for ${form.name}
api:
  listen: ":1984"
  origin: "*"

streams:
  ${form.go2rtcStream}:
    - ${rtspSource}
    - rtsp://${form.username}:${form.password || "<PASSWORD>"}@${form.hostIp}:${form.rtspPort}${form.rtspPath}
`;

    const generatedV380Cmd = `./V380Decoder --id ${form.v380DeviceId || "<DEVICE_ID_ON_STICKER>"} --username ${form.username} --password "${form.password || "<CAMERA_PASSWORD>"}" --ip ${form.hostIp} --output rtsp --enable-onvif --enable-mjpeg --enable-api`;

    return (
        <div className="space-y-6">
            {/* Hardware Reality Banner for V380 Pro + 16GB SD + Mac + USB Cable */}
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Usb className="h-4 w-4 text-sky-600" />
                        1. Mac + USB Cable
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        On V380 Pro screen cameras, the USB cable is{" "}
                        <strong className="text-slate-900">
                            5V power only
                        </strong>{" "}
                        (not USB webcam/data). Plug it into your Mac or a 5V
                        adapter for power — your Mac talks to the camera over{" "}
                        <strong className="text-slate-900">Wi-Fi / LAN</strong>.
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <HardDrive className="h-4 w-4 text-emerald-600" />
                        2. Your 16GB microSD Card
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        <strong className="text-slate-900">
                            Yes, 16GB FAT32 is ideal!
                        </strong>{" "}
                        Insert it into your Mac&apos;s SD reader, format as{" "}
                        <code>MS-DOS (FAT32)</code>, copy{" "}
                        <code>ceshi.ini</code> to the root folder, boot the
                        camera for 3–5 min, then remove the file to unlock local
                        RTSP &amp; ONVIF.
                    </p>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                            downloadFile("ceshi.ini", CESHI_INI_CONTENT)
                        }
                        className="mt-3 h-8 w-full text-xs"
                    >
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        Download ceshi.ini for 16GB SD Card
                    </Button>
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        3. Safe Firmware Rule
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-amber-900/90">
                        <strong>Do NOT flash random .bin firmware</strong> onto
                        a screen V380 Pro — LCD SPI drivers differ by SoC
                        (Anyka/Goke/XM) and wrong firmware can brick the screen.
                        Update via the official V380 Pro app only, then run our{" "}
                        <code>bridge/mac-setup.sh</code> port probe first!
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
                            CCTV Device & Bridge Configuration
                        </h3>
                        <p className="text-xs text-slate-500">
                            Configure your V380 Pro (or iCSee DVRIP) device IP,
                            Device ID, and local Mac companion bridge.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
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
                                    rtspPath:
                                        p === "v380_pro"
                                            ? "/live/ch00_0"
                                            : "/user=admin&password=&channel=1&stream=0.sdp?",
                                });
                            }}
                            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-xs"
                        >
                            <option value="v380_pro">
                                V380 Pro (Macrovideo / V380Decoder + RTSP)
                            </option>
                            <option value="dvrip_avtalk">
                                iCSee / Xiongmai (DVRIP 34567 + AVTalk Screen)
                            </option>
                            <option value="rtsp_onvif">
                                Standard RTSP + ONVIF (ceshi.ini unlocked)
                            </option>
                            <option value="go2rtc_webrtc">
                                go2rtc WebRTC Relay
                            </option>
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            V380 Device ID (on camera sticker)
                        </Label>
                        <Input
                            value={form.v380DeviceId}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    v380DeviceId: e.target.value,
                                })
                            }
                            placeholder="e.g. 54829103"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Camera LAN IP</Label>
                        <Input
                            value={form.hostIp}
                            onChange={(e) =>
                                setForm({ ...form, hostIp: e.target.value })
                            }
                            placeholder="192.168.1.100"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Camera Username</Label>
                        <Input
                            value={form.username}
                            onChange={(e) =>
                                setForm({ ...form, username: e.target.value })
                            }
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            Camera Password{" "}
                            {device?.hasPassword ? "(saved)" : ""}
                        </Label>
                        <Input
                            type="password"
                            value={form.password}
                            onChange={(e) =>
                                setForm({ ...form, password: e.target.value })
                            }
                            placeholder="Set in V380 Pro app"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">RTSP Port &amp; Path</Label>
                        <Input
                            value={form.rtspPath}
                            onChange={(e) =>
                                setForm({ ...form, rtspPath: e.target.value })
                            }
                            placeholder="/live/ch00_0"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            Local Mac Bridge URL
                        </Label>
                        <Input
                            value={form.bridgeUrl}
                            onChange={(e) =>
                                setForm({ ...form, bridgeUrl: e.target.value })
                            }
                            placeholder="http://localhost:8765"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            V380Decoder API URL (Mac)
                        </Label>
                        <Input
                            value={form.v380DecoderUrl}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    v380DecoderUrl: e.target.value,
                                })
                            }
                            placeholder="http://localhost:8080"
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

                    <div className="space-y-1.5">
                        <Label className="text-xs">
                            LCD Screen Spec (W × H @ FPS)
                        </Label>
                        <div className="flex items-center gap-1.5">
                            <Input
                                type="number"
                                value={form.screenWidth}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        screenWidth:
                                            Number.parseInt(e.target.value, 10) ||
                                            240,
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
                                            Number.parseInt(e.target.value, 10) ||
                                            320,
                                    })
                                }
                                className="h-9 text-xs"
                            />
                            <Input
                                type="number"
                                value={form.screenFps}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        screenFps:
                                            Number.parseInt(e.target.value, 10) ||
                                            10,
                                    })
                                }
                                className="h-9 text-xs"
                            />
                        </div>
                    </div>
                </div>
            </form>

            {/* Ready-to-Use GitHub Stack & Auto-Generated Mac Commands */}
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <h3 className="text-sm font-semibold text-slate-900">
                        Ready-to-Use Open-Source GitHub Stack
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
                            Generated Mac Setup Commands &amp; go2rtc.yaml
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
                                1. Run V380Decoder on your Mac (or bridge/mac-setup.sh)
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    copyText(
                                        "V380Decoder command",
                                        generatedV380Cmd,
                                    )
                                }
                                className="inline-flex items-center gap-1 text-slate-700 hover:underline"
                            >
                                <Copy className="h-3 w-3" /> Copy
                            </button>
                        </div>
                        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                            {generatedV380Cmd}
                        </pre>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                            <span>2. Generated go2rtc.yaml</span>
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
                            <strong>One-command Mac launch:</strong> In this
                            repo&apos;s <code>bridge/</code> folder, run{" "}
                            <code>./mac-setup.sh</code> to probe your V380 Pro
                            camera ports, generate your 16GB SD{" "}
                            <code>ceshi.ini</code>, and start{" "}
                            <code>go2rtc</code> + the Companion Bridge
                            automatically.
                        </span>
                    </div>
                </div>
            </div>

            {/* Automated Stock CCTV Firmware Backup & Restore Flow */}
            <FirmwareSafetyPanel
                cameraIp={form.hostIp}
                bridgeUrl={form.bridgeUrl}
            />
        </div>
    );
}
