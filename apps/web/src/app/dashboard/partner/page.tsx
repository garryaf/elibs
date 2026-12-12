"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Plus,
  QrCode,
  FileDown,
  Clock,
  CheckCircle2,
  Wallet,
  FlaskConical,
  X,
  AlertCircle,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";

interface PartnerOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: number | string;
  amountPaid: number | string;
  createdAt: string;
  approvedAt: string | null;
  patient: { id: string; name: string; mrn: string; nik: string };
  specimens: { id: string; barcode: string; sampleTypeCode: string }[];
  orderDetails: { test: { id: string; code: string; name: string } }[];
}

interface PartnerDashboardResponse {
  clinic: {
    id: string;
    code: string;
    name: string;
    phone?: string | null;
    address?: string | null;
  } | null;
  clinics: { id: string; code: string; name: string }[];
  stats: {
    totalOrders: number;
    inProcessCount: number;
    approvedCount: number;
    pendingPaymentTotal: number;
  };
  orders: PartnerOrder[];
}

interface PanelOption {
  id: string;
  code: string;
  name: string;
}

interface TestOption {
  id: string;
  code: string;
  name: string;
}

function formatRupiah(v: number | string) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(v) || 0);
}

function PartnerPortalContent() {
  const qc = useQueryClient();
  const [selectedClinicId, setSelectedClinicId] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);

  // Form state
  const [nik, setNik] = useState("");
  const [name, setName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("1990-01-01");
  const [gender, setGender] = useState<"MALE" | "FEMALE">("MALE");
  const [phone, setPhone] = useState("");
  const [priority, setPriority] = useState<"ROUTINE" | "URGENT" | "CITO">("ROUTINE");
  const [paymentMethod, setPaymentMethod] = useState<"CORPORATE_DEFERRED" | "CASH">(
    "CORPORATE_DEFERRED"
  );
  const [selectedPanels, setSelectedPanels] = useState<string[]>([]);
  const [selectedTests, setSelectedTests] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [nikError, setNikError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{
    orderNumber: string;
    barcodeUrl: string;
  } | null>(null);

  const { data, isLoading } = useQuery<PartnerDashboardResponse>({
    queryKey: ["partner-dashboard", selectedClinicId],
    queryFn: async () => {
      const qs = selectedClinicId ? `?clinicId=${selectedClinicId}` : "";
      return apiClient.get<PartnerDashboardResponse>(`/api/v1/partner/dashboard${qs}`);
    },
  });

  const { data: panels } = useQuery<PanelOption[]>({
    queryKey: ["partner-panels"],
    queryFn: async () => {
      const res = await apiClient.get<PanelOption[] | { data: PanelOption[] }>(
        "/api/v1/master/panels"
      );
      return Array.isArray(res) ? res : res?.data ?? [];
    },
  });

  const { data: tests } = useQuery<TestOption[]>({
    queryKey: ["partner-tests"],
    queryFn: async () => {
      const res = await apiClient.get<TestOption[] | { data: TestOption[] }>(
        "/api/v1/master/tests"
      );
      return Array.isArray(res) ? res : res?.data ?? [];
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      return apiClient.post<{
        orderId: string;
        orderNumber: string;
        barcodeUrl: string;
      }>("/api/v1/partner/referral-order", {
        clinicId: selectedClinicId || undefined,
        nik: nik.replace(/\D/g, ""),
        name: name.trim(),
        dateOfBirth,
        gender,
        phone: phone.trim() || undefined,
        priority,
        paymentMethod,
        panelIds: selectedPanels,
        testIds: selectedTests,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: (res) => {
      setCreatedOrder({
        orderNumber: res.orderNumber,
        barcodeUrl: res.barcodeUrl,
      });
      setFormError(null);
      setNik("");
      setName("");
      setPhone("");
      setSelectedPanels([]);
      setSelectedTests([]);
      setNotes("");
      qc.invalidateQueries({ queryKey: ["partner-dashboard"] });
    },
    onError: (err: { message?: string; errors?: Array<{ constraint?: string }> }) => {
      // apiClient throws the backend envelope ({ status, message, errors }), not an axios error.
      const details = (err?.errors ?? []).map((e) => e.constraint).filter(Boolean);
      setFormError(
        details.length ? details.join(", ") : err?.message || "Gagal membuat order rujukan."
      );
    },
  });

  const togglePanel = (id: string) =>
    setSelectedPanels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const toggleTest = (id: string) =>
    setSelectedTests((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const apiBase = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Building2 className="h-6 w-6 text-primary" />
            Portal B2B Klinik Partner
          </h1>
          <p className="text-sm text-muted-foreground">
            {data?.clinic
              ? `${data.clinic.name} (${data.clinic.code})`
              : "Input order rujukan, cetak barcode spesimen, lacak status sampel & unduh hasil lab."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(data?.clinics ?? []).length > 0 && (
            <select
              value={selectedClinicId || data?.clinic?.id || ""}
              onChange={(e) => setSelectedClinicId(e.target.value)}
              className="rounded-lg border bg-background px-3 py-2 text-sm"
            >
              {data?.clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowNewForm(!showNewForm)}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {showNewForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showNewForm ? "Tutup Form" : "Input Order Rujukan"}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Total Order Rujukan</span>
            <FlaskConical className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold">{data?.stats.totalOrders ?? 0}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Sampel Dalam Proses</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {data?.stats.inProcessCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Hasil Siap Unduh</span>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-green-600">
            {data?.stats.approvedCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tagihan / Piutang</span>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600">
            {formatRupiah(data?.stats.pendingPaymentTotal ?? 0)}
          </div>
        </div>
      </div>

      {/* Created order barcode banner */}
      {createdOrder && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-green-200 bg-green-50 p-4">
          <div className="text-sm text-green-900">
            <div className="font-bold">
              Order Rujukan Berhasil Dibuat: {createdOrder.orderNumber}
            </div>
            <div className="text-xs">
              Cetak barcode di samping lalu tempelkan pada tabung spesimen sebelum dikirim.
            </div>
          </div>
          <a
            href={`${apiBase}${createdOrder.barcodeUrl}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white hover:bg-green-800"
          >
            <QrCode className="h-4 w-4" /> Buka / Cetak Barcode
          </a>
        </div>
      )}

      {/* New Referral Order Form */}
      {showNewForm && (
        <div className="rounded-xl border bg-card p-5 space-y-4">
          <h2 className="text-base font-semibold">Input Order Rujukan Baru</h2>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="partner-nik" className="mb-1 block text-xs font-medium text-muted-foreground">
                NIK Pasien (16 digit) *
              </label>
              <input
                id="partner-nik"
                value={nik}
                onChange={(e) => {
                  setNik(e.target.value);
                  setNikError(null);
                }}
                inputMode="numeric"
                placeholder="3174..."
                aria-invalid={nikError ? true : undefined}
                aria-describedby={nikError ? "partner-nik-error" : undefined}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              {nikError && (
                <p id="partner-nik-error" className="mt-1 text-xs text-red-700 dark:text-red-400">
                  {nikError}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="partner-name" className="mb-1 block text-xs font-medium text-muted-foreground">
                Nama Lengkap *
              </label>
              <input
                id="partner-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pasien"
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="partner-dateOfBirth" className="mb-1 block text-xs font-medium text-muted-foreground">
                Tanggal Lahir *
              </label>
              <input
                id="partner-dateOfBirth"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="partner-gender" className="mb-1 block text-xs font-medium text-muted-foreground">
                Gender
              </label>
              <select
                id="partner-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as "MALE" | "FEMALE")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              >
                <option value="MALE">Laki-laki</option>
                <option value="FEMALE">Perempuan</option>
              </select>
            </div>
            <div>
              <label htmlFor="partner-phone" className="mb-1 block text-xs font-medium text-muted-foreground">
                No. HP (Opsional)
              </label>
              <input
                id="partner-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08..."
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="partner-priority" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Prioritas
                </label>
                <select
                  id="partner-priority"
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as "ROUTINE" | "URGENT" | "CITO")
                  }
                  className="w-full rounded-lg border bg-background px-2 py-2 text-sm"
                >
                  <option value="ROUTINE">ROUTINE</option>
                  <option value="URGENT">URGENT</option>
                  <option value="CITO">CITO</option>
                </select>
              </div>
              <div>
                <label htmlFor="partner-paymentMethod" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Penagihan
                </label>
                <select
                  id="partner-paymentMethod"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as "CORPORATE_DEFERRED" | "CASH"
                    )
                  }
                  className="w-full rounded-lg border bg-background px-2 py-2 text-sm"
                >
                  <option value="CORPORATE_DEFERRED">Tagihan Klinik</option>
                  <option value="CASH">Tunai</option>
                </select>
              </div>
            </div>
          </div>

          {(panels ?? []).length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                Panel Pemeriksaan ({selectedPanels.length} dipilih)
              </div>
              <div className="flex flex-wrap gap-2">
                {panels?.map((p) => {
                  const active = selectedPanels.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePanel(p.id)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "hover:bg-muted"
                      )}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(tests ?? []).length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                Tes Satuan ({selectedTests.length} dipilih)
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border p-2">
                {tests?.map((t) => {
                  const active = selectedTests.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTest(t.id)}
                      className={cn(
                        "rounded border px-2 py-1 text-xs",
                        active
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "hover:bg-muted"
                      )}
                    >
                      {t.code} - {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="partner-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
              Catatan Klinis / Pengirim
            </label>
            <input
              id="partner-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Dokter pengirim / catatan sampel..."
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </div>

          {formError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={
                createMutation.isPending ||
                !nik ||
                !name ||
                (selectedPanels.length === 0 && selectedTests.length === 0)
              }
              onClick={() => {
                // Server requires exactly 16 digits (PartnerReferralDto); catch it before the request.
                if (nik.replace(/\D/g, "").length !== 16) {
                  setNikError("NIK harus 16 digit angka.");
                  document.getElementById("partner-nik")?.focus();
                  return;
                }
                createMutation.mutate();
              }}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {createMutation.isPending ? "Menyimpan..." : "Buat Order & Barcode"}
            </button>
          </div>
        </div>
      )}

      {/* Orders Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Tanggal</th>
              <th className="p-3">No. Order</th>
              <th className="p-3">Pasien</th>
              <th className="p-3">Parameter</th>
              <th className="p-3">Status Sampel</th>
              <th className="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  Memuat data rujukan partner...
                </td>
              </tr>
            )}
            {!isLoading && (data?.orders ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  Belum ada order rujukan untuk klinik ini.
                </td>
              </tr>
            )}
            {(data?.orders ?? []).map((o) => {
              const isReady = o.status === "APPROVED" || o.status === "NOTIFIED";
              return (
                <tr key={o.id} className="hover:bg-muted/30">
                  <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(o.createdAt).toLocaleString("id-ID")}
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/dashboard/orders/${o.id}`}
                      className="font-medium text-primary underline"
                    >
                      {o.orderNumber}
                    </Link>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{o.patient.name}</div>
                    <div className="text-xs text-muted-foreground">{o.patient.mrn}</div>
                  </td>
                  <td className="p-3 text-xs max-w-xs truncate">
                    {o.orderDetails.map((d) => d.test.name).join(", ")}
                  </td>
                  <td className="p-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        isReady
                          ? "bg-green-100 text-green-800"
                          : o.status === "CANCELLED"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                      )}
                    >
                      {o.status}
                    </span>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2">
                    <a
                      href={`${apiBase}/api/v1/orders/${o.id}/barcode.png`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium hover:bg-muted"
                    >
                      <QrCode className="h-3.5 w-3.5" /> Barcode
                    </a>
                    {isReady && (
                      <Link
                        href={`/dashboard/orders/${o.id}/report`}
                        className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        <FileDown className="h-3.5 w-3.5" /> Hasil PDF
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function PartnerPortalPage() {
  return (
    <RoleGuard
      allowedRoles={["KLINIK_PARTNER", "SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER"]}
    >
      <PartnerPortalContent />
    </RoleGuard>
  );
}
