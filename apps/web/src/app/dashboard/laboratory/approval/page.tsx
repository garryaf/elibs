"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { PriorityBadge } from "@/components/laboratory/priority-badge";

/* ─── Types ─── */
interface TestInfo {
  code: string;
  name: string;
  unit: string;
}

interface OrderDetailItem {
  id: string;
  testId: string;
  status: string;
  resultValue: string | null;
  flag: string | null;
  comment: string | null;
  test: TestInfo;
}

interface PatientInfo {
  name: string;
  mrn: string;
  gender: string;
  dateOfBirth: string;
}

interface ApprovalOrder {
  id: string;
  orderNumber: string;
  status: string;
  priority: string | null;
  createdAt: string;
  hasCritical?: boolean;
  patient: PatientInfo;
  orderDetails: OrderDetailItem[];
}

/* ─── Flag Styling ─── */
const FLAG_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  NORMAL: { bg: "bg-green-100 dark:bg-green-900/30", text: "text-green-700 dark:text-green-300", label: "Normal" },
  LOW: { bg: "bg-amber-100 dark:bg-amber-900/30", text: "text-amber-700 dark:text-amber-300", label: "Low" },
  HIGH: { bg: "bg-amber-100 dark:bg-amber-900/30", text: "text-amber-700 dark:text-amber-300", label: "High" },
  CRITICAL: { bg: "bg-red-100 dark:bg-red-900/30", text: "text-red-700 dark:text-red-300", label: "Critical" },
};

/* ─── Confirmation Dialog ─── */
function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmClassName,
  loading,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmClassName: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const focusTrapRef = useFocusTrap(open, onCancel);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div ref={focusTrapRef} role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-xl">
        <h3 className="text-lg font-bold text-foreground">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        {children}
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={cn(
              "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50",
              confirmClassName
            )}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Result Flag Badge ─── */
function FlagBadge({ flag }: { flag?: string | null }) {
  if (!flag) return null;
  const style = FLAG_STYLES[flag] ?? FLAG_STYLES.NORMAL;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
        style.bg,
        style.text
      )}
    >
      {style.label}
    </span>
  );
}

/* ─── Single Order Card ─── */
function ApprovalCard({
  order,
  onApprove,
  onReject,
}: {
  order: ApprovalOrder;
  onApprove: (orderId: string, interpretation: string) => Promise<void>;
  onReject: (orderId: string, reason: string) => Promise<void>;
}) {
  const [interpretation, setInterpretation] = useState("");
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftSource, setDraftSource] = useState<{
    provider: string;
    model: string;
  } | null>(null);

  const handleGenerateDraft = async () => {
    setDraftLoading(true);
    try {
      const res = await apiClient.get<{
        draft: string;
        provider?: string;
        model?: string;
      }>(`/api/v1/lab-workflow/${order.id}/draft-interpretation`);
      if (res?.draft) {
        setInterpretation(res.draft);
        if (res.provider) {
          setDraftSource({
            provider: res.provider,
            model: res.model ?? "",
          });
        }
      }
    } finally {
      setDraftLoading(false);
    }
  };

  const criticalCount = (order.orderDetails ?? []).filter((d) => d.flag === "CRITICAL").length;
  const abnormalCount = (order.orderDetails ?? []).filter(
    (d) => d.flag === "HIGH" || d.flag === "LOW"
  ).length;

  const handleApproveConfirm = async () => {
    setActionLoading(true);
    try {
      await onApprove(order.id, interpretation);
      setShowApproveDialog(false);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectionReason.trim()) return;
    setActionLoading(true);
    try {
      await onReject(order.id, rejectionReason);
      setShowRejectDialog(false);
      setRejectionReason("");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-primary">
                {order.orderNumber}
              </span>
              <PriorityBadge priority={order.priority} />
            </div>
            <h3 className="mt-1 font-bold text-foreground">{order.patient?.name ?? "-"}</h3>
            <span className="text-xs text-muted-foreground">
              MRN: {order.patient?.mrn ?? "-"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {criticalCount > 0 && (
              <span className="flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-900/30 dark:text-red-300">
                <AlertTriangle className="h-3 w-3" />
                {criticalCount} Critical
              </span>
            )}
            {abnormalCount > 0 && (
              <span className="flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                {abnormalCount} Abnormal
              </span>
            )}
            <span className="inline-flex items-center rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
              VERIFIED
            </span>
          </div>
        </div>

        {/* Test Results Table */}
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                  Test
                </th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                  Hasil
                </th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                  Satuan
                </th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                  Flag
                </th>
              </tr>
            </thead>
            <tbody>
              {(order.orderDetails ?? []).map((detail) => (
                <tr key={detail.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {detail.test?.code ?? "-"}
                    </span>
                    <span className="ml-2 text-foreground">{detail.test?.name ?? "-"}</span>
                  </td>
                  <td className="px-3 py-2 font-semibold text-foreground">
                    {detail.resultValue ?? "-"}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {detail.test?.unit ?? "-"}
                  </td>
                  <td className="px-3 py-2">
                    <FlagBadge flag={detail.flag} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Interpretation Text Field */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor={`interp-${order.id}`}
                className="block text-xs font-medium text-muted-foreground"
              >
                Interpretasi Klinis
              </label>
              {draftSource && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  {draftSource.provider === "GROQ_LLM"
                    ? `Groq AI (${draftSource.model})`
                    : draftSource.provider === "OPENROUTER_FREE"
                      ? `OpenRouter Free (${draftSource.model})`
                      : draftSource.provider === "OPENROUTER_PAID"
                        ? `OpenRouter Paid (${draftSource.model})`
                        : "Rule Engine Lokal"}{" "}
                  • UU PDP Guarded
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleGenerateDraft}
              disabled={draftLoading}
              className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
            >
              {draftLoading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {draftLoading ? "Menyusun..." : "Buat Draft Otomatis"}
            </button>
          </div>
          <textarea
            id={`interp-${order.id}`}
            value={interpretation}
            onChange={(e) => setInterpretation(e.target.value)}
            placeholder="Tambahkan catatan interpretasi klinis atau klik 'Buat Draft Otomatis'..."
            rows={4}
            className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus:border-primary resize-y"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            onClick={() => setShowRejectDialog(true)}
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300 dark:hover:bg-red-900/40"
          >
            <XCircle className="h-4 w-4" />
            Tolak
          </button>
          <button
            onClick={() => setShowApproveDialog(true)}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            <CheckCircle2 className="h-4 w-4" />
            Setujui
          </button>
        </div>
      </div>

      {/* Approve Confirmation Dialog */}
      <ConfirmDialog
        open={showApproveDialog}
        title="Konfirmasi Approval"
        description="Apakah Anda yakin ingin menyetujui hasil pemeriksaan ini? Hasil akan dikirim ke pasien."
        confirmLabel="Ya, Setujui"
        confirmClassName="bg-primary hover:bg-brand-dark"
        loading={actionLoading}
        onConfirm={handleApproveConfirm}
        onCancel={() => setShowApproveDialog(false)}
      />

      {/* Reject Confirmation Dialog */}
      <ConfirmDialog
        open={showRejectDialog}
        title="Tolak Order"
        description="Berikan alasan penolakan agar analis dapat memperbaiki hasil."
        confirmLabel="Tolak"
        confirmClassName="bg-red-600 hover:bg-red-700"
        loading={actionLoading}
        onConfirm={handleRejectConfirm}
        onCancel={() => {
          setShowRejectDialog(false);
          setRejectionReason("");
        }}
      >
        <textarea
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
          placeholder="Alasan penolakan..."
          rows={3}
          className="mt-4 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus:border-primary resize-none"
        />
      </ConfirmDialog>
    </>
  );
}

/* ─── Main Approval Page ─── */
export default function LabApprovalPage() {
  const [orders, setOrders] = useState<ApprovalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchApprovalQueue = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiClient.getApprovalQueue();
      // After unwrapResponse, response should be { data: [...], meta: {...} }
      // But handle cases where envelope is still present or response shape varies
      const raw = response as unknown as Record<string, unknown>;
      let items: ApprovalOrder[] = [];
      
      if (Array.isArray(raw)) {
        // Direct array response
        items = raw as ApprovalOrder[];
      } else if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.data)) {
          // Shape: { data: [...], meta: {...} }
          items = raw.data as ApprovalOrder[];
        } else if (raw.data && typeof raw.data === 'object' && Array.isArray((raw.data as Record<string, unknown>).data)) {
          // Double-wrapped: { data: { data: [...], meta: {...} } }
          items = (raw.data as Record<string, unknown>).data as ApprovalOrder[];
        }
      }

      // Compute hasCritical and sort CRITICAL-flagged orders above non-critical (Req 17.2)
      items = items.map((order) => ({
        ...order,
        hasCritical: (order.orderDetails ?? []).some((d) => d.flag === "CRITICAL"),
      }));

      items.sort((a, b) => {
        // CRITICAL-flagged orders first
        if (a.hasCritical && !b.hasCritical) return -1;
        if (!a.hasCritical && b.hasCritical) return 1;
        // Then by priority (CITO > URGENT > ROUTINE)
        const priorityWeight = (p: string | null) => {
          if (p === "CITO") return 3;
          if (p === "URGENT") return 2;
          return 1;
        };
        const pDiff = priorityWeight(b.priority) - priorityWeight(a.priority);
        if (pDiff !== 0) return pDiff;
        // Then by creation date (oldest first)
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

      setOrders(items);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: string }).message)
            : "Gagal memuat data approval queue";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApprovalQueue();
  }, [fetchApprovalQueue]);

  const handleApprove = async (orderId: string, interpretation: string) => {
    try {
      const res = await apiClient.approveOrder(orderId, {
        decision: "APPROVE",
        interpretation,
      }) as unknown as Record<string, unknown>;

      // Check if second-level approval is needed (CRITICAL results)
      const statusChange = res?.statusChange as Record<string, unknown> | undefined;
      if (statusChange?.awaitingSecondApproval) {
        // Second-level approval required — send again with flag
        await apiClient.approveOrder(orderId, {
          decision: "APPROVE",
          interpretation,
          secondLevelApproval: true,
        });
      }

      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } catch (err: unknown) {
      const apiErr = err as { errorCode?: string; message?: string };
      
      // If second-level approval required, auto-retry with the flag
      if (apiErr?.errorCode === "ERR_SECOND_APPROVAL_REQUIRED") {
        try {
          await apiClient.approveOrder(orderId, {
            decision: "APPROVE",
            interpretation,
            secondLevelApproval: true,
          });
          setOrders((prev) => prev.filter((o) => o.id !== orderId));
        } catch {
          setError("Gagal melakukan second-level approval. Silakan coba lagi.");
        }
        return;
      }

      // If order is not in VERIFIED status, remove it from the list (stale data)
      if (apiErr?.errorCode === "ERR_INVALID_STATE") {
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
        return;
      }

      throw err;
    }
  };

  const handleReject = async (orderId: string, reason: string) => {
    try {
      await apiClient.approveOrder(orderId, {
        decision: "REJECT",
        rejectionReason: reason,
      });
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } catch (err: unknown) {
      const apiErr = err as { errorCode?: string };
      // If order is not in VERIFIED status, remove from list
      if (apiErr?.errorCode === "ERR_INVALID_STATE") {
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
        return;
      }
      throw err;
    }
  };

  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "ADMIN", "DOKTER", "OWNER", "MANAGER"]}>
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <ClipboardCheck className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">Doctor Approval</h2>
            <p className="text-xs text-muted-foreground">
              {loading
                ? "Memuat data..."
                : `${orders.length} order menunggu persetujuan`}
            </p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-dashed border-border py-16 text-center">
            <Loader2 className="mx-auto h-10 w-10 text-muted-foreground/50 animate-spin" />
            <p className="mt-3 text-sm text-muted-foreground">
              Memuat data approval...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-dashed border-red-200 dark:border-red-800 py-16 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-red-400" />
            <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>
            <button
              onClick={fetchApprovalQueue}
              className="mt-4 rounded-lg bg-muted px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/80 transition-colors"
            >
              Coba Lagi
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-16 px-4 text-center">
            <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
              <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </div>
            </div>
            <h3 className="text-base font-bold text-foreground">
              Antrean Approval Kosong
            </h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-xs leading-relaxed">
              Tidak ada order hasil laboratorium yang menunggu persetujuan dokter saat ini. Semua pemeriksaan telah diproses.
            </p>
          </div>
        ) : (
          orders.map((order) => (
            <ApprovalCard
              key={order.id}
              order={order}
              onApprove={handleApprove}
              onReject={handleReject}
            />
          ))
        )}
      </div>
    </div>
    </RoleGuard>
  );
}
