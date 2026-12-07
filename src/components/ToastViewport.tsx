import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { ToastItem } from '../context/ToastContext';

interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastViewport: React.FC<ToastViewportProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed z-[100] top-3 inset-x-3 sm:inset-auto sm:top-4 sm:right-4 sm:w-[380px] flex flex-col gap-2.5 pointer-events-none"
      aria-label="Notificaciones del sistema"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';

        return (
          <div
            key={toast.id}
            role={isSuccess ? 'status' : 'alert'}
            aria-live={isSuccess ? 'polite' : 'assertive'}
            aria-atomic="true"
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg border shadow-lg shadow-black/15 text-white ${
              isSuccess
                ? 'bg-emerald-700 border-emerald-800'
                : 'bg-red-700 border-red-800'
            } ${toast.exiting ? 'toast-exit' : 'toast-enter'}`}
          >
            {isSuccess ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-100 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-100 shrink-0 mt-0.5" aria-hidden="true" />
            )}

            <p className="flex-1 min-w-0 text-xs font-medium leading-relaxed break-words">
              {toast.message}
            </p>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Cerrar notificación"
              className={`shrink-0 p-1 -m-1 rounded transition-colors focus-visible:outline-2 focus-visible:outline-white ${
                isSuccess
                  ? 'text-emerald-100 hover:text-white hover:bg-emerald-800/70'
                  : 'text-red-100 hover:text-white hover:bg-red-800/70'
              }`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
