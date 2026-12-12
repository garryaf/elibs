"use client";

import { cn } from "@/lib/utils";

export type OrderPriority = "ROUTINE" | "URGENT" | "CITO";

interface PriorityBadgeProps {
  priority: OrderPriority | string | null | undefined;
  className?: string;
}

const PRIORITY_CONFIG: Record<OrderPriority, { label: string; className: string }> = {
  ROUTINE: {
    label: "Routine",
    className: "bg-gray-200 text-neutral-950",
  },
  URGENT: {
    label: "Urgent",
    className: "bg-amber-400 text-neutral-950",
  },
  CITO: {
    label: "CITO",
    className: "bg-red-600 text-white",
  },
};

/**
 * PriorityBadge — color-coded indicator for order priority.
 * ROUTINE = gray, URGENT = amber, CITO = red
 */
export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  if (!priority) return null;

  const config = PRIORITY_CONFIG[priority as OrderPriority];
  if (!config) return null;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border-2 border-border px-2 py-0.5 text-xs font-bold uppercase",
        config.className,
        className
      )}
    >
      {config.label}
    </span>
  );
}
