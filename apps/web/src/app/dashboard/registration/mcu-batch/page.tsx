"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Building2,
  Upload,
  Download,
  CheckCircle2,
  XCircle,
  Users,
  Plus,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";

interface PanelOption {
  id: string;
  code: string;
  name: string;
  price?: number | string;
}

interface InsuranceOption {
  id: string;
  name: string;
  code?: string;
  type?: string;
}

interface ParticipantRow {
  nik: string;
  name: string;
  dateOfBirth: string;
  gender: "MALE" | "FEMALE";
  phone?: string;
  email?: string;
  employeeId?: string;
  department?: string;
}

interface BatchRegisterResultItem {
  row: number;
  nik: string;
  name: string;
  status: "OK" | "ERROR";
  mrn?: string;
  visitNumber?: string;
  orderNumber?: string;
  orderId?: string;
  error?: string;
}

interface BatchRegisterResponse {
  total: number;
  succeeded: number;
  failed: number;
  results: BatchRegisterResultItem[];
}

function parseCsvText(text: string): ParticipantRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(";") ? ";" : ",";
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuote = !inQuote;
      } else if (ch === delimiter && !inQuote) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCols = splitLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols.includes("nik") ||
    firstCols.includes("name") ||
    firstCols.includes("nama");

  const startIdx = hasHeader ? 1 : 0;
  const rows: ParticipantRow[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 4) continue;
    const rawGender = (cols[3] || "MALE").toUpperCase();
    const gender: "MALE" | "FEMALE" =
      rawGender.startsWith("P") || rawGender.startsWith("F") || rawGender === "WANITA"
        ? "FEMALE"
        : "MALE";

    rows.push({
      nik: cols[0].replace(/\D/g, ""),
      name: cols[1],
      dateOfBirth: cols[2],
      gender,
      phone: cols[4] || undefined,
      email: cols[5] || undefined,
      employeeId: cols[6] || undefined,
      department: cols[7] || undefined,
    });
  }

  return rows;
}

function downloadTemplate() {
  const csv = [
    "nik,name,dateOfBirth,gender,phone,email,employeeId,department",
    "3174010101900001,Budi Santoso,1990-01-01,MALE,081234567890,budi@corp.id,EMP-001,Operasional",
    "3174010202920002,Siti Aminah,1992-02-02,FEMALE,081298765432,siti@corp.id,EMP-002,Keuangan",
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "template-mcu-massal.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function McuBatchContent() {
  const [companyName, setCompanyName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "CORPORATE_DEFERRED" | "CASH" | "TRANSFER" | "INSURANCE"
  >("CORPORATE_DEFERRED");
  const [insuranceId, setInsuranceId] = useState("");
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [batchResult, setBatchResult] = useState<BatchRegisterResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: panelsData } = useQuery<PanelOption[]>({
    queryKey: ["master-panels-mcu"],
    queryFn: async () => {
      const res = await apiClient.get<PanelOption[] | { data: PanelOption[] }>(
        "/api/v1/master/panels"
      );
      return Array.isArray(res) ? res : res?.data ?? [];
    },
  });

  const { data: insurancesData } = useQuery<InsuranceOption[]>({
    queryKey: ["master-insurances-mcu"],
    queryFn: async () => {
      const res = await apiClient.get<
        InsuranceOption[] | { data: InsuranceOption[] }
      >("/api/v1/master/insurances");
      return Array.isArray(res) ? res : res?.data ?? [];
    },
  });

  const registerMutation = useMutation({
    mutationFn: async () => {
      return apiClient.post<BatchRegisterResponse>("/api/v1/mcu/batch-register", {
        companyName: companyName.trim() || undefined,
        paymentMethod,
        insuranceId: insuranceId || undefined,
        panelIds: selectedPanelIds,
        participants,
      });
    },
    onSuccess: (res) => {
      setBatchResult(res);
      setErrorMsg(null);
    },
    onError: (err: unknown) => {
      const apiErr = err as { message?: string; errors?: Array<{ constraint?: string }> };
      const details = (apiErr?.errors ?? []).map((e) => e.constraint).filter(Boolean);
      setErrorMsg(
        details.length
          ? details.join(", ")
          : apiErr?.message || "Gagal memproses pendaftaran MCU massal."
      );
    },
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsed = parseCsvText(text);
      if (parsed.length === 0) {
        setErrorMsg("File CSV kosong atau format kolom tidak sesuai template.");
      } else {
        setParticipants(parsed);
        setBatchResult(null);
        setErrorMsg(null);
      }
    };
    reader.readAsText(file);
  };

  const addEmptyRow = () => {
    setParticipants((prev) => [
      ...prev,
      {
        nik: "",
        name: "",
        dateOfBirth: "1990-01-01",
        gender: "MALE",
      },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<ParticipantRow>) => {
    setParticipants((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const removeRow = (idx: number) => {
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  };

  const togglePanel = (id: string) => {
    setSelectedPanelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const canSubmit = useMemo(() => {
    return (
      participants.length > 0 &&
      selectedPanelIds.length > 0 &&
      !registerMutation.isPending
    );
  }, [participants.length, selectedPanelIds.length, registerMutation.isPending]);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Building2 className="h-6 w-6 text-primary" />
            Pendaftaran MCU Massal (Korporat / Instansi)
          </h1>
          <p className="text-sm text-muted-foreground">
            Import CSV peserta MCU perusahaan, pilih paket pemeriksaan, dan generate Visit + Order sekaligus.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          <Download className="h-4 w-4" /> Download Template CSV
        </button>
      </div>

      {/* Config Panel */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border bg-card p-5 lg:grid-cols-3">
        <div>
          <label htmlFor="mcu-batch-companyName" className="mb-1 block text-xs font-medium text-muted-foreground">
            Nama Perusahaan / Instansi
          </label>
          <input
            id="mcu-batch-companyName"
            type="text"
            placeholder="Contoh: PT Maju Sejahtera"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="mcu-batch-paymentMethod" className="mb-1 block text-xs font-medium text-muted-foreground">
            Metode Penagihan
          </label>
          <select
            id="mcu-batch-paymentMethod"
            value={paymentMethod}
            onChange={(e) =>
              setPaymentMethod(
                e.target.value as
                  | "CORPORATE_DEFERRED"
                  | "CASH"
                  | "TRANSFER"
                  | "INSURANCE"
              )
            }
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="CORPORATE_DEFERRED">Tagihan Korporat (Batch Invoice)</option>
            <option value="INSURANCE">Asuransi / Penjamin</option>
            <option value="TRANSFER">Transfer Perusahaan</option>
            <option value="CASH">Tunai</option>
          </select>
        </div>

        <div>
          <label htmlFor="mcu-batch-insuranceId" className="mb-1 block text-xs font-medium text-muted-foreground">
            Penjamin / Perusahaan (Opsional)
          </label>
          <select
            id="mcu-batch-insuranceId"
            value={insuranceId}
            onChange={(e) => setInsuranceId(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="">-- Tanpa Penjamin Terdaftar --</option>
            {(insurancesData ?? []).map((ins) => (
              <option key={ins.id} value={ins.id}>
                {ins.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Panel Selection */}
      <div className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-sm font-semibold">
          Pilih Paket / Panel Pemeriksaan MCU ({selectedPanelIds.length} dipilih)
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(panelsData ?? []).map((panel) => {
            const active = selectedPanelIds.includes(panel.id);
            return (
              <button
                key={panel.id}
                type="button"
                onClick={() => togglePanel(panel.id)}
                className={cn(
                  "flex items-center justify-between rounded-lg border p-3 text-left text-sm transition",
                  active
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "hover:bg-muted/50"
                )}
              >
                <div>
                  <div>{panel.name}</div>
                  <div className="text-xs text-muted-foreground">{panel.code}</div>
                </div>
                {active && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              </button>
            );
          })}
          {(panelsData ?? []).length === 0 && (
            <p className="text-xs text-muted-foreground">
              Belum ada panel pemeriksaan aktif di Master Data.
            </p>
          )}
        </div>
      </div>

      {/* Upload / Participant Table */}
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-primary" />
            Daftar Peserta ({participants.length})
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted">
              <Upload className="h-4 w-4" />
              Import CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={addEmptyRow}
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted"
            >
              <Plus className="h-4 w-4" /> Tambah Baris
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => registerMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {registerMutation.isPending
                ? "Memproses Batch..."
                : `Daftarkan ${participants.length} Peserta`}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{Array.isArray(errorMsg) ? errorMsg.join(", ") : errorMsg}</span>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/50 uppercase text-muted-foreground">
              <tr>
                <th className="p-2">#</th>
                <th className="p-2">NIK (16 digit)</th>
                <th className="p-2">Nama Lengkap</th>
                <th className="p-2">Tgl Lahir</th>
                <th className="p-2">Gender</th>
                <th className="p-2">No. HP</th>
                <th className="p-2">NIK Karyawan / Dept</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {participants.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    Upload file CSV atau klik &ldquo;Tambah Baris&rdquo; untuk mulai input peserta MCU.
                  </td>
                </tr>
              )}
              {participants.map((row, idx) => (
                <tr key={idx}>
                  <td className="p-2 text-muted-foreground">{idx + 1}</td>
                  <td className="p-2">
                    <input
                      value={row.nik}
                      onChange={(e) => updateRow(idx, { nik: e.target.value })}
                      className="w-36 rounded border bg-background px-2 py-1"
                      placeholder="16 digit NIK"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      value={row.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      className="w-40 rounded border bg-background px-2 py-1"
                      placeholder="Nama peserta"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="date"
                      value={row.dateOfBirth}
                      onChange={(e) => updateRow(idx, { dateOfBirth: e.target.value })}
                      className="rounded border bg-background px-2 py-1"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={row.gender}
                      onChange={(e) =>
                        updateRow(idx, {
                          gender: e.target.value as "MALE" | "FEMALE",
                        })
                      }
                      className="rounded border bg-background px-2 py-1"
                    >
                      <option value="MALE">Laki-laki</option>
                      <option value="FEMALE">Perempuan</option>
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      value={row.phone ?? ""}
                      onChange={(e) => updateRow(idx, { phone: e.target.value })}
                      className="w-28 rounded border bg-background px-2 py-1"
                      placeholder="08..."
                    />
                  </td>
                  <td className="p-2">
                    <div className="flex gap-1">
                      <input
                        value={row.employeeId ?? ""}
                        onChange={(e) => updateRow(idx, { employeeId: e.target.value })}
                        className="w-20 rounded border bg-background px-2 py-1"
                        placeholder="EMP"
                      />
                      <input
                        value={row.department ?? ""}
                        onChange={(e) => updateRow(idx, { department: e.target.value })}
                        className="w-24 rounded border bg-background px-2 py-1"
                        placeholder="Dept"
                      />
                    </div>
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="text-red-500 hover:text-red-700"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Results */}
      {batchResult && (
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              Hasil Proses Batch: {batchResult.succeeded} Berhasil, {batchResult.failed} Gagal
              (Total {batchResult.total})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/laboratory/queue"
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Buka Antrian Lab →
              </Link>
              <Link
                href="/dashboard/orders"
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                Lihat Order &amp; Kasir
              </Link>
              <Link
                href="/dashboard/patients"
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                Daftar Pasien
              </Link>
              <Link
                href="/dashboard/billing/batch-invoices"
                className="text-xs font-semibold text-primary underline ml-1"
              >
                Invoice Batch →
              </Link>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/50 uppercase text-muted-foreground">
                <tr>
                  <th className="p-2">Baris</th>
                  <th className="p-2">NIK</th>
                  <th className="p-2">Nama</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">MRN</th>
                  <th className="p-2">No. Visit</th>
                  <th className="p-2">No. Order</th>
                  <th className="p-2">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {batchResult.results.map((r) => (
                  <tr key={`${r.row}-${r.nik}`}>
                    <td className="p-2">{r.row}</td>
                    <td className="p-2">{r.nik}</td>
                    <td className="p-2 font-medium">{r.name}</td>
                    <td className="p-2">
                      {r.status === "OK" ? (
                        <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> OK
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <XCircle className="h-3.5 w-3.5" /> Gagal
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      {r.mrn ? (
                        <Link
                          href={`/dashboard/patients?search=${encodeURIComponent(r.mrn)}`}
                          className="text-primary underline"
                        >
                          {r.mrn}
                        </Link>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="p-2">{r.visitNumber ?? "-"}</td>
                    <td className="p-2">
                      {r.orderId ? (
                        <Link
                          href={`/dashboard/orders/${r.orderId}`}
                          className="text-primary underline"
                        >
                          {r.orderNumber}
                        </Link>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className={`p-2 ${r.error ? "text-red-600" : "text-green-700 font-medium"}`}>
                      {r.error ?? "Siap sampling di Antrian Lab"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function McuBatchPage() {
  return (
    <RoleGuard
      allowedRoles={[
        "SUPER_ADMIN",
        "ADMIN",
        "OWNER",
        "MANAGER",
        "CS",
        "MARKETING",
        "KASIR",
      ]}
    >
      <McuBatchContent />
    </RoleGuard>
  );
}
