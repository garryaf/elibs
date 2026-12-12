"use client";

import { useState, useEffect } from "react";
import { Loader2, Sun, Moon, Monitor } from "lucide-react";
import { apiClient } from "@/lib/api";
import { applyTheme } from "@/lib/theme";

type ThemeMode = "light" | "dark" | "system";

export default function AppearanceSettingsPage() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    apiClient
      .get<Record<string, unknown>>("/api/v1/settings?prefix=appearance.")
      .then((res) => {
        const envelope = res as Record<string, unknown>;
        const data = (envelope?.data ?? envelope) as Record<string, unknown>;
        if (data && typeof data === "object") {
          const savedTheme = data["appearance.theme"] as string;
          if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
            setTheme(savedTheme);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await apiClient.put("/api/v1/settings/bulk", {
        entries: [
          { key: "appearance.theme", value: theme },
        ],
      });
      applyTheme(theme);
      setMessage({ type: "success", text: "Pengaturan tampilan berhasil disimpan" });
    } catch {
      setMessage({ type: "error", text: "Gagal menyimpan pengaturan" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-xl space-y-6">
        <div className="space-y-2">
          <div className="h-5 w-32 animate-pulse rounded bg-muted" />
          <div className="h-4 w-64 animate-pulse rounded bg-muted" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-border bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  const themeOptions: { value: ThemeMode; label: string; icon: React.ElementType; description: string }[] = [
    { value: "light", label: "Terang", icon: Sun, description: "Selalu gunakan tema terang" },
    { value: "dark", label: "Gelap", icon: Moon, description: "Selalu gunakan tema gelap" },
    { value: "system", label: "Sistem", icon: Monitor, description: "Ikuti pengaturan perangkat" },
  ];

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Tampilan</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Sesuaikan tema dan tampilan antarmuka.
        </p>
      </div>

      {message && (
        <div className={`rounded-lg px-4 py-3 text-sm ${message.type === "success" ? "bg-brand/10 text-brand dark:bg-brand-light dark:text-brand" : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"}`}>
          {message.text}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <p className="mb-3 text-sm font-medium text-slate-700 dark:text-slate-300">Tema</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              const isSelected = theme === option.value;
              return (
                <button
                  key={option.value}
                  onClick={() => setTheme(option.value)}
                  className={`flex flex-col items-center gap-2 rounded-xl border p-4 text-center transition-colors ${
                    isSelected
                      ? "border-brand bg-brand/5 ring-2 ring-brand/20 dark:border-brand dark:bg-brand/10"
                      : "border-border hover:border-slate-300 hover:bg-slate-50 dark:hover:border-slate-600 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className={`h-6 w-6 ${isSelected ? "text-brand" : "text-slate-500 dark:text-slate-400"}`} />
                  <span className={`text-sm font-medium ${isSelected ? "text-brand" : "text-slate-700 dark:text-slate-300"}`}>{option.label}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{option.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-border pt-4">
        <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {saving ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </div>
    </div>
  );
}
