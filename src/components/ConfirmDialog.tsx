import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  detail,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  confirming = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirming) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, confirming, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !confirming) {
          onCancel();
        }
      }}
    >
      <div className="bg-white border border-neutral-200 rounded-lg max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-neutral-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <h3 id="confirm-dialog-title" className="font-display text-sm font-semibold">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={confirming}
            onClick={onCancel}
            className="p-1 text-neutral-400 hover:text-neutral-700 rounded disabled:opacity-50"
            aria-label="Cerrar confirmación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-2 text-xs text-neutral-700 leading-relaxed">
          <p>{description}</p>
          {detail && (
            <div className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded text-neutral-900 font-medium">
              {detail}
            </div>
          )}
          <p className="text-[11px] text-neutral-500">
            Esta acción elimina el registro de la base compartida en Firestore y no se puede deshacer.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={confirming}
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 hover:bg-neutral-100 rounded-md disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={confirming}
            onClick={onConfirm}
            className="px-3.5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md disabled:opacity-50"
          >
            {confirming ? 'Eliminando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
