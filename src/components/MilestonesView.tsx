import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Clock, Flag, Pencil, Scale, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { Milestone, ValidationStatus } from '../types/roadmap';
import { evaluateMilestoneTrafficLight, formatShortDate } from '../utils/calculations';
import { MilestoneSemaphore, ValidationTag } from './StatusText';

const MILESTONE_STATUSES: Milestone['status'][] = ['Pendiente', 'En curso', 'Cumplido'];

export const MilestonesView: React.FC = () => {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const {
    dataset,
    alerts,
    referenceDate,
    setSelectedTaskId,
    setActiveModule,
    navigateToTasksWithFilter,
    updateMilestone,
  } = useRoadMap();

  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null);
  const [status, setStatus] = useState<Milestone['status']>('Pendiente');
  const [responsible, setResponsible] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [targetDateLabel, setTargetDateLabel] = useState('');
  const [evidence, setEvidence] = useState('');
  const [comments, setComments] = useState('');
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('borrador');
  const [saving, setSaving] = useState(false);

  const projectMap = new Map(dataset.projects.map((p) => [p.id, p]));
  const areaMap = new Map(dataset.areas.map((a) => [a.id, a]));
  const taskMap = new Map(dataset.tasks.map((t) => [t.id, t]));

  const openEditModal = (ms: Milestone) => {
    setEditingMilestone(ms);
    setStatus(ms.status);
    setResponsible(ms.responsible ?? '');
    setTargetDate(ms.targetDate ?? '');
    setTargetDateLabel(ms.targetDateLabel ?? '');
    setEvidence(ms.evidence ?? '');
    setComments(ms.comments ?? '');
    setValidationStatus(ms.validationStatus);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMilestone) return;
    if (!isAdmin) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (targetDate.trim() && !isValidIsoDate(targetDate)) {
      showError('Ingresá una fecha válida.');
      return;
    }

    setSaving(true);
    try {
      await updateMilestone(editingMilestone.id, {
        status,
        responsible: responsible.trim() || null,
        targetDate: targetDate.trim() || null,
        targetDateLabel: targetDateLabel.trim() || 'A definir',
        evidence: evidence.trim() || null,
        comments: comments.trim(),
        validationStatus,
      });
      setEditingMilestone(null);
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
            <Flag className="w-4 h-4 text-neutral-600" />
            <h2 className="font-display text-sm font-semibold text-neutral-900">
              Registro de hitos estratégicos ({dataset.milestones.length})
            </h2>
          </div>
          <span className="text-xs text-neutral-500">
            Semáforo calculado por fechas reales y estado de tareas vinculadas
            {isAdmin ? ' · Edición habilitada para Administrador' : ''}
          </span>
        </div>

        <div className="overflow-x-auto mt-3">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                <th className="py-2.5 px-3 font-medium">Código</th>
                <th className="py-2.5 px-3 font-medium">Hito estratégico</th>
                <th className="py-2.5 px-3 font-medium">Proyecto</th>
                <th className="py-2.5 px-3 font-medium">Área</th>
                <th className="py-2.5 px-3 font-medium">Fecha objetivo</th>
                <th className="py-2.5 px-3 font-medium">Tareas vinculadas</th>
                <th className="py-2.5 px-3 font-medium">Semáforo</th>
                {isAdmin && <th className="py-2.5 px-3 font-medium text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {dataset.milestones.map((ms) => {
                const sem = evaluateMilestoneTrafficLight(ms, dataset.tasks, referenceDate);
                return (
                  <tr key={ms.id} className="hover:bg-neutral-50 align-top">
                    <td className="py-3 px-3 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                      {ms.code}
                    </td>
                    <td className="py-3 px-3 max-w-md">
                      <div className="font-medium text-neutral-900">{ms.title}</div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">{ms.description}</div>
                      <div className="text-[11px] text-neutral-600 mt-1">
                        <span className="font-medium">Criterio:</span> {ms.completionCriteria}
                      </div>
                      {ms.responsible && (
                        <div className="text-[11px] text-neutral-600 mt-0.5">
                          <span className="font-medium">Responsable:</span> {ms.responsible}
                        </div>
                      )}
                      {ms.evidence && (
                        <div className="text-[11px] text-emerald-800 mt-0.5">
                          <span className="font-medium">Evidencia:</span> {ms.evidence}
                        </div>
                      )}
                      {ms.comments && (
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          <span className="font-medium">Notas:</span> {ms.comments}
                        </div>
                      )}
                      <div className="mt-1 flex items-center gap-2">
                        <ValidationTag status={ms.validationStatus} />
                        <span className="text-[11px] text-neutral-500">· Estado: {ms.status}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                      {ms.projectId ? projectMap.get(ms.projectId)?.name : 'Transversal WGW'}
                    </td>
                    <td className="py-3 px-3 text-neutral-700 whitespace-nowrap">
                      {ms.areaId ? areaMap.get(ms.areaId)?.shortName : '—'}
                    </td>
                    <td className="py-3 px-3 text-neutral-800 whitespace-nowrap">
                      <div>{ms.targetDateLabel}</div>
                      {ms.targetDate && (
                        <div className="text-[11px] font-mono tabular-nums text-neutral-500 mt-0.5">
                          {formatShortDate(ms.targetDate)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        {ms.relatedTaskIds.map((tid) => {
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
                      <MilestoneSemaphore light={sem.light} label={sem.label} />
                      <div className="text-[11px] font-mono tabular-nums text-neutral-500 mt-0.5">
                        {sem.computedProgress}% tareas
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(ms)}
                          className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-100"
                          aria-label={`Editar hito ${ms.code}`}
                          title="Editar hito"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white border border-neutral-200 rounded-lg p-5">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
          <h3 className="font-display text-sm font-semibold text-neutral-900">
            Todas las alertas activas del sistema ({alerts.length})
          </h3>
          <span className="text-xs text-neutral-500">
            Actualizadas automáticamente desde la base única
          </span>
        </div>

        <div className="divide-y divide-neutral-200 mt-2">
          {alerts.map((alert) => (
            <button
              key={alert.id}
              type="button"
              onClick={() => {
                if (alert.relatedModule === 'tareas' && alert.taskFilterOverride) {
                  navigateToTasksWithFilter(alert.taskFilterOverride);
                } else {
                  setActiveModule(alert.relatedModule);
                }
              }}
              className="w-full py-3 px-2 -mx-2 rounded-md flex items-center justify-between gap-4 text-left hover:bg-neutral-50"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {alert.severity === 'critical' ? (
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                ) : alert.severity === 'warning' ? (
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <Scale className="w-4 h-4 text-neutral-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-neutral-900">{alert.title}</div>
                  <div className="text-xs text-neutral-500 mt-0.5">{alert.detail}</div>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            </button>
          ))}
        </div>
      </section>

      {editingMilestone && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="milestone-modal-title"
        >
          <div className="bg-white border border-neutral-200 rounded-lg max-w-xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <div className="font-mono text-[11px] text-neutral-500">{editingMilestone.code}</div>
                <h3 id="milestone-modal-title" className="font-display text-sm font-semibold text-neutral-900">
                  Actualizar hito estratégico
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingMilestone(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded text-neutral-800">
                <div className="font-medium">{editingMilestone.title}</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">{editingMilestone.completionCriteria}</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Estado del hito</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Milestone['status'])}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    {MILESTONE_STATUSES.map((st) => (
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
                  <label className="block font-medium text-neutral-700 mb-1">Responsable</label>
                  <input
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    placeholder="Sin definir"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Fecha objetivo (ISO)</label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Etiqueta de fecha objetivo
                </label>
                <input
                  type="text"
                  value={targetDateLabel}
                  onChange={(e) => setTargetDateLabel(e.target.value)}
                  placeholder="Ej: Última semana de enero de 2027"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Evidencia de cumplimiento
                </label>
                <textarea
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  rows={2}
                  placeholder="Acta, link de carpeta, documento o comprobante de cierre..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Comentarios</label>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={2}
                  placeholder="Observaciones de seguimiento..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div className="pt-3 border-t border-neutral-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingMilestone(null)}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar hito'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
