import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Flag,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { PriorityLevel, Task, TaskStatus, WeekBucket } from '../types/roadmap';
import {
  ALL_TASK_STATUSES,
  calculateWeightedProgress,
  evaluateTaskTemporalState,
  findWeekIdForDate,
  formatDayMonth,
  formatShortDate,
  getSuggestedDateInWeek,
} from '../utils/calculations';
import { ConfirmDialog } from './ConfirmDialog';

interface WeeklyTimelineViewProps {
  filteredTasks: Task[];
  hasActiveFilters: boolean;
  onOpenCreateForWeek: (week: WeekBucket | null) => void;
  onOpenEditTask: (task: Task) => void;
}

export const WeeklyTimelineView: React.FC<WeeklyTimelineViewProps> = ({
  filteredTasks,
  hasActiveFilters,
  onOpenCreateForWeek,
  onOpenEditTask,
}) => {
  const { isAdmin, canEdit } = useAuth();
  const {
    dataset,
    cycleWeeks,
    referenceDate,
    toggleTaskCompletion,
    toggleTaskBlocked,
    updateTask,
    deleteTask,
    rescheduleTaskToWeek,
    setSelectedTaskId,
  } = useRoadMap();
  const { showSuccess, showError } = useToast();

  const defaultExpanded = useMemo(() => {
    const initial: Record<string, boolean> = {};
    for (const w of cycleWeeks) {
      initial[w.id] = w.isCurrent;
    }
    initial['unscheduled'] = false;
    return initial;
  }, [cycleWeeks]);

  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>(defaultExpanded);
  const [editingResponsibleId, setEditingResponsibleId] = useState<string | null>(null);
  const [responsibleDraft, setResponsibleDraft] = useState('');
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );
  const areaMap = useMemo(() => new Map(dataset.areas.map((a) => [a.id, a])), [dataset.areas]);
  const workstreamMap = useMemo(
    () => new Map(dataset.workstreams.map((w) => [w.id, w])),
    [dataset.workstreams]
  );

  const tasksByWeek = useMemo(() => {
    const grouped: Record<string, Task[]> = {};
    for (const w of cycleWeeks) {
      grouped[w.id] = [];
    }
    grouped['unscheduled'] = [];

    for (const task of filteredTasks) {
      const wId = findWeekIdForDate(task.dueDate, cycleWeeks);
      if (!grouped[wId]) grouped[wId] = [];
      grouped[wId].push(task);
    }

    const priorityRank: Record<PriorityLevel, number> = {
      Crítica: 0,
      Alta: 1,
      Media: 2,
      Baja: 3,
    };

    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate < b.dueDate ? -1 : 1;
        }
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
    }

    return grouped;
  }, [filteredTasks, cycleWeeks]);

  const milestonesByWeek = useMemo(() => {
    const map: Record<string, typeof dataset.milestones> = {};
    for (const ms of dataset.milestones) {
      const wId = findWeekIdForDate(ms.targetDate, cycleWeeks);
      if (!map[wId]) map[wId] = [];
      map[wId].push(ms);
    }
    return map;
  }, [dataset.milestones, cycleWeeks]);

  const toggleWeek = (weekId: string) => {
    setExpandedWeeks((prev) => ({ ...prev, [weekId]: !prev[weekId] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = { unscheduled: true };
    for (const w of cycleWeeks) next[w.id] = true;
    setExpandedWeeks(next);
  };

  const collapseToCurrentOnly = () => {
    const next: Record<string, boolean> = { unscheduled: false };
    for (const w of cycleWeeks) next[w.id] = w.isCurrent;
    setExpandedWeeks(next);
  };

  const handleToggleCompletion = async (task: Task) => {
    try {
      const willComplete = task.status !== 'Completada';
      await toggleTaskCompletion(task.id);
      showSuccess(willComplete ? 'Tarea marcada como completada.' : 'Estado modificado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleToggleBlocked = async (task: Task) => {
    try {
      const willBlock = !task.isBlocked;
      await toggleTaskBlocked(task.id);
      showSuccess(willBlock ? 'Bloqueo registrado correctamente.' : 'Bloqueo quitado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleDueDateChange = async (task: Task, rawDate: string) => {
    if (rawDate && !isValidIsoDate(rawDate)) {
      showError('Ingresá una fecha válida.');
      return;
    }
    try {
      await updateTask(task.id, { dueDate: rawDate || null });
      showSuccess('Fecha modificada correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleStatusChange = async (task: Task, nextStatus: TaskStatus) => {
    try {
      await updateTask(task.id, { status: nextStatus });
      showSuccess(
        nextStatus === 'Completada'
          ? 'Tarea marcada como completada.'
          : 'Estado modificado correctamente.'
      );
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handlePriorityChange = async (task: Task, nextPriority: PriorityLevel) => {
    try {
      await updateTask(task.id, { priority: nextPriority });
      showSuccess('Tarea actualizada correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleReschedule = async (task: Task, targetWeekId: string) => {
    try {
      await rescheduleTaskToWeek(task.id, targetWeekId);
      setExpandedWeeks((prev) => ({ ...prev, [targetWeekId]: true }));
      showSuccess('Fecha modificada correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const startEditingResponsible = (task: Task) => {
    setEditingResponsibleId(task.id);
    setResponsibleDraft(task.executorResponsible ?? '');
  };

  const commitResponsible = async (task: Task) => {
    const nextResponsible = responsibleDraft.trim() || null;
    setEditingResponsibleId(null);
    if ((task.executorResponsible ?? null) === nextResponsible) return;
    try {
      await updateTask(task.id, {
        executorResponsible: nextResponsible,
      });
      showSuccess('Responsable asignado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const renderTaskRow = (task: Task, currentWeekId: string) => {
    const isCompleted = task.status === 'Completada';
    const project = task.projectId ? projectMap.get(task.projectId) : null;
    const area = areaMap.get(task.areaId);
    const ws = workstreamMap.get(task.workstreamId);
    const tEval = evaluateTaskTemporalState(task, referenceDate);

    return (
      <div
        key={task.id}
        className={`p-3.5 rounded-md border transition-colors ${
          isCompleted
            ? 'bg-neutral-50/80 border-neutral-200'
            : tEval.isOverdue || task.isBlocked
              ? 'bg-white border-red-200'
              : 'bg-white border-neutral-200 hover:border-neutral-300'
        }`}
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <button
              type="button"
              role="checkbox"
              disabled={!canEdit}
              aria-checked={isCompleted}
              aria-label={
                isCompleted
                  ? `Desmarcar ${task.title} como completada`
                  : `Marcar ${task.title} como completada`
              }
              onClick={() => void handleToggleCompletion(task)}
              className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 disabled:opacity-60 disabled:cursor-not-allowed ${
                isCompleted
                  ? 'bg-emerald-700 border-emerald-700 text-white'
                  : 'bg-white border-neutral-300 hover:border-neutral-500 text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-neutral-500">{task.code}</span>
                <button
                  type="button"
                  onClick={() => setSelectedTaskId(task.id)}
                  className={`text-left text-xs font-medium hover:underline ${
                    isCompleted ? 'line-through text-neutral-500' : 'text-neutral-900'
                  }`}
                >
                  {task.title}
                </button>
                {tEval.isOverdue && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Vencida ({tEval.daysOverdue}d)</span>
                  </span>
                )}
                {task.isBlocked && !isCompleted && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Bloqueada</span>
                  </span>
                )}
                {isCompleted && task.completedDate && (
                  <span className="text-[11px] font-mono tabular-nums text-emerald-700">
                    Completada el {formatShortDate(task.completedDate)}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-500 mt-1">
                <span className="text-neutral-700 font-medium">
                  {project ? project.name : 'Transversal WGW'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{area?.name ?? 'Sin área'}</span>
                <span aria-hidden="true">·</span>
                <span>{ws ? `${ws.number}. ${ws.name}` : 'Sin frente'}</span>
                {task.lastModifiedByName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Últ. mod.: {task.lastModifiedByName}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-8 xl:pl-0 shrink-0">
            {isAdmin && editingResponsibleId === task.id ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={responsibleDraft}
                  onChange={(e) => setResponsibleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void commitResponsible(task);
                    if (e.key === 'Escape') setEditingResponsibleId(null);
                  }}
                  onBlur={() => void commitResponsible(task)}
                  autoFocus
                  placeholder="Nombre o vacío = pendiente"
                  className="w-36 px-2 py-1 text-[11px] border border-neutral-300 rounded bg-white text-neutral-900"
                />
              </div>
            ) : isAdmin ? (
              <button
                type="button"
                onClick={() => startEditingResponsible(task)}
                title="Clic para asignar o cambiar responsable"
                className={`px-2 py-1 text-[11px] rounded border border-neutral-200 hover:border-neutral-400 bg-neutral-50 whitespace-nowrap ${
                  task.executorResponsible ? 'text-neutral-800' : 'text-amber-700'
                }`}
              >
                {task.executorResponsible ?? 'Sin responsable'}
              </button>
            ) : (
              <span
                className={`px-2 py-1 text-[11px] rounded border border-neutral-200 bg-neutral-50 whitespace-nowrap ${
                  task.executorResponsible ? 'text-neutral-800' : 'text-amber-700'
                }`}
              >
                {task.executorResponsible ?? 'Sin responsable'}
              </span>
            )}

            <input
              type="date"
              value={task.dueDate ?? ''}
              disabled={!isAdmin}
              onChange={(e) => void handleDueDateChange(task, e.target.value)}
              aria-label={`Fecha límite de ${task.title}`}
              className={`px-2 py-1 text-[11px] font-mono tabular-nums border rounded bg-white disabled:bg-neutral-50 disabled:text-neutral-500 ${
                tEval.isOverdue
                  ? 'border-red-300 text-red-700'
                  : 'border-neutral-200 text-neutral-800'
              }`}
            />

            {/* Selector desplegable de 3 estados operativos */}
            <select
              value={task.status}
              disabled={!canEdit}
              onChange={(e) =>
                void handleStatusChange(task, e.target.value as TaskStatus)
              }
              aria-label={`Estado de ${task.title}`}
              className={`px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white disabled:opacity-60 ${
                task.status === 'Completada'
                  ? 'text-emerald-700'
                  : task.status === 'En proceso'
                    ? 'text-blue-700'
                    : 'text-neutral-700'
              }`}
            >
              {ALL_TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={task.priority}
              disabled={!isAdmin}
              onChange={(e) =>
                void handlePriorityChange(task, e.target.value as PriorityLevel)
              }
              aria-label={`Prioridad de ${task.title}`}
              className={`px-2 py-1 text-[11px] border border-neutral-200 rounded bg-white disabled:bg-neutral-50 disabled:opacity-70 ${
                task.priority === 'Crítica'
                  ? 'text-red-700 font-semibold'
                  : task.priority === 'Alta'
                    ? 'text-amber-700 font-medium'
                    : 'text-neutral-700'
              }`}
            >
              <option value="Crítica">Crítica</option>
              <option value="Alta">Alta</option>
              <option value="Media">Media</option>
              <option value="Baja">Baja</option>
            </select>

            {isAdmin && (
              <select
                value={currentWeekId}
                onChange={(e) => void handleReschedule(task, e.target.value)}
                aria-label={`Reprogramar ${task.title} a otra semana`}
                title="Reprogramar a otra semana"
                className="px-2 py-1 text-[11px] border border-neutral-200 rounded bg-neutral-50 text-neutral-700 hover:border-neutral-400 max-w-[140px]"
              >
                {cycleWeeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id === currentWeekId
                      ? `Sem. ${String(w.weekNumber).padStart(2, '0')} (actual)`
                      : `Mover → Sem. ${String(w.weekNumber).padStart(2, '0')} (${formatDayMonth(w.startDate)})`}
                  </option>
                ))}
                <option value="unscheduled">Sin fecha límite</option>
              </select>
            )}

            {canEdit && !isCompleted && (
              <button
                type="button"
                onClick={() => void handleToggleBlocked(task)}
                title={task.isBlocked ? 'Quitar marca de bloqueo' : 'Marcar bloqueo activo'}
                aria-label={task.isBlocked ? `Destrabar ${task.title}` : `Bloquear ${task.title}`}
                className={`p-1.5 rounded border ${
                  task.isBlocked
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-transparent text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEditTask(task)}
                title="Editar ficha completa"
                aria-label={`Editar ${task.title}`}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-100"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setTaskToDelete(task)}
                title="Eliminar tarea"
                aria-label={`Eliminar ${task.title}`}
                className="p-1.5 text-neutral-400 hover:text-red-700 rounded hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const unscheduledTasks = tasksByWeek['unscheduled'] ?? [];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-neutral-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-neutral-600">
          <CalendarClock className="w-4 h-4 text-neutral-500 shrink-0" />
          <span>
            Línea de tiempo semanal · <strong className="text-neutral-900">Dic 2026 – Mar 2027</strong>{' '}
            ({cycleWeeks.length} semanas) · Avance calculado sobre tareas completadas
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md whitespace-nowrap"
          >
            Expandir todas
          </button>
          <button
            type="button"
            onClick={collapseToCurrentOnly}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md whitespace-nowrap"
          >
            Solo semana actual
          </button>
        </div>
      </div>

      <div className="relative pl-5 sm:pl-7 space-y-3 before:content-[''] before:absolute before:left-[9px] sm:before:left-[13px] before:top-4 before:bottom-4 before:w-px before:bg-neutral-300">
        {cycleWeeks.map((week) => {
          const weekTasks = tasksByWeek[week.id] ?? [];
          const weekStats = calculateWeightedProgress(
            weekTasks,
            dataset.weights,
            referenceDate
          );
          const weekMilestones = milestonesByWeek[week.id] ?? [];
          const isExpanded = hasActiveFilters
            ? weekTasks.length > 0 || Boolean(expandedWeeks[week.id])
            : Boolean(expandedWeeks[week.id]);

          const hasAlerts = weekStats.overdueCount > 0 || weekStats.blockedCount > 0;

          return (
            <div key={week.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-5 sm:-left-7 top-4 w-4 h-4 rounded-full border-2 flex items-center justify-center bg-white ${
                  week.isCurrent
                    ? 'border-amber-600'
                    : weekTasks.length > 0 && weekStats.completedCount === weekTasks.length
                      ? 'border-emerald-600'
                      : hasAlerts
                        ? 'border-red-600'
                        : 'border-neutral-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    week.isCurrent
                      ? 'bg-amber-600'
                      : weekTasks.length > 0 && weekStats.completedCount === weekTasks.length
                        ? 'bg-emerald-600'
                        : hasAlerts
                          ? 'bg-red-600'
                          : 'bg-neutral-400'
                  }`}
                />
              </span>

              <div
                className={`border rounded-lg overflow-hidden transition-colors ${
                  week.isCurrent ? 'bg-white border-neutral-900' : 'bg-white border-neutral-200'
                }`}
              >
                <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white hover:bg-neutral-50/70 transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleWeek(week.id)}
                    aria-expanded={isExpanded}
                    className="flex items-start sm:items-center gap-3 text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-slate-900"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-neutral-600 shrink-0 mt-0.5 sm:mt-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-neutral-500 shrink-0 mt-0.5 sm:mt-0" />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-semibold text-neutral-900">
                          {week.label}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-neutral-500">
                          {formatDayMonth(week.startDate)} – {formatShortDate(week.endDate)}
                        </span>
                        {week.isCurrent && (
                          <span className="text-[11px] font-semibold text-amber-700">
                            · Semana actual
                          </span>
                        )}
                        {weekMilestones.map((ms) => (
                          <span
                            key={ms.id}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700"
                          >
                            <span aria-hidden="true">·</span>
                            <Flag className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>
                              Hito {ms.code}: {ms.title}
                            </span>
                          </span>
                        ))}
                      </div>
                      {week.objective && (
                        <div className="text-[11px] text-neutral-600 mt-1">
                          <span className="font-medium text-neutral-800">Objetivo semanal:</span>{' '}
                          {week.objective}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-4 pl-7 lg:pl-0 shrink-0 text-xs">
                    {weekStats.overdueCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-medium whitespace-nowrap">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{weekStats.overdueCount} atrasada(s)</span>
                      </span>
                    )}
                    {weekStats.blockedCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold whitespace-nowrap">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>{weekStats.blockedCount} bloqueada(s)</span>
                      </span>
                    )}

                    <div className="font-mono tabular-nums text-neutral-700 whitespace-nowrap">
                      {weekStats.completedCount}/{weekStats.totalTasks} completadas
                    </div>

                    <div className="flex items-center gap-2 w-28 shrink-0">
                      <div className="flex-1 h-1.5 bg-neutral-100 rounded-sm overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            weekStats.percentage === 100 && weekStats.totalTasks > 0
                              ? 'bg-emerald-600'
                              : 'bg-neutral-900'
                          }`}
                          style={{ width: `${weekStats.percentage}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums text-neutral-900 font-medium w-10 text-right">
                        {weekStats.percentage}%
                      </span>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onOpenCreateForWeek(week)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Agregar</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-neutral-200 bg-neutral-50/50 p-4 space-y-2.5">
                    {weekTasks.length === 0 ? (
                      <div className="py-4 text-center space-y-2">
                        <div className="text-xs text-neutral-500">
                          No hay tareas programadas para {week.label} ({formatDayMonth(week.startDate)} –{' '}
                          {formatShortDate(week.endDate)}).
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onOpenCreateForWeek(week)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-neutral-200 rounded-md text-neutral-800 hover:bg-neutral-100"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              Agregar tarea en {week.label} (vence {formatShortDate(getSuggestedDateInWeek(week))})
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        {weekTasks.map((t) => renderTaskRow(t, week.id))}
                        {canEdit && (
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => onOpenCreateForWeek(week)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-neutral-200/70 rounded-md"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Agregar otra tarea en {week.label}</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {unscheduledTasks.length > 0 && (
          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute -left-5 sm:-left-7 top-4 w-4 h-4 rounded-full border-2 border-amber-600 bg-white"
            />
            <div className="border border-neutral-200 rounded-lg bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => toggleWeek('unscheduled')}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-neutral-50"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                  {expandedWeeks['unscheduled'] ? (
                    <ChevronDown className="w-4 h-4 text-neutral-500" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-neutral-500" />
                  )}
                  <span>Tareas sin fecha límite asignada</span>
                </div>
                <span className="font-mono text-xs tabular-nums text-amber-700">
                  {unscheduledTasks.length} pendiente(s) de programar
                </span>
              </button>
              {expandedWeeks['unscheduled'] && (
                <div className="border-t border-neutral-200 bg-neutral-50/50 p-4 space-y-2.5">
                  {unscheduledTasks.map((t) => renderTaskRow(t, 'unscheduled'))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        title="Confirmar eliminación de tarea"
        description="¿Seguro que deseas eliminar esta tarea del Road Map y limpiar sus vínculos en hitos y decisiones?"
        detail={taskToDelete ? `${taskToDelete.code} · ${taskToDelete.title}` : undefined}
        confirmLabel="Eliminar tarea"
        confirming={deletingTask}
        onCancel={() => setTaskToDelete(null)}
        onConfirm={async () => {
          if (!taskToDelete) return;
          setDeletingTask(true);
          try {
            await deleteTask(taskToDelete.id);
            setTaskToDelete(null);
            showSuccess('Tarea eliminada correctamente.');
          } catch (err) {
            showError(formatToastError(err, 'No fue posible eliminar la tarea.'));
          } finally {
            setDeletingTask(false);
          }
        }}
      />
    </div>
  );
};
