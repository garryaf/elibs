"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Share2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  PlugZap,
  Save,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";

interface SatusehatConfig {
  clinicId: string;
  clinicName: string;
  satusehatOrgId: string;
  satusehatClientId: string;
  hasClientSecret: boolean;
  satusehatEnv: "SANDBOX" | "PRODUCTION";
}

interface SatusehatStatusResponse {
  summary: {
    syncedCount: number;
    failedCount: number;
    skippedCount: number;
  };
  recentOrders: {
    id: string;
    orderNumber: string;
    status: string;
    satusehatSyncStatus: string | null;
    satusehatDiagnosticReportId: string | null;
    satusehatSyncedAt: string | null;
    satusehatLastError: string | null;
    approvedAt: string | null;
    patient: { name: string; mrn: string };
  }[];
}

function SatusehatContent() {
  const { user } = useAuth();
  const canManageConfig = user?.role === "SUPER_ADMIN" || user?.role === "ADMIN";
  const qc = useQueryClient();
  const [orgId, setOrgId] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [env, setEnv] = useState<"SANDBOX" | "PRODUCTION">("SANDBOX");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: config } = useQuery<SatusehatConfig | null>({
    queryKey: ["satusehat-config"],
    queryFn: async () => apiClient.get<SatusehatConfig | null>("/api/v1/satusehat/config"),
    enabled: canManageConfig,
  });

  useEffect(() => {
    if (config) {
      setOrgId(config.satusehatOrgId || "");
      setClientId(config.satusehatClientId || "");
      setEnv((config.satusehatEnv as "SANDBOX" | "PRODUCTION") || "SANDBOX");
    }
  }, [config]);

  const { data: statusData, isLoading: loadingStatus } =
    useQuery<SatusehatStatusResponse>({
      queryKey: ["satusehat-status"],
      queryFn: async () =>
        apiClient.get<SatusehatStatusResponse>("/api/v1/satusehat/status"),
    });

  const saveConfigMutation = useMutation({
    mutationFn: async () =>
      apiClient.put("/api/v1/satusehat/config", {
        clinicId: config?.clinicId,
        satusehatOrgId: orgId,
        satusehatClientId: clientId,
        satusehatClientSecret: clientSecret || undefined,
        satusehatEnv: env,
      }),
    onSuccess: () => {
      setClientSecret("");
      setFeedback({ type: "ok", text: "Konfigurasi SATUSEHAT berhasil disimpan." });
      qc.invalidateQueries({ queryKey: ["satusehat-config"] });
    },
    onError: (err: unknown) => {
      const apiErr = err as { message?: string };
      setFeedback({
        type: "err",
        text: apiErr?.message || "Gagal menyimpan konfigurasi.",
      });
    },
  });

  const testConnMutation = useMutation({
    mutationFn: async () =>
      apiClient.post<{ connected: boolean; environment: string; orgId: string }>(
        "/api/v1/satusehat/test-connection",
        {}
      ),
    onSuccess: (res) => {
      setFeedback({
        type: "ok",
        text: `Koneksi OAuth2 SATUSEHAT berhasil (${res.environment}, Org: ${res.orgId}).`,
      });
    },
    onError: (err: unknown) => {
      const apiErr = err as { message?: string };
      setFeedback({
        type: "err",
        text: apiErr?.message || "Koneksi OAuth2 SATUSEHAT gagal.",
      });
    },
  });

  const syncOrderMutation = useMutation({
    mutationFn: async (orderId: string) =>
      apiClient.post(`/api/v1/satusehat/sync/${orderId}`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["satusehat-status"] });
    },
  });

  const summary = statusData?.summary;

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Share2 className="h-6 w-6 text-primary" />
          Integrasi SATUSEHAT Kemenkes (FHIR R4 + LOINC)
        </h1>
        <p className="text-sm text-muted-foreground">
          Konfigurasi kredensial Organization ID / OAuth2 dan pantau sinkronisasi Encounter, ServiceRequest, Specimen, Observation, dan DiagnosticReport.
        </p>
      </div>

      {/* Config Form — only for SUPER_ADMIN / ADMIN to avoid 403 for DOKTER/ANALIS */}
      {canManageConfig && (
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Kredensial Faskes ({config?.clinicName || "Klinik Utama"})
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => testConnMutation.mutate()}
              disabled={testConnMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              <PlugZap className="h-4 w-4" />
              {testConnMutation.isPending ? "Menguji..." : "Test Koneksi OAuth2"}
            </button>
            <button
              type="button"
              onClick={() => saveConfigMutation.mutate()}
              disabled={saveConfigMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saveConfigMutation.isPending ? "Menyimpan..." : "Simpan Konfigurasi"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="satusehat-env" className="mb-1 block text-xs font-medium text-muted-foreground">
              Environment
            </label>
            <select
              id="satusehat-env"
              value={env}
              onChange={(e) => setEnv(e.target.value as "SANDBOX" | "PRODUCTION")}
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            >
              <option value="SANDBOX">SANDBOX (Staging Kemenkes)</option>
              <option value="PRODUCTION">PRODUCTION</option>
            </select>
          </div>
          <div>
            <label htmlFor="satusehat-orgId" className="mb-1 block text-xs font-medium text-muted-foreground">
              Organization ID
            </label>
            <input
              id="satusehat-orgId"
              type="text"
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              placeholder="UUID Organization ID"
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="satusehat-clientId" className="mb-1 block text-xs font-medium text-muted-foreground">
              Client ID
            </label>
            <input
              id="satusehat-clientId"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Client ID dari Portal SATUSEHAT"
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="satusehat-clientSecret" className="mb-1 block text-xs font-medium text-muted-foreground">
              Client Secret {config?.hasClientSecret ? "(Tersimpan)" : ""}
            </label>
            <input
              id="satusehat-clientSecret"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={
                config?.hasClientSecret
                  ? "Kosongkan jika tidak mengubah"
                  : "Masukkan Client Secret"
              }
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium",
              feedback.type === "ok"
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-red-200 bg-red-50 text-red-800"
            )}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>
      )}

      {/* Sync KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Tersinkronisasi (SYNCED)</div>
          <div className="mt-1 text-2xl font-bold text-green-600">
            {summary?.syncedCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Gagal (FAILED)</div>
          <div className="mt-1 text-2xl font-bold text-red-600">
            {summary?.failedCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Dilewati / Belum Konfig</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">
            {summary?.skippedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Recent Approved Orders Sync Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">No. Order</th>
              <th className="p-3">Pasien</th>
              <th className="p-3">Status Sync</th>
              <th className="p-3">DiagnosticReport ID</th>
              <th className="p-3">Catatan Error</th>
              <th className="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loadingStatus && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  Memuat log sinkronisasi...
                </td>
              </tr>
            )}
            {!loadingStatus && (statusData?.recentOrders ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  Belum ada order APPROVED/NOTIFIED.
                </td>
              </tr>
            )}
            {(statusData?.recentOrders ?? []).map((ord) => (
              <tr key={ord.id} className="hover:bg-muted/30">
                <td className="whitespace-nowrap p-3">
                  <Link
                    href={`/dashboard/orders/${ord.id}`}
                    className="font-medium text-primary underline"
                  >
                    {ord.orderNumber}
                  </Link>
                </td>
                <td className="p-3">
                  <div className="font-medium">{ord.patient.name}</div>
                  <div className="text-xs text-muted-foreground">{ord.patient.mrn}</div>
                </td>
                <td className="p-3">
                  {ord.satusehatSyncStatus === "SYNCED" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> SYNCED
                    </span>
                  ) : ord.satusehatSyncStatus === "FAILED" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                      <XCircle className="h-3.5 w-3.5" /> FAILED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {ord.satusehatSyncStatus || "BELUM SYNC"}
                    </span>
                  )}
                </td>
                <td className="p-3 font-mono text-xs">
                  {ord.satusehatDiagnosticReportId || "-"}
                </td>
                <td className="p-3 text-xs text-red-600 max-w-xs truncate">
                  {ord.satusehatLastError || "-"}
                </td>
                <td className="whitespace-nowrap p-3 text-right">
                  <button
                    type="button"
                    disabled={syncOrderMutation.isPending}
                    onClick={() => syncOrderMutation.mutate(ord.id)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {ord.satusehatSyncStatus === "SYNCED" ? "Sync Ulang" : "Kirim"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function SatusehatSettingsPage() {
  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "DOKTER", "ANALIS"]}>
      <SatusehatContent />
    </RoleGuard>
  );
}
