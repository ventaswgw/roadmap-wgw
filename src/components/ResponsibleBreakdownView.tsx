import React, { useMemo } from 'react';
import { AlertTriangle, Check, Lock, Pencil, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, useToast } from '../context/ToastContext';
import { Task, TaskStatus } from '../types/roadmap';
import {
  ALL_TASK_STATUSES,
  calculateWeightedProgress,
  evaluateTaskTemporalState,
  formatShortDate,
} from '../utils/calculations';
import { PriorityText } from './StatusText';

interface ResponsibleBreakdownViewProps {
  filteredTasks: Task[];
  onOpenEditTask: (task: Task) => void;
}

export const ResponsibleBreakdownView: React.FC<ResponsibleBreakdownViewProps> = ({
  filteredTasks,
  onOpenEditTask,
}) => {
  const { canEdit } = useAuth();
  const {
    dataset,
    referenceDate,
    toggleTaskCompletion,
    updateTask,
    setSelectedTaskId,
  } = useRoadMap();
  const { showSuccess, showError } = useToast();

  const handleToggleCompletion = async (task: Task) => {
    const willComplete = task.status !== 'Completada';
    try {
      await toggleTaskCompletion(task.id);
      showSuccess(willComplete ? 'Tarea marcada como completada.' : 'Estado modificado correctamente.');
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

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );
  const areaMap = useMemo(() => new Map(dataset.areas.map((a) => [a.id, a])), [dataset.areas]);

  const groups = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of filteredTasks) {
      const key = task.executorResponsible?.trim() || '__UNASSIGNED__';
      const list = map.get(key) ?? [];
      list.push(task);
      map.set(key, list);
    }

    const entries = Array.from(map.entries()).map(([key, tasks]) => ({
      key,
      label: key === '__UNASSIGNED__' ? 'Sin responsable nominal (Pendiente de definir)' : key,
      isUnassigned: key === '__UNASSIGNED__',
      tasks,
      stats: calculateWeightedProgress(tasks, dataset.weights, referenceDate),
    }));

    entries.sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? -1 : 1;
      return a.label.localeCompare(b.label, 'es');
    });

    return entries;
  }, [filteredTasks, dataset.weights, referenceDate]);

  if (groups.length === 0) {
    return (
      <div className="bg-white border border-neutral-200 rounded-lg p-10 text-center text-xs text-neutral-500">
        No hay tareas que coincidan con los filtros actuales.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((grp) => (
        <section key={grp.key} className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {grp.isUnassigned ? (
                <UserX className="w-4 h-4 text-amber-700 shrink-0" />
              ) : (
                <UserCheck className="w-4 h-4 text-neutral-700 shrink-0" />
              )}
              <h3
                className={`font-display text-sm font-semibold ${
                  grp.isUnassigned ? 'text-amber-800' : 'text-neutral-900'
                }`}
              >
                {grp.label}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              {grp.stats.overdueCount > 0 && (
                <span className="text-red-700 font-sans font-medium">
                  {grp.stats.overdueCount} atrasada(s)
                </span>
              )}
              <span className="text-neutral-700">
                {grp.stats.completedCount}/{grp.stats.totalTasks} completadas
              </span>
              <span className="font-semibold text-neutral-900">{grp.stats.percentage}%</span>
            </div>
          </div>

          <div className="divide-y divide-neutral-200">
            {grp.tasks.map((task) => {
              const isCompleted = task.status === 'Completada';
              const project = task.projectId ? projectMap.get(task.projectId) : null;
              const area = areaMap.get(task.areaId);
              const tEval = evaluateTaskTemporalState(task, referenceDate);

              return (
                <div
                  key={task.id}
                  className="px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-neutral-50"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      role="checkbox"
                      disabled={!canEdit}
                      aria-checked={isCompleted}
                      aria-label={`Marcar ${task.title}`}
                      onClick={() => void handleToggleCompletion(task)}
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors disabled:opacity-60 ${
                        isCompleted
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white border-neutral-300 hover:border-neutral-500 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </button>

                    <div className="min-w-0">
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
                          <span className="inline-flex items-center gap-1 text-[11px] text-red-700 font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Atrasada ({tEval.daysOverdue}d)</span>
                          </span>
                        )}
                        {task.isBlocked && !isCompleted && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-red-700 font-semibold">
                            <Lock className="w-3 h-3" />
                            <span>Bloqueada</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{project ? project.name : 'Transversal WGW'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{area?.shortName}</span>
                        <span aria-hidden="true">·</span>
                        <PriorityText priority={task.priority} />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pl-7 lg:pl-0 shrink-0">
                    <span className="font-mono text-[11px] tabular-nums text-neutral-700">
                      {formatShortDate(task.dueDate)}
                    </span>
                    <select
                      value={task.status}
                      disabled={!canEdit}
                      onChange={(e) =>
                        void handleStatusChange(task, e.target.value as TaskStatus)
                      }
                      aria-label={`Estado de ${task.title}`}
                      className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white text-neutral-800 disabled:opacity-60"
                    >
                      {ALL_TASK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onOpenEditTask(task)}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-100"
                        aria-label={`Editar ${task.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};
