"use client";

import {
    CheckCircle2,
    Copy,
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
    firmware_version?: string;
    hardware_id?: string;
    mtd_partition_count?: number;
    bootloader_protected?: boolean;
    has_checksums?: boolean;
}

interface FirmwareSafetyPanelProps {
    cameraIp: string;
    bridgeUrl: string;
    username?: string;
    password?: string;
    dvripPort?: number;
    rtspPort?: number;
}

export function FirmwareSafetyPanel({
    cameraIp,
    bridgeUrl,
    username = "admin",
    password = "",
    dvripPort = 34567,
    rtspPort = 8554,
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
                `Loaded ${data.backups?.length ?? 0} verified stock camera backup(s)`,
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
                    dvrip_port: dvripPort,
                    rtsp_port: rtspPort,
                    camera_user: username,
                    camera_pass: password,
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
            toast.success(
                "Automated stock firmware backup completed & SHA-256 hashed!",
            );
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
                    : "Stock iCSee restore completed safely!",
            );
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : "Restore request failed",
            );
        } finally {
            setActiveActionId(null);
        }
    };

    const copyCmd = async (label: string, cmd: string) => {
        try {
            await navigator.clipboard.writeText(cmd);
            toast.success(`Copied ${label}`);
        } catch {
            toast.error("Clipboard blocked");
        }
    };

    const backupCmd = `cd bridge && ./firmware_backup_restore.sh backup --ip ${cameraIp} --user ${username} --rtsp-port ${rtspPort} --sd "${sdVolume}"`;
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
                        Captures live camera profiles over{" "}
                        <strong>Fullhan FH8616 RTSP</strong> (
                        <code>:{rtspPort}</code>) or{" "}
                        <strong>iCSee DVRIP</strong> (<code>:{dvripPort}</code>
                        ), dumps <code>/proc/mtd</code> flash partitions when
                        Telnet is authenticated, signs every file with{" "}
                        <strong>SHA-256</strong>, and supports verified 1-click
                        stock rollback.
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
                        Backup iCSee Stock Now
                    </Button>
                </div>
            </div>

            {/* 4-Step Automated Flow Diagram */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                    {
                        step: "01",
                        title: "DVRIP SystemInfo",
                        desc: "Logs into TCP 34567 to capture exact iCSee firmware version, SoC ID, and serial.",
                    },
                    {
                        step: "02",
                        title: "MTD & SD Backup",
                        desc: "Dumps /proc/mtd flash partitions (if Telnet open) + SD state with SHA256SUMS.txt.",
                    },
                    {
                        step: "03",
                        title: "Verify & Dry-Run",
                        desc: "Re-hashes every file and simulates restore while keeping mtd0 U-Boot locked.",
                    },
                    {
                        step: "04",
                        title: "Restore Stock",
                        desc: "Restores verified MTD partitions (if modified) or resets cleanly to stock iCSee.",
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

            {/* 16GB SD Volume Input */}
            <div className="space-y-1">
                <Label className="text-xs text-slate-600">
                    Mounted 16GB microSD Path on Mac (optional for SD snapshot /
                    MTD backup copy)
                </Label>
                <Input
                    value={sdVolume}
                    onChange={(e) => setSdVolume(e.target.value)}
                    placeholder="/Volumes/NO_NAME"
                    className="h-8 max-w-md font-mono text-xs"
                />
            </div>

            {/* Saved Backups List from Local Mac Bridge */}
            {backups.length > 0 && (
                <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                        Verified iCSee Backups on Mac (
                        <code>bridge/backups/</code>)
                    </div>
                    <div className="space-y-2">
                        {backups.map((b) => (
                            <div
                                key={b.backup_id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5"
                            >
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-xs font-semibold text-slate-900">
                                            {b.backup_id}
                                        </span>
                                        <Badge
                                            variant="outline"
                                            className="text-[10px]"
                                        >
                                            {b.backup_mode || "dvrip_snapshot"}
                                        </Badge>
                                        {b.has_checksums && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                                                <CheckCircle2 className="h-3 w-3" />
                                                SHA-256
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-slate-500">
                                        IP {b.camera_ip || cameraIp}
                                        {b.firmware_version
                                            ? ` • FW ${b.firmware_version}`
                                            : ""}
                                        {b.hardware_id
                                            ? ` • HW ${b.hardware_id}`
                                            : ""}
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

            {/* Direct Mac Terminal Commands */}
            <div className="grid gap-3 border-t border-slate-100 pt-3.5 lg:grid-cols-2">
                <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                        <span className="inline-flex items-center gap-1">
                            <Terminal className="h-3.5 w-3.5" />
                            Mac CLI: Automated iCSee Backup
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
