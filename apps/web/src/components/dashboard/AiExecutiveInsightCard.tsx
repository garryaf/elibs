"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react";
import { apiClient } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ExecutiveAnomaly {
  metric: "TAT" | "CRITICAL" | "REVENUE" | "VOLUME";
  severity: "HIGH" | "MEDIUM" | "LOW";
  detail: string;
  recommendation: string;
}

interface AiExecutiveInsightResponse {
  provider: "GROQ_LLM" | "OPENROUTER_FREE" | "OPENROUTER_PAID" | "RULE_ENGINE";
  model: string;
  pdpGuarded: boolean;
  headline: string;
  summary: string;
  anomalies: ExecutiveAnomaly[];
}

export function AiExecutiveInsightCard() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AiExecutiveInsightResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadInsight = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<AiExecutiveInsightResponse>(
        "/api/v1/dashboard/ai-executive-insight",
      );
      setData(res);
    } catch {
      setError("Gagal memuat ringkasan eksekutif AI.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInsight();
  }, [loadInsight]);

  const providerLabel = (
    p: AiExecutiveInsightResponse["provider"],
    model: string,
  ) => {
    if (p === "GROQ_LLM") return `Groq AI (${model})`;
    if (p === "OPENROUTER_FREE") return `OpenRouter Free (${model})`;
    if (p === "OPENROUTER_PAID") return `OpenRouter Paid (${model})`;
    return "Rule Engine Lokal";
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Executive Insight &amp; Anomaly Summary (AI)
              </h2>
              {data && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {providerLabel(data.provider, data.model)} • UU PDP Guarded
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Ringkasan harian TAT, nilai kritis, serta anomali volume &amp; pendapatan.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadInsight}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Perbarui
        </button>
      </div>

      {loading && !data && (
        <div className="h-16 animate-pulse rounded-lg bg-muted/60" />
      )}

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {data && (
        <div className="space-y-3">
          <div className="rounded-lg bg-muted/40 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              {data.anomalies.some((a) => a.severity === "HIGH") ? (
                <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-green-700 dark:text-green-500" />
              )}
              {data.headline}
            </div>
            <p className="text-xs text-muted-foreground">{data.summary}</p>
          </div>

          {data.anomalies.length > 0 && (
            <div
              className={cn(
                "grid gap-2.5",
                data.anomalies.length === 3
                  ? "md:grid-cols-3"
                  : "md:grid-cols-2",
              )}
            >
              {data.anomalies.map((item, idx) => (
                <div
                  key={`${item.metric}-${idx}`}
                  className={cn(
                    "rounded-lg border p-3 text-xs space-y-1",
                    item.severity === "HIGH"
                      ? "border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20"
                      : item.severity === "MEDIUM"
                        ? "border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20"
                        : "border-border bg-background",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">
                      {item.metric}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-semibold",
                        item.severity === "HIGH"
                          ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                          : item.severity === "MEDIUM"
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                      )}
                    >
                      {item.severity}
                    </span>
                  </div>
                  <p className="text-foreground">{item.detail}</p>
                  <p className="text-muted-foreground">
                    Rekomendasi: {item.recommendation}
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
