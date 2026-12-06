import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDestructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
      }}
    >
      <div className="p-6">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border border-sd-bronze bg-sd-ivory-soft text-sd-forest">
            <AlertTriangle className="h-5 w-5 text-sd-bronze" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-sd-bronze">
              Confirmation Required
            </div>
            <h1 id="confirm-dialog-title" className="mt-0.5 font-display text-lg font-bold text-sd-forest">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-sd-muted">{description}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-sd-ivory pt-4">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="sd-btn-secondary text-xs uppercase tracking-wider"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={
              isDestructive
                ? 'inline-flex items-center justify-center gap-2 border border-[#8E2A2B] bg-[#8E2A2B] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#742021] disabled:opacity-50'
                : 'sd-btn-primary text-xs uppercase tracking-wider'
            }
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
