import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckSquare, ClipboardCheck, Download, Square, X } from 'lucide-react';
import {
  ALL_CHECKLIST_ITEM_IDS,
  createInitialSignatureDayChecklist,
  SIGNATURE_CHECKLIST_SECTIONS,
  TOTAL_SIGNATURE_CHECKLIST_ITEMS,
} from '../data/signatureChecklistTemplate';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { SignatureDayChecklist, SignatureOperation } from '../types/roadmap';
import { formatShortDate } from '../utils/calculations';

interface SignatureDayChecklistModalProps {
  operation: SignatureOperation;
  projectName: string;
  canEdit: boolean;
  referenceDate: string;
  onClose: () => void;
  onSave: (checklist: SignatureDayChecklist) => Promise<void>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadPrintableChecklistHtml(
  op: SignatureOperation,
  projectName: string,
  cl: SignatureDayChecklist
): void {
  const checkedCount = ALL_CHECKLIST_ITEM_IDS.filter((id) => Boolean(cl.checkedItems[id])).length;
  const signDateLabel = op.plannedSignDate ? formatShortDate(op.plannedSignDate) : 'Sin definir';
  const reviewDateLabel = cl.reviewDate ? formatShortDate(cl.reviewDate) : 'Sin definir';

  const sectionsHtml = SIGNATURE_CHECKLIST_SECTIONS.map((sec) => {
    const itemsHtml = sec.items
      .map((item) => {
        const isChecked = Boolean(cl.checkedItems[item.id]);
        let choiceSuffix = '';
        if (item.choiceField === 'requiresCert') {
          choiceSuffix = ` <span class="choice">(${cl.requiresCert ? `Respuesta: <strong>${escapeHtml(cl.requiresCert)}</strong>` : 'Sí / No'})</span>`;
        } else if (item.choiceField === 'certResponsible') {
          choiceSuffix = ` <span class="choice">(${cl.certResponsible ? `Responsable: <strong>${escapeHtml(cl.certResponsible)}</strong>` : 'WGW / Cliente / Escribanía / Otro'})</span>`;
        } else if (item.choiceField === 'sealingWithWgw') {
          choiceSuffix = ` <span class="choice">(${cl.sealingWithWgw ? `Respuesta: <strong>${escapeHtml(cl.sealingWithWgw)}</strong>` : 'Sí / No'})</span>`;
        }
        return `
          <div class="item ${isChecked ? 'checked' : ''}">
            <span class="box">${isChecked ? '&#9745;' : '&#9744;'}</span>
            <span class="label">${escapeHtml(item.label)}${choiceSuffix}</span>
          </div>`;
      })
      .join('');

    return `
      <section class="sec">
        <h3>${sec.number}. ${escapeHtml(sec.title)}</h3>
        <div class="items">${itemsHtml}</div>
      </section>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Checklist Previo a la Firma - ${escapeHtml(op.code)} (${escapeHtml(op.unitCode)})</title>
  <style>
    @page { size: A4; margin: 14mm 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #171717;
      margin: 0;
      padding: 20px;
      font-size: 11px;
      line-height: 1.4;
      background: #ffffff;
    }
    .doc { max-width: 780px; margin: 0 auto; }
    .header { text-align: center; margin-bottom: 14px; }
    .header h1 { margin: 0; font-size: 17px; font-weight: 700; letter-spacing: 0.02em; color: #0f172a; }
    .header .brand { font-size: 11px; color: #475569; margin-top: 2px; font-weight: 600; }
    .meta-line {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin: 10px 0 12px;
      font-size: 11px;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 6px;
    }
    h2 {
      font-size: 12px;
      font-weight: 700;
      margin: 14px 0 6px;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    table.info {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    table.info td {
      border: 1px solid #334155;
      padding: 4px 7px;
      font-size: 10.5px;
      vertical-align: middle;
    }
    table.info td.k {
      background: #e2e8f0;
      font-weight: 600;
      width: 18%;
    }
    table.info td.v { width: 32%; }
    .sec { margin-bottom: 10px; break-inside: avoid; }
    .sec h3 {
      font-size: 11.5px;
      font-weight: 700;
      margin: 8px 0 4px;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 2px;
    }
    .items { padding-left: 4px; }
    .item { display: flex; align-items: flex-start; gap: 6px; margin: 2.5px 0; }
    .item .box { font-size: 12px; line-height: 1.2; width: 14px; flex-shrink: 0; }
    .item.checked .label { color: #15803d; }
    .choice { color: #334155; font-size: 10.5px; }
    .obs-box {
      border: 1px solid #94a3b8;
      min-height: 54px;
      padding: 6px 8px;
      white-space: pre-wrap;
      margin-bottom: 12px;
      background: #fafafa;
    }
    .note { font-size: 10px; color: #334155; margin-top: 8px; }
    .footer {
      margin-top: 16px;
      text-align: center;
      font-size: 9.5px;
      color: #64748b;
      border-top: 1px solid #e2e8f0;
      padding-top: 6px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <h1>CHECKLIST PREVIO A LA FIRMA</h1>
      <div class="brand">WGW DESARROLLOS · ${escapeHtml(op.code)} (${escapeHtml(op.operationType)})</div>
    </div>

    <div class="meta-line">
      <div><strong>Responsable:</strong> Lu – Comercial</div>
      <div><strong>Momento de control:</strong> Día anterior a la firma</div>
      <div><strong>Avance:</strong> ${checkedCount}/${TOTAL_SIGNATURE_CHECKLIST_ITEMS} ítems</div>
    </div>

    <h2>Datos generales de la firma</h2>
    <table class="info">
      <tr>
        <td class="k">Proyecto</td>
        <td class="v">${escapeHtml(projectName)}</td>
        <td class="k">Unidad</td>
        <td class="v">${escapeHtml(op.unitCode)}</td>
      </tr>
      <tr>
        <td class="k">Comprador/es</td>
        <td class="v">${escapeHtml(op.buyerName)}</td>
        <td class="k">Broker</td>
        <td class="v">${escapeHtml(cl.broker ?? '—')}</td>
      </tr>
      <tr>
        <td class="k">Fecha de firma</td>
        <td class="v">${escapeHtml(signDateLabel)}</td>
        <td class="k">Horario</td>
        <td class="v">${escapeHtml(cl.signTime ?? '—')}</td>
      </tr>
      <tr>
        <td class="k">Lugar</td>
        <td class="v">${escapeHtml(cl.signLocation ?? '—')}</td>
        <td class="k">Responsable WGW</td>
        <td class="v">${escapeHtml(cl.wgwResponsible || 'Lu')}</td>
      </tr>
    </table>

    ${sectionsHtml}

    <h2>Observaciones / Pendientes</h2>
    <div class="obs-box">${cl.observations.trim() ? escapeHtml(cl.observations) : 'Sin observaciones registradas.'}</div>

    <h2>Aprobación final</h2>
    <table class="info">
      <tr>
        <td class="k">Estado del checklist</td>
        <td class="v"><strong>${escapeHtml(cl.finalStatus)}</strong></td>
        <td class="k">Fecha de revisión</td>
        <td class="v">${escapeHtml(reviewDateLabel)}</td>
      </tr>
    </table>

    <p class="note">
      <strong>Criterio de aprobación:</strong> El checklist debe estar completo el día anterior a la firma.
      Todo pendiente debe tener un responsable asignado y una resolución prevista antes de recibir al comprador.
    </p>

    <div class="footer">WGW DESARROLLOS | COORDINACIÓN DE FIRMAS</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `checklist_firma_${op.code}_${op.unitCode.replace(/[^a-zA-Z0-9_-]/g, '_')}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SignatureDayChecklistModal: React.FC<SignatureDayChecklistModalProps> = ({
  operation,
  projectName,
  canEdit,
  referenceDate,
  onClose,
  onSave,
}) => {
  const { showSuccess, showError } = useToast();
  const [draft, setDraft] = useState<SignatureDayChecklist>(() =>
    createInitialSignatureDayChecklist(operation)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(createInitialSignatureDayChecklist(operation));
  }, [operation]);

  const progress = useMemo(() => {
    let totalChecked = 0;
    let preSignChecked = 0;
    let preSignTotal = 0;

    for (const sec of SIGNATURE_CHECKLIST_SECTIONS) {
      for (const item of sec.items) {
        const done = Boolean(draft.checkedItems[item.id]);
        if (done) totalChecked += 1;
        if (sec.number <= 7) {
          preSignTotal += 1;
          if (done) preSignChecked += 1;
        }
      }
    }

    return {
      totalChecked,
      totalCount: TOTAL_SIGNATURE_CHECKLIST_ITEMS,
      preSignChecked,
      preSignTotal,
    };
  }, [draft.checkedItems]);

  const toggleItem = (itemId: string) => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      checkedItems: {
        ...prev.checkedItems,
        [itemId]: !prev.checkedItems[itemId],
      },
    }));
  };

  const setSectionAll = (sectionId: string, checked: boolean) => {
    if (!canEdit) return;
    const sec = SIGNATURE_CHECKLIST_SECTIONS.find((s) => s.id === sectionId);
    if (!sec) return;
    setDraft((prev) => {
      const nextChecked = { ...prev.checkedItems };
      for (const item of sec.items) {
        nextChecked[item.id] = checked;
      }
      return {
        ...prev,
        checkedItems: nextChecked,
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (draft.reviewDate && !isValidIsoDate(draft.reviewDate)) {
      showError('Ingresá una fecha válida.');
      return;
    }
    setSaving(true);
    try {
      await onSave(draft);
      showSuccess('Cambios guardados correctamente.');
      onClose();
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar los cambios.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-checklist-modal-title"
    >
      <form
        noValidate
        onSubmit={handleSave}
        className="bg-white border border-neutral-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-neutral-200 flex items-start justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <ClipboardCheck className="w-4 h-4 text-neutral-700 shrink-0" />
              <span className="font-mono font-medium text-neutral-800">{operation.code}</span>
              <span>·</span>
              <span>{operation.operationType}</span>
              <span>·</span>
              <span>Responsable: Lu – Comercial</span>
            </div>
            <h3
              id="day-checklist-modal-title"
              className="font-display text-base sm:text-lg font-semibold text-neutral-900 mt-1"
            >
              Checklist previo a la firma · {projectName} (Unidad {operation.unitCode})
            </h3>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Momento de control: Día anterior a la firma · Planilla de verificación operativa WGW Desarrollos.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                try {
                  downloadPrintableChecklistHtml(operation, projectName, draft);
                  showSuccess('Archivo exportado correctamente.');
                } catch {
                  showError('No fue posible generar el reporte.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-800 border border-neutral-200 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Descargar planilla</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md hover:bg-neutral-100"
              aria-label="Cerrar checklist"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra de resumen de avance */}
        <div className="px-5 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-neutral-500">Previo a la firma (Sec. 1–7): </span>
              <span className="font-mono tabular-nums font-semibold text-neutral-900">
                {progress.preSignChecked}/{progress.preSignTotal}
              </span>
            </div>
            <div>
              <span className="text-neutral-500">Total planilla (Sec. 1–8): </span>
              <span className="font-mono tabular-nums font-semibold text-neutral-900">
                {progress.totalChecked}/{progress.totalCount}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-neutral-500">Estado del checklist:</span>
            <span
              className={`font-semibold ${
                draft.finalStatus === 'Completo' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {draft.finalStatus}
            </span>
          </div>
        </div>

        {/* Cuerpo scrollable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {!canEdit && (
            <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-md text-neutral-600">
              Modo solo lectura. Para completar o modificar este checklist necesitás perfil Colaborador o Administrador.
            </div>
          )}

          {/* DATOS GENERALES DE LA FIRMA */}
          <section className="border border-neutral-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-neutral-100 border-b border-neutral-200 font-semibold text-neutral-900 tracking-wide uppercase text-[11px]">
              Datos generales de la firma
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white">
              <div>
                <div className="text-[11px] font-medium text-neutral-500 mb-1">Proyecto</div>
                <div className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-md text-neutral-900 font-medium">
                  {projectName}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-neutral-500 mb-1">Unidad</div>
                <div className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-md text-neutral-900 font-mono font-medium">
                  {operation.unitCode}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-neutral-500 mb-1">Comprador/es</div>
                <div className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-md text-neutral-900 font-medium">
                  {operation.buyerName}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Broker
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={120}
                  value={draft.broker ?? ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, broker: e.target.value }))}
                  placeholder="Nombre del broker o inmobiliaria"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
                />
              </div>

              <div>
                <div className="text-[11px] font-medium text-neutral-500 mb-1">Fecha de firma</div>
                <div className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-md text-neutral-900 font-mono tabular-nums">
                  {operation.plannedSignDate
                    ? formatShortDate(operation.plannedSignDate)
                    : 'Sin fecha prevista definida'}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Horario
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={40}
                  value={draft.signTime ?? ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, signTime: e.target.value }))}
                  placeholder="Ej.: 15:00 hs"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Lugar
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={160}
                  value={draft.signLocation ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, signLocation: e.target.value }))
                  }
                  placeholder="Ej.: Oficinas WGW / Escribanía"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Responsable WGW
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={120}
                  value={draft.wgwResponsible}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, wgwResponsible: e.target.value }))
                  }
                  placeholder="Lu"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
                />
              </div>
            </div>
          </section>

          {/* SECCIONES 1 A 8 */}
          <div className="space-y-4">
            {SIGNATURE_CHECKLIST_SECTIONS.map((sec) => {
              const secCheckedCount = sec.items.filter((it) =>
                Boolean(draft.checkedItems[it.id])
              ).length;
              const allChecked = secCheckedCount === sec.items.length;

              return (
                <section
                  key={sec.id}
                  className="border border-neutral-200 rounded-lg overflow-hidden bg-white"
                >
                  <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-900 text-[11px] tracking-wide uppercase">
                        {sec.number}. {sec.title}
                      </span>
                      {sec.number === 8 && (
                        <span className="text-[10px] font-medium text-neutral-500">
                          (Posterior al acto)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono tabular-nums text-[11px] font-semibold ${
                          allChecked ? 'text-emerald-700' : 'text-neutral-600'
                        }`}
                      >
                        {secCheckedCount}/{sec.items.length}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setSectionAll(sec.id, !allChecked)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-900 underline"
                        >
                          {allChecked ? (
                            <>
                              <Square className="w-3 h-3" />
                              <span>Desmarcar</span>
                            </>
                          ) : (
                            <>
                              <CheckSquare className="w-3 h-3" />
                              <span>Marcar sección</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-neutral-100">
                    {sec.items.map((item) => {
                      const isChecked = Boolean(draft.checkedItems[item.id]);

                      return (
                        <div
                          key={item.id}
                          className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                            isChecked ? 'bg-emerald-50/30' : 'bg-white'
                          }`}
                        >
                          <label
                            className={`inline-flex items-start gap-2.5 flex-1 ${
                              canEdit ? 'cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={isChecked}
                              onChange={() => toggleItem(item.id)}
                              className="mt-0.5 rounded border-neutral-300 accent-emerald-700 disabled:opacity-70"
                            />
                            <span
                              className={
                                isChecked
                                  ? 'text-neutral-800 font-medium'
                                  : 'text-neutral-700'
                              }
                            >
                              {item.label}
                            </span>
                          </label>

                          {item.choiceField === 'requiresCert' && (
                            <div className="flex items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                              {(['Sí', 'No'] as const).map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      requiresCert: prev.requiresCert === opt ? '' : opt,
                                      checkedItems: {
                                        ...prev.checkedItems,
                                        [item.id]: true,
                                      },
                                    }))
                                  }
                                  className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors disabled:opacity-70 ${
                                    draft.requiresCert === opt
                                      ? 'bg-neutral-900 text-white border-neutral-900'
                                      : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}

                          {item.choiceField === 'certResponsible' && (
                            <div className="flex flex-wrap items-center gap-1 pl-6 sm:pl-0 shrink-0">
                              {(['WGW', 'Cliente', 'Escribanía', 'Otro'] as const).map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      certResponsible: prev.certResponsible === opt ? '' : opt,
                                      checkedItems: {
                                        ...prev.checkedItems,
                                        [item.id]: true,
                                      },
                                    }))
                                  }
                                  className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors disabled:opacity-70 ${
                                    draft.certResponsible === opt
                                      ? 'bg-neutral-900 text-white border-neutral-900'
                                      : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}

                          {item.choiceField === 'sealingWithWgw' && (
                            <div className="flex items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                              {(['Sí', 'No'] as const).map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      sealingWithWgw: prev.sealingWithWgw === opt ? '' : opt,
                                      checkedItems: {
                                        ...prev.checkedItems,
                                        [item.id]: true,
                                      },
                                    }))
                                  }
                                  className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors disabled:opacity-70 ${
                                    draft.sealingWithWgw === opt
                                      ? 'bg-neutral-900 text-white border-neutral-900'
                                      : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* OBSERVACIONES / PENDIENTES */}
          <section className="border border-neutral-200 rounded-lg overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-neutral-100 border-b border-neutral-200 font-semibold text-neutral-900 tracking-wide uppercase text-[11px]">
              Observaciones / Pendientes
            </div>
            <div className="p-4">
              <textarea
                disabled={!canEdit}
                maxLength={2000}
                rows={3}
                value={draft.observations}
                onChange={(e) => setDraft((prev) => ({ ...prev, observations: e.target.value }))}
                placeholder="Detallá cada pendiente con su responsable asignado y resolución prevista antes de recibir al comprador..."
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
              />
            </div>
          </section>

          {/* APROBACIÓN FINAL */}
          <section className="border border-neutral-200 rounded-lg overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-neutral-100 border-b border-neutral-200 font-semibold text-neutral-900 tracking-wide uppercase text-[11px]">
              Aprobación final
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1.5">
                    Estado del checklist
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Pendiente', 'Completo'] as const).map((st) => {
                      const active = draft.finalStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              finalStatus: st,
                              reviewDate:
                                st === 'Completo' && !prev.reviewDate
                                  ? referenceDate
                                  : prev.reviewDate,
                            }))
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors disabled:opacity-70 ${
                            active
                              ? st === 'Completo'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-amber-700 text-white border-amber-700'
                              : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                          <span>{st}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1.5">
                    Fecha de revisión
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={draft.reviewDate ?? ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          reviewDate: e.target.value || null,
                        }))
                      }
                      className="flex-1 px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-600"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, reviewDate: referenceDate }))
                        }
                        className="px-2.5 py-2 text-[11px] font-medium border border-neutral-200 rounded-md bg-neutral-50 hover:bg-neutral-100 text-neutral-700"
                      >
                        Hoy
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-neutral-600 leading-relaxed bg-neutral-50 border border-neutral-200 rounded-md p-3">
                <strong className="text-neutral-900">Criterio de aprobación:</strong> El checklist
                debe estar completo el día anterior a la firma. Todo pendiente debe tener un
                responsable asignado y una resolución prevista antes de recibir al comprador.
              </p>

              {draft.updatedAt && (
                <div className="text-[11px] text-neutral-500">
                  Última actualización:{' '}
                  <span className="font-mono">{draft.updatedAt.slice(0, 10)}</span>
                  {draft.updatedBy ? ` por ${draft.updatedBy}` : ''}.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Pie del modal */}
        <div className="px-5 py-3.5 border-t border-neutral-200 bg-white flex items-center justify-between gap-3">
          <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
            {progress.totalChecked}/{progress.totalCount} ítems marcados
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
            >
              {canEdit ? 'Cancelar' : 'Cerrar'}
            </button>
            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Guardar checklist'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
