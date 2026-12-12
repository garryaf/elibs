import { cn } from "@/lib/utils";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAYMENT_OVERDUE"
  | "PAID"
  | "SAMPLE_COLLECTED"
  | "IN_ANALYSIS"
  | "VERIFIED"
  | "APPROVED"
  | "NOTIFIED"
  | "CANCELLED";

interface StatusConfig {
  label: string;
  className: string;
}

// Neo-brutalism: flat saturated fills, identical in light and dark mode.
const STATUS_MAP: Record<OrderStatus, StatusConfig> = {
  PENDING_PAYMENT: {
    label: "Menunggu Bayar",
    className: "bg-amber-400 text-neutral-950",
  },
  PAYMENT_OVERDUE: {
    label: "Jatuh Tempo",
    className: "bg-orange-400 text-neutral-950",
  },
  PAID: {
    label: "Terbayar",
    className: "bg-blue-400 text-neutral-950",
  },
  SAMPLE_COLLECTED: {
    label: "Sampel Diterima",
    className: "bg-indigo-300 text-neutral-950",
  },
  IN_ANALYSIS: {
    label: "Proses Analisa",
    className: "bg-brand text-brand-foreground",
  },
  VERIFIED: {
    label: "Terverifikasi",
    className: "bg-verified text-white",
  },
  APPROVED: {
    label: "Disetujui",
    className: "bg-brand text-brand-foreground",
  },
  NOTIFIED: {
    label: "Terkirim",
    className: "bg-green-400 text-neutral-950",
  },
  CANCELLED: {
    label: "Dibatalkan",
    className: "bg-red-600 text-white",
  },
};

interface LabStatusBadgeProps {
  status: OrderStatus;
  className?: string;
}

export function LabStatusBadge({ status, className }: LabStatusBadgeProps) {
  const config = STATUS_MAP[status];

  if (!config) {
    return null;
  }

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border-2 border-border px-2 py-0.5 text-xs font-semibold",
        config.className,
        className
      )}
    >
      {config.label}
    </span>
  );
}
