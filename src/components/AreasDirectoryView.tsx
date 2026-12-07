import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Pencil, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, useToast } from '../context/ToastContext';
import { TaskStatus, ValidationStatus } from '../types/roadmap';
import { ALL_TASK_STATUSES, formatShortDate } from '../utils/calculations';
import { PriorityText, ValidationTag } from './StatusText';

export const AreasDirectoryView: React.FC = () => {
  const { canEdit, isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const {
    dataset,
    selectedAreaId,
    setSelectedAreaId,
    getAreaStats,
    getAreaTasks,
    navigateToTasksWithFilter,
    setSelectedTaskId,
    setActiveModule,
    updateTask,
    updateAreaLead,
  } = useRoadMap();

  const selectedArea = dataset.areas.find((a) => a.id === selectedAreaId) ?? dataset.areas[0];
  const areaStats = getAreaStats(selectedArea.id);
  const areaTasks = getAreaTasks(selectedArea.id);
  const projectMap = new Map(dataset.projects.map((p) => [p.id, p]));

  const [editingLead, setEditingLead] = useState(false);
  const [leadDraft, setLeadDraft] = useState(selectedArea.confirmedLead ?? '');
  const [valDraft, setValDraft] = useState<ValidationStatus>(selectedArea.validationStatus);
  const [savingLead, setSavingLead] = useState(false);

  useEffect(() => {
    setEditingLead(false);
    setLeadDraft(selectedArea.confirmedLead ?? '');
    setValDraft(selectedArea.validationStatus);
  }, [selectedArea.id, selectedArea.confirmedLead, selectedArea.validationStatus]);

  const handleSaveLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    setSavingLead(true);
    try {
      await updateAreaLead(selectedArea.id, leadDraft.trim() || null, valDraft);
      setEditingLead(false);
      showSuccess('Cambios guardados correctamente.');
    } catch (error) {
      showError(formatToastError(error, 'No fue posible guardar los cambios.'));
    } finally {
      setSavingLead(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Listado lateral de áreas */}
      <section className="lg:col-span-4 bg-white border border-neutral-200 rounded-lg divide-y divide-neutral-200 self-start">
        <div className="px-4 py-3.5 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-neutral-600" />
            <h2 className="font-display text-sm font-semibold text-neutral-900">
              Áreas de trabajo ({dataset.areas.length})
            </h2>
          </div>
        </div>

        {dataset.areas.map((area) => {
          const stats = getAreaStats(area.id);
          const isActive = area.id === selectedArea.id;
          return (
            <button
              key={area.id}
              type="button"
              onClick={() => setSelectedAreaId(area.id)}
              className={`w-full text-left px-4 py-3.5 transition-colors ${
                isActive ? 'bg-neutral-900 text-white' : 'hover:bg-neutral-50 text-neutral-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium truncate">{area.name}</span>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    isActive ? 'text-amber-300' : 'text-neutral-700'
                  }`}
                >
                  {stats.percentage}%
                </span>
              </div>
              <div
                className={`text-[11px] mt-1 flex items-center justify-between ${
                  isActive ? 'text-neutral-300' : 'text-neutral-500'
                }`}
              >
                <span>{stats.totalTasks} tarea(s) asignadas</span>
                <span>{area.confirmedLead ?? 'Titular pendiente'}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Detalle del área seleccionada */}
      <section className="lg:col-span-8 bg-white border border-neutral-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-neutral-200">
          <div className="flex-1 min-w-0">
            {!editingLead ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                <span>
                  Responsable nominal:{' '}
                  <span
                    className={`font-medium ${
                      selectedArea.confirmedLead ? 'text-neutral-900' : 'text-amber-700'
                    }`}
                  >
                    {selectedArea.confirmedLead ?? 'Pendiente de confirmar por Dirección'}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <ValidationTag status={selectedArea.validationStatus} />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEditingLead(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Editar titular</span>
                  </button>
                )}
              </div>
            ) : (
              <form noValidate onSubmit={handleSaveLead} className="space-y-2 mb-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={leadDraft}
                    onChange={(e) => setLeadDraft(e.target.value)}
                    placeholder="Nombre del responsable titular"
                    className="px-2.5 py-1.5 border border-neutral-300 rounded text-neutral-900 min-w-[210px]"
                  />
                  <select
                    value={valDraft}
                    onChange={(e) => setValDraft(e.target.value as ValidationStatus)}
                    className="px-2.5 py-1.5 border border-neutral-300 rounded bg-white text-neutral-900"
                  >
                    <option value="validada">Validada</option>
                    <option value="borrador">Borrador preliminar</option>
                  </select>
                  <button
                    type="submit"
                    disabled={savingLead}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-neutral-900 text-white rounded font-medium hover:bg-neutral-800 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingLead ? 'Guardando...' : 'Guardar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLead(false);
                      setLeadDraft(selectedArea.confirmedLead ?? '');
                      setValDraft(selectedArea.validationStatus);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-neutral-100 text-neutral-700 rounded hover:bg-neutral-200"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancelar</span>
                  </button>
                </div>
              </form>
            )}

            <h3 className="font-display text-xl font-semibold text-neutral-900 mt-1">
              {selectedArea.name}
            </h3>
            <p className="text-sm text-neutral-600 mt-1.5 leading-relaxed">
              {selectedArea.description}
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigateToTasksWithFilter({ areaId: selectedArea.id })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 whitespace-nowrap shrink-0"
          >
            <span>Filtrar tareas del área</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="border border-neutral-200 rounded-md p-4 bg-neutral-50/70">
            <div className="text-xs font-semibold text-neutral-900 mb-2">
              Roles y responsabilidades definidas
            </div>
            <ul className="space-y-1.5 text-xs text-neutral-700 list-disc pl-4">
              {selectedArea.responsibilities.map((resp) => (
                <li key={resp}>{resp}</li>
              ))}
            </ul>
          </div>

          <div className="border border-neutral-200 rounded-md p-4 bg-neutral-50/70 grid grid-cols-2 gap-3 content-start">
            <div>
              <div className="text-[11px] text-neutral-500">Avance ponderado</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-0.5">
                {areaStats.percentage}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Tareas asignadas</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-0.5">
                {areaStats.totalTasks}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Atrasadas</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-red-700 mt-0.5">
                {areaStats.overdueCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Bloqueadas</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-red-700 mt-0.5">
                {areaStats.blockedCount}
              </div>
            </div>
          </div>
        </div>

        <div>
          <h4 className="font-display text-sm font-semibold text-neutral-900 mb-3">
            Tareas vinculadas al área ({areaTasks.length})
          </h4>
          {areaTasks.length === 0 ? (
            <div className="p-6 border border-neutral-200 rounded-md text-xs text-neutral-500">
              Esta área participa mediante aprobaciones y definiciones en el módulo de Decisiones pendientes.
            </div>
          ) : (
            <div className="border border-neutral-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <th className="py-2 px-3 font-medium">Código</th>
                    <th className="py-2 px-3 font-medium">Tarea</th>
                    <th className="py-2 px-3 font-medium">Proyecto</th>
                    <th className="py-2 px-3 font-medium">Vencimiento</th>
                    <th className="py-2 px-3 font-medium">Prioridad</th>
                    <th className="py-2 px-3 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {areaTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-neutral-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-neutral-600 whitespace-nowrap">
                        {t.code}
                      </td>
                      <td className="py-2 px-3 font-medium text-neutral-900">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTaskId(t.id);
                            setActiveModule('tareas');
                          }}
                          className="text-left hover:underline"
                        >
                          {t.title}
                        </button>
                      </td>
                      <td className="py-2 px-3 text-neutral-600 whitespace-nowrap">
                        {t.projectId ? projectMap.get(t.projectId)?.name : 'Transversal'}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-neutral-700 whitespace-nowrap">
                        {formatShortDate(t.dueDate)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <PriorityText priority={t.priority} />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <select
                          value={t.status}
                          disabled={!canEdit}
                          onChange={async (e) => {
                            if (!canEdit) {
                              showError('No tenés permisos para realizar esta acción.');
                              return;
                            }
                            const nextStatus = e.target.value as TaskStatus;
                            try {
                              await updateTask(t.id, { status: nextStatus });
                              showSuccess(
                                nextStatus === 'Completada'
                                  ? 'Tarea marcada como completada.'
                                  : 'Estado modificado correctamente.'
                              );
                            } catch (err) {
                              showError(formatToastError(err, 'No fue posible guardar la tarea.'));
                            }
                          }}
                          aria-label={`Estado de ${t.title}`}
                          className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white text-neutral-800 disabled:opacity-60"
                        >
                          {ALL_TASK_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
