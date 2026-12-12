"use client";

import { cn } from "@/lib/utils";
import { AlertTriangle, Bell, CheckCircle2, ArrowUpCircle } from "lucide-react";

export type CriticalValueStatus =
  | "PENDING"
  | "NOTIFIED"
  | "ACKNOWLEDGED"
  | "ESCALATED";

interface StatusConfig {
  label: string;
  icon: React.ElementType;
  className: string;
  pulseClassName?: string;
}

const STATUS_MAP: Record<CriticalValueStatus, StatusConfig> = {
  PENDING: {
    label: "Pending",
    icon: AlertTriangle,
    className: "bg-red-600 text-white",
    pulseClassName: "animate-pulse",
  },
  NOTIFIED: {
    label: "Terkirim",
    icon: Bell,
    className: "bg-amber-400 text-neutral-950",
  },
  ACKNOWLEDGED: {
    label: "Dikonfirmasi",
    icon: CheckCircle2,
    className: "bg-green-400 text-neutral-950",
  },
  ESCALATED: {
    label: "Eskalasi",
    icon: ArrowUpCircle,
    className: "bg-purple-300 text-neutral-950",
    pulseClassName: "animate-pulse",
  },
};

interface CriticalValueBadgeProps {
  status: CriticalValueStatus;
  className?: string;
  showIcon?: boolean;
}

export function CriticalValueBadge({
  status,
  className,
  showIcon = true,
}: CriticalValueBadgeProps) {
  const config = STATUS_MAP[status];

  if (!config) {
    return null;
  }

  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border-2 border-border px-2 py-0.5 text-xs font-semibold",
        config.className,
        config.pulseClassName,
        className
      )}
    >
      {showIcon && <Icon className="h-3 w-3" />}
      {config.label}
    </span>
  );
}
