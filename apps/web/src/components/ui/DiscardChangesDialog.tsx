"use client";

import { useFocusTrap } from "@/hooks/use-focus-trap";

interface DiscardChangesDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DiscardChangesDialog({ open, onConfirm, onCancel }: DiscardChangesDialogProps) {
  const focusTrapRef = useFocusTrap(open, onCancel);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div 
        ref={focusTrapRef}
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-xs overscroll-contain rounded-2xl border-3 border-border bg-card p-5 shadow-xl"
      >
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Buang Perubahan?</h3>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Anda memiliki perubahan yang belum disimpan. Yakin ingin menutup?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-lg border-2 border-border bg-card px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-sm transition-[background-color,box-shadow,translate] duration-150 hover:translate-x-0.5 hover:translate-y-0.5 hover:bg-slate-50 hover:shadow-xs active:translate-x-1 active:translate-y-1 active:shadow-none dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Kembali
          </button>
          <button
            onClick={onConfirm}
            className="rounded-lg border-2 border-border bg-red-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-[background-color,box-shadow,translate] duration-150 hover:translate-x-0.5 hover:translate-y-0.5 hover:bg-red-700 hover:shadow-xs active:translate-x-1 active:translate-y-1 active:shadow-none"
          >
            Ya, Buang
          </button>
        </div>
      </div>
    </div>
  );
}
