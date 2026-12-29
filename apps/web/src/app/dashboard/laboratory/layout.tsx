"use client";

import { usePathname } from "next/navigation";
import { LabNavTabs } from "@/components/laboratory/lab-nav-tabs";
import type { LabRole } from "@/components/laboratory/lab-nav-tabs";
import { useAuth } from "@/lib/auth-context";

/** Valid lab roles that map to LabNavTabs visibility */
const VALID_LAB_ROLES: LabRole[] = [
  "ADMIN",
  "SUPER_ADMIN",
  "SAMPLING",
  "ANALIS",
  "DOKTER",
  "OWNER",
  "MANAGER",
];

export default function LaboratoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const rawRole = user?.role ?? "";
  const isLabRole = VALID_LAB_ROLES.includes(rawRole as LabRole);
  const isStandalonePage =
    pathname.startsWith("/dashboard/laboratory/history") ||
    pathname.startsWith("/dashboard/laboratory/reagents");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {isStandalonePage && !isLabRole
            ? "Riwayat & Cetak Hasil"
            : "Laboratorium"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isStandalonePage && !isLabRole
            ? "Daftar pemeriksaan laboratorium yang selesai dan siap dicetak."
            : "Kelola antrian laboratorium, input hasil, verifikasi, dan approval."}
        </p>
      </div>

      {/* Sub-navigation tabs — only show for actual lab roles, never fall back non-lab roles to ANALIS */}
      {isLabRole && <LabNavTabs userRole={rawRole as LabRole} />}

      {/* Page content rendered inside a Bento Grid-ready container */}
      <section className="min-h-[60vh]">{children}</section>
    </div>
  );
}
