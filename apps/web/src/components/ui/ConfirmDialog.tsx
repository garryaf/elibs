"use client";

import { useId } from "react";
import { useFocusTrap } from "@/hooks/use-focus-trap";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Hapus",
  cancelLabel = "Batal",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const focusTrapRef = useFocusTrap(open, onCancel);
  const titleId = useId();
  const descriptionId = useId();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div
        ref={focusTrapRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="relative z-10 w-full max-w-xs overscroll-contain rounded-2xl border-3 border-border bg-card p-5 shadow-xl"
      >
        <h3 id={titleId} className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
        <p id={descriptionId} className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {description}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border-2 border-border bg-card px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-sm transition-[background-color,box-shadow,translate] duration-150 hover:translate-x-0.5 hover:translate-y-0.5 hover:bg-slate-50 hover:shadow-xs active:translate-x-1 active:translate-y-1 active:shadow-none dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg border-2 border-border bg-red-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-[background-color,box-shadow,translate] duration-150 hover:translate-x-0.5 hover:translate-y-0.5 hover:bg-red-700 hover:shadow-xs active:translate-x-1 active:translate-y-1 active:shadow-none"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
