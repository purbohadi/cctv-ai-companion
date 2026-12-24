"use client";

import { Bot, Eye, MessageSquare, Trash2, User } from "lucide-react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CompanionLogItem } from "@/modules/companion/models/companion.model";

interface ConversationLogsPanelProps {
    logs: CompanionLogItem[];
    onRefresh: () => Promise<void>;
}

export function ConversationLogsPanel({
    logs,
    onRefresh,
}: ConversationLogsPanelProps) {
    const handleClear = async () => {
        try {
            const res = await fetch("/api/companion/logs", {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Failed to clear logs");
            toast.success("Conversation logs cleared");
            await onRefresh();
        } catch {
            toast.error("Could not clear logs");
        }
    };

    return (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <MessageSquare className="h-4.5 w-4.5 text-slate-700" />
                        Companion Conversation &amp; Vision History
                    </h2>
                    <p className="text-xs text-slate-500">
                        Persisted in Cloudflare D1 across sessions — every spoken turn, vision snapshot, and provider latency.
                    </p>
                </div>
                {logs.length > 0 && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleClear}
                        className="text-xs text-rose-600 hover:bg-rose-50"
                    >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Clear History
                    </Button>
                )}
            </div>

            {logs.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                    No companion conversations logged yet. Start talking in Live Studio!
                </div>
            ) : (
                <div className="space-y-2.5">
                    {logs.map((item) => (
                        <div
                            key={item.id}
                            className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                        >
                            <div
                                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                                    item.role === "assistant"
                                        ? "bg-rose-100 text-rose-700"
                                        : item.role === "user"
                                          ? "bg-slate-900 text-white"
                                          : "bg-sky-100 text-sky-700"
                                }`}
                            >
                                {item.role === "assistant" ? (
                                    <Bot className="h-3.5 w-3.5" />
                                ) : (
                                    <User className="h-3.5 w-3.5" />
                                )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-semibold capitalize text-slate-900">
                                        {item.role}
                                    </span>
                                    {item.providerLabel && (
                                        <Badge
                                            variant="secondary"
                                            className="text-[10px]"
                                        >
                                            {item.providerLabel}
                                        </Badge>
                                    )}
                                    {item.hasVisionFrame && (
                                        <Badge
                                            variant="outline"
                                            className="border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                                        >
                                            <Eye className="mr-1 h-2.5 w-2.5" />
                                            Vision Frame
                                        </Badge>
                                    )}
                                    {item.latencyMs != null && (
                                        <span className="font-mono text-[10px] text-slate-400">
                                            {item.latencyMs}ms
                                        </span>
                                    )}
                                    <span className="ml-auto font-mono text-[10px] text-slate-400">
                                        {new Date(
                                            item.createdAt,
                                        ).toLocaleTimeString()}
                                    </span>
                                </div>
                                <p className="text-xs leading-relaxed text-slate-700">
                                    {item.content}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
