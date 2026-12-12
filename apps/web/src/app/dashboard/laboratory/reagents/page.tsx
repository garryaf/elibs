"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FlaskConical,
  AlertTriangle,
  Package,
  PlusCircle,
  CalendarClock,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/use-focus-trap";

interface ReagentItem {
  id: string;
  code: string;
  name: string;
  manufacturer?: string | null;
  lotNumber?: string | null;
  expiryDate?: string | null;
  quantity: number;
  unit?: string | null;
  storageTemp?: string | null;
  lowStock: boolean;
  expiryStatus: "EXPIRED" | "EXPIRING_SOON" | "OK" | "NO_EXPIRY";
  daysToExpiry: number | null;
  equipment?: { id: string; name: string; code: string } | null;
  reagentTestMappings: {
    id: string;
    usagePerTest?: number | string | null;
    test: { id: string; code: string; name: string };
  }[];
}

interface ReagentInventoryResponse {
  summary: {
    totalReagents: number;
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
  };
  items: ReagentItem[];
}

function ReagentInventoryContent() {
  const qc = useQueryClient();
  const [adjusting, setAdjusting] = useState<ReagentItem | null>(null);
  const adjustTrapRef = useFocusTrap(!!adjusting, () => setAdjusting(null));
  const [delta, setDelta] = useState(10);
  const [reason, setReason] = useState("Restock reagen masuk");
  const [lotNumber, setLotNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");

  const { data, isLoading } = useQuery<ReagentInventoryResponse>({
    queryKey: ["reagent-inventory"],
    queryFn: async () =>
      apiClient.get<ReagentInventoryResponse>("/api/v1/reagents/inventory"),
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!adjusting) return;
      return apiClient.post(`/api/v1/reagents/inventory/${adjusting.id}/adjust`, {
        delta: Number(delta),
        reason,
        lotNumber: lotNumber.trim() || undefined,
        expiryDate: expiryDate || undefined,
      });
    },
    onSuccess: () => {
      setAdjusting(null);
      qc.invalidateQueries({ queryKey: ["reagent-inventory"] });
    },
  });

  const openAdjust = (item: ReagentItem) => {
    setAdjusting(item);
    setDelta(10);
    setReason("Restock reagen masuk");
    setLotNumber(item.lotNumber || "");
    setExpiryDate(item.expiryDate ? item.expiryDate.slice(0, 10) : "");
  };

  const summary = data?.summary;

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Package className="h-6 w-6 text-primary" />
          Inventori Reagen &amp; Auto-Deduct
        </h1>
        <p className="text-sm text-muted-foreground">
          Pantau stok reagen, tanggal kadaluarsa, dan pemotongan stok otomatis setiap kali hasil pemeriksaan diinput/diimpor.
        </p>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Total Reagen Aktif</span>
            <FlaskConical className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold">{summary?.totalReagents ?? 0}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Stok Menipis (&le; 10)</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {summary?.lowStockCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Hampir Kadaluarsa (&le; 30 hari)</span>
            <CalendarClock className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-orange-600">
            {summary?.expiringSoonCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Sudah Kadaluarsa</span>
            <AlertTriangle className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-red-600">
            {summary?.expiredCount ?? 0}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Kode / Reagen</th>
              <th className="p-3">Lot &amp; Kadaluarsa</th>
              <th className="p-3">Stok Saat Ini</th>
              <th className="p-3">Mapping Auto-Deduct Tes</th>
              <th className="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Memuat inventori reagen...
                </td>
              </tr>
            )}
            {!isLoading && (data?.items ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Belum ada data reagen di Master Data.
                </td>
              </tr>
            )}
            {(data?.items ?? []).map((item) => (
              <tr key={item.id} className="hover:bg-muted/30">
                <td className="p-3">
                  <div className="font-medium">{item.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.code}
                    {item.manufacturer ? ` • ${item.manufacturer}` : ""}
                    {item.storageTemp ? ` • ${item.storageTemp}` : ""}
                  </div>
                </td>
                <td className="p-3 text-xs">
                  <div>Lot: {item.lotNumber || "-"}</div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span>
                      {item.expiryDate
                        ? new Date(item.expiryDate).toLocaleDateString("id-ID")
                        : "Tanpa kadaluarsa"}
                    </span>
                    {item.expiryStatus === "EXPIRED" && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">
                        EXPIRED
                      </span>
                    )}
                    {item.expiryStatus === "EXPIRING_SOON" && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        {item.daysToExpiry}h lagi
                      </span>
                    )}
                  </div>
                </td>
                <td className="p-3">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold",
                      item.lowStock
                        ? "bg-red-100 text-red-700"
                        : "bg-green-100 text-green-700"
                    )}
                  >
                    {item.quantity} {item.unit || "unit"}
                  </span>
                </td>
                <td className="p-3 text-xs text-muted-foreground max-w-xs">
                  {item.reagentTestMappings.length > 0
                    ? item.reagentTestMappings
                        .map((m) => `${m.test.code} (-${Number(m.usagePerTest ?? 1)})`)
                        .join(", ")
                    : "Belum di-mapping"}
                </td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => openAdjust(item)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-muted"
                  >
                    <PlusCircle className="h-3.5 w-3.5" /> Restock / Adjust
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Adjust Stock Modal */}
      {adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            ref={adjustTrapRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="adjust-stock-title"
            className="w-full max-w-md rounded-2xl border bg-card p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 id="adjust-stock-title" className="font-bold text-base">
                Restock / Adjust: {adjusting.name}
              </h3>
              <button type="button" onClick={() => setAdjusting(null)} aria-label="Tutup">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label htmlFor="reagent-adjust-delta" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Perubahan Jumlah (+ tambah, - kurangi)
                </label>
                <input
                  id="reagent-adjust-delta"
                  type="number"
                  value={delta}
                  onChange={(e) => setDelta(Number(e.target.value))}
                  className="w-full rounded-lg border bg-background px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="reagent-adjust-reason" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Alasan / No. PO
                </label>
                <input
                  id="reagent-adjust-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="reagent-adjust-lotNumber" className="mb-1 block text-xs font-medium text-muted-foreground">
                    Lot Number
                  </label>
                  <input
                    id="reagent-adjust-lotNumber"
                    type="text"
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="reagent-adjust-expiryDate" className="mb-1 block text-xs font-medium text-muted-foreground">
                    Tgl Kadaluarsa
                  </label>
                  <input
                    id="reagent-adjust-expiryDate"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="rounded-lg border px-3 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={adjustMutation.isPending}
                onClick={() => adjustMutation.mutate()}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {adjustMutation.isPending ? "Menyimpan..." : "Simpan Stok"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReagentInventoryPage() {
  return (
    <RoleGuard
      allowedRoles={["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "ANALIS", "DOKTER"]}
    >
      <ReagentInventoryContent />
    </RoleGuard>
  );
}
