import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Lock, Pencil, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, useToast } from '../context/ToastContext';
import { Task, TaskStatus } from '../types/roadmap';
import {
  ALL_TASK_STATUSES,
  evaluateTaskTemporalState,
  formatShortDate,
} from '../utils/calculations';
import { PriorityText } from './StatusText';

interface KanbanBoardViewProps {
  filteredTasks: Task[];
  onOpenCreate: () => void;
  onOpenEditTask: (task: Task) => void;
}

export const KanbanBoardView: React.FC<KanbanBoardViewProps> = ({
  filteredTasks,
  onOpenCreate,
  onOpenEditTask,
}) => {
  const { canEdit } = useAuth();
  const {
    dataset,
    referenceDate,
    toggleTaskCompletion,
    toggleTaskBlocked,
    updateTask,
    setSelectedTaskId,
  } = useRoadMap();
  const { showSuccess, showError } = useToast();

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );
  const areaMap = useMemo(() => new Map(dataset.areas.map((a) => [a.id, a])), [dataset.areas]);

  const handleStatusUpdate = async (task: Task, targetStatus: TaskStatus) => {
    if (task.status === targetStatus) return;
    try {
      await updateTask(task.id, { status: targetStatus });
      showSuccess(
        targetStatus === 'Completada'
          ? 'Tarea marcada como completada.'
          : 'Estado modificado correctamente.'
      );
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleToggleCompletion = async (task: Task) => {
    const willComplete = task.status !== 'Completada';
    try {
      await toggleTaskCompletion(task.id);
      showSuccess(willComplete ? 'Tarea marcada como completada.' : 'Estado modificado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleToggleBlocked = async (task: Task) => {
    const willBlock = !task.isBlocked;
    try {
      await toggleTaskBlocked(task.id);
      showSuccess(willBlock ? 'Bloqueo registrado correctamente.' : 'Bloqueo quitado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleDropOnColumn = (targetStatus: TaskStatus) => {
    const taskId = draggedTaskId;
    setDraggedTaskId(null);
    setDragOverColumn(null);
    if (!taskId) return;
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    const task = filteredTasks.find((t) => t.id === taskId);
    if (task) {
      void handleStatusUpdate(task, targetStatus);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
      {ALL_TASK_STATUSES.map((colStatus) => {
        const colTasks = filteredTasks.filter((t) => t.status === colStatus);
        const isDragOver = dragOverColumn === colStatus;

        const headerAccent =
          colStatus === 'Completada'
            ? 'text-emerald-700'
            : colStatus === 'En proceso'
              ? 'text-blue-700'
              : 'text-neutral-800';

        return (
          <section
            key={colStatus}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverColumn(colStatus);
            }}
            onDragLeave={() => setDragOverColumn(null)}
            onDrop={() => handleDropOnColumn(colStatus)}
            className={`bg-white border rounded-lg p-3.5 transition-colors min-h-[320px] ${
              isDragOver ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200'
            }`}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <h3 className={`font-display text-sm font-semibold ${headerAccent}`}>
                  {colStatus}
                </h3>
                <span className="font-mono text-xs tabular-nums text-neutral-500">
                  ({colTasks.length})
                </span>
              </div>
              {canEdit && colStatus === 'Pendiente' && (
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 hover:text-neutral-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nueva</span>
                </button>
              )}
            </div>

            {colTasks.length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 rounded-md">
                Sin tareas en {colStatus}
              </div>
            ) : (
              <div className="space-y-2.5">
                {colTasks.map((task) => {
                  const isCompleted = task.status === 'Completada';
                  const project = task.projectId ? projectMap.get(task.projectId) : null;
                  const area = areaMap.get(task.areaId);
                  const tEval = evaluateTaskTemporalState(task, referenceDate);

                  return (
                    <article
                      key={task.id}
                      draggable={canEdit}
                      onDragStart={() => canEdit && setDraggedTaskId(task.id)}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDragOverColumn(null);
                      }}
                      className={`p-3 rounded-md border bg-white transition-colors ${
                        canEdit ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${
                        tEval.isOverdue || task.isBlocked
                          ? 'border-red-200'
                          : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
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
                            <div className="text-[11px] font-mono text-neutral-500">
                              {task.code} · <PriorityText priority={task.priority} />
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedTaskId(task.id)}
                              className={`text-left text-xs font-medium mt-0.5 hover:underline ${
                                isCompleted ? 'line-through text-neutral-500' : 'text-neutral-900'
                              }`}
                            >
                              {task.title}
                            </button>
                          </div>
                        </div>

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onOpenEditTask(task)}
                            className="p-1 text-neutral-400 hover:text-neutral-900 rounded shrink-0"
                            aria-label={`Editar ${task.title}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-2 text-[11px] text-neutral-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="text-neutral-700">
                          {project ? project.name : 'Transversal WGW'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{area?.shortName}</span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className={
                            task.executorResponsible ? 'text-neutral-700' : 'text-amber-700'
                          }
                        >
                          {task.executorResponsible ?? 'Sin responsable'}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            tEval.isOverdue ? 'text-red-700 font-semibold' : 'text-neutral-600'
                          }`}
                        >
                          {formatShortDate(task.dueDate)}
                        </span>
                      </div>

                      {(tEval.isOverdue || (task.isBlocked && !isCompleted)) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                          {tEval.isOverdue && (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Atrasada ({tEval.daysOverdue}d)</span>
                            </span>
                          )}
                          {task.isBlocked && !isCompleted && (
                            <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                              <Lock className="w-3 h-3" />
                              <span>Bloqueada</span>
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-2.5 pt-2 border-t border-neutral-200 flex items-center justify-between gap-2">
                        <select
                          value={task.status}
                          disabled={!canEdit}
                          onChange={(e) =>
                            void handleStatusUpdate(task, e.target.value as TaskStatus)
                          }
                          aria-label={`Cambiar estado de ${task.title}`}
                          className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-neutral-50 text-neutral-800 disabled:opacity-60"
                        >
                          {ALL_TASK_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        {canEdit && !isCompleted && (
                          <button
                            type="button"
                            onClick={() => void handleToggleBlocked(task)}
                            className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                              task.isBlocked
                                ? 'border-red-300 bg-red-50 text-red-700 font-medium'
                                : 'border-neutral-200 text-neutral-500 hover:text-neutral-800'
                            }`}
                          >
                            {task.isBlocked ? 'Destrabar' : 'Bloquear'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
