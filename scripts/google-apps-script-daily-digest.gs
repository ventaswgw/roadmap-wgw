/**
 * ROAD MAP WGW DESARROLLOS - Recordatorio Diario Automatico (09:00 AM ART, Lun-Vie)
 * Ejecucion 100% gratuita con la aplicacion cerrada usando Google Apps Script + Firestore REST + Resend.
 *
 * CONFIGURACION (solo una vez en script.google.com):
 * 1. Crea un proyecto nuevo en https://script.google.com con tu cuenta Google.
 * 2. Pega este codigo completo en Codigo.gs y guarda.
 * 3. En Configuracion del proyecto (engranaje) -> Propiedades de la secuencia de comandos, agrega:
 *    - FIREBASE_WEB_API_KEY : tu apiKey publica de firebase-applet-config.json
 *    - FIREBASE_PROJECT_ID  : gen-lang-client-0030463718
 *    - FIRESTORE_DB_ID      : ai-studio-roadmapwgwdesarr-02db0658-2338-494f-a90c-0dd85817bcc3
 *    - FIREBASE_ADMIN_EMAIL : correo Administrador verificado (ej. ventas@wgwdesarrollos.com)
 *    - FIREBASE_ADMIN_PASS  : contrasena de acceso de ese usuario en la app
 *    - RESEND_API_KEY       : tu clave re_... de Resend
 *    - EMAIL_FROM           : (opcional) ej. Road Map WGW <notificaciones@wgwdesarrollos.com>
 * 4. En el editor, selecciona la funcion `instalarDisparadorDiario` y presiona Ejecutar (autoriza permisos).
 * 5. Para probar hoy mismo sin esperar a las 09:00, ejecuta `probarEnvioAhora`.
 */

var WGW_TIME_ZONE = 'America/Argentina/Buenos_Aires';
var WGW_SUBJECT = 'ROAD MAP WGW – Resumen diario de tareas';

function instalarDisparadorDiario() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'verificarYEnviarResumenDiario') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('verificarYEnviarResumenDiario')
    .timeBased()
    .everyMinutes(15)
    .create();
  Logger.log('Disparador instalado correctamente (verifica cada 15 min para enviar a las 09:00 ART lun-vie).');
}

function probarEnvioAhora() {
  ejecutarResumenDiario_(true);
}

function verificarYEnviarResumenDiario() {
  ejecutarResumenDiario_(false);
}

function ejecutarResumenDiario_(forceManual) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var dateKey = Utilities.formatDate(now, WGW_TIME_ZONE, 'yyyy-MM-dd');
  var hhmm = Utilities.formatDate(now, WGW_TIME_ZONE, 'HH:mm');
  var dayNum = Number(Utilities.formatDate(now, WGW_TIME_ZONE, 'u')); // 1=Lun .. 7=Dom
  var isWeekend = dayNum === 6 || dayNum === 7;

  if (!forceManual) {
    var cachedSentDate = props.getProperty('LAST_SENT_DATE');
    if (cachedSentDate === dateKey) return;
    if (hhmm < '09:00') {
      // Aun antes del horario minimo habitual (se validara sendTime exacto al consultar Firestore)
    }
  }

  var apiKey = requiredProp_(props, 'FIREBASE_WEB_API_KEY');
  var projectId = props.getProperty('FIREBASE_PROJECT_ID') || 'gen-lang-client-0030463718';
  var dbId = props.getProperty('FIRESTORE_DB_ID') || 'ai-studio-roadmapwgwdesarr-02db0658-2338-494f-a90c-0dd85817bcc3';
  var adminEmail = requiredProp_(props, 'FIREBASE_ADMIN_EMAIL');
  var adminPass = requiredProp_(props, 'FIREBASE_ADMIN_PASS');
  var resendKey = requiredProp_(props, 'RESEND_API_KEY');
  var emailFrom = props.getProperty('EMAIL_FROM') || 'Road Map WGW <onboarding@resend.dev>';

  var idToken = signInFirebase_(apiKey, adminEmail, adminPass);
  var baseUrl =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(projectId) +
    '/databases/' +
    encodeURIComponent(dbId) +
    '/documents';

  var configDoc = firestoreGetDoc_(baseUrl + '/notification_config/main', idToken);
  var enabled = configDoc ? boolField_(configDoc, 'enabled', true) : true;
  var recipientEmail = configDoc ? strField_(configDoc, 'recipientEmail', adminEmail) : adminEmail;
  var sendTime = configDoc ? strField_(configDoc, 'sendTime', '09:00') : '09:00';
  var includeWeekends = configDoc ? boolField_(configDoc, 'includeWeekends', false) : false;
  var appUrl = configDoc ? strField_(configDoc, 'appUrl', '') : '';

  if (!forceManual) {
    if (!enabled || !recipientEmail) return;
    if (isWeekend && !includeWeekends) return;
    if (hhmm < sendTime) return;

    var existingLog = firestoreGetDoc_(baseUrl + '/notification_logs/scheduled-' + dateKey, idToken);
    if (existingLog) {
      props.setProperty('LAST_SENT_DATE', dateKey);
      return;
    }
  }

  var tasks = firestoreListCollection_(baseUrl + '/tasks', idToken);
  var projects = firestoreListCollection_(baseUrl + '/projects', idToken);
  var workstreams = firestoreListCollection_(baseUrl + '/workstreams', idToken);

  var projectMap = {};
  for (var p = 0; p < projects.length; p++) {
    var pid = strField_(projects[p], 'id', '');
    if (pid) projectMap[pid] = strField_(projects[p], 'name', pid);
  }

  var wsMap = {};
  for (var w = 0; w < workstreams.length; w++) {
    var wid = strField_(workstreams[w], 'id', '');
    var wnum = numField_(workstreams[w], 'number', 0);
    var wname = strField_(workstreams[w], 'name', wid);
    if (wid) wsMap[wid] = wnum + '. ' + wname;
  }

  var upcomingEnd = addDaysIso_(dateKey, 3);
  var pending = [];
  var overdue = [];
  var dueToday = [];
  var upcoming = [];

  for (var i = 0; i < tasks.length; i++) {
    var doc = tasks[i];
    var status = strField_(doc, 'status', 'Pendiente');
    if (status === 'Completada') continue;

    var isBlocked = boolField_(doc, 'isBlocked', false);
    var dueDate = nullableStrField_(doc, 'dueDate');
    var projectIdVal = nullableStrField_(doc, 'projectId');
    var wsIdVal = strField_(doc, 'workstreamId', '');
    var item = {
      code: strField_(doc, 'code', ''),
      title: strField_(doc, 'title', ''),
      workstreamName: wsMap[wsIdVal] || 'Sin frente',
      projectName: projectIdVal ? (projectMap[projectIdVal] || 'Proyecto') : 'Transversal WGW',
      responsible: nullableStrField_(doc, 'executorResponsible') || 'Pendiente de definir',
      priority: strField_(doc, 'priority', 'Media'),
      dueDate: dueDate || 'Sin fecha',
      status: isBlocked ? status + ' (Bloqueada)' : status,
    };

    pending.push(item);
    if (dueDate) {
      if (dueDate < dateKey) overdue.push(item);
      else if (dueDate === dateKey) dueToday.push(item);
      else if (dueDate > dateKey && dueDate <= upcomingEnd) upcoming.push(item);
    }
  }

  var sortByDue = function (a, b) {
    return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
  };
  overdue.sort(sortByDue);
  dueToday.sort(sortByDue);
  upcoming.sort(sortByDue);

  var html = buildDigestHtml_(dateKey, appUrl, pending.length, overdue, dueToday, upcoming);
  var logId = forceManual ? 'nlog-gas-' + Date.now() : 'scheduled-' + dateKey;

  try {
    sendViaResend_(resendKey, emailFrom, recipientEmail, WGW_SUBJECT, html);
    writeNotificationLog_(baseUrl, idToken, logId, {
      id: logId,
      dateKey: dateKey,
      sentAt: new Date().toISOString(),
      recipientEmail: recipientEmail,
      mode: forceManual ? 'manual_test' : 'scheduled',
      status: 'sent',
      overdueCount: overdue.length,
      dueTodayCount: dueToday.length,
      upcomingCount: upcoming.length,
      subject: WGW_SUBJECT,
      errorMessage: null,
    });
    if (!forceManual) props.setProperty('LAST_SENT_DATE', dateKey);
  } catch (err) {
    writeNotificationLog_(baseUrl, idToken, logId, {
      id: logId,
      dateKey: dateKey,
      sentAt: new Date().toISOString(),
      recipientEmail: recipientEmail,
      mode: forceManual ? 'manual_test' : 'scheduled',
      status: 'error',
      overdueCount: overdue.length,
      dueTodayCount: dueToday.length,
      upcomingCount: upcoming.length,
      subject: WGW_SUBJECT,
      errorMessage: String(err).slice(0, 950),
    });
    throw err;
  }
}

function requiredProp_(props, key) {
  var val = props.getProperty(key);
  if (!val) throw new Error('Falta configurar Script Property: ' + key);
  return val;
}

function signInFirebase_(apiKey, email, password) {
  var url = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey);
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({ email: email, password: password, returnSecureToken: true }),
  });
  var data = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200 || !data.idToken) {
    throw new Error('Error Firebase Auth: ' + res.getContentText());
  }
  return data.idToken;
}

function firestoreGetDoc_(docUrl, idToken) {
  var res = UrlFetchApp.fetch(docUrl, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + idToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) {
    throw new Error('Error leyendo Firestore (' + res.getResponseCode() + '): ' + res.getContentText());
  }
  return JSON.parse(res.getContentText());
}

function firestoreListCollection_(collectionUrl, idToken) {
  var lastSlash = collectionUrl.lastIndexOf('/');
  var docsBase = collectionUrl.slice(0, lastSlash);
  var collectionId = collectionUrl.slice(lastSlash + 1);
  var url = docsBase + ':runQuery';
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + idToken },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionId }],
      },
    }),
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Error listando Firestore (' + res.getResponseCode() + '): ' + res.getContentText());
  }
  var rows = JSON.parse(res.getContentText());
  var docs = [];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i] && rows[i].document) {
      docs.push(rows[i].document);
    }
  }
  return docs;
}

function writeNotificationLog_(baseUrl, idToken, logId, entry) {
  var fields = {
    id: { stringValue: entry.id },
    dateKey: { stringValue: entry.dateKey },
    sentAt: { stringValue: entry.sentAt },
    recipientEmail: { stringValue: entry.recipientEmail },
    mode: { stringValue: entry.mode },
    status: { stringValue: entry.status },
    overdueCount: { integerValue: String(entry.overdueCount) },
    dueTodayCount: { integerValue: String(entry.dueTodayCount) },
    upcomingCount: { integerValue: String(entry.upcomingCount) },
    subject: { stringValue: entry.subject },
    errorMessage: entry.errorMessage ? { stringValue: entry.errorMessage } : { nullValue: null },
  };
  UrlFetchApp.fetch(baseUrl + '/notification_logs/' + encodeURIComponent(logId), {
    method: 'patch',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + idToken },
    muteHttpExceptions: true,
    payload: JSON.stringify({ fields: fields }),
  });
}

function sendViaResend_(apiKey, from, to, subject, html) {
  var res = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + apiKey },
    muteHttpExceptions: true,
    payload: JSON.stringify({ from: from, to: [to], subject: subject, html: html }),
  });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error('Resend HTTP ' + res.getResponseCode() + ': ' + res.getContentText());
  }
}

function strField_(doc, key, fallback) {
  var f = doc.fields && doc.fields[key];
  return f && typeof f.stringValue === 'string' ? f.stringValue : fallback;
}

function nullableStrField_(doc, key) {
  var f = doc.fields && doc.fields[key];
  return f && typeof f.stringValue === 'string' && f.stringValue !== '' ? f.stringValue : null;
}

function boolField_(doc, key, fallback) {
  var f = doc.fields && doc.fields[key];
  return f && typeof f.booleanValue === 'boolean' ? f.booleanValue : fallback;
}

function numField_(doc, key, fallback) {
  var f = doc.fields && doc.fields[key];
  if (!f) return fallback;
  if (f.integerValue !== undefined) return Number(f.integerValue);
  if (f.doubleValue !== undefined) return Number(f.doubleValue);
  return fallback;
}

function addDaysIso_(isoDate, days) {
  var parts = isoDate.split('-');
  var dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + days));
  return dt.toISOString().slice(0, 10);
}

function escapeHtml_(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSectionHtml_(title, accentHex, items) {
  if (!items.length) {
    return (
      '<div style="margin-top:16px;border:1px solid #e5e5e5;border-radius:6px;padding:12px;">' +
      '<strong style="color:' + accentHex + ';font-size:13px;">' + escapeHtml_(title) + ' (0)</strong>' +
      '<div style="font-size:12px;color:#737373;margin-top:4px;">Sin tareas en esta seccion.</div></div>'
    );
  }
  var rows = '';
  for (var i = 0; i < items.length && i < 60; i++) {
    var it = items[i];
    rows +=
      '<tr>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">' + escapeHtml_(it.code) + '</td>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:12px;"><strong>' + escapeHtml_(it.title) + '</strong><br/><span style="font-size:11px;color:#737373;">' + escapeHtml_(it.workstreamName) + ' · ' + escapeHtml_(it.projectName) + '</span></td>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:12px;">' + escapeHtml_(it.responsible) + '</td>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">' + escapeHtml_(it.priority) + '</td>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-family:monospace;font-size:11px;">' + escapeHtml_(it.dueDate) + '</td>' +
      '<td style="padding:7px 9px;border-bottom:1px solid #f0f0f0;font-size:11px;">' + escapeHtml_(it.status) + '</td>' +
      '</tr>';
  }
  return (
    '<div style="margin-top:18px;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">' +
    '<div style="background:#fafafa;padding:10px 14px;border-bottom:1px solid #e5e5e5;font-size:13px;font-weight:600;color:' + accentHex + ';">' + escapeHtml_(title) + ' (' + items.length + ')</div>' +
    '<table style="width:100%;border-collapse:collapse;text-align:left;"><thead><tr style="background:#f5f5f5;font-size:11px;color:#525252;">' +
    '<th style="padding:6px 9px;">Codigo</th><th style="padding:6px 9px;">Tarea</th><th style="padding:6px 9px;">Responsable</th><th style="padding:6px 9px;">Prioridad</th><th style="padding:6px 9px;">Vencimiento</th><th style="padding:6px 9px;">Estado</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>'
  );
}

function buildDigestHtml_(dateKey, appUrl, totalPending, overdue, dueToday, upcoming) {
  var safeUrl = appUrl && /^https?:\/\//i.test(appUrl) ? appUrl : '';
  return (
    '<!DOCTYPE html><html lang="es"><body style="margin:0;padding:24px;background:#f5f5f5;font-family:sans-serif;color:#171717;">' +
    '<div style="max-width:740px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;overflow:hidden;">' +
    '<div style="background:#171717;color:#ffffff;padding:18px 22px;">' +
    '<div style="font-size:11px;text-transform:uppercase;color:#a3a3a3;">WGW Desarrollos · Planificacion</div>' +
    '<h1 style="margin:4px 0 0 0;font-size:18px;">Resumen diario de tareas pendientes (' + escapeHtml_(dateKey) + ')</h1>' +
    '</div><div style="padding:22px;">' +
    '<p style="font-size:13px;margin:0 0 12px 0;">Vencidas: <strong>' + overdue.length + '</strong> · Hoy: <strong>' + dueToday.length + '</strong> · Proximos 3 dias: <strong>' + upcoming.length + '</strong> · Pendientes totales: <strong>' + totalPending + '</strong></p>' +
    renderSectionHtml_('A. Tareas vencidas', '#b91c1c', overdue) +
    renderSectionHtml_('B. Tareas para hoy', '#b45309', dueToday) +
    renderSectionHtml_('C. Proximos vencimientos (3 dias)', '#171717', upcoming) +
    (safeUrl ? '<div style="margin-top:20px;text-align:right;"><a href="' + escapeHtml_(safeUrl) + '" style="display:inline-block;padding:10px 16px;background:#171717;color:#fff;text-decoration:none;border-radius:6px;font-size:12px;">Abrir Road Map WGW</a></div>' : '') +
    '</div></div></body></html>'
  );
}
