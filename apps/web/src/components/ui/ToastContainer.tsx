"use client";

import { AlertCircle, CheckCircle2, Info, XCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Toast } from "@/hooks/use-toast";

const VARIANT_STYLES: Record<Toast["variant"], string> = {
  error: "bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-300",
  success: "bg-green-100 text-green-900 dark:bg-green-900/30 dark:text-green-300",
  warning: "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-300",
  info: "bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-300",
};

const VARIANT_ICON: Record<Toast["variant"], React.ElementType> = {
  error: AlertCircle,
  success: CheckCircle2,
  warning: AlertCircle,
  info: Info,
};

interface ToastContainerProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
  className?: string;
}

/**
 * Renders inline toast banners following the established AlertCircle error pattern.
 * Place this wherever you want toast messages to appear (typically near the top of a page/section).
 */
export function ToastContainer({ toasts, onDismiss, className }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className={cn("space-y-2", className)}>
      {toasts.map((t) => {
        const Icon = VARIANT_ICON[t.variant];
        return (
          <div
            key={t.id}
            role="alert"
            className={cn(
              "flex items-center gap-2 rounded-xl border-2 border-border px-4 py-3 text-sm font-medium shadow-md animate-in fade-in slide-in-from-top-2 duration-200",
              VARIANT_STYLES[t.variant]
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => onDismiss(t.id)}
              className="relative touch-target inline-flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100 transition-opacity"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
