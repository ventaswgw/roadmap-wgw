import React, { useState } from 'react';
import { ArrowRight, Building2, Calendar, FileCheck2, Flag, Pencil, Scale, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { PriorityLevel, Project, TaskStatus, ValidationStatus } from '../types/roadmap';
import {
  ALL_TASK_STATUSES,
  evaluateMilestoneTrafficLight,
  evaluateSignatureOperation,
  formatShortDate,
} from '../utils/calculations';
import {
  DecisionStatusText,
  MilestoneSemaphore,
  PriorityText,
  TaskStatusLabel,
  ValidationTag,
} from './StatusText';

export const ProjectsDirectoryView: React.FC = () => {
  const { canEdit, isAdmin } = useAuth();
  const {
    dataset,
    selectedProjectId,
    setSelectedProjectId,
    getProjectStats,
    getProjectTasks,
    navigateToTasksWithFilter,
    setSelectedTaskId,
    setActiveModule,
    updateTask,
    updateProject,
    referenceDate,
  } = useRoadMap();

  const [editOpen, setEditOpen] = useState(false);
  const [statusDraft, setStatusDraft] = useState<Project['status']>('En preparación');
  const [priorityDraft, setPriorityDraft] = useState<PriorityLevel>('Alta');
  const [objectiveDraft, setObjectiveDraft] = useState('');
  const [launchDraft, setLaunchDraft] = useState('');
  const [constructionDraft, setConstructionDraft] = useState('');
  const [observationsDraft, setObservationsDraft] = useState('');
  const [validationDraft, setValidationDraft] = useState<ValidationStatus>('borrador');
  const [savingProject, setSavingProject] = useState(false);
  const [projectError, setProjectError] = useState('');

  const selectedProject =
    dataset.projects.find((p) => p.id === selectedProjectId) ?? dataset.projects[0];
  const projectStats = getProjectStats(selectedProject.id);
  const projectTasks = getProjectTasks(selectedProject.id);
  const projectMilestones = dataset.milestones.filter((m) => m.projectId === selectedProject.id);
  const projectDecisions = dataset.decisions.filter((d) => d.projectId === selectedProject.id);
  const projectSignatures = dataset.signatureOperations.filter(
    (s) => s.projectId === selectedProject.id
  );
  const projectSigPending = projectSignatures.filter(
    (s) => evaluateSignatureOperation(s, referenceDate).isPendingSignature
  ).length;
  const projectSigSigned = projectSignatures.filter(
    (s) => evaluateSignatureOperation(s, referenceDate).isFormallySigned
  ).length;
  const projectSigReservations = projectSignatures.filter(
    (s) => s.operationType === 'Reserva' && s.status !== 'Suspendida'
  ).length;

  const areaMap = new Map(dataset.areas.map((a) => [a.id, a]));

  const sohoCommercialTasks =
    selectedProject.id === 'proj-soho'
      ? projectTasks.filter((t) => t.sohoTrack === 'comercial')
      : [];
  const sohoConstructionTasks =
    selectedProject.id === 'proj-soho'
      ? projectTasks.filter((t) => t.sohoTrack === 'obra')
      : [];

  return (
    <div className="space-y-6">
      {/* Selector de los 5 desarrollos */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {dataset.projects.map((proj) => {
          const stats = getProjectStats(proj.id);
          const isActive = proj.id === selectedProject.id;
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => setSelectedProjectId(proj.id)}
              className={`text-left p-4 rounded-lg border transition-colors ${
                isActive
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`font-mono ${isActive ? 'text-neutral-300' : 'text-neutral-500'}`}>
                  {proj.code}
                </span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    isActive ? 'text-amber-300' : 'text-neutral-800'
                  }`}
                >
                  {stats.percentage}%
                </span>
              </div>
              <div className="font-display text-sm font-semibold mt-1.5 truncate">{proj.name}</div>
              <div
                className={`text-[11px] mt-1 ${
                  isActive ? 'text-neutral-300' : 'text-neutral-500'
                }`}
              >
                {stats.totalTasks} tareas · {proj.priority}
              </div>
            </button>
          );
        })}
      </section>

      {/* Ficha del proyecto seleccionado */}
      <section className="bg-white border border-neutral-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 pb-5 border-b border-neutral-200">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
              <Building2 className="w-3.5 h-3.5 text-neutral-500" />
              <span className="font-mono text-neutral-700">{selectedProject.code}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedProject.location ?? 'Ubicación pendiente'}</span>
              <span aria-hidden="true">·</span>
              <PriorityText priority={selectedProject.priority} />
              <span aria-hidden="true">·</span>
              <ValidationTag status={selectedProject.validationStatus} />
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusDraft(selectedProject.status);
                    setPriorityDraft(selectedProject.priority);
                    setObjectiveDraft(selectedProject.commercialObjective ?? '');
                    setLaunchDraft(selectedProject.launchWindow ?? '');
                    setConstructionDraft(selectedProject.constructionStartGoal ?? '');
                    setObservationsDraft(selectedProject.observations ?? '');
                    setValidationDraft(selectedProject.validationStatus);
                    setProjectError('');
                    setEditOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded ml-1"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Editar ficha</span>
                </button>
              )}
            </div>
            <h2 className="font-display text-xl font-semibold text-neutral-900">
              {selectedProject.name}
            </h2>
            <p className="text-sm text-neutral-600 leading-relaxed">{selectedProject.description}</p>
          </div>

          <div className="flex items-center gap-5 shrink-0 bg-neutral-50 border border-neutral-200 rounded-md px-5 py-4">
            <div>
              <div className="text-xs text-neutral-500">Avance ponderado</div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-neutral-900 mt-0.5">
                {projectStats.percentage}%
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {projectStats.completedCount}/{projectStats.totalTasks} tareas finalizadas
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigateToTasksWithFilter({ projectId: selectedProject.id })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-neutral-200 rounded-md text-neutral-800 hover:bg-neutral-100 whitespace-nowrap"
            >
              <span>Ver en tabla</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50/70">
            <div className="text-neutral-500 font-medium">Objetivo comercial</div>
            <div className="text-neutral-800 mt-1 leading-relaxed">
              {selectedProject.commercialObjective ?? 'Pendiente de definición'}
            </div>
          </div>
          <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50/70">
            <div className="text-neutral-500 font-medium">Estado general</div>
            <div className="text-neutral-900 font-medium mt-1">{selectedProject.status}</div>
            <div className="text-neutral-600 mt-1">
              {projectStats.blockedCount} bloqueada(s) · {projectStats.overdueCount} atrasada(s)
            </div>
          </div>
          <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50/70">
            <div className="text-neutral-500 font-medium">Observaciones de validación</div>
            <div className="text-neutral-800 mt-1 leading-relaxed">
              {selectedProject.observations}
            </div>
          </div>
        </div>

        {/* Panel especial INSPIRA SOHO: doble vía independiente */}
        {selectedProject.isSpecialFocus && (
          <div className="pt-2 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-neutral-200">
              <div>
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Estructura de seguimiento dual — INSPIRA SOHO Malabia
                </h3>
                <p className="text-xs text-neutral-500">
                  Separación estricta entre preparación comercial y condiciones técnicas/presupuestarias de comienzo de obra.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-neutral-700 font-mono tabular-nums">
                <span>Lanzamiento: {selectedProject.launchWindow}</span>
                <span aria-hidden="true">·</span>
                <span>Obra: {selectedProject.constructionStartGoal}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-neutral-200 rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-neutral-900">
                    Línea A · Preparación del lanzamiento comercial
                  </div>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {sohoCommercialTasks.length} tareas
                  </span>
                </div>
                <div className="divide-y divide-neutral-200">
                  {sohoCommercialTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTaskId(t.id);
                        setActiveModule('tareas');
                      }}
                      className="w-full py-2 text-left flex items-center justify-between gap-3 hover:bg-neutral-50 text-xs"
                    >
                      <span className="truncate text-neutral-800">
                        <span className="font-mono text-neutral-500 mr-1.5">{t.code}</span>
                        {t.title}
                      </span>
                      <TaskStatusLabel status={t.status} isBlocked={t.isBlocked} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-neutral-200 rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-neutral-900">
                    Línea B · Preparación para el comienzo de obra
                  </div>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {sohoConstructionTasks.length} tareas
                  </span>
                </div>
                <div className="divide-y divide-neutral-200">
                  {sohoConstructionTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTaskId(t.id);
                        setActiveModule('tareas');
                      }}
                      className="w-full py-2 text-left flex items-center justify-between gap-3 hover:bg-neutral-50 text-xs"
                    >
                      <span className="truncate text-neutral-800">
                        <span className="font-mono text-neutral-500 mr-1.5">{t.code}</span>
                        {t.title}
                      </span>
                      <TaskStatusLabel status={t.status} isBlocked={t.isBlocked} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tareas, hitos y decisiones vinculadas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2">
          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-semibold text-neutral-900 mb-3">
              Tareas asignadas directamente al proyecto ({projectTasks.length})
            </h3>
            <div className="border border-neutral-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <th className="py-2 px-3 font-medium">Código</th>
                    <th className="py-2 px-3 font-medium">Tarea</th>
                    <th className="py-2 px-3 font-medium">Área</th>
                    <th className="py-2 px-3 font-medium">Vencimiento</th>
                    <th className="py-2 px-3 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {projectTasks.map((t) => (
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
                        {areaMap.get(t.areaId)?.shortName}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-neutral-700 whitespace-nowrap">
                        {formatShortDate(t.dueDate)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <select
                          value={t.status}
                          disabled={!canEdit}
                          onChange={(e) =>
                            void updateTask(t.id, { status: e.target.value as TaskStatus })
                          }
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
          </div>

          <div className="space-y-4">
            <div className="border border-neutral-200 rounded-md p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 mb-2">
                <Flag className="w-3.5 h-3.5 text-neutral-600" />
                <span>Hitos del proyecto ({projectMilestones.length})</span>
              </div>
              {projectMilestones.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Este proyecto se rige por los hitos transversales del Road Map.
                </p>
              ) : (
                <div className="divide-y divide-neutral-200">
                  {projectMilestones.map((ms) => {
                    const sem = evaluateMilestoneTrafficLight(ms, dataset.tasks, referenceDate);
                    return (
                      <div key={ms.id} className="py-2 text-xs">
                        <div className="font-medium text-neutral-900">
                          {ms.code} · {ms.title}
                        </div>
                        <div className="flex items-center justify-between mt-1 text-neutral-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            <span>{ms.targetDateLabel}</span>
                          </span>
                          <MilestoneSemaphore light={sem.light} label={sem.label} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border border-neutral-200 rounded-md p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 mb-2">
                <Scale className="w-3.5 h-3.5 text-neutral-600" />
                <span>Decisiones vinculadas ({projectDecisions.length})</span>
              </div>
              {projectDecisions.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Impactado por decisiones generales de objetivos, responsables y presupuesto.
                </p>
              ) : (
                <div className="divide-y divide-neutral-200">
                  {projectDecisions.map((dec) => (
                    <div key={dec.id} className="py-2 text-xs">
                      <div className="font-medium text-neutral-900">
                        {dec.code} · {dec.topic}
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-neutral-500">{dec.requiredDateLabel}</span>
                        <DecisionStatusText status={dec.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-neutral-200 rounded-md p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                  <FileCheck2 className="w-3.5 h-3.5 text-neutral-600" />
                  <span>Firmas y formalización ({projectSignatures.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModule('firmas')}
                  className="text-[11px] font-medium text-neutral-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Abrir módulo</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                <div>
                  <div className="text-[11px] text-neutral-500">Pendientes</div>
                  <div className="font-mono tabular-nums font-semibold text-neutral-900">
                    {projectSigPending}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">Firmadas</div>
                  <div className="font-mono tabular-nums font-semibold text-emerald-700">
                    {projectSigSigned}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">Reservas</div>
                  <div className="font-mono tabular-nums font-semibold text-amber-700">
                    {projectSigReservations}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-edit-title"
        >
          <div className="bg-white border border-neutral-200 rounded-lg max-w-xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <div className="font-mono text-[11px] text-neutral-500">{selectedProject.code}</div>
                <h3 id="project-edit-title" className="font-display text-sm font-semibold text-neutral-900">
                  Editar ficha de {selectedProject.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setProjectError('');
                setSavingProject(true);
                try {
                  await updateProject(selectedProject.id, {
                    status: statusDraft,
                    priority: priorityDraft,
                    commercialObjective: objectiveDraft.trim() || null,
                    launchWindow: launchDraft.trim() || null,
                    constructionStartGoal: constructionDraft.trim() || null,
                    observations: observationsDraft.trim(),
                    validationStatus: validationDraft,
                  });
                  setEditOpen(false);
                } catch (err) {
                  setProjectError(
                    err instanceof Error ? err.message : 'No se pudieron guardar los cambios.'
                  );
                } finally {
                  setSavingProject(false);
                }
              }}
              className="p-5 space-y-4 text-xs"
            >
              {projectError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-red-700">
                  {projectError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Estado general</label>
                  <select
                    value={statusDraft}
                    onChange={(e) => setStatusDraft(e.target.value as Project['status'])}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    <option value="En preparación">En preparación</option>
                    <option value="Comercialización activa">Comercialización activa</option>
                    <option value="Pendiente de definición">Pendiente de definición</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Prioridad</label>
                  <select
                    value={priorityDraft}
                    onChange={(e) => setPriorityDraft(e.target.value as PriorityLevel)}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    <option value="Crítica">Crítica</option>
                    <option value="Alta">Alta</option>
                    <option value="Media">Media</option>
                    <option value="Baja">Baja</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Validación</label>
                  <select
                    value={validationDraft}
                    onChange={(e) => setValidationDraft(e.target.value as ValidationStatus)}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    <option value="validada">Validada</option>
                    <option value="borrador">Borrador preliminar</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Objetivo comercial</label>
                <input
                  type="text"
                  value={objectiveDraft}
                  onChange={(e) => setObjectiveDraft(e.target.value)}
                  placeholder="Sin definir"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Ventana de lanzamiento
                  </label>
                  <input
                    type="text"
                    value={launchDraft}
                    onChange={(e) => setLaunchDraft(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Meta comienzo de obra
                  </label>
                  <input
                    type="text"
                    value={constructionDraft}
                    onChange={(e) => setConstructionDraft(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Observaciones de validación
                </label>
                <textarea
                  value={observationsDraft}
                  onChange={(e) => setObservationsDraft(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div className="pt-3 border-t border-neutral-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProject}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
                >
                  {savingProject ? 'Guardando...' : 'Guardar ficha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
