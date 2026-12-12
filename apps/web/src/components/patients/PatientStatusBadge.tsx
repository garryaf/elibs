import { cn } from "@/lib/utils";
import type { PatientStatus } from "@/types/patient";

interface PatientStatusBadgeProps {
  status: PatientStatus;
}

export function PatientStatusBadge({ status }: PatientStatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border-2 border-border px-2.5 py-1 text-xs font-semibold",
        status === "ACTIVE"
          ? "bg-green-400 text-neutral-950"
          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status === "ACTIVE" ? "Aktif" : "Nonaktif"}
    </span>
  );
}
