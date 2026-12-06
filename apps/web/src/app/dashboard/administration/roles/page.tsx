"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Search, Lock, Check, X } from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { cn } from "@/lib/utils";

interface PermissionItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  resource: string;
  action: string;
}

interface RolesMatrixResponse {
  roles: string[];
  permissions: PermissionItem[];
  matrix: Record<string, Record<string, boolean>>;
}

function RolesMatrixContent() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [resourceFilter, setResourceFilter] = useState("ALL");

  const canEdit = user?.role === "SUPER_ADMIN" || user?.role === "ADMIN";

  const { data, isLoading } = useQuery<RolesMatrixResponse>({
    queryKey: ["roles-matrix"],
    queryFn: async () =>
      apiClient.get<RolesMatrixResponse>("/api/v1/users/roles-matrix"),
  });

  const toggleMutation = useMutation({
    mutationFn: async (payload: {
      role: string;
      permissionId: string;
      isGranted: boolean;
    }) => apiClient.put("/api/v1/users/roles-matrix", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["roles-matrix"] });
    },
  });

  const resources = useMemo(() => {
    const set = new Set((data?.permissions ?? []).map((p) => p.resource));
    return ["ALL", ...Array.from(set).sort()];
  }, [data?.permissions]);

  const filteredPermissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.permissions ?? []).filter((p) => {
      if (resourceFilter !== "ALL" && p.resource !== resourceFilter) return false;
      if (
        q &&
        !p.code.toLowerCase().includes(q) &&
        !p.name.toLowerCase().includes(q) &&
        !p.resource.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.permissions, resourceFilter, search]);

  const roles = data?.roles ?? [];

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldCheck className="h-6 w-6 text-primary" />
          Matriks Role &amp; Hak Akses (RBAC)
        </h1>
        <p className="text-sm text-muted-foreground">
          Kelola izin granular per role di eLIS. Perubahan hak akses langsung berlaku pada endpoint yang dijaga PermissionGuard.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Cari kode permission (misal: orders:read, lab:verify)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={resourceFilter}
          onChange={(e) => setResourceFilter(e.target.value)}
          className="rounded-lg border bg-background px-3 py-2 text-sm"
        >
          {resources.map((r) => (
            <option key={r} value={r}>
              {r === "ALL" ? "Semua Modul" : r}
            </option>
          ))}
        </select>
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-muted/50 uppercase text-muted-foreground">
            <tr>
              <th className="sticky left-0 z-10 bg-muted/95 p-3 min-w-[220px]">
                Permission / Modul
              </th>
              {roles.map((r) => (
                <th key={r} className="p-2 text-center whitespace-nowrap">
                  {r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={roles.length + 1} className="p-8 text-center text-muted-foreground">
                  Memuat matriks role &amp; hak akses...
                </td>
              </tr>
            )}
            {!isLoading && filteredPermissions.length === 0 && (
              <tr>
                <td colSpan={roles.length + 1} className="p-8 text-center text-muted-foreground">
                  Tidak ada permission yang cocok.
                </td>
              </tr>
            )}
            {filteredPermissions.map((perm) => (
              <tr key={perm.id} className="hover:bg-muted/30">
                <td className="sticky left-0 z-10 bg-card p-3 border-r">
                  <div className="font-mono font-semibold text-foreground">
                    {perm.code}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {perm.name} ({perm.resource})
                  </div>
                </td>
                {roles.map((role) => {
                  const isSuperAdmin = role === "SUPER_ADMIN";
                  const granted =
                    isSuperAdmin || Boolean(data?.matrix?.[role]?.[perm.id]);

                  return (
                    <td key={role} className="p-2 text-center">
                      {isSuperAdmin ? (
                        <span
                          title="SUPER_ADMIN selalu memiliki semua izin"
                          className="inline-flex h-6 w-6 items-center justify-center rounded bg-primary/10 text-primary"
                        >
                          <Lock className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canEdit || toggleMutation.isPending}
                          onClick={() =>
                            toggleMutation.mutate({
                              role,
                              permissionId: perm.id,
                              isGranted: !granted,
                            })
                          }
                          title={
                            canEdit
                              ? `${granted ? "Cabut" : "Berikan"} ${perm.code} untuk ${role}`
                              : "Hanya ADMIN/SUPER_ADMIN yang dapat mengubah"
                          }
                          className={cn(
                            "inline-flex h-6 w-6 items-center justify-center rounded border transition",
                            granted
                              ? "border-green-300 bg-green-100 text-green-700 hover:bg-green-200"
                              : "border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100",
                            !canEdit && "cursor-default opacity-80"
                          )}
                        >
                          {granted ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <X className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function RolesMatrixPage() {
  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER"]}>
      <RolesMatrixContent />
    </RoleGuard>
  );
}
