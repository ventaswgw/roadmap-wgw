import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ToastViewport } from '../components/ToastViewport';

export type ToastType = 'success' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  exiting: boolean;
}

interface ToastContextValue {
  toasts: ToastItem[];
  showSuccess: (message: string, durationMs?: number) => string;
  showError: (message: string, durationMs?: number) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const MAX_TOASTS = 5;
const DEFAULT_SUCCESS_DURATION = 3500;
const DEFAULT_ERROR_DURATION = 4000;
const EXIT_ANIMATION_MS = 180;

export function isValidIsoDate(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatToastError(
  error: unknown,
  fallback = 'No fue posible guardar los cambios. Intentá nuevamente.'
): string {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (
    rawCode === 'permission-denied' ||
    rawCode === 'auth/insufficient-permission'
  ) {
    return 'No tenés permisos para realizar esta acción.';
  }

  if (rawCode === 'unavailable' || rawCode === 'auth/network-request-failed') {
    return 'No fue posible guardar los cambios. Verificá tu conexión e intentá nuevamente.';
  }

  const rawMsg = error instanceof Error ? error.message.trim() : '';
  if (!rawMsg) return fallback;

  const lower = rawMsg.toLowerCase();
  if (
    lower.includes('permission-denied') ||
    lower.includes('insufficient permissions') ||
    lower.includes('solo lectura') ||
    lower.includes('exclusivamente al administrador') ||
    lower.includes('no permite modificar') ||
    lower.includes('tenés permisos')
  ) {
    return 'No tenés permisos para realizar esta acción.';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('unavailable')
  ) {
    return 'No fue posible guardar los cambios. Verificá tu conexión e intentá nuevamente.';
  }

  // Evitar exponer JSON interno de handleFirestoreError
  if (rawMsg.startsWith('{') && rawMsg.includes('"operationType"')) {
    return fallback;
  }

  return rawMsg;
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const autoTimersRef = useRef<Map<string, number>>(new Map());
  const exitTimersRef = useRef<Map<string, number>>(new Map());

  const clearTimersForId = useCallback((id: string) => {
    const autoTimer = autoTimersRef.current.get(id);
    if (autoTimer !== undefined) {
      window.clearTimeout(autoTimer);
      autoTimersRef.current.delete(id);
    }
    const exitTimer = exitTimersRef.current.get(id);
    if (exitTimer !== undefined) {
      window.clearTimeout(exitTimer);
      exitTimersRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const autoTimers = autoTimersRef.current;
    const exitTimers = exitTimersRef.current;
    return () => {
      for (const timer of autoTimers.values()) window.clearTimeout(timer);
      for (const timer of exitTimers.values()) window.clearTimeout(timer);
      autoTimers.clear();
      exitTimers.clear();
    };
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      const existingAuto = autoTimersRef.current.get(id);
      if (existingAuto !== undefined) {
        window.clearTimeout(existingAuto);
        autoTimersRef.current.delete(id);
      }
      if (exitTimersRef.current.has(id)) return;

      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
      );

      const removeTimer = window.setTimeout(() => {
        exitTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, EXIT_ANIMATION_MS);

      exitTimersRef.current.set(id, removeTimer);
    },
    []
  );

  const enqueueToast = useCallback(
    (type: ToastType, message: string, durationMs: number): string => {
      const cleanMessage = message.trim();
      if (!cleanMessage) return '';

      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => {
        const next = [...prev, { id, type, message: cleanMessage, exiting: false }];
        if (next.length > MAX_TOASTS) {
          const dropped = next.slice(0, next.length - MAX_TOASTS);
          for (const d of dropped) clearTimersForId(d.id);
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });

      const timer = window.setTimeout(() => {
        autoTimersRef.current.delete(id);
        dismissToast(id);
      }, durationMs);
      autoTimersRef.current.set(id, timer);

      return id;
    },
    [clearTimersForId, dismissToast]
  );

  const showSuccess = useCallback(
    (message: string, durationMs = DEFAULT_SUCCESS_DURATION) =>
      enqueueToast('success', message, durationMs),
    [enqueueToast]
  );

  const showError = useCallback(
    (message: string, durationMs = DEFAULT_ERROR_DURATION) =>
      enqueueToast('error', message, durationMs),
    [enqueueToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, showSuccess, showError, dismissToast }}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe utilizarse dentro de ToastProvider.');
  }
  return ctx;
}
