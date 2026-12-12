"use client";

import { useState, useMemo } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Scale,
  AlertCircle,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { RoleGuard } from "@/components/guards/RoleGuard";
import {
  useReconciliation,
  useReconcilePayments,
  type ReconciliationComponent,
  type ReconciliationStatus,
} from "@/services/reconciliation";
import type { PaymentMethod } from "@/services/refunds";

const METHOD_LABELS: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer Bank",
  EDC: "EDC / Kartu",
  INSURANCE: "Asuransi",
  BPJS: "BPJS",
  INSURANCE_CASH_FALLBACK: "Asuransi (Tunai)",
  CORPORATE_DEFERRED: "Korporat (Batch)",
};

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function formatRupiah(value: number | string) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function StatusBadge({ status }: { status?: ReconciliationStatus | null }) {
  if (status === "MATCHED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800 dark:bg-green-900/30 dark:text-green-300">
        <CheckCircle2 className="h-3.5 w-3.5" /> Cocok
      </span>
    );
  }
  if (status === "UNMATCHED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-900/30 dark:text-red-300">
        <XCircle className="h-3.5 w-3.5" /> Selisih
      </span>
    );
  }
  if (status === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
        <Clock className="h-3.5 w-3.5" /> Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
      Belum Direkonsiliasi
    </span>
  );
}

function ReconciliationContent() {
  const today = useMemo(() => getTodayDateString(), []);
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [reconciliationRef, setReconciliationRef] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useReconciliation({
    dateFrom,
    dateTo,
    paymentMethod,
    status: statusFilter,
    search,
  });

  const reconcileMutation = useReconcilePayments();

  const items = data?.items ?? [];
  const summary = data?.summary;

  const allSelected = items.length > 0 && selectedIds.size === items.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchReconcile = async (targetStatus: ReconciliationStatus) => {
    if (selectedIds.size === 0) return;
    setFeedback(null);
    try {
      const res = await reconcileMutation.mutateAsync(
        Array.from(selectedIds).map((id) => ({
          paymentComponentId: id,
          reconciliationStatus: targetStatus,
          reconciliationRef: reconciliationRef.trim() || undefined,
        }))
      );
      setSelectedIds(new Set());
      setFeedback({
        type: "ok",
        text: `Berhasil memproses ${res.totalProcessed} komponen (Cocok: ${res.matched}, Selisih: ${res.unmatched}, Pending: ${res.pending}).`,
      });
    } catch {
      setFeedback({
        type: "err",
        text: "Gagal memproses rekonsiliasi pembayaran. Coba ulangi.",
      });
    }
  };

  const selectedTotal = useMemo(() => {
    return items
      .filter((i) => selectedIds.has(i.id))
      .reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
  }, [items, selectedIds]);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Scale className="h-6 w-6 text-primary" />
            Rekonsiliasi Kasir & Tutup Shift
          </h1>
          <p className="text-sm text-muted-foreground">
            Verifikasi setoran tunai, settlement EDC, transfer bank, dan klaim penjamin per periode shift.
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Total Penerimaan</span>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            {formatRupiah(summary?.totalAmount ?? 0)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {summary?.totalCount ?? 0} komponen transaksi
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs font-medium text-muted-foreground">Cocok (Matched)</div>
          <div className="mt-2 text-2xl font-bold text-green-600">
            {summary?.byStatus.MATCHED ?? 0}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Terverifikasi kasir/bank</div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs font-medium text-muted-foreground">Belum Direkonsiliasi</div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {(summary?.byStatus.UNRECONCILED ?? 0) + (summary?.byStatus.PENDING ?? 0)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Unreconciled: {summary?.byStatus.UNRECONCILED ?? 0} | Pending: {summary?.byStatus.PENDING ?? 0}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs font-medium text-muted-foreground">Selisih (Unmatched)</div>
          <div className="mt-2 text-2xl font-bold text-red-600">
            {summary?.byStatus.UNMATCHED ?? 0}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Perlu tindak lanjut audit</div>
        </div>
      </div>

      {/* Breakdown by Payment Method */}
      {summary && Object.keys(summary.byMethod).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(summary.byMethod).map(([method, stat]) => (
            <div
              key={method}
              className="rounded-lg border bg-muted/40 px-3 py-2 text-xs"
            >
              <span className="font-semibold">{METHOD_LABELS[method] ?? method}:</span>{" "}
              {formatRupiah(stat.amount)} ({stat.count}x)
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4 md:grid-cols-5">
        <div>
          <label htmlFor="reconciliation-dateFrom" className="mb-1 block text-xs font-medium text-muted-foreground">Dari Tanggal</label>
          <input
            id="reconciliation-dateFrom"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="reconciliation-dateTo" className="mb-1 block text-xs font-medium text-muted-foreground">Sampai Tanggal</label>
          <input
            id="reconciliation-dateTo"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="reconciliation-paymentMethod" className="mb-1 block text-xs font-medium text-muted-foreground">Metode</label>
          <select
            id="reconciliation-paymentMethod"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | "")}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="">Semua Metode</option>
            {Object.entries(METHOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reconciliation-status" className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
          <select
            id="reconciliation-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Status</option>
            <option value="UNRECONCILED">Belum Direkonsiliasi</option>
            <option value="PENDING">Pending</option>
            <option value="MATCHED">Cocok</option>
            <option value="UNMATCHED">Selisih</option>
          </select>
        </div>
        <div>
          <label htmlFor="reconciliation-search" className="mb-1 block text-xs font-medium text-muted-foreground">Cari Order / Ref</label>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              id="reconciliation-search"
              type="text"
              placeholder="Order, MRN, Ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Batch Action Bar */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">
            Dipilih: <strong>{selectedIds.size}</strong> item ({formatRupiah(selectedTotal)})
          </span>
          <input
            type="text"
            placeholder="Ref Settlement / Mutasi (opsional)"
            value={reconciliationRef}
            onChange={(e) => setReconciliationRef(e.target.value)}
            className="w-64 rounded-lg border bg-background px-3 py-1.5 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={selectedIds.size === 0 || reconcileMutation.isPending}
            onClick={() => handleBatchReconcile("MATCHED")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" /> Tandai Cocok
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0 || reconcileMutation.isPending}
            onClick={() => handleBatchReconcile("UNMATCHED")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            <XCircle className="h-4 w-4" /> Tandai Selisih
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0 || reconcileMutation.isPending}
            onClick={() => handleBatchReconcile("PENDING")}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
          >
            <Clock className="h-4 w-4" /> Tandai Pending
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm",
            feedback.type === "ok"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          )}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Pilih semua"
                />
              </th>
              <th className="p-3">Waktu Bayar</th>
              <th className="p-3">No. Order / Pasien</th>
              <th className="p-3">Metode</th>
              <th className="p-3">Ref Transaksi</th>
              <th className="p-3 text-right">Nominal</th>
              <th className="p-3">Status Rekonsiliasi</th>
              <th className="p-3">Ref Settlement</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground">
                  Memuat data pembayaran...
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-red-600">
                  Gagal memuat data.{" "}
                  <button
                    type="button"
                    onClick={() => refetch()}
                    className="underline"
                  >
                    Muat ulang
                  </button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && items.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground">
                  Tidak ada transaksi pembayaran pada filter ini.
                </td>
              </tr>
            )}
            {items.map((item: ReconciliationComponent) => (
              <tr key={item.id} className="hover:bg-muted/30">
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleItem(item.id)}
                    aria-label={`Pilih ${item.order?.orderNumber ?? item.id}`}
                  />
                </td>
                <td className="p-3 whitespace-nowrap text-xs text-muted-foreground">
                  {new Date(item.paidAt).toLocaleString("id-ID")}
                </td>
                <td className="p-3">
                  <div className="font-medium">{item.order?.orderNumber ?? "-"}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.order?.patient?.name ?? "-"} ({item.order?.patient?.mrn ?? "-"})
                  </div>
                </td>
                <td className="p-3">
                  <span className="font-medium">
                    {METHOD_LABELS[item.paymentMethod] ?? item.paymentMethod}
                  </span>
                  {item.insurance?.name && (
                    <div className="text-xs text-muted-foreground">{item.insurance.name}</div>
                  )}
                </td>
                <td className="p-3 text-xs">{item.reference ?? "-"}</td>
                <td className="p-3 text-right font-semibold tabular-nums">
                  {formatRupiah(item.amount)}
                </td>
                <td className="p-3">
                  <StatusBadge status={item.reconciliationStatus} />
                </td>
                <td className="p-3 text-xs text-muted-foreground">
                  {item.reconciliationRef ?? "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ReconciliationPage() {
  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "KASIR"]}>
      <ReconciliationContent />
    </RoleGuard>
  );
}
