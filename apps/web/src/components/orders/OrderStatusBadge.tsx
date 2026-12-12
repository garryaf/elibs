import { cn } from "@/lib/utils";
import type { OrderStatus } from "@/types/order";

// Neo-brutalism: flat saturated fills, identical in light and dark mode.
const STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; dot: string; bg: string; text: string }
> = {
  PENDING_PAYMENT: {
    label: "Belum Bayar",
    dot: "bg-current",
    bg: "bg-amber-400",
    text: "text-neutral-950",
  },
  PAYMENT_OVERDUE: {
    label: "Jatuh Tempo",
    dot: "bg-current",
    bg: "bg-orange-400",
    text: "text-neutral-950",
  },
  DEPOSIT_RECEIVED: {
    label: "Deposit Diterima",
    dot: "bg-current",
    bg: "bg-cyan-300",
    text: "text-neutral-950",
  },
  PAID: {
    label: "Lunas",
    dot: "bg-current",
    bg: "bg-blue-400",
    text: "text-neutral-950",
  },
  SAMPLE_COLLECTED: {
    label: "Sampel Diterima",
    dot: "bg-current",
    bg: "bg-indigo-300",
    text: "text-neutral-950",
  },
  IN_ANALYSIS: {
    label: "Analisa",
    dot: "bg-current animate-pulse",
    bg: "bg-violet-300",
    text: "text-neutral-950",
  },
  VERIFIED: {
    label: "Terverifikasi",
    dot: "bg-current",
    bg: "bg-teal-300",
    text: "text-neutral-950",
  },
  APPROVED: {
    label: "Selesai",
    dot: "bg-current",
    bg: "bg-brand",
    text: "text-brand-foreground",
  },
  NOTIFIED: {
    label: "Terkirim",
    dot: "bg-current",
    bg: "bg-green-400",
    text: "text-neutral-950",
  },
  CANCELLED: {
    label: "Dibatalkan",
    dot: "bg-current",
    bg: "bg-red-600",
    text: "text-white",
  },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border-2 border-border px-2.5 py-1 text-xs font-semibold",
        cfg.bg,
        cfg.text
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}
