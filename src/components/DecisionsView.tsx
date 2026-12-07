import React, { useState } from 'react';
import { Pencil, Scale, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { Decision, DecisionStatus, ValidationStatus } from '../types/roadmap';
import { formatShortDate } from '../utils/calculations';
import { DecisionStatusText, ValidationTag } from './StatusText';

const DECISION_STATUSES: DecisionStatus[] = [
  'Pendiente',
  'En evaluación',
  'Aprobada',
  'Rechazada',
  'Postergada',
];

export const DecisionsView: React.FC = () => {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const { dataset, referenceDate, setSelectedTaskId, setActiveModule, updateDecision } =
    useRoadMap();

  const [editingDecision, setEditingDecision] = useState<Decision | null>(null);
  const [status, setStatus] = useState<DecisionStatus>('Pendiente');
  const [resolution, setResolution] = useState('');
  const [approvalDate, setApprovalDate] = useState('');
  const [requiredDate, setRequiredDate] = useState('');
  const [requiredDateLabel, setRequiredDateLabel] = useState('');
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('borrador');
  const [saving, setSaving] = useState(false);

  const projectMap = new Map(dataset.projects.map((p) => [p.id, p]));
  const areaMap = new Map(dataset.areas.map((a) => [a.id, a]));
  const taskMap = new Map(dataset.tasks.map((t) => [t.id, t]));

  const openEditModal = (dec: Decision) => {
    setEditingDecision(dec);
    setStatus(dec.status);
    setResolution(dec.resolution ?? '');
    setApprovalDate(dec.approvalDate ?? '');
    setRequiredDate(dec.requiredDate ?? '');
    setRequiredDateLabel(dec.requiredDateLabel ?? '');
    setValidationStatus(dec.validationStatus);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDecision) return;
    if (!isAdmin) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (
      (approvalDate.trim() && !isValidIsoDate(approvalDate)) ||
      (requiredDate.trim() && !isValidIsoDate(requiredDate))
    ) {
      showError('Ingresá una fecha válida.');
      return;
    }

    setSaving(true);
    try {
      await updateDecision(editingDecision.id, {
        status,
        resolution: resolution.trim() || null,
        approvalDate:
          approvalDate.trim() || (status === 'Aprobada' ? referenceDate : null),
        requiredDate: requiredDate.trim() || null,
        requiredDateLabel: requiredDateLabel.trim() || 'A definir',
        validationStatus,
      });
      setEditingDecision(null);
      showSuccess('Cambios guardados correctamente.');
    } catch (error) {
      showError(formatToastError(error, 'No fue posible guardar los cambios.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-neutral-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-neutral-200">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-neutral-600" />
            <h2 className="font-display text-sm font-semibold text-neutral-900">
              Decisiones de Dirección ({dataset.decisions.length})
            </h2>
          </div>
          <span className="text-xs text-neutral-500">
            Registro ejecutivo de definiciones clave
            {isAdmin ? ' · Gestión de estado y resolución habilitada para Administrador' : ''}
          </span>
        </div>

        <div className="overflow-x-auto mt-3">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                <th className="py-2.5 px-3 font-medium">Código</th>
                <th className="py-2.5 px-3 font-medium">Tema y alcance</th>
                <th className="py-2.5 px-3 font-medium">Proyecto / Área</th>
                <th className="py-2.5 px-3 font-medium">Eleva</th>
                <th className="py-2.5 px-3 font-medium">Fecha requerida</th>
                <th className="py-2.5 px-3 font-medium">Tareas impactadas</th>
                <th className="py-2.5 px-3 font-medium">Estado</th>
                {isAdmin && <th className="py-2.5 px-3 font-medium text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {dataset.decisions.map((dec) => (
                <tr key={dec.id} className="hover:bg-neutral-50 align-top">
                  <td className="py-3 px-3 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                    {dec.code}
                  </td>
                  <td className="py-3 px-3 max-w-md">
                    <div className="font-medium text-neutral-900">{dec.topic}</div>
                    <div className="text-[11px] text-neutral-600 mt-0.5">{dec.description}</div>
                    <div className="text-[11px] text-amber-800 mt-1">
                      Impacto: {dec.scheduleImpact}
                    </div>
                    {dec.resolution && (
                      <div className="text-[11px] text-emerald-800 mt-1">
                        <span className="font-medium">Resolución:</span> {dec.resolution}
                      </div>
                    )}
                    <div className="mt-1 flex items-center gap-2">
                      <ValidationTag status={dec.validationStatus} />
                      {dec.approvalDate && (
                        <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                          · Definida el {formatShortDate(dec.approvalDate)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                    {dec.projectId ? projectMap.get(dec.projectId)?.name : 'Transversal WGW'}
                  </td>
                  <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                    {areaMap.get(dec.raisedByAreaId)?.shortName ?? '—'}
                  </td>
                  <td className="py-3 px-3 text-neutral-800 whitespace-nowrap">
                    <div>{dec.requiredDateLabel}</div>
                    {dec.requiredDate && (
                      <div className="text-[11px] font-mono tabular-nums text-neutral-500 mt-0.5">
                        {formatShortDate(dec.requiredDate)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1.5">
                      {dec.dependentTaskIds.map((tid) => {
                        const t = taskMap.get(tid);
                        if (!t) return null;
                        return (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => {
                              setSelectedTaskId(t.id);
                              setActiveModule('tareas');
                            }}
                            className="font-mono text-[11px] px-1.5 py-0.5 border border-neutral-200 rounded bg-neutral-50 hover:bg-neutral-100 text-neutral-800"
                          >
                            {t.code}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {isAdmin ? (
                      <select
                        value={dec.status}
                        onChange={async (e) => {
                          if (!isAdmin) {
                            showError('No tenés permisos para realizar esta acción.');
                            return;
                          }
                          const nextStatus = e.target.value as DecisionStatus;
                          try {
                            await updateDecision(dec.id, {
                              status: nextStatus,
                              approvalDate:
                                nextStatus === 'Aprobada'
                                  ? dec.approvalDate ?? referenceDate
                                  : nextStatus === 'Pendiente' || nextStatus === 'En evaluación'
                                    ? null
                                    : dec.approvalDate,
                            });
                            showSuccess('Estado modificado correctamente.');
                          } catch (err) {
                            showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                          }
                        }}
                        aria-label={`Estado de decisión ${dec.code}`}
                        className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white text-neutral-900"
                      >
                        {DECISION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <DecisionStatusText status={dec.status} />
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(dec)}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-100"
                        aria-label={`Editar decisión ${dec.code}`}
                        title="Editar resolución"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editingDecision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="decision-modal-title"
        >
          <div className="bg-white border border-neutral-200 rounded-lg max-w-xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <div className="font-mono text-[11px] text-neutral-500">{editingDecision.code}</div>
                <h3 id="decision-modal-title" className="font-display text-sm font-semibold text-neutral-900">
                  Registrar resolución de Dirección
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingDecision(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded text-neutral-800">
                <div className="font-medium">{editingDecision.topic}</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">{editingDecision.description}</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Estado</label>
                  <select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as DecisionStatus;
                      setStatus(next);
                      if (next === 'Aprobada' && !approvalDate) {
                        setApprovalDate(referenceDate);
                      }
                    }}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    {DECISION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Validación</label>
                  <select
                    value={validationStatus}
                    onChange={(e) => setValidationStatus(e.target.value as ValidationStatus)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    <option value="validada">Validada</option>
                    <option value="borrador">Borrador preliminar</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Fecha de aprobación / resolución
                  </label>
                  <input
                    type="date"
                    value={approvalDate}
                    onChange={(e) => setApprovalDate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Fecha requerida (ISO)
                  </label>
                  <input
                    type="date"
                    value={requiredDate}
                    onChange={(e) => setRequiredDate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Etiqueta de fecha requerida
                </label>
                <input
                  type="text"
                  value={requiredDateLabel}
                  onChange={(e) => setRequiredDateLabel(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Resolución adoptada
                </label>
                <textarea
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  rows={3}
                  placeholder="Detalle de la decisión aprobada o criterio definido por Dirección..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div className="pt-3 border-t border-neutral-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingDecision(null)}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar decisión'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
