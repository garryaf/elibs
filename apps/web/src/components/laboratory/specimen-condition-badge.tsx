import { cn } from "@/lib/utils";
import type { SampleCondition } from "@/services/specimens";

interface ConditionConfig {
  label: string;
  className: string;
}

const CONDITION_MAP: Record<SampleCondition, ConditionConfig> = {
  ACCEPTABLE: {
    label: "Diterima",
    className: "bg-green-400 text-neutral-950",
  },
  HEMOLYZED: {
    label: "Hemolisis",
    className: "bg-red-600 text-white",
  },
  LIPEMIC: {
    label: "Lipemik",
    className: "bg-amber-400 text-neutral-950",
  },
  CLOTTED: {
    label: "Beku",
    className: "bg-purple-300 text-neutral-950",
  },
  INSUFFICIENT: {
    label: "Tidak Cukup",
    className: "bg-orange-400 text-neutral-950",
  },
  OTHER: {
    label: "Lainnya",
    className: "bg-gray-200 text-neutral-950",
  },
};

interface SpecimenConditionBadgeProps {
  condition: SampleCondition;
  className?: string;
}

export function SpecimenConditionBadge({
  condition,
  className,
}: SpecimenConditionBadgeProps) {
  const config = CONDITION_MAP[condition] ?? CONDITION_MAP.OTHER;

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
