"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  ClipboardList,
  FlaskConical,
  ShieldCheck,
  BarChart3,
  TestTube,
  ClipboardCheck,
  Upload,
  AlertTriangle,
  Activity,
} from "lucide-react";

export type LabRole =
  | "ADMIN"
  | "SUPER_ADMIN"
  | "SAMPLING"
  | "ANALIS"
  | "DOKTER"
  | "OWNER"
  | "MANAGER";

export interface LabTab {
  id: string;
  label: string;
  href: string;
  icon: React.ElementType;
  /** Roles that can see this tab */
  allowedRoles: LabRole[];
}

const LAB_TABS: LabTab[] = [
  {
    id: "queue",
    label: "Antrian",
    href: "/dashboard/laboratory/queue",
    icon: ClipboardList,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "SAMPLING", "ANALIS", "DOKTER"],
  },
  {
    id: "specimens",
    label: "Spesimen",
    href: "/dashboard/laboratory/specimens",
    icon: TestTube,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "SAMPLING", "ANALIS"],
  },
  {
    id: "results",
    label: "Hasil",
    href: "/dashboard/laboratory/results",
    icon: FlaskConical,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "ANALIS"],
  },
  {
    id: "analyzer",
    label: "Impor Hasil Alat",
    href: "/dashboard/laboratory/analyzer",
    icon: Upload,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "ANALIS"],
  },
  {
    id: "critical-values",
    label: "Nilai Kritis",
    href: "/dashboard/laboratory/critical-values",
    icon: AlertTriangle,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "DOKTER", "ANALIS"],
  },
  {
    id: "verification",
    label: "Verifikasi",
    href: "/dashboard/laboratory/verification",
    icon: ClipboardCheck,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "ANALIS"],
  },
  {
    id: "qc",
    label: "QC",
    href: "/dashboard/laboratory/qc",
    icon: Activity,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "ANALIS"],
  },
  {
    id: "approval",
    label: "Validasi Dokter",
    href: "/dashboard/laboratory/approval",
    icon: ShieldCheck,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "DOKTER"],
  },
  {
    id: "lab-dashboard",
    label: "Dashboard",
    href: "/dashboard/laboratory/lab-dashboard",
    icon: BarChart3,
    allowedRoles: ["ADMIN", "SUPER_ADMIN", "OWNER", "MANAGER"],
  },
];

interface LabNavTabsProps {
  /** Current user role — determines which tabs are visible */
  userRole?: LabRole;
}

export function LabNavTabs({ userRole = "ADMIN" }: LabNavTabsProps) {
  const pathname = usePathname();

  const visibleTabs = LAB_TABS.filter((tab) =>
    tab.allowedRoles.includes(userRole)
  );

  return (
    <nav
      aria-label="Navigasi laboratorium"
      className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-sm"
    >
      {visibleTabs.map((tab) => {
        const Icon = tab.icon;
        const isActive =
          pathname === tab.href || pathname.startsWith(`${tab.href}/`);

        return (
          <Link
            key={tab.id}
            href={tab.href}
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap rounded-lg border-2 px-3 py-2 text-xs font-medium transition-colors xl:px-3.5 xl:text-sm",
              isActive
                ? "border-border bg-brand font-semibold text-brand-foreground"
                : "border-transparent text-muted-foreground hover:bg-brand/10 hover:text-brand"
            )}
            aria-current={isActive ? "page" : undefined}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
