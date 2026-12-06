"use client";

import { useState } from "react";
import {
  Sparkles,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PreQcAlert {
  testCode: string;
  testName: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  issue: string;
  action: string;
  shouldRepeatTest: boolean;
  deltaPercent?: number | null;
}

interface AiPreQcResponse {
  provider: "GROQ_LLM" | "OPENROUTER_FREE" | "OPENROUTER_PAID" | "RULE_ENGINE";
  model: string;
  pdpGuarded: boolean;
  overallStatus: "PASS" | "REVIEW" | "HOLD";
  summary: string;
  alerts: PreQcAlert[];
}

interface Props {
  orderId: string;
  draftResults: Array<{ testId: string; resultValue: string }>;
}

export function AiPreQcPanel({ orderId, draftResults }: Props) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AiPreQcResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunPreQc = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post<AiPreQcResponse>(
        `/api/v1/lab/${orderId}/ai-pre-qc`,
        { draftResults },
      );
      setData(res);
    } catch {
      setError("Gagal menjalankan Pre-QC & Delta Check AI.");
    } finally {
      setLoading(false);
    }
  };

  const providerLabel = (p: AiPreQcResponse["provider"], model: string) => {
    if (p === "GROQ_LLM") return `Groq AI (${model})`;
    if (p === "OPENROUTER_FREE") return `OpenRouter Free (${model})`;
    if (p === "OPENROUTER_PAID") return `OpenRouter Paid (${model})`;
    return "Rule Engine Lokal";
  };

  return (
    <div className="rounded-xl border border-primary/25 bg-primary/[0.03] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Pre-QC &amp; Delta Check Assistant (AI)
            </p>
            <p className="text-xs text-muted-foreground">
              Deteksi nilai ekstrem, lonjakan delta riwayat, &amp; saran repeat test sebelum verifikasi ke dokter.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunPreQc}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 transition-colors"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {loading ? "Memeriksa QC..." : "Cek Pre-QC AI"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {data && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                data.overallStatus === "HOLD"
                  ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                  : data.overallStatus === "REVIEW"
                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
              )}
            >
              {data.overallStatus === "PASS" ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {data.overallStatus === "HOLD"
                ? "TAHAN / PERLU REPEAT TEST"
                : data.overallStatus === "REVIEW"
                  ? "PERLU REVIEW ANALIS"
                  : "LOLOS PRE-QC"}
            </span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
              {providerLabel(data.provider, data.model)} • UU PDP Guarded
            </span>
          </div>

          <p className="text-xs text-foreground">{data.summary}</p>

          {data.alerts.length > 0 && (
            <div className="grid gap-2">
              {data.alerts.map((alert, idx) => (
                <div
                  key={`${alert.testCode}-${idx}`}
                  className={cn(
                    "rounded-lg border p-3 text-xs space-y-1",
                    alert.severity === "CRITICAL"
                      ? "border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/25"
                      : alert.severity === "WARNING"
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/25"
                        : "border-border bg-card",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {alert.testCode} — {alert.testName}
                    </span>
                    {alert.shouldRepeatTest && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300">
                        <RotateCcw className="h-2.5 w-2.5" />
                        Saran Repeat Test
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">{alert.issue}</p>
                  <p className="font-medium text-foreground">
                    Tindakan: {alert.action}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
