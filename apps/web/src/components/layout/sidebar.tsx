"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import {
  LayoutDashboard,
  Users,
  Calendar,
  FileText,
  TestTube,
  Stethoscope,
  BarChart3,
  Shield,
  Settings,
  ChevronDown,
  UserCog,
  Database,
  FlaskConical,
  Bell,
  Receipt,
  ClipboardPlus,
  RotateCcw,
  Percent,
  Scale,
  Building2,
  ClipboardCheck,
  Share2,
  Package,
  ShieldCheck,
} from "lucide-react";

// ─── Role-based menu configuration ──────────────────────────────────────────

type RoleKey =
  | "SUPER_ADMIN"
  | "OWNER"
  | "MANAGER"
  | "ADMIN"
  | "KASIR"
  | "CS"
  | "SAMPLING"
  | "ANALIS"
  | "DOKTER"
  | "MARKETING"
  | "KLINIK_PARTNER";

interface MenuItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: RoleKey[]; // If undefined, visible to all roles
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
  defaultOpen?: boolean;
}

const menuGroups: MenuGroup[] = [
  {
    label: "UTAMA",
    defaultOpen: true,
    items: [
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { name: "Pasien", href: "/dashboard/patients", icon: Users },
      {
        name: "Pendaftaran",
        href: "/dashboard/registration",
        icon: ClipboardPlus,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS", "KLINIK_PARTNER"],
      },
      {
        name: "MCU Massal",
        href: "/dashboard/registration/mcu-batch",
        icon: Building2,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS", "MARKETING"],
      },
      {
        name: "Kunjungan",
        href: "/dashboard/visits",
        icon: Calendar,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS", "KLINIK_PARTNER"],
      },
      {
        name: "Order & Kasir",
        href: "/dashboard/orders",
        icon: FileText,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS", "KLINIK_PARTNER"],
      },
      {
        name: "Portal Partner B2B",
        href: "/dashboard/partner",
        icon: Building2,
        roles: ["KLINIK_PARTNER", "SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN"],
      },
    ],
  },
  {
    label: "LABORATORIUM",
    defaultOpen: true,
    items: [
      {
        name: "Laboratorium",
        href: "/dashboard/laboratory",
        icon: TestTube,
        roles: ["SUPER_ADMIN", "ADMIN", "SAMPLING", "ANALIS"],
      },
      {
        name: "Validasi Dokter",
        href: "/dashboard/laboratory/approval",
        icon: Stethoscope,
        // Intentional supervisory access for OWNER and MANAGER (matches backend approval-queue roles)
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "DOKTER"],
      },
      {
        name: "Riwayat & Cetak",
        href: "/dashboard/laboratory/history",
        icon: FileText,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS", "DOKTER"],
      },
      {
        name: "Inventori Reagen",
        href: "/dashboard/laboratory/reagents",
        icon: Package,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "ANALIS", "DOKTER"],
      },
    ],
  },
  {
    label: "BILLING",
    defaultOpen: false,
    items: [
      {
        name: "Invoice Batch",
        href: "/dashboard/billing/batch-invoices",
        icon: Receipt,
        roles: ["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "KASIR"],
      },
      {
        name: "Refund",
        href: "/dashboard/billing/refunds",
        icon: RotateCcw,
        roles: ["SUPER_ADMIN", "ADMIN", "KASIR"],
      },
      {
        name: "Approval Diskon",
        href: "/dashboard/approvals/discount",
        icon: Percent,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR", "CS"],
      },
      {
        name: "Rekonsiliasi Kasir",
        href: "/dashboard/billing/reconciliation",
        icon: Scale,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR"],
      },
    ],
  },
  {
    label: "ADMINISTRASI",
    defaultOpen: false,
    items: [
      {
        name: "Kelola User",
        href: "/dashboard/administration/users",
        icon: UserCog,
        roles: ["SUPER_ADMIN", "OWNER", "ADMIN"],
      },
      {
        name: "Matriks Role & Akses",
        href: "/dashboard/administration/roles",
        icon: ShieldCheck,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN"],
      },
      {
        name: "Master Data",
        href: "/dashboard/master-data",
        icon: Database,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN"],
      },
      {
        name: "Laporan",
        href: "/dashboard/reports",
        icon: BarChart3,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "KASIR"],
      },
      {
        name: "Rekap MCU Perusahaan",
        href: "/dashboard/reports/mcu-summary",
        icon: ClipboardCheck,
        roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "ADMIN", "MARKETING", "DOKTER", "CS"],
      },
      // NOTE: Notifikasi is not in USER-MANUAL Section 2.1 matrix.
      // Treated as sub-feature of administration (SUPER_ADMIN, OWNER, ADMIN only).
      {
        name: "Notifikasi",
        href: "/dashboard/administration/notifications",
        icon: Bell,
        roles: ["SUPER_ADMIN", "OWNER", "ADMIN"],
      },
      {
        name: "Audit Trail",
        href: "/dashboard/audit-trail",
        icon: Shield,
        roles: ["SUPER_ADMIN", "OWNER", "ADMIN"],
      },
      {
        name: "Pengaturan",
        href: "/dashboard/settings/general",
        icon: Settings,
        roles: ["SUPER_ADMIN", "ADMIN"],
      },
      {
        name: "SATUSEHAT FHIR",
        href: "/dashboard/settings/satusehat",
        icon: Share2,
        roles: ["SUPER_ADMIN", "ADMIN", "OWNER", "MANAGER", "DOKTER", "ANALIS"],
      },
    ],
  },
];

// ─── Sidebar Component ───────────────────────────────────────────────────────

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const userRole = (user?.role || "KASIR") as RoleKey;
  const drawerRef = useFocusTrap(!!mobileOpen, onMobileClose);

  // Track which groups are open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    menuGroups.forEach((group) => {
      initial[group.label] = group.defaultOpen ?? false;
    });
    return initial;
  });

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  // Filter items by role
  const isItemVisible = (item: MenuItem): boolean => {
    if (!item.roles) return true;
    return item.roles.includes(userRole);
  };

  // Auto-open group if it contains the active route
  const isGroupActive = (group: MenuGroup): boolean => {
    return group.items.some(
      (item) =>
        pathname === item.href ||
        (pathname.startsWith(`${item.href}/`) && item.href !== "/dashboard")
    );
  };

  const renderSidebarContent = (idPrefix: string) => (
    <>
      <nav aria-label="Menu Utama" className="flex h-full flex-col overflow-y-auto px-4 py-6">
        {menuGroups.map((group) => {
          const visibleItems = group.items.filter(isItemVisible);
          if (visibleItems.length === 0) return null;

          const isOpen = openGroups[group.label] || isGroupActive(group);
          const groupId = `${idPrefix}-nav-${group.label.toLowerCase()}`;

          return (
            <div key={group.label} className="mb-3">
              <button
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isOpen}
                aria-controls={groupId}
                className="flex w-full items-center justify-between px-2 py-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200",
                    isOpen && "rotate-180"
                  )}
                />
              </button>

              {isOpen && (
                <ul id={groupId} className="mt-1 space-y-0.5 font-medium">
                  {visibleItems.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (pathname.startsWith(`${item.href}/`) && item.href !== "/dashboard");
                    const Icon = item.icon;

                    return (
                      <li key={item.name}>
                        <Link
                          href={item.href}
                          onClick={onMobileClose}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "group flex items-center rounded-lg border-2 border-transparent px-3 py-2.5 text-foreground/80 hover:border-border hover:bg-muted hover:text-foreground transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 ease-in-out",
                            isActive &&
                              "border-border bg-brand font-semibold text-brand-foreground shadow-xs hover:bg-brand-dark hover:text-brand-foreground"
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-5 w-5 text-muted-foreground transition-colors duration-150 group-hover:text-foreground",
                              isActive && "text-brand-foreground group-hover:text-brand-foreground"
                            )}
                          />
                          <span className="ml-3 text-sm">{item.name}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
      <div className="p-4 border-t border-border text-center">
        <p className="text-xs font-medium tracking-wider text-slate-400">eLIS ENTERPRISE v1.0</p>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar - always visible on lg+ */}
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 flex-col border-r border-border bg-slate-50 pt-16 transition-colors duration-300 dark:bg-slate-950 lg:flex">
        {renderSidebarContent("desktop")}
      </aside>

      {/* Mobile sidebar overlay - visible when mobileOpen is true on <lg */}
      {mobileOpen && (
        // Dialog semantics sit on this wrapper because role="dialog" is not an allowed role on <aside>
        <div
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-sidebar-title"
          className="fixed inset-0 z-50 lg:hidden"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onMobileClose}
            aria-hidden="true"
          />
          {/* Drawer */}
          <aside className="fixed inset-y-0 left-0 z-50 w-64 flex-col border-r border-border bg-card shadow-xl overflow-y-auto">
            <h2 id="mobile-sidebar-title" className="sr-only">Menu navigasi</h2>
            {renderSidebarContent("mobile")}
          </aside>
        </div>
      )}
    </>
  );
}
