"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Download,
  Users,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Search,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { apiClient } from "@/lib/api";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";

interface McuSummaryResponse {
  summary: {
    totalParticipants: number;
    completedOrders: number;
    inProgressOrders: number;
    fitCount: number;
    attentionCount: number;
    fitRate: number;
  };
  topAbnormalTests: {
    testName: string;
    total: number;
    abnormalCount: number;
    criticalCount: number;
    abnormalRate: number;
  }[];
  departmentBreakdown: {
    department: string;
    total: number;
    fitCount: number;
    attentionCount: number;
  }[];
  participants: {
    orderId: string;
    orderNumber: string;
    mrn: string;
    patientName: string;
    company: string;
    department: string;
    employeeId: string | null;
    status: string;
    fitStatus: "FIT" | "PERLU_EVALUASI" | "PROSES";
    hasCritical: boolean;
    abnormalTests: string[];
    createdAt: string;
  }[];
}

interface InsuranceOption {
  id: string;
  name: string;
}

function McuSummaryContent() {
  const [companyName, setCompanyName] = useState("");
  const [insuranceId, setInsuranceId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: insurances } = useQuery<InsuranceOption[]>({
    queryKey: ["mcu-summary-insurances"],
    queryFn: async () => {
      const res = await apiClient.get<InsuranceOption[] | { data: InsuranceOption[] }>(
        "/api/v1/master/insurances"
      );
      return Array.isArray(res) ? res : res?.data ?? [];
    },
  });

  const { data, isLoading } = useQuery<McuSummaryResponse>({
    queryKey: ["mcu-company-summary", companyName, insuranceId, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (companyName.trim()) params.set("companyName", companyName.trim());
      if (insuranceId) params.set("insuranceId", insuranceId);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const qs = params.toString();
      return apiClient.get<McuSummaryResponse>(
        `/api/v1/mcu/company-summary${qs ? `?${qs}` : ""}`
      );
    },
  });

  const summary = data?.summary;
  const participants = data?.participants ?? [];

  const handleExportCsv = () => {
    const header = [
      "No Order",
      "MRN",
      "Nama Karyawan",
      "NIK Karyawan",
      "Perusahaan",
      "Departemen",
      "Status Order",
      "Kesimpulan Fit",
      "Temuan Abnormal",
    ].join(",");
    const rows = participants.map((p) =>
      [
        p.orderNumber,
        p.mrn,
        `"${p.patientName.replace(/"/g, '""')}"`,
        p.employeeId ?? "",
        `"${p.company.replace(/"/g, '""')}"`,
        `"${p.department.replace(/"/g, '""')}"`,
        p.status,
        p.fitStatus,
        `"${p.abnormalTests.join("; ").replace(/"/g, '""')}"`,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rekap-mcu-perusahaan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Building2 className="h-6 w-6 text-primary" />
            Rekap Kesehatan MCU Perusahaan (HRD)
          </h1>
          <p className="text-sm text-muted-foreground">
            Ringkasan hasil MCU massal per perusahaan & departemen: rasio Fit vs Perlu Evaluasi dan temuan abnormal terbanyak.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={participants.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Export Rekap HRD (CSV)
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4 md:grid-cols-4">
        <div>
          <label htmlFor="mcu-summary-companyName" className="mb-1 block text-xs font-medium text-muted-foreground">
            Nama Perusahaan
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              id="mcu-summary-companyName"
              type="text"
              placeholder="Cari nama PT / instansi..."
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>
        <div>
          <label htmlFor="mcu-summary-insuranceId" className="mb-1 block text-xs font-medium text-muted-foreground">
            Penjamin Korporat
          </label>
          <select
            id="mcu-summary-insuranceId"
            value={insuranceId}
            onChange={(e) => setInsuranceId(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="">Semua Penjamin</option>
            {(insurances ?? []).map((ins) => (
              <option key={ins.id} value={ins.id}>
                {ins.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mcu-summary-dateFrom" className="mb-1 block text-xs font-medium text-muted-foreground">
            Dari Tanggal
          </label>
          <input
            id="mcu-summary-dateFrom"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="mcu-summary-dateTo" className="mb-1 block text-xs font-medium text-muted-foreground">
            Sampai Tanggal
          </label>
          <input
            id="mcu-summary-dateTo"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Total Peserta MCU</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold">{summary?.totalParticipants ?? 0}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            Selesai validasi: {summary?.completedOrders ?? 0}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Status Fit (Normal)</span>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-green-600">
            {summary?.fitCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Fit Rate: {summary?.fitRate ?? 0}% dari selesai
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Perlu Evaluasi Medis</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {summary?.attentionCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Memiliki &ge; 1 hasil di luar rujukan
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Masih Dalam Proses</span>
            <Clock className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600">
            {summary?.inProgressOrders ?? 0}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Menunggu sampling/analisis/validasi
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold">
            Top Parameter Abnormal / Kritis
          </h2>
          {(data?.topAbnormalTests ?? []).length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
              Belum ada temuan abnormal pada filter ini.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.topAbnormalTests ?? []} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis dataKey="testName" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="abnormalCount" name="Abnormal" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="criticalCount" name="Kritis" fill="#ef4444" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold">
            Rekap Fit vs Perlu Evaluasi per Departemen
          </h2>
          {(data?.departmentBreakdown ?? []).length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
              Belum ada data departemen pada filter ini.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.departmentBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="fitCount" name="Fit" stackId="a" fill="#16a34a" />
                  <Bar dataKey="attentionCount" name="Perlu Evaluasi" stackId="a" fill="#f59e0b" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Participant Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Peserta / MRN</th>
              <th className="p-3">Perusahaan / Dept</th>
              <th className="p-3">No. Order</th>
              <th className="p-3">Kesimpulan</th>
              <th className="p-3">Temuan Abnormal</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Memuat analitik MCU perusahaan...
                </td>
              </tr>
            )}
            {!isLoading && participants.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Belum ada data MCU massal pada filter ini.
                </td>
              </tr>
            )}
            {participants.map((p) => (
              <tr key={p.orderId} className="hover:bg-muted/30">
                <td className="p-3">
                  <div className="font-medium">{p.patientName}</div>
                  <div className="text-xs text-muted-foreground">
                    MRN: {p.mrn} {p.employeeId ? `• ${p.employeeId}` : ""}
                  </div>
                </td>
                <td className="p-3">
                  <div className="font-medium">{p.company}</div>
                  <div className="text-xs text-muted-foreground">{p.department}</div>
                </td>
                <td className="p-3">
                  <Link
                    href={`/dashboard/orders/${p.orderId}`}
                    className="font-medium text-primary underline"
                  >
                    {p.orderNumber}
                  </Link>
                  <div className="text-xs text-muted-foreground">{p.status}</div>
                </td>
                <td className="p-3">
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      p.fitStatus === "FIT"
                        ? "bg-green-100 text-green-800"
                        : p.fitStatus === "PERLU_EVALUASI"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-700"
                    )}
                  >
                    {p.fitStatus === "FIT"
                      ? "Fit"
                      : p.fitStatus === "PERLU_EVALUASI"
                        ? "Perlu Evaluasi"
                        : "Dalam Proses"}
                  </span>
                </td>
                <td className="p-3 text-xs text-muted-foreground">
                  {p.abnormalTests.length > 0 ? p.abnormalTests.join(", ") : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function McuSummaryPage() {
  return (
    <RoleGuard
      allowedRoles={[
        "SUPER_ADMIN",
        "ADMIN",
        "OWNER",
        "MANAGER",
        "MARKETING",
        "DOKTER",
        "CS",
      ]}
    >
      <McuSummaryContent />
    </RoleGuard>
  );
}
