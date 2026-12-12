"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock } from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const CRITICAL_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "DOKTER", "ANALIS"]);
const TAT_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "OWNER",
  "MANAGER",
  "DOKTER",
  "ANALIS",
]);

export function ClinicalAlertBanner() {
  const { user } = useAuth();
  const role = user?.role ?? "";

  const canSeeCritical = CRITICAL_ROLES.has(role);
  const canSeeTat = TAT_ROLES.has(role);

  const { data: criticalData } = useQuery({
    queryKey: ["clinical-alert-critical"],
    enabled: canSeeCritical,
    refetchInterval: 30000,
    queryFn: async () => {
      const res = await apiClient.get<unknown[] | { data: unknown[] }>(
        "/api/v1/critical-values/unacknowledged"
      );
      if (Array.isArray(res)) return res;
      return res?.data ?? [];
    },
  });

  const { data: tatData } = useQuery<{ count: number }>({
    queryKey: ["clinical-alert-tat"],
    enabled: canSeeTat,
    refetchInterval: 30000,
    queryFn: async () => {
      return apiClient.get<{ count: number }>("/api/v1/lab/tat-alerts");
    },
  });

  const criticalCount = Array.isArray(criticalData) ? criticalData.length : 0;
  const tatCount = tatData?.count ?? 0;
  const hasAlerts = criticalCount > 0 || tatCount > 0;

  // Stays mounted while empty so screen readers announce alerts that polling inserts later.
  return (
    <div role="status" aria-live="polite" className={hasAlerts ? "mb-4 flex flex-wrap gap-2" : undefined}>
      {criticalCount > 0 && (
        <Link
          href="/dashboard/laboratory/critical-values"
          className="flex items-center gap-2 rounded-lg border border-border bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 shadow-sm hover:bg-red-100 dark:bg-red-900/30 dark:text-red-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          <span>
            {criticalCount} Nilai Kritis belum dikonfirmasi — Klik untuk tindak lanjut
          </span>
        </Link>
      )}
      {tatCount > 0 && (
        <Link
          href="/dashboard/laboratory/queue"
          className="flex items-center gap-2 rounded-lg border border-border bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 shadow-sm hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-200"
        >
          <Clock className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            {tatCount} Order melewati SLA TAT — Segera proses antrean lab
          </span>
        </Link>
      )}
    </div>
  );
}
