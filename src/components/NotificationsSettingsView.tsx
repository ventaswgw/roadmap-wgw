import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  Eye,
  Mail,
  Send,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import gasDailyDigestTemplate from '../../scripts/google-apps-script-daily-digest.gs?raw';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import { NotificationConfig, NotificationLog } from '../types/roadmap';
import { formatShortDate } from '../utils/calculations';
import { buildDailyTaskDigest } from '../utils/emailDigest';

const DEFAULT_CONFIG: Omit<NotificationConfig, 'updatedAt' | 'updatedByUid'> = {
  id: 'main',
  enabled: true,
  recipientEmail: BOOTSTRAP_ADMIN_EMAIL,
  sendTime: '09:00',
  timeZone: 'America/Argentina/Buenos_Aires',
  includeWeekends: false,
  appUrl: typeof window !== 'undefined' ? window.location.origin : '',
};

export const NotificationsSettingsView: React.FC = () => {
  const { userProfile, firebaseUser, isAdmin } = useAuth();
  const { dataset } = useRoadMap();

  const [enabled, setEnabled] = useState(DEFAULT_CONFIG.enabled);
  const [recipientEmail, setRecipientEmail] = useState(DEFAULT_CONFIG.recipientEmail);
  const [sendTime, setSendTime] = useState(DEFAULT_CONFIG.sendTime);
  const [includeWeekends, setIncludeWeekends] = useState(DEFAULT_CONFIG.includeWeekends);
  const [logs, setLogs] = useState<NotificationLog[]>([]);

  const [savingConfig, setSavingConfig] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [copiedGas, setCopiedGas] = useState(false);
  const [showGasCode, setShowGasCode] = useState(false);
  const [copyGasError, setCopyGasError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubConfig = onSnapshot(
      doc(db, 'notification_config', 'main'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as NotificationConfig;
        setEnabled(Boolean(data.enabled));
        setRecipientEmail(data.recipientEmail || BOOTSTRAP_ADMIN_EMAIL);
        setSendTime(data.sendTime || '09:00');
        setIncludeWeekends(Boolean(data.includeWeekends));
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'notification_config/main');
      }
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'notification_logs'), orderBy('sentAt', 'desc'), limit(25)),
      (snap) => {
        setLogs(snap.docs.map((d) => d.data() as NotificationLog));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'notification_logs');
      }
    );

    return () => {
      unsubConfig();
      unsubLogs();
    };
  }, [isAdmin]);

  const digestPreview = useMemo(
    () =>
      buildDailyTaskDigest({
        tasks: dataset.tasks,
        projects: dataset.projects,
        workstreams: dataset.workstreams,
        recipientEmail: recipientEmail.trim() || BOOTSTRAP_ADMIN_EMAIL,
        appUrl: typeof window !== 'undefined' ? window.location.origin : '',
      }),
    [dataset.tasks, dataset.projects, dataset.workstreams, recipientEmail]
  );

  if (!isAdmin || !userProfile || !firebaseUser) {
    return (
      <div className="bg-white border border-neutral-200 rounded-lg p-6 text-xs text-neutral-600">
        Configuración de notificaciones disponible exclusivamente para el Administrador.
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanEmail = recipientEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ type: 'err', text: 'Ingresá un correo destinatario válido.' });
      return;
    }

    setSavingConfig(true);
    try {
      await setDoc(doc(db, 'notification_config', 'main'), {
        id: 'main',
        enabled,
        recipientEmail: cleanEmail,
        sendTime,
        timeZone: 'America/Argentina/Buenos_Aires',
        includeWeekends,
        appUrl: window.location.origin,
        updatedAt: serverTimestamp(),
        updatedByUid: userProfile.uid,
      });
      setFeedback({
        type: 'ok',
        text: 'Configuración de recordatorios diarios guardada en Firestore.',
      });
    } catch (error) {
      setFeedback({
        type: 'err',
        text:
          error instanceof Error
            ? `No se pudo guardar la configuración: ${error.message}`
            : 'No se pudo guardar la configuración de notificaciones.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSendTestEmail = async () => {
    setFeedback(null);
    const cleanEmail = recipientEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ type: 'err', text: 'Ingresá un correo destinatario válido antes de enviar.' });
      return;
    }

    setSendingTest(true);
    const logId = `nlog-${Date.now()}`;
    const subject = 'ROAD MAP WGW – Resumen diario de tareas';

    try {
      const idToken = await firebaseUser.getIdToken();
      const response = await fetch('/api/notifications/send-digest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          digest: {
            ...digestPreview,
            recipientEmail: cleanEmail,
          },
          mode: 'manual_test',
        }),
      });

      const result = (await response.json()) as {
        ok?: boolean;
        provider?: string;
        error?: string;
      };

      const isOk = response.ok && result.ok === true;
      await setDoc(doc(db, 'notification_logs', logId), {
        id: logId,
        dateKey: digestPreview.dateKey,
        sentAt: new Date().toISOString(),
        recipientEmail: cleanEmail,
        mode: 'manual_test',
        status: isOk ? 'sent' : 'error',
        overdueCount: digestPreview.overdue.length,
        dueTodayCount: digestPreview.dueToday.length,
        upcomingCount: digestPreview.upcoming.length,
        subject,
        errorMessage: isOk ? null : result.error ?? 'Error en servidor de correo',
      });

      if (isOk) {
        setFeedback({
          type: 'ok',
          text: `Correo de prueba enviado a ${cleanEmail} (${result.provider ?? 'SMTP/API'}).`,
        });
      } else {
        setFeedback({
          type: 'err',
          text:
            result.error ??
            'El servidor de correo no pudo completar el envío. Revisá la configuración de RESEND_API_KEY o SMTP.',
        });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error de red al contactar el backend.';
      await setDoc(doc(db, 'notification_logs', logId), {
        id: logId,
        dateKey: digestPreview.dateKey,
        sentAt: new Date().toISOString(),
        recipientEmail: cleanEmail,
        mode: 'manual_test',
        status: 'error',
        overdueCount: digestPreview.overdue.length,
        dueTodayCount: digestPreview.dueToday.length,
        upcomingCount: digestPreview.upcoming.length,
        subject,
        errorMessage: errMsg.slice(0, 950),
      }).catch(() => undefined);
      setFeedback({ type: 'err', text: errMsg });
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-neutral-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-neutral-700" />
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Recordatorios automáticos diarios por correo electrónico
              </h2>
            </div>
            <p className="text-xs text-neutral-600 mt-1">
              Resumen automático en zona horaria <span className="font-mono">America/Argentina/Buenos_Aires</span> con tareas vencidas, del día y próximos 3 días.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-md"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showPreview ? 'Ocultar vista previa' : 'Ver vista previa'}</span>
            </button>
            <button
              type="button"
              disabled={sendingTest}
              onClick={() => void handleSendTestEmail()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 hover:bg-neutral-800 text-white rounded-md disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingTest ? 'Enviando...' : 'Enviar correo de prueba'}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-md border flex items-start gap-2 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSaveConfig} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Correo destinatario *
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="ventas@wgwdesarrollos.com"
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Horario de envío (Argentina)
              </label>
              <input
                type="time"
                value={sendTime}
                onChange={(e) => setSendTime(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Zona horaria</label>
              <input
                type="text"
                value="America/Argentina/Buenos_Aires"
                disabled
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-neutral-50 font-mono text-neutral-600"
              />
            </div>

            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-neutral-800">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-neutral-300 accent-neutral-900"
                />
                <span className="font-medium">Recordatorios activos</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-neutral-700">
                <input
                  type="checkbox"
                  checked={includeWeekends}
                  onChange={(e) => setIncludeWeekends(e.target.checked)}
                  className="rounded border-neutral-300 accent-neutral-900"
                />
                <span>Incluir sábados y domingos</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-200">
            <span className="text-[11px] text-neutral-500">
              Por defecto se envía de lunes a viernes. El resumen excluye tareas ya completadas.
            </span>
            <button
              type="submit"
              disabled={savingConfig}
              className="px-4 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 disabled:opacity-50"
            >
              {savingConfig ? 'Guardando...' : 'Guardar configuración'}
            </button>
          </div>
        </form>

        <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50 text-xs text-neutral-700 leading-relaxed space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-neutral-900">
              Ejecución automática gratuita con aplicación cerrada (Google Apps Script + Resend)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGasCode((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-900 font-medium rounded-md"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{showGasCode ? 'Ocultar código' : 'Ver código'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([gasDailyDigestTemplate], {
                    type: 'text/plain;charset=utf-8',
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = 'wgw_resumen_diario.gs';
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-900 font-medium rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar (.gs)</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  setCopyGasError('');
                  let copied = false;
                  try {
                    if (navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(gasDailyDigestTemplate);
                      copied = true;
                    }
                  } catch {
                    copied = false;
                  }
                  if (!copied) {
                    try {
                      const ta = document.createElement('textarea');
                      ta.value = gasDailyDigestTemplate;
                      ta.style.position = 'fixed';
                      ta.style.opacity = '0';
                      document.body.appendChild(ta);
                      ta.focus();
                      ta.select();
                      copied = document.execCommand('copy');
                      document.body.removeChild(ta);
                    } catch {
                      copied = false;
                    }
                  }
                  if (copied) {
                    setCopiedGas(true);
                    window.setTimeout(() => setCopiedGas(false), 3000);
                  } else {
                    setShowGasCode(true);
                    setCopyGasError(
                      'El navegador bloqueó el portapapeles automático. Hacé clic en el cuadro de código de abajo, presioná Ctrl+A y luego Ctrl+C.'
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-900 font-medium rounded-md"
              >
                {copiedGas ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedGas ? 'Script copiado' : 'Copiar script para Google Apps Script'}</span>
              </button>
            </div>
          </div>

          {copyGasError && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900 text-[11px]">
              {copyGasError}
            </div>
          )}

          <p className="text-neutral-600">
            Para ejecutar el envío diario a las <span className="font-mono">09:00</span> (lun–vie, Buenos Aires) sin tarjeta ni plan Blaze: pegá el código completo del script en{' '}
            <span className="font-mono text-neutral-900">script.google.com</span> (reemplazando todo el contenido de <span className="font-mono">Código.gs</span>), cargá en{' '}
            <span className="font-medium text-neutral-900">Propiedades de la secuencia de comandos</span> las propiedades{' '}
            <span className="font-mono">FIREBASE_WEB_API_KEY</span> (<span className="font-mono">{firebaseConfig.apiKey}</span>),{' '}
            <span className="font-mono">FIREBASE_ADMIN_EMAIL</span>, <span className="font-mono">FIREBASE_ADMIN_PASS</span> y{' '}
            <span className="font-mono">RESEND_API_KEY</span>, y ejecutá una sola vez la función{' '}
            <span className="font-mono text-neutral-900">instalarDisparadorDiario</span>.
          </p>

          {showGasCode && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-neutral-700">
                Código completo para pegar en Código.gs (hacé clic adentro, Ctrl+A y Ctrl+C):
              </div>
              <textarea
                readOnly
                value={gasDailyDigestTemplate}
                onFocus={(e) => e.target.select()}
                rows={12}
                className="w-full p-3 font-mono text-[11px] bg-white border border-neutral-300 rounded-md text-neutral-900 select-all"
              />
            </div>
          )}
        </div>
      </section>

      {showPreview && (
        <section className="bg-white border border-neutral-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-neutral-700" />
              <h3 className="font-display text-sm font-semibold text-neutral-900">
                Vista previa del correo · Asunto: ROAD MAP WGW – Resumen diario de tareas
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-neutral-600">
              Corte Argentina: {digestPreview.dateKey}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 border border-neutral-200 rounded-md bg-neutral-50">
              <div className="text-neutral-500">A. Tareas vencidas</div>
              <div className="font-mono text-xl font-semibold text-red-700 mt-0.5 tabular-nums">
                {digestPreview.overdue.length}
              </div>
            </div>
            <div className="p-3 border border-neutral-200 rounded-md bg-neutral-50">
              <div className="text-neutral-500">B. Tareas para hoy</div>
              <div className="font-mono text-xl font-semibold text-amber-700 mt-0.5 tabular-nums">
                {digestPreview.dueToday.length}
              </div>
            </div>
            <div className="p-3 border border-neutral-200 rounded-md bg-neutral-50">
              <div className="text-neutral-500">C. Próximos 3 días</div>
              <div className="font-mono text-xl font-semibold text-neutral-900 mt-0.5 tabular-nums">
                {digestPreview.upcoming.length}
              </div>
            </div>
          </div>

          {(
            [
              { title: 'A. Tareas vencidas', items: digestPreview.overdue, tone: 'text-red-700' },
              { title: 'B. Tareas para hoy', items: digestPreview.dueToday, tone: 'text-amber-700' },
              {
                title: 'C. Próximos vencimientos (próximos 3 días)',
                items: digestPreview.upcoming,
                tone: 'text-neutral-900',
              },
            ] as const
          ).map((sec) => (
            <div key={sec.title} className="border border-neutral-200 rounded-md overflow-hidden">
              <div className={`px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 text-xs font-semibold ${sec.tone}`}>
                {sec.title} ({sec.items.length})
              </div>
              {sec.items.length === 0 ? (
                <div className="px-4 py-3 text-xs text-neutral-500">
                  Sin tareas registradas en esta sección para la fecha {digestPreview.dateKey}.
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 text-xs">
                  {sec.items.slice(0, 8).map((item) => (
                    <div key={item.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-neutral-500 mr-1.5">{item.code}</span>
                        <span className="font-medium text-neutral-900">{item.title}</span>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {item.workstreamName} · {item.projectName} · Resp.: {item.responsible}
                        </div>
                      </div>
                      <div className="font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                        {item.priority} · {item.dueDate} · {item.status}
                      </div>
                    </div>
                  ))}
                  {sec.items.length > 8 && (
                    <div className="px-4 py-2 text-[11px] text-neutral-500 bg-neutral-50">
                      + {sec.items.length - 8} tarea(s) adicionales incluidas en el correo completo.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex items-center gap-2 pb-3 border-b border-neutral-200">
          <Clock className="w-4 h-4 text-neutral-600" />
          <h3 className="font-display text-sm font-semibold text-neutral-900">
            Historial de envíos ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <div className="py-6 text-xs text-neutral-500">
            Todavía no hay envíos registrados en el historial.
          </div>
        ) : (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                  <th className="py-2 px-3 font-medium">Fecha</th>
                  <th className="py-2 px-3 font-medium">Destinatario</th>
                  <th className="py-2 px-3 font-medium">Modo</th>
                  <th className="py-2 px-3 font-medium">Resumen</th>
                  <th className="py-2 px-3 font-medium">Estado</th>
                  <th className="py-2 px-3 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                      {formatShortDate(log.dateKey)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-700">
                      {log.recipientEmail}
                    </td>
                    <td className="py-2.5 px-3 text-neutral-700">
                      {log.mode === 'manual_test' ? 'Prueba manual' : 'Programado'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                      V:{log.overdueCount} · H:{log.dueTodayCount} · P:{log.upcomingCount}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-medium ${
                          log.status === 'sent'
                            ? 'text-emerald-700'
                            : log.status === 'error'
                              ? 'text-red-700'
                              : 'text-neutral-600'
                        }`}
                      >
                        {log.status === 'sent'
                          ? 'Enviado'
                          : log.status === 'error'
                            ? 'Error'
                            : 'Omitido'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-neutral-600 max-w-xs truncate">
                      {log.errorMessage ?? 'OK'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
