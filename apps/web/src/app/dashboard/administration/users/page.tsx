"use client";

import { useState, useEffect, useCallback } from "react";
import { UserPlus, Search, Trash2, Pencil, ChevronLeft, ChevronRight, X } from "lucide-react";
import { apiClient } from "@/lib/api";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

const ROLES = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "OWNER", label: "Owner" },
  { value: "MANAGER", label: "Manager" },
  { value: "ADMIN", label: "Admin" },
  { value: "KASIR", label: "Kasir" },
  { value: "CS", label: "Customer Service" },
  { value: "SAMPLING", label: "Sampling" },
  { value: "ANALIS", label: "Analis" },
  { value: "DOKTER", label: "Dokter" },
  { value: "MARKETING", label: "Marketing" },
  { value: "KLINIK_PARTNER", label: "Klinik Partner" },
];

interface User {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: string;
  deletedAt: string | null;
}

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({ email: "", name: "", password: "", role: "KASIR" });
  const [formError, setFormError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const PAGE_SIZE = 20;

  const userFormTrapRef = useFocusTrap(showForm, () => setShowForm(false));

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.getUsers({ page, limit: PAGE_SIZE, search: search || undefined, role: roleFilter || undefined });
      const envelope = (res?.data ?? res) as any;
      let raw: unknown[] = [];
      let meta = { total: 0, page: 1, limit: PAGE_SIZE };

      if (envelope && typeof envelope === "object") {
        if ("data" in envelope) {
          const inner = (envelope as { data: unknown }).data;
          raw = Array.isArray(inner) ? inner : [];
        } else if (Array.isArray(envelope)) {
          raw = envelope;
        }
        if ("meta" in envelope) {
          const m = (envelope as { meta: unknown }).meta as Record<string, unknown>;
          meta = {
            total: Number(m.total) || 0,
            page: Number(m.page) || 1,
            limit: Number(m.limit) || PAGE_SIZE,
          };
        }
      } else if (Array.isArray(envelope)) {
        raw = envelope;
      }

      setUsers(raw as User[]);
      setTotal(meta.total);
      setTotalPages(Math.ceil(meta.total / PAGE_SIZE) || 1);
    } catch {
      setUsers([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, page]);

  useEffect(() => {
    const t = setTimeout(loadUsers, 300);
    return () => clearTimeout(t);
  }, [loadUsers]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [search, roleFilter]);

  const isFormValid = (() => {
    if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return false;
    if (!editingUser && (!formData.password || formData.password.length < 8)) return false;
    if (!formData.role) return false;
    return true;
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      if (editingUser) {
        const payload: any = { name: formData.name, role: formData.role };
        if (formData.password) payload.password = formData.password;
        await apiClient.updateUser(editingUser.id, payload);
      } else {
        await apiClient.createUser({
          email: formData.email,
          name: formData.name,
          password: formData.password,
          role: formData.role,
        });
      }
      setShowForm(false);
      setEditingUser(null);
      setFormData({ email: "", name: "", password: "", role: "KASIR" });
      loadUsers();
    } catch (err: any) {
      setFormError(err?.message || "Gagal menyimpan user");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (user: User) => {
    setEditingUser(user);
    setFormData({ email: user.email, name: user.name || "", password: "", role: user.role });
    setShowForm(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const user = deleteTarget;
    setDeleteTarget(null);
    setDeleteError("");
    try {
      await apiClient.delete(`/api/v1/users/${user.id}`);
      loadUsers();
    } catch {
      setDeleteError("Gagal menghapus user");
    }
  };

  const openCreate = () => {
    setEditingUser(null);
    setFormData({ email: "", name: "", password: "", role: "KASIR" });
    setFormError("");
    setShowForm(true);
  };

  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "OWNER", "ADMIN"]}>
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Kelola User
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tambah, edit, dan kelola akses pengguna sistem.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-[color,background-color,border-color,box-shadow,transform,opacity] hover:bg-brand-dark hover:shadow-md active:scale-[0.98]"
        >
          <UserPlus className="h-4 w-4" />
          Tambah User
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari email atau nama..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-card pl-10 pr-4 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-10 rounded-xl border border-border bg-card px-3 text-sm text-slate-700 dark:text-slate-300"
        >
          <option value="">Semua Role</option>
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>

      {/* Delete Error Toast */}
      {deleteError && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600 dark:bg-red-900/20 dark:text-red-400 flex items-center justify-between">
          <span>{deleteError}</span>
          <button onClick={() => setDeleteError("")} className="relative touch-target ml-4 text-red-400 hover:text-red-600 font-medium p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-800/50">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-border bg-card shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-slate-500">Email</th>
              <th className="px-4 py-3 text-left font-medium text-slate-500">Nama</th>
              <th className="px-4 py-3 text-left font-medium text-slate-500">Role</th>
              <th className="px-4 py-3 text-left font-medium text-slate-500">Status</th>
              <th className="px-4 py-3 text-right font-medium text-slate-500">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Memuat...</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Tidak ada user ditemukan</td></tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 even:bg-slate-50/50 dark:even:bg-slate-900/30 even:bg-slate-50/50 dark:even:bg-slate-900/30">
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{user.email}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{user.name || "—"}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                      {ROLES.find((r) => r.value === user.role)?.label || user.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-lg px-2 py-0.5 text-xs font-medium ${user.deletedAt ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"}`}>
                      {user.deletedAt ? "Nonaktif" : "Aktif"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => handleEdit(user)} className="mr-2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => setDeleteTarget(user)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {!loading && total > 0 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Halaman {page} dari {totalPages} ({total} user)
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="flex h-9 items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-slate-700 transition-[color,background-color,border-color,box-shadow,transform,opacity] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Sebelumnya
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="flex h-9 items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-slate-700 transition-[color,background-color,border-color,box-shadow,transform,opacity] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowForm(false)} />
          <div ref={userFormTrapRef} role="dialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingUser ? "Edit User" : "Tambah User"}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{formError}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="users-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Email *</label>
                <input
                  id="users-email"
                  type="email"
                  required
                  disabled={!!editingUser}
                  value={formData.email}
                  onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                  className="w-full rounded-xl border border-border px-3 py-2 text-sm disabled:opacity-50 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="users-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Nama</label>
                <input
                  id="users-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-border px-3 py-2 text-sm dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="users-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password {editingUser ? "(kosongkan jika tidak diubah)" : "*"}
                </label>
                <input
                  id="users-password"
                  type="password"
                  required={!editingUser}
                  value={formData.password}
                  onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
                  className="w-full rounded-xl border border-border px-3 py-2 text-sm dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="users-role" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Role *</label>
                <select
                  id="users-role"
                  required
                  value={formData.role}
                  onChange={(e) => setFormData((p) => ({ ...p, role: e.target.value }))}
                  className="w-full rounded-xl border border-border px-3 py-2 text-sm dark:bg-slate-800 dark:text-white"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !isFormValid}
                  className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Hapus User"
        description={`Hapus user ${deleteTarget?.name || deleteTarget?.email}?`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
    </RoleGuard>
  );
}
