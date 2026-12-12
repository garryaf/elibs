"use client";

import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { apiClient } from "@/lib/api";

export default function SmtpSettingsPage() {
  const [config, setConfig] = useState({
    host: "",
    port: 587,
    secure: false,
    user: "",
    pass: "",
    senderName: "eLIS Laboratory",
    senderEmail: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testEmail, setTestEmail] = useState("garry.afril@gmail.com");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    apiClient
      .get<{ success: boolean; data: typeof config }>("/api/v1/settings/smtp")
      .then((res) => {
        const data = (res?.data ?? res) as Record<string, unknown>;
        if (data && typeof data === "object") {
          setConfig({
            host: String(data.host || ""),
            port: Number(data.port) || 587,
            secure: Boolean(data.secure),
            user: String(data.user || ""),
            pass: String(data.pass || ""),
            senderName: String(data.senderName || "eLIS Laboratory"),
            senderEmail: String(data.senderEmail || ""),
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await apiClient.put("/api/v1/settings/smtp", config);
      setMessage({ type: "success", text: "Konfigurasi SMTP berhasil disimpan" });
    } catch {
      setMessage({ type: "error", text: "Gagal menyimpan konfigurasi" });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const res = await apiClient.post<{ success: boolean; data: { success: boolean; message: string } }>(
        "/api/v1/settings/smtp/test",
        { email: testEmail }
      );
      const result = (res?.data ?? res) as { success?: boolean; message?: string };
      if (result.success) {
        setMessage({ type: "success", text: result.message || "Email test berhasil dikirim!" });
      } else {
        setMessage({ type: "error", text: result.message || "Gagal mengirim email test" });
      }
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setMessage({ type: "error", text: apiErr.message || "Gagal mengirim email test" });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-xl space-y-6">
        <div className="space-y-2">
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
          <div className="h-4 w-72 animate-pulse rounded bg-muted" />
        </div>
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-muted" />
              <div className="h-10 w-full animate-pulse rounded-xl bg-muted" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const inputCls =
    "w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100";

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Konfigurasi SMTP</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Pengaturan server email untuk pengiriman hasil laboratorium.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-lg px-4 py-3 text-sm ${
            message.type === "success"
              ? "bg-brand/10 text-brand dark:bg-brand-light dark:text-brand"
              : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="smtp-host" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">SMTP Host</label>
            <input id="smtp-host" type="text" value={config.host} onChange={(e) => setConfig({ ...config, host: e.target.value })} placeholder="smtp.gmail.com" className={inputCls} />
          </div>
          <div>
            <label htmlFor="smtp-port" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Port</label>
            <input id="smtp-port" type="number" value={config.port} onChange={(e) => setConfig({ ...config, port: Number(e.target.value) })} placeholder="587" className={inputCls} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="smtp-user" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Username</label>
            <input id="smtp-user" type="text" value={config.user} onChange={(e) => setConfig({ ...config, user: e.target.value })} placeholder="user@gmail.com" className={inputCls} />
          </div>
          <div>
            <label htmlFor="smtp-pass" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Password</label>
            <input id="smtp-pass" type="password" value={config.pass} onChange={(e) => setConfig({ ...config, pass: e.target.value })} placeholder="App Password" className={inputCls} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="smtp-senderName" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Nama Pengirim</label>
            <input id="smtp-senderName" type="text" value={config.senderName} onChange={(e) => setConfig({ ...config, senderName: e.target.value })} placeholder="eLIS Laboratory" className={inputCls} />
          </div>
          <div>
            <label htmlFor="smtp-senderEmail" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Email Pengirim</label>
            <input id="smtp-senderEmail" type="email" value={config.senderEmail} onChange={(e) => setConfig({ ...config, senderEmail: e.target.value })} placeholder="lab@clinic.com" className={inputCls} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="relative inline-flex cursor-pointer items-center">
            <input type="checkbox" checked={config.secure} onChange={(e) => setConfig({ ...config, secure: e.target.checked })} className="peer sr-only" />
            <div className="h-6 w-11 rounded-full border-2 border-border bg-slate-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border-2 after:border-border after:bg-card after:transition-[color,background-color,border-color,box-shadow,transform,opacity] after:content-[''] peer-checked:bg-brand peer-checked:after:translate-x-full peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring dark:bg-slate-700 dark:peer-checked:bg-brand" />
          </label>
          <span className="text-sm text-slate-700 dark:text-slate-300">Gunakan TLS/SSL (port 465)</span>
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-border pt-4">
        <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {saving ? "Menyimpan..." : "Simpan Konfigurasi"}
        </button>
      </div>

      {/* Test Email Section */}
      <div className="rounded-xl border border-border bg-slate-50 p-4 dark:bg-slate-800">
        <h4 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Kirim Email Test</h4>
        <div className="flex gap-2">
          <input type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@example.com" className={`flex-1 ${inputCls}`} />
          <button onClick={handleTest} disabled={testing} className="flex items-center gap-2 rounded-xl border border-brand/30 bg-brand/10 px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand/20 disabled:opacity-50 dark:border-brand/50 dark:bg-brand/10 dark:text-brand">
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {testing ? "Mengirim..." : "Kirim Test"}
          </button>
        </div>
      </div>
    </div>
  );
}
