import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import nodemailer from 'nodemailer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

interface DigestTaskItemPayload {
  id: string;
  code: string;
  title: string;
  workstreamName: string;
  projectName: string;
  responsible: string;
  priority: string;
  dueDate: string;
  status: string;
}

interface DailyDigestRequestBody {
  mode?: 'scheduled' | 'manual_test';
  digest?: {
    dateKey: string;
    timeZone?: string;
    recipientEmail: string;
    appUrl?: string;
    totalPendingTasks?: number;
    overdue?: DigestTaskItemPayload[];
    dueToday?: DigestTaskItemPayload[];
    upcoming?: DigestTaskItemPayload[];
  };
}

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf8')
) as FirebaseAppletConfig;

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const SUBJECT = 'ROAD MAP WGW – Resumen diario de tareas';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function renderTaskSectionHtml(
  title: string,
  accentHex: string,
  items: DigestTaskItemPayload[]
): string {
  if (items.length === 0) {
    return `
      <div style="margin-top:20px;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
        <div style="background:#fafafa;padding:10px 14px;border-bottom:1px solid #e5e5e5;font-size:13px;font-weight:600;color:${accentHex};">
          ${escapeHtml(title)} (0)
        </div>
        <div style="padding:12px 14px;font-size:12px;color:#737373;">
          Sin tareas en esta categoría.
        </div>
      </div>
    `;
  }

  const rowsHtml = items
    .slice(0, 60)
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;color:#525252;white-space:nowrap;">${escapeHtml(item.code)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#171717;">
          <div style="font-weight:600;">${escapeHtml(item.title)}</div>
          <div style="font-size:11px;color:#737373;margin-top:2px;">${escapeHtml(item.workstreamName)} · ${escapeHtml(item.projectName)}</div>
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#404040;">${escapeHtml(item.responsible)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;color:#404040;white-space:nowrap;">${escapeHtml(item.priority)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;color:#404040;white-space:nowrap;">${escapeHtml(item.dueDate)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #f0f0f0;font-size:11px;color:#404040;white-space:nowrap;">${escapeHtml(item.status)}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div style="margin-top:20px;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
      <div style="background:#fafafa;padding:10px 14px;border-bottom:1px solid #e5e5e5;font-size:13px;font-weight:600;color:${accentHex};">
        ${escapeHtml(title)} (${items.length})
      </div>
      <table style="width:100%;border-collapse:collapse;text-align:left;">
        <thead>
          <tr style="background:#f5f5f5;color:#525252;font-size:11px;">
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Código</th>
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Tarea / Proyecto</th>
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Responsable</th>
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Prioridad</th>
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Vencimiento</th>
            <th style="padding:7px 10px;border-bottom:1px solid #e5e5e5;">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

function buildDigestEmailHtml(params: {
  dateKey: string;
  appUrl: string;
  totalPendingTasks: number;
  overdue: DigestTaskItemPayload[];
  dueToday: DigestTaskItemPayload[];
  upcoming: DigestTaskItemPayload[];
}): string {
  const safeUrl = sanitizeSafeUrl(params.appUrl);
  const allEmpty =
    params.overdue.length === 0 &&
    params.dueToday.length === 0 &&
    params.upcoming.length === 0;

  return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>${escapeHtml(SUBJECT)}</title>
    </head>
    <body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#171717;">
      <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;overflow:hidden;">
        <div style="background:#171717;color:#ffffff;padding:20px 24px;">
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#a3a3a3;">WGW Desarrollos · Planificación Estratégica</div>
          <h1 style="margin:6px 0 0 0;font-size:18px;font-weight:600;">Resumen diario de tareas pendientes</h1>
          <div style="margin-top:4px;font-size:12px;color:#d4d4d4;">Fecha de corte (Argentina): ${escapeHtml(params.dateKey)}</div>
        </div>

        <div style="padding:24px;">
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:18px;">
            <div style="flex:1;min-width:130px;padding:12px;border:1px solid #e5e5e5;border-radius:6px;background:#fafafa;">
              <div style="font-size:11px;color:#737373;">A. Vencidas</div>
              <div style="font-size:20px;font-weight:700;color:#b91c1c;margin-top:2px;">${params.overdue.length}</div>
            </div>
            <div style="flex:1;min-width:130px;padding:12px;border:1px solid #e5e5e5;border-radius:6px;background:#fafafa;">
              <div style="font-size:11px;color:#737373;">B. Vencen hoy</div>
              <div style="font-size:20px;font-weight:700;color:#b45309;margin-top:2px;">${params.dueToday.length}</div>
            </div>
            <div style="flex:1;min-width:130px;padding:12px;border:1px solid #e5e5e5;border-radius:6px;background:#fafafa;">
              <div style="font-size:11px;color:#737373;">C. Próximos 3 días</div>
              <div style="font-size:20px;font-weight:700;color:#171717;margin-top:2px;">${params.upcoming.length}</div>
            </div>
            <div style="flex:1;min-width:130px;padding:12px;border:1px solid #e5e5e5;border-radius:6px;background:#fafafa;">
              <div style="font-size:11px;color:#737373;">Pendientes totales</div>
              <div style="font-size:20px;font-weight:700;color:#404040;margin-top:2px;">${params.totalPendingTasks}</div>
            </div>
          </div>

          ${
            allEmpty
              ? `<div style="padding:14px 16px;border:1px solid #d1fae5;background:#ecfdf5;color:#065f46;border-radius:6px;font-size:13px;">
                  No hay tareas vencidas ni vencimientos programados dentro de los próximos 3 días.
                </div>`
              : ''
          }

          ${renderTaskSectionHtml('A. Tareas vencidas', '#b91c1c', params.overdue)}
          ${renderTaskSectionHtml('B. Tareas para hoy', '#b45309', params.dueToday)}
          ${renderTaskSectionHtml('C. Próximos vencimientos (3 días)', '#171717', params.upcoming)}

          ${
            safeUrl
              ? `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e5e5;text-align:right;">
                  <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:10px 18px;background:#171717;color:#ffffff;text-decoration:none;font-size:12px;font-weight:600;border-radius:6px;">
                    Abrir Road Map WGW Desarrollos
                  </a>
                </div>`
              : ''
          }
        </div>
      </div>
    </body>
    </html>
  `;
}

async function verifyAdminAccessViaFirestoreRest(
  uid: string,
  idToken: string
): Promise<{ ok: boolean; error?: string }> {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(uid)}`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (!res.ok) {
    return {
      ok: false,
      error: 'No se pudo validar tu perfil de Administrador en Firestore.',
    };
  }

  const docJson = (await res.json()) as {
    fields?: {
      role?: { stringValue?: string };
      enabled?: { booleanValue?: boolean };
    };
  };

  const role = docJson.fields?.role?.stringValue;
  const enabled = docJson.fields?.enabled?.booleanValue;

  if (role !== 'Administrador' || enabled !== true) {
    return {
      ok: false,
      error: 'Acceso denegado: solo un Administrador habilitado puede enviar notificaciones.',
    };
  }

  return { ok: true };
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: true; provider: string } | { ok: false; status: number; error: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress =
    process.env.EMAIL_FROM?.trim() || 'Road Map WGW <onboarding@resend.dev>';

  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      const sandboxHint =
        res.status === 403 && fromAddress.includes('resend.dev')
          ? ' En modo prueba (onboarding@resend.dev), Resend solo permite enviar al correo dueño de la cuenta Resend hasta verificar el dominio wgwdesarrollos.com.'
          : '';
      return {
        ok: false,
        status: 502,
        error: `Resend rechazó el envío (${res.status}): ${errText.slice(0, 220)}${sandboxHint}`,
      };
    }

    return { ok: true, provider: 'Resend API' };
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPortRaw = process.env.SMTP_PORT?.trim() || '587';
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();

  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(smtpPortRaw) || 587;
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure: port === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM?.trim() || smtpUser,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });

    return { ok: true, provider: `SMTP (${smtpHost})` };
  }

  return {
    ok: false,
    status: 503,
    error:
      'Proveedor de correo no configurado en el servidor. Definí RESEND_API_KEY o SMTP_HOST/SMTP_USER/SMTP_PASS en las variables de entorno.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/notifications/status', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ ok: false, error: 'Token de autenticación requerido.' });
        return;
      }

      const idToken = authHeader.slice('Bearer '.length).trim();
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email_verified) {
        res.status(403).json({ ok: false, error: 'Correo sin verificar.' });
        return;
      }

      const adminCheck = await verifyAdminAccessViaFirestoreRest(decoded.uid, idToken);
      if (!adminCheck.ok) {
        res.status(403).json({ ok: false, error: adminCheck.error });
        return;
      }

      const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
      const hasSmtp = Boolean(
        process.env.SMTP_HOST?.trim() &&
          process.env.SMTP_USER?.trim() &&
          process.env.SMTP_PASS?.trim()
      );

      res.status(200).json({
        ok: true,
        configured: hasResend || hasSmtp,
        provider: hasResend ? 'Resend API' : hasSmtp ? 'SMTP' : null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo consultar el estado.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/notifications/send-digest', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ ok: false, error: 'Token de autenticación requerido.' });
        return;
      }

      const idToken = authHeader.slice('Bearer '.length).trim();
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email_verified) {
        res.status(403).json({
          ok: false,
          error: 'Tu correo debe estar verificado para enviar notificaciones.',
        });
        return;
      }

      const adminCheck = await verifyAdminAccessViaFirestoreRest(decoded.uid, idToken);
      if (!adminCheck.ok) {
        res.status(403).json({ ok: false, error: adminCheck.error });
        return;
      }

      const body = (req.body ?? {}) as DailyDigestRequestBody;
      const digest = body.digest;
      if (!digest || !digest.recipientEmail || !EMAIL_REGEX.test(digest.recipientEmail.trim())) {
        res.status(400).json({ ok: false, error: 'Correo destinatario inválido.' });
        return;
      }

      const recipient = digest.recipientEmail.trim();
      const overdue = Array.isArray(digest.overdue) ? digest.overdue : [];
      const dueToday = Array.isArray(digest.dueToday) ? digest.dueToday : [];
      const upcoming = Array.isArray(digest.upcoming) ? digest.upcoming : [];

      const html = buildDigestEmailHtml({
        dateKey: String(digest.dateKey || new Date().toISOString().slice(0, 10)),
        appUrl: digest.appUrl ?? '',
        totalPendingTasks: Number(digest.totalPendingTasks ?? 0),
        overdue,
        dueToday,
        upcoming,
      });

      const sendResult = await dispatchEmail({
        to: recipient,
        subject: SUBJECT,
        html,
      });

      if (!sendResult.ok) {
        res.status(sendResult.status).json({ ok: false, error: sendResult.error });
        return;
      }

      res.status(200).json({ ok: true, provider: sendResult.provider });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error interno al enviar notificación.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`WGW Road Map server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
