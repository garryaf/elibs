"use client";

import { useEffect, useState } from "react";
import { Sparkles, Loader2, Tag, Plus, ArrowRightLeft } from "lucide-react";
import { apiClient } from "@/lib/api";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface OrderRecommendationItem {
  type: "BUNDLE_SAVING" | "COMPLETENESS";
  targetKind: "PANEL" | "TEST";
  panelId?: string;
  testId?: string;
  title: string;
  reason: string;
  price: number;
  estimatedSaving?: number;
  replaceTestIds?: string[];
}

interface AiRecommendationResponse {
  provider: "GROQ_LLM" | "OPENROUTER_FREE" | "OPENROUTER_PAID" | "RULE_ENGINE";
  model: string;
  pdpGuarded: boolean;
  recommendations: OrderRecommendationItem[];
}

interface Props {
  selectedTestIds: string[];
  selectedPanelIds: string[];
  onApplyPanel: (panelId: string, replaceTestIds?: string[]) => void;
  onApplyTest: (testId: string) => void;
}

export function AiOrderRecommendations({
  selectedTestIds,
  selectedPanelIds,
  onApplyPanel,
  onApplyTest,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AiRecommendationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectionKey = `${selectedTestIds.slice().sort().join(",")}|${selectedPanelIds.slice().sort().join(",")}`;

  useEffect(() => {
    setData(null);
    setError(null);
  }, [selectionKey]);

  const handleAnalyze = async () => {
    if (selectedTestIds.length === 0 && selectedPanelIds.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post<AiRecommendationResponse>(
        "/api/v1/orders/ai-recommendations",
        {
          testIds: selectedTestIds,
          panelIds: selectedPanelIds,
        },
      );
      setData(res);
    } catch {
      setError("Gagal memuat rekomendasi AI.");
    } finally {
      setLoading(false);
    }
  };

  const providerLabel = (p: AiRecommendationResponse["provider"], model: string) => {
    if (p === "GROQ_LLM") return `Groq AI (${model})`;
    if (p === "OPENROUTER_FREE") return `OpenRouter Free (${model})`;
    if (p === "OPENROUTER_PAID") return `OpenRouter Paid (${model})`;
    return "Rule Engine Lokal";
  };

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Rekomendasi Paket &amp; Kelengkapan AI
            </p>
            <p className="text-xs text-muted-foreground">
              Deteksi bundling lebih hemat &amp; tes pelengkap profil pemeriksaan.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 transition-colors"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {loading ? "Menganalisis..." : "Cek Rekomendasi AI"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {data && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
              {providerLabel(data.provider, data.model)} • UU PDP Guarded
            </span>
          </div>

          {data.recommendations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Kombinasi pemeriksaan saat ini sudah optimal — tidak ada saran bundling atau pelengkap tambahan.
            </p>
          ) : (
            <div className="grid gap-2">
              {data.recommendations.map((rec, idx) => {
                const isBundle = rec.type === "BUNDLE_SAVING";
                return (
                  <div
                    key={`${rec.targetKind}-${rec.panelId ?? rec.testId ?? idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            isBundle
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                              : "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300",
                          )}
                        >
                          <Tag className="h-2.5 w-2.5" />
                          {isBundle && rec.estimatedSaving
                            ? `Hemat ${formatRupiah(rec.estimatedSaving)}`
                            : isBundle
                              ? "Paket Bundling"
                              : "Pelengkap Profil"}
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          {rec.title}
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">
                          ({formatRupiah(rec.price)})
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{rec.reason}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (rec.targetKind === "PANEL" && rec.panelId) {
                          onApplyPanel(rec.panelId, rec.replaceTestIds);
                        } else if (rec.targetKind === "TEST" && rec.testId) {
                          onApplyTest(rec.testId);
                        }
                      }}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand/90 transition-colors"
                    >
                      {isBundle ? (
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {isBundle ? "Terapkan Paket" : "Tambah Tes"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
