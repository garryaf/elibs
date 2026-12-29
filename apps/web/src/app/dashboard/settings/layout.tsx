"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Mail,
  Bell,
  FlaskConical,
  MessageCircle,
  Palette,
  Shield,
  Share2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { RoleGuard } from "@/components/guards/RoleGuard";

const settingsNav = [
  {
    label: "Umum",
    href: "/dashboard/settings/general",
    icon: Building2,
    description: "Konfigurasi sistem umum",
  },
  {
    label: "SMTP",
    href: "/dashboard/settings/smtp",
    icon: Mail,
    description: "Konfigurasi email server",
  },
  {
    label: "Notifikasi",
    href: "/dashboard/settings/notifications",
    icon: Bell,
    description: "Preferensi notifikasi",
  },
  {
    label: "Laboratorium",
    href: "/dashboard/settings/laboratory",
    icon: FlaskConical,
    description: "Pengaturan laboratorium",
  },
  {
    label: "WhatsApp",
    href: "/dashboard/settings/whatsapp",
    icon: MessageCircle,
    description: "Integrasi WhatsApp",
  },
  {
    label: "Tampilan",
    href: "/dashboard/settings/appearance",
    icon: Palette,
    description: "Tema & tampilan",
  },
  {
    label: "Audit",
    href: "/dashboard/settings/audit",
    icon: Shield,
    description: "Retensi & arsip audit log",
  },
  {
    label: "SATUSEHAT",
    href: "/dashboard/settings/satusehat",
    icon: Share2,
    description: "Integrasi Kemenkes FHIR",
  },
];

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const isSatusehatPage = pathname.startsWith("/dashboard/settings/satusehat");
  const isSettingsAdmin =
    user?.role === "SUPER_ADMIN" || user?.role === "ADMIN";

  // Non-admin roles (DOKTER/ANALIS/OWNER/MANAGER) may only view SATUSEHAT sync status, never the Settings sidebar
  if (isSatusehatPage && !isSettingsAdmin) {
    return (
      <RoleGuard
        allowedRoles={["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "DOKTER", "ANALIS"]}
      >
        <div className="min-w-0 flex-1">{children}</div>
      </RoleGuard>
    );
  }

  return (
    <RoleGuard allowedRoles={["SUPER_ADMIN", "ADMIN"]}>
      <div className="space-y-6">
        {/* Page Header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Pengaturan
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Kelola konfigurasi dan preferensi sistem
          </p>
        </div>

        <div className="flex flex-col gap-6 lg:flex-row">
          {/* Sidebar Navigation */}
          <nav className="w-full shrink-0 self-start rounded-xl border border-border bg-card p-1 shadow-sm lg:w-60">
            <ul className="space-y-1">
              {settingsNav.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/");

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`flex items-center gap-3 rounded-lg border-2 px-3 py-2.5 text-sm transition-colors ${
                        isActive
                          ? "border-border bg-brand text-brand-foreground"
                          : "border-transparent text-slate-600 hover:bg-brand/10 hover:text-brand dark:text-slate-400 dark:hover:text-brand"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="block font-semibold">{item.label}</span>
                        <span className={`block text-xs truncate ${
                          isActive
                            ? "text-brand-foreground"
                            : "text-slate-500"
                        }`}>
                          {item.description}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Content Area */}
          <div className="min-w-0 flex-1">
            {children}
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}
