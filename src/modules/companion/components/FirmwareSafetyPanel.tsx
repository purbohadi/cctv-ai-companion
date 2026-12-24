"use client";

import {
    CheckCircle2,
    Copy,
    Download,
    HardDriveDownload,
    Loader2,
    RefreshCw,
    RotateCcw,
    ShieldCheck,
    Terminal,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface FirmwareBackupRecord {
    backup_id: string;
    created_at?: string;
    camera_ip?: string;
    backup_mode?: string;
    mtd_partition_count?: number;
    bootloader_protected?: boolean;
    has_checksums?: boolean;
}

interface FirmwareSafetyPanelProps {
    cameraIp: string;
    bridgeUrl: string;
}

const STOCK_ROLLBACK_CESHI = `[CONST_PARAM]
rtsp=0
onvif=0
`;

export function FirmwareSafetyPanel({
    cameraIp,
    bridgeUrl,
}: FirmwareSafetyPanelProps) {
    const [sdVolume, setSdVolume] = useState("/Volumes/NO_NAME");
    const [backups, setBackups] = useState<FirmwareBackupRecord[]>([]);
    const [loadingList, setLoadingList] = useState(false);
    const [runningBackup, setRunningBackup] = useState(false);
    const [activeActionId, setActiveActionId] = useState<string | null>(null);
    const [consoleLog, setConsoleLog] = useState<string>("");

    const base = bridgeUrl.replace(/\/$/, "");

    const fetchBackups = async () => {
        setLoadingList(true);
        try {
            const res = await fetch(`${base}/firmware/backups`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as {
                backups: FirmwareBackupRecord[];
            };
            setBackups(data.backups || []);
            toast.success(
                `Loaded ${data.backups?.length ?? 0} verified stock backup(s)`,
            );
        } catch {
            toast.error(
                `Start the local Mac bridge (${base}) to run live backups, or use the CLI commands below.`,
            );
        } finally {
            setLoadingList(false);
        }
    };

    const runBackup = async () => {
        setRunningBackup(true);
        setConsoleLog("");
        try {
            const res = await fetch(`${base}/firmware/backup`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    camera_ip: cameraIp,
                    sd_volume: sdVolume,
                }),
            });
            const data = (await res.json()) as {
                ok?: boolean;
                latest?: FirmwareBackupRecord;
                log?: string;
                detail?: string;
            };
            if (!res.ok) {
                throw new Error(data.detail || "Backup failed");
            }
            if (data.log) setConsoleLog(data.log);
            toast.success("Automated stock firmware backup completed & hashed!");
            await fetchBackups();
        } catch (err) {
            toast.error(
                err instanceof Error
                    ? err.message
                    : "Could not reach Mac bridge — run ./firmware_backup_restore.sh backup in Terminal.",
            );
        } finally {
            setRunningBackup(false);
        }
    };

    const verifyBackup = async (backupId: string) => {
        setActiveActionId(`verify-${backupId}`);
        try {
            const res = await fetch(`${base}/firmware/verify/${backupId}`, {
                method: "POST",
            });
            const data = (await res.json()) as {
                ok: boolean;
                verified_files: number;
                mismatches: string[];
            };
            if (data.ok) {
                toast.success(
                    `SHA-256 verified (${data.verified_files} files intact)`,
                );
            } else {
                toast.error(
                    `Checksum mismatch: ${data.mismatches.join(", ")}`,
                );
            }
        } catch {
            toast.error("Verification failed (check Mac bridge)");
        } finally {
            setActiveActionId(null);
        }
    };

    const restoreBackup = async (backupId: string, dryRun: boolean) => {
        setActiveActionId(`${dryRun ? "dry" : "restore"}-${backupId}`);
        try {
            const res = await fetch(`${base}/firmware/restore/${backupId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    camera_ip: cameraIp,
                    sd_volume: sdVolume,
                    dry_run: dryRun,
                    include_bootloader: false,
                }),
            });
            const data = (await res.json()) as {
                ok?: boolean;
                log?: string;
                detail?: string;
            };
            if (!res.ok) throw new Error(data.detail || "Restore error");
            if (data.log) setConsoleLog(data.log);
            toast.success(
                dryRun
                    ? "Dry-run restore passed! Review log before restoring."
                    : "Stock firmware & 16GB SD rollback applied safely!",
            );
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : "Restore request failed",
            );
        } finally {
            setActiveActionId(null);
        }
    };

    const downloadStockRollbackIni = () => {
        const blob = new Blob([STOCK_ROLLBACK_CESHI], {
            type: "text/plain;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "ceshi.ini";
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Downloaded stock-rollback ceshi.ini (rtsp=0, onvif=0)");
    };

    const copyCmd = async (label: string, cmd: string) => {
        try {
            await navigator.clipboard.writeText(cmd);
            toast.success(`Copied ${label}`);
        } catch {
            toast.error("Clipboard blocked");
        }
    };

    const backupCmd = `cd bridge && ./firmware_backup_restore.sh backup --ip ${cameraIp} --sd "${sdVolume}"`;
    const restoreCmd = `cd bridge && ./firmware_backup_restore.sh restore ./backups/<BACKUP_ID> --ip ${cameraIp} --sd "${sdVolume}" --dry-run`;

    return (
        <div className="space-y-5 rounded-2xl border border-emerald-200/90 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                    <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4.5 w-4.5 text-emerald-600" />
                        <h3 className="text-sm font-semibold text-slate-900">
                            Automated Stock CCTV Firmware Backup &amp; Restore
                            Flow
                        </h3>
                        <Badge
                            variant="secondary"
                            className="bg-emerald-50 text-[10px] text-emerald-700"
                        >
                            U-Boot mtd0 Protected
                        </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                        Automatically fingerprints your V380 Pro / iCSee camera,
                        dumps <code>/proc/mtd</code> flash partitions (when
                        local shell is available) or snapshots your 16GB SD
                        card, signs every file with <strong>SHA-256</strong>,
                        and gives you a verified 1-click stock rollback.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={fetchBackups}
                        disabled={loadingList}
                        className="h-8 text-xs"
                    >
                        {loadingList ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Load Backups
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={runBackup}
                        disabled={runningBackup}
                        className="h-8 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                    >
                        {runningBackup ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <HardDriveDownload className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Backup Stock Now
                    </Button>
                </div>
            </div>

            {/* 4-Step Automated Flow Diagram */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                    {
                        step: "01",
                        title: "Probe & Fingerprint",
                        desc: "Checks ports 22/23/554/8899/8800/34567 and records stock baseline manifest.",
                    },
                    {
                        step: "02",
                        title: "Backup + SHA-256",
                        desc: "Dumps MTD partitions (if Telnet open) + 16GB SD state with SHA256SUMS.txt.",
                    },
                    {
                        step: "03",
                        title: "Verify & Dry-Run",
                        desc: "Re-hashes every file and simulates restore while keeping mtd0 U-Boot locked.",
                    },
                    {
                        step: "04",
                        title: "Restore Stock",
                        desc: "Reverts SD ceshi.ini (rtsp=0), flashes verified partitions if modified, & resets.",
                    },
                ].map((s) => (
                    <div
                        key={s.step}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                    >
                        <div className="font-mono text-[10px] font-bold text-emerald-700">
                            STEP {s.step}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-900">
                            {s.title}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                            {s.desc}
                        </p>
                    </div>
                ))}
            </div>

            {/* 16GB SD Volume Input + Quick Stock Rollback Download */}
            <div className="grid gap-3 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-7">
                    <Label className="text-xs text-slate-600">
                        Mounted 16GB microSD Path on Mac (optional for automatic
                        SD snapshot/rollback)
                    </Label>
                    <Input
                        value={sdVolume}
                        onChange={(e) => setSdVolume(e.target.value)}
                        placeholder="/Volumes/NO_NAME"
                        className="h-8 font-mono text-xs"
                    />
                </div>
                <div className="flex items-end sm:col-span-5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={downloadStockRollbackIni}
                        className="h-8 w-full text-xs"
                    >
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        Download Stock Rollback ceshi.ini (rtsp=0)
                    </Button>
                </div>
            </div>

            {/* Saved Backups List from Local Mac Bridge */}
            {backups.length > 0 && (
                <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                        Verified Stock Backups on Mac (<code>bridge/backups/</code>)
                    </div>
                    <div className="space-y-2">
                        {backups.map((b) => (
                            <div
                                key={b.backup_id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5"
                            >
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-xs font-semibold text-slate-900">
                                            {b.backup_id}
                                        </span>
                                        <Badge
                                            variant="outline"
                                            className="text-[10px]"
                                        >
                                            {b.backup_mode || "snapshot"}
                                        </Badge>
                                        {b.has_checksums && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                                                <CheckCircle2 className="h-3 w-3" />
                                                SHA-256
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-slate-500">
                                        IP {b.camera_ip || cameraIp} •{" "}
                                        {b.created_at
                                            ? new Date(
                                                  b.created_at,
                                              ).toLocaleString()
                                            : "Saved"}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                            verifyBackup(b.backup_id)
                                        }
                                        disabled={
                                            activeActionId ===
                                            `verify-${b.backup_id}`
                                        }
                                        className="h-7 text-[11px]"
                                    >
                                        Verify SHA-256
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                            restoreBackup(b.backup_id, true)
                                        }
                                        disabled={
                                            activeActionId ===
                                            `dry-${b.backup_id}`
                                        }
                                        className="h-7 text-[11px]"
                                    >
                                        Dry-Run Restore
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() =>
                                            restoreBackup(b.backup_id, false)
                                        }
                                        disabled={
                                            activeActionId ===
                                            `restore-${b.backup_id}`
                                        }
                                        className="h-7 bg-slate-900 text-[11px] text-white hover:bg-slate-800"
                                    >
                                        <RotateCcw className="mr-1 h-3 w-3" />
                                        Restore Stock
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Live Execution Log */}
            {consoleLog && (
                <pre className="max-h-48 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                    {consoleLog}
                </pre>
            )}

            {/* Direct Mac Terminal Commands (works even without bridge running) */}
            <div className="grid gap-3 border-t border-slate-100 pt-3.5 lg:grid-cols-2">
                <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1">
                            <Terminal className="h-3.5 w-3.5" />
                            Mac CLI: Automated Backup
                        </span>
                        <button
                            type="button"
                            onClick={() => copyCmd("backup command", backupCmd)}
                            className="inline-flex items-center gap-1 text-slate-800 hover:underline"
                        >
                            <Copy className="h-3 w-3" /> Copy
                        </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200">
                        {backupCmd}
                    </pre>
                </div>

                <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1">
                            <RotateCcw className="h-3.5 w-3.5" />
                            Mac CLI: Verified Restore (Dry-Run First)
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                copyCmd("restore command", restoreCmd)
                            }
                            className="inline-flex items-center gap-1 text-slate-800 hover:underline"
                        >
                            <Copy className="h-3 w-3" /> Copy
                        </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200">
                        {restoreCmd}
                    </pre>
                </div>
            </div>
        </div>
    );
}
