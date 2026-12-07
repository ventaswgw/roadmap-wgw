import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import nodemailer from 'nodemailer';

const DATABASE_ID = 'ai-studio-roadmapwgwdesarr-02db0658-2338-494f-a90c-0dd85817bcc3';
const TIME_ZONE = 'America/Argentina/Buenos_Aires';
const SUBJECT = 'ROAD MAP WGW – Resumen diario de tareas';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore(DATABASE_ID);

interface NotificationConfigDoc {
  enabled?: boolean;
  recipientEmail?: string;
  sendTime?: string;
  includeWeekends?: boolean;
  appUrl?: string;
}

interface TaskDoc {
  id: string;
  code: string;
  title: string;
  workstreamId: string;
  projectId: string | null;
  executorResponsible: string | null;
  priority: string;
  dueDate: string | null;
  status: string;
  isBlocked: boolean;
}

interface DigestItem {
  code: string;
  title: string;
  workstreamName: string;
  projectName: string;
  responsible: string;
  priority: string;
  dueDate: string;
  status: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getArgentinaParts(now: Date): {
  dateKey: string;
  hhmm: string;
  isWeekend: boolean;
} {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    weekday: 'short',
  }).format(now);

  return {
    dateKey,
    hhmm,
    isWeekend: weekday === 'Sat' || weekday === 'Sun',
  };
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function renderSection(title: string, color: string, items: DigestItem[]): string {
  if (items.length === 0) {
    return `<div style="margin-top:16px;border:1px solid #e5e5e5;border-radius:6px;padding:12px;">
      <strong style="color:${color};font-size:13px;">${escapeHtml(title)} (0)</strong>
      <div style="font-size:12px;color:#737373;margin-top:4px;">Sin tareas en esta sección.</div>
    </div>`;
  }

  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">${escapeHtml(i.code)}</td>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:12px;">
          <strong>${escapeHtml(i.title)}</strong><br/>
          <span style="font-size:11px;color:#737373;">${escapeHtml(i.workstreamName)} · ${escapeHtml(i.projectName)}</span>
        </td>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:12px;">${escapeHtml(i.responsible)}</td>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">${escapeHtml(i.priority)}</td>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">${escapeHtml(i.dueDate)}</td>
        <td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:11px;">${escapeHtml(i.status)}</td>
      </tr>`
    )
    .join('');

  return `<div style="margin-top:18px;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
    <div style="background:#fafafa;padding:10px 14px;border-bottom:1px solid #e5e5e5;font-size:13px;font-weight:600;color:${color};">
      ${escapeHtml(title)} (${items.length})
    </div>
    <table style="width:100%;border-collapse:collapse;text-align:left;">
      <thead>
        <tr style="background:#f5f5f5;font-size:11px;color:#525252;">
          <th style="padding:6px 9px;">Código</th>
          <th style="padding:6px 9px;">Tarea</th>
          <th style="padding:6px 9px;">Responsable</th>
          <th style="padding:6px 9px;">Prioridad</th>
          <th style="padding:6px 9px;">Vencimiento</th>
          <th style="padding:6px 9px;">Estado</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

async function sendEmailHtml(to: string, html: string): Promise<void> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.EMAIL_FROM?.trim() || 'Road Map WGW <onboarding@resend.dev>';

  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        subject: SUBJECT,
        html,
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend HTTP ${res.status}: ${await res.text()}`);
    }
    return;
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT?.trim() || '587');

  if (smtpHost && smtpUser && smtpPass) {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM?.trim() || smtpUser,
      to,
      subject: SUBJECT,
      html,
    });
    return;
  }

  throw new Error('No email provider configured (RESEND_API_KEY or SMTP_* secrets missing).');
}

export const dailyTaskReminderDigest = onSchedule(
  {
    schedule: '*/15 * * * *',
    timeZone: TIME_ZONE,
    region: 'us-central1',
    secrets: ['RESEND_API_KEY', 'EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'],
  },
  async () => {
    const configSnap = await db.doc('notification_config/main').get();
    const config: NotificationConfigDoc = configSnap.exists
      ? (configSnap.data() as NotificationConfigDoc)
      : {
          enabled: true,
          recipientEmail: 'ventas@wgwdesarrollos.com',
          sendTime: '09:00',
          includeWeekends: false,
        };
    if (!config.enabled || !config.recipientEmail) return;

    const { dateKey, hhmm, isWeekend } = getArgentinaParts(new Date());
    if (isWeekend && !config.includeWeekends) return;

    const targetTime = config.sendTime || '09:00';
    if (hhmm < targetTime) return;

    const logId = `scheduled-${dateKey}`;
    const logRef = db.doc(`notification_logs/${logId}`);

    const acquiredLock = await db.runTransaction(async (tx) => {
      const existing = await tx.get(logRef);
      if (existing.exists) return false;
      tx.create(logRef, {
        id: logId,
        dateKey,
        sentAt: new Date().toISOString(),
        recipientEmail: config.recipientEmail,
        mode: 'scheduled',
        status: 'skipped',
        overdueCount: 0,
        dueTodayCount: 0,
        upcomingCount: 0,
        subject: SUBJECT,
        errorMessage: 'Procesando envío programado...',
      });
      return true;
    });

    if (!acquiredLock) return;

    try {
      const [tasksSnap, projectsSnap, workstreamsSnap] = await Promise.all([
        db.collection('tasks').get(),
        db.collection('projects').get(),
        db.collection('workstreams').get(),
      ]);

      const projectMap = new Map<string, string>();
      projectsSnap.forEach((docSnap) => {
        const d = docSnap.data() as { id: string; name: string };
        projectMap.set(d.id, d.name);
      });

      const wsMap = new Map<string, string>();
      workstreamsSnap.forEach((docSnap) => {
        const d = docSnap.data() as { id: string; number: number; name: string };
        wsMap.set(d.id, `${d.number}. ${d.name}`);
      });

      const pending: TaskDoc[] = [];
      tasksSnap.forEach((docSnap) => {
        const t = docSnap.data() as TaskDoc;
        if (t.status !== 'Completada') pending.push(t);
      });

      const upcomingEnd = addDays(dateKey, 3);
      const toItem = (t: TaskDoc): DigestItem => ({
        code: t.code,
        title: t.title,
        workstreamName: wsMap.get(t.workstreamId) || 'Sin frente',
        projectName: t.projectId ? projectMap.get(t.projectId) || 'Proyecto' : 'Transversal WGW',
        responsible: t.executorResponsible || 'Pendiente de definir',
        priority: t.priority,
        dueDate: t.dueDate || 'Sin fecha',
        status: t.isBlocked ? `${t.status} (Bloqueada)` : t.status,
      });

      const byDue = (a: TaskDoc, b: TaskDoc) => (a.dueDate || '').localeCompare(b.dueDate || '');
      const overdue = pending.filter((t) => t.dueDate && t.dueDate < dateKey).sort(byDue).map(toItem);
      const dueToday = pending.filter((t) => t.dueDate && t.dueDate === dateKey).sort(byDue).map(toItem);
      const upcoming = pending
        .filter((t) => t.dueDate && t.dueDate > dateKey && t.dueDate <= upcomingEnd)
        .sort(byDue)
        .map(toItem);

      const safeAppUrl =
        config.appUrl && /^https?:\/\//i.test(config.appUrl) ? config.appUrl : '';

      const html = `<!DOCTYPE html><html lang="es"><body style="margin:0;padding:24px;background:#f5f5f5;font-family:sans-serif;color:#171717;">
        <div style="max-width:740px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;overflow:hidden;">
          <div style="background:#171717;color:#ffffff;padding:18px 22px;">
            <div style="font-size:11px;text-transform:uppercase;color:#a3a3a3;">WGW Desarrollos · Planificación</div>
            <h1 style="margin:4px 0 0 0;font-size:18px;">Resumen diario de tareas pendientes (${escapeHtml(dateKey)})</h1>
          </div>
          <div style="padding:22px;">
            <p style="font-size:13px;margin:0 0 12px 0;">Vencidas: <strong>${overdue.length}</strong> · Hoy: <strong>${dueToday.length}</strong> · Próximos 3 días: <strong>${upcoming.length}</strong> · Pendientes totales: <strong>${pending.length}</strong></p>
            ${renderSection('A. Tareas vencidas', '#b91c1c', overdue)}
            ${renderSection('B. Tareas para hoy', '#b45309', dueToday)}
            ${renderSection('C. Próximos vencimientos (3 días)', '#171717', upcoming)}
            ${
              safeAppUrl
                ? `<div style="margin-top:20px;text-align:right;"><a href="${escapeHtml(safeAppUrl)}" style="display:inline-block;padding:10px 16px;background:#171717;color:#fff;text-decoration:none;border-radius:6px;font-size:12px;">Abrir Road Map WGW</a></div>`
                : ''
            }
          </div>
        </div>
      </body></html>`;

      await sendEmailHtml(config.recipientEmail, html);

      await logRef.set({
        id: logId,
        dateKey,
        sentAt: new Date().toISOString(),
        recipientEmail: config.recipientEmail,
        mode: 'scheduled',
        status: 'sent',
        overdueCount: overdue.length,
        dueTodayCount: dueToday.length,
        upcomingCount: upcoming.length,
        subject: SUBJECT,
        errorMessage: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error enviando resumen diario.';
      await logRef.set(
        {
          id: logId,
          dateKey,
          sentAt: new Date().toISOString(),
          recipientEmail: config.recipientEmail,
          mode: 'scheduled',
          status: 'error',
          overdueCount: 0,
          dueTodayCount: 0,
          upcomingCount: 0,
          subject: SUBJECT,
          errorMessage: msg.slice(0, 950),
        },
        { merge: true }
      );
    }
  }
);
