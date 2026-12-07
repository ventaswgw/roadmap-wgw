import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  History,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, useToast } from '../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { PriorityLevel, Task, TaskHistoryEntry, TaskStatus, WeekBucket } from '../types/roadmap';
import {
  ALL_TASK_STATUSES,
  evaluateTaskTemporalState,
  findWeekIdForDate,
  formatShortDate,
  getSuggestedDateInWeek,
} from '../utils/calculations';
import { ConfirmDialog } from './ConfirmDialog';
import { KanbanBoardView } from './KanbanBoardView';
import { ResponsibleBreakdownView } from './ResponsibleBreakdownView';
import { TaskStatusLabel, ValidationTag } from './StatusText';
import { TaskFormModal } from './TaskFormModal';
import { WeeklyTimelineView } from './WeeklyTimelineView';

export const TasksExplorerView: React.FC = () => {
  const { userProfile, isAdmin, canEdit } = useAuth();
  const {
    dataset,
    cycleWeeks,
    taskViewMode,
    setTaskViewMode,
    taskFilters,
    setTaskFilters,
    resetTaskFilters,
    selectedTaskId,
    setSelectedTaskId,
    referenceDate,
    setActiveModule,
    setSelectedProjectId,
    setSelectedAreaId,
    toggleTaskCompletion,
    toggleTaskBlocked,
    updateTask,
    deleteTask,
    rescheduleTaskToWeek,
    addTaskComment,
  } = useRoadMap();
  const { showSuccess, showError } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [defaultDueDate, setDefaultDueDate] = useState<string | null>(null);
  const [defaultStartDate, setDefaultStartDate] = useState<string | null>(null);
  const [commentAuthor, setCommentAuthor] = useState(userProfile?.displayName ?? 'Coordinación');
  const [commentText, setCommentText] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [taskHistory, setTaskHistory] = useState<TaskHistoryEntry[]>([]);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  useEffect(() => {
    if (userProfile?.displayName) {
      setCommentAuthor(userProfile.displayName);
    }
  }, [userProfile?.displayName]);

  useEffect(() => {
    if (!selectedTaskId || !userProfile) {
      setTaskHistory([]);
      return;
    }
    const q = query(
      collection(db, 'tasks', selectedTaskId, 'history'),
      orderBy('changedAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setTaskHistory(snap.docs.map((d) => d.data() as TaskHistoryEntry));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `tasks/${selectedTaskId}/history`);
      }
    );
    return () => unsub();
  }, [selectedTaskId, userProfile]);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );
  const areaMap = useMemo(() => new Map(dataset.areas.map((a) => [a.id, a])), [dataset.areas]);
  const workstreamMap = useMemo(
    () => new Map(dataset.workstreams.map((w) => [w.id, w])),
    [dataset.workstreams]
  );
  const taskMap = useMemo(() => new Map(dataset.tasks.map((t) => [t.id, t])), [dataset.tasks]);

  const responsibleOptions = useMemo(() => {
    const names = new Set<string>();
    for (const t of dataset.tasks) {
      if (t.executorResponsible && t.executorResponsible.trim()) {
        names.add(t.executorResponsible.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [dataset.tasks]);

  const completedTasksHistory = useMemo(() => {
    return dataset.tasks
      .filter((t) => t.status === 'Completada')
      .sort((a, b) => (b.completedDate ?? b.updatedAt).localeCompare(a.completedDate ?? a.updatedAt));
  }, [dataset.tasks]);

  const filteredTasks = useMemo(() => {
    return dataset.tasks.filter((task) => {
      if (taskFilters.search.trim()) {
        const q = taskFilters.search.toLowerCase();
        const hit =
          task.code.toLowerCase().includes(q) ||
          task.title.toLowerCase().includes(q) ||
          task.description.toLowerCase().includes(q) ||
          task.expectedDeliverable.toLowerCase().includes(q) ||
          (task.executorResponsible?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }

      if (taskFilters.projectId === 'GENERAL') {
        if (task.projectId !== null) return false;
      } else if (taskFilters.projectId !== 'ALL') {
        if (task.projectId !== taskFilters.projectId) return false;
      }

      if (taskFilters.areaId !== 'ALL' && task.areaId !== taskFilters.areaId) return false;
      if (taskFilters.workstreamId !== 'ALL' && task.workstreamId !== taskFilters.workstreamId)
        return false;
      if (taskFilters.responsible === 'UNASSIGNED') {
        if (task.executorResponsible && task.executorResponsible.trim() !== '') return false;
      } else if (taskFilters.responsible !== 'ALL') {
        if ((task.executorResponsible ?? '') !== taskFilters.responsible) return false;
      }
      if (taskFilters.status !== 'ALL' && task.status !== taskFilters.status) return false;
      if (taskFilters.priority !== 'ALL' && task.priority !== taskFilters.priority) return false;
      if (
        taskFilters.validationFilter !== 'ALL' &&
        task.validationStatus !== taskFilters.validationFilter
      )
        return false;

      const tEval = evaluateTaskTemporalState(task, referenceDate);
      if (taskFilters.temporalFilter === 'OVERDUE' && !tEval.isOverdue) return false;
      if (taskFilters.temporalFilter === 'UPCOMING' && !tEval.isUpcoming) return false;
      if (
        taskFilters.temporalFilter === 'BLOCKED' &&
        !(task.isBlocked && task.status !== 'Completada')
      )
        return false;
      if (taskFilters.temporalFilter === 'UNASSIGNED' && !tEval.isUnassigned) return false;

      return true;
    });
  }, [dataset.tasks, taskFilters, referenceDate]);

  const selectedTask = selectedTaskId ? taskMap.get(selectedTaskId) ?? null : null;

  const hasActiveFilters =
    taskFilters.search !== '' ||
    taskFilters.projectId !== 'ALL' ||
    taskFilters.areaId !== 'ALL' ||
    taskFilters.workstreamId !== 'ALL' ||
    taskFilters.responsible !== 'ALL' ||
    taskFilters.status !== 'ALL' ||
    taskFilters.priority !== 'ALL' ||
    taskFilters.temporalFilter !== 'ALL' ||
    taskFilters.validationFilter !== 'ALL';

  const openCreateGeneral = () => {
    const currentWeek = cycleWeeks.find((w) => w.isCurrent) ?? cycleWeeks[0];
    setEditingTask(null);
    setDefaultStartDate(referenceDate);
    setDefaultDueDate(currentWeek ? getSuggestedDateInWeek(currentWeek) : null);
    setFormOpen(true);
  };

  const openCreateForWeek = (week: WeekBucket | null) => {
    setEditingTask(null);
    setDefaultStartDate(week ? week.startDate : referenceDate);
    setDefaultDueDate(week ? getSuggestedDateInWeek(week) : null);
    setFormOpen(true);
  };

  const openEditTask = (task: Task) => {
    setEditingTask(task);
    setDefaultStartDate(null);
    setDefaultDueDate(null);
    setFormOpen(true);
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

  const handleReschedule = async (task: Task, weekId: string) => {
    try {
      await rescheduleTaskToWeek(task.id, weekId);
      showSuccess('Fecha modificada correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar la tarea.'));
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    if (!commentText.trim()) {
      showError('El campo Comentario es obligatorio.');
      return;
    }
    try {
      await addTaskComment(selectedTask.id, commentAuthor, commentText);
      setCommentText('');
      showSuccess('Comentario agregado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar el comentario.'));
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabecera de vistas sincronizadas y acción principal */}
      <div className="bg-white border border-neutral-200 rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div
            className="inline-flex flex-wrap items-center p-1 bg-neutral-100 rounded-md gap-1"
            role="tablist"
            aria-label="Modo de visualización de tareas"
          >
            <button
              type="button"
              role="tab"
              aria-selected={taskViewMode === 'timeline'}
              onClick={() => setTaskViewMode('timeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                taskViewMode === 'timeline'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Línea de tiempo semanal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={taskViewMode === 'kanban'}
              onClick={() => setTaskViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                taskViewMode === 'kanban'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Tablero Kanban</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={taskViewMode === 'table'}
              onClick={() => setTaskViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                taskViewMode === 'table'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Vista general</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={taskViewMode === 'responsible'}
              onClick={() => setTaskViewMode('responsible')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                taskViewMode === 'responsible'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Por responsable</span>
            </button>
          </div>

          <span className="font-mono text-xs tabular-nums text-neutral-500">
            {filteredTasks.length} de {dataset.tasks.length} tareas
          </span>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreateGeneral}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva tarea</span>
          </button>
        )}
      </div>

      {/* Barra de filtros combinables */}
      <section className="bg-white border border-neutral-200 rounded-lg p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={taskFilters.search}
              onChange={(e) => setTaskFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Buscar tarea, código, responsable..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-md bg-white text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400"
            />
          </div>

          <select
            value={taskFilters.projectId}
            onChange={(e) => setTaskFilters((f) => ({ ...f, projectId: e.target.value }))}
            aria-label="Filtrar por proyecto"
            className="px-3 py-2 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800 focus:outline-none focus:border-neutral-400"
          >
            <option value="ALL">Todos los proyectos</option>
            <option value="GENERAL">Transversal / General WGW</option>
            {dataset.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={taskFilters.areaId}
            onChange={(e) => setTaskFilters((f) => ({ ...f, areaId: e.target.value }))}
            aria-label="Filtrar por área"
            className="px-3 py-2 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800 focus:outline-none focus:border-neutral-400"
          >
            <option value="ALL">Todas las áreas</option>
            {dataset.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={taskFilters.workstreamId}
            onChange={(e) => setTaskFilters((f) => ({ ...f, workstreamId: e.target.value }))}
            aria-label="Filtrar por frente de trabajo"
            className="px-3 py-2 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800 focus:outline-none focus:border-neutral-400"
          >
            <option value="ALL">Todos los frentes (1–{dataset.workstreams.length})</option>
            {dataset.workstreams.map((w) => (
              <option key={w.id} value={w.id}>
                {w.number}. {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={taskFilters.responsible}
              onChange={(e) => setTaskFilters((f) => ({ ...f, responsible: e.target.value }))}
              aria-label="Filtrar por responsable"
              className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Responsable: Todos</option>
              <option value="UNASSIGNED">Sin responsable nominal</option>
              {responsibleOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={taskFilters.status}
              onChange={(e) => setTaskFilters((f) => ({ ...f, status: e.target.value }))}
              aria-label="Filtrar por estado"
              className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Estado: Todos</option>
              {ALL_TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={taskFilters.priority}
              onChange={(e) => setTaskFilters((f) => ({ ...f, priority: e.target.value }))}
              aria-label="Filtrar por prioridad"
              className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Prioridad: Todas</option>
              <option value="Crítica">Crítica</option>
              <option value="Alta">Alta</option>
              <option value="Media">Media</option>
              <option value="Baja">Baja</option>
            </select>

            <select
              value={taskFilters.temporalFilter}
              onChange={(e) =>
                setTaskFilters((f) => ({
                  ...f,
                  temporalFilter: e.target.value as typeof f.temporalFilter,
                }))
              }
              aria-label="Filtrar por situación temporal"
              className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Situación: Todas</option>
              <option value="OVERDUE">Vencidas / Atrasadas</option>
              <option value="UPCOMING">Próximas a vencer (7 días)</option>
              <option value="BLOCKED">Con bloqueo activo</option>
              <option value="UNASSIGNED">Sin responsable nominal</option>
            </select>

            <select
              value={taskFilters.validationFilter}
              onChange={(e) =>
                setTaskFilters((f) => ({
                  ...f,
                  validationFilter: e.target.value as typeof f.validationFilter,
                }))
              }
              aria-label="Filtrar por validación"
              className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Información: Todas</option>
              <option value="validada">Validada</option>
              <option value="borrador">Borrador preliminar</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetTaskFilters}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 rounded-md transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>
      </section>

      {/* Vistas sincronizadas sobre la misma base */}
      {taskViewMode === 'timeline' && (
        <WeeklyTimelineView
          filteredTasks={filteredTasks}
          hasActiveFilters={hasActiveFilters}
          onOpenCreateForWeek={openCreateForWeek}
          onOpenEditTask={openEditTask}
        />
      )}

      {taskViewMode === 'kanban' && (
        <KanbanBoardView
          filteredTasks={filteredTasks}
          onOpenCreate={openCreateGeneral}
          onOpenEditTask={openEditTask}
        />
      )}

      {taskViewMode === 'responsible' && (
        <ResponsibleBreakdownView
          filteredTasks={filteredTasks}
          onOpenEditTask={openEditTask}
        />
      )}

      {taskViewMode === 'table' && (
        <section className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
          {filteredTasks.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-sm font-medium text-neutral-900">
                No hay tareas que coincidan con los filtros seleccionados
              </div>
              <p className="text-xs text-neutral-500">
                Probá limpiar o combinar otros criterios de búsqueda.
              </p>
              <button
                type="button"
                onClick={resetTaskFilters}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <th className="py-2.5 px-3 font-medium w-8">Ok</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Código</th>
                    <th className="py-2.5 px-3 font-medium min-w-[220px]">Tarea y frente</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Proyecto</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Área</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Responsable</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Vencimiento</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Estado</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Prioridad</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {filteredTasks.map((task) => {
                    const isCompleted = task.status === 'Completada';
                    const project = task.projectId ? projectMap.get(task.projectId) : null;
                    const area = areaMap.get(task.areaId);
                    const ws = workstreamMap.get(task.workstreamId);
                    const tEval = evaluateTaskTemporalState(task, referenceDate);
                    const isSelected = selectedTaskId === task.id;

                    return (
                      <tr
                        key={task.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-slate-100/80' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td className="py-2.5 px-3 align-top">
                          <button
                            type="button"
                            role="checkbox"
                            disabled={!canEdit}
                            aria-checked={isCompleted}
                            aria-label={`Marcar ${task.title}`}
                            onClick={() => void handleToggleCompletion(task)}
                            className={`w-4 h-4 rounded border flex items-center justify-center transition-colors disabled:opacity-60 ${
                              isCompleted
                                ? 'bg-emerald-700 border-emerald-700 text-white'
                                : 'bg-white border-neutral-300 hover:border-neutral-500 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-700 whitespace-nowrap align-top">
                          {task.code}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedTaskId(task.id)}
                            className={`text-left font-medium hover:underline ${
                              isCompleted ? 'line-through text-neutral-500' : 'text-neutral-900'
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="text-[11px] text-neutral-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{ws ? `${ws.number}. ${ws.name}` : 'Sin frente'}</span>
                            <span aria-hidden="true">·</span>
                            <ValidationTag status={task.validationStatus} />
                            {task.isBlocked && !isCompleted && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-700 font-semibold">Bloqueada</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-neutral-700 whitespace-nowrap align-top">
                          {project ? project.name : 'Transversal WGW'}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-700 whitespace-nowrap align-top">
                          {area?.shortName ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
                          {task.executorResponsible ? (
                            <span className="text-neutral-800">{task.executorResponsible}</span>
                          ) : (
                            <span className="text-amber-700">Pendiente</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap align-top">
                          <div className="text-neutral-800">{formatShortDate(task.dueDate)}</div>
                          {tEval.isOverdue && (
                            <div className="text-[11px] text-red-700 font-sans font-medium flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>Vencida ({tEval.daysOverdue}d)</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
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
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
                          <select
                            value={task.priority}
                            disabled={!isAdmin}
                            onChange={(e) =>
                              void handlePriorityChange(task, e.target.value as PriorityLevel)
                            }
                            aria-label={`Prioridad de ${task.title}`}
                            className="px-2 py-1 text-[11px] border border-neutral-200 rounded bg-white text-neutral-800 disabled:bg-neutral-50 disabled:opacity-70"
                          >
                            <option value="Crítica">Crítica</option>
                            <option value="Alta">Alta</option>
                            <option value="Media">Media</option>
                            <option value="Baja">Baja</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && !isCompleted && (
                              <button
                                type="button"
                                onClick={() => void handleToggleBlocked(task)}
                                className={`p-1 rounded ${
                                  task.isBlocked
                                    ? 'text-red-700 bg-red-50'
                                    : 'text-neutral-400 hover:text-neutral-800'
                                }`}
                                aria-label={`Bloquear o destrabar ${task.title}`}
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditTask(task)}
                                className="p-1 text-neutral-500 hover:text-neutral-900 rounded"
                                aria-label={`Editar ${task.title}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setTaskToDelete(task)}
                                className="p-1 text-neutral-400 hover:text-red-700 rounded"
                                aria-label={`Eliminar ${task.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Historial de tareas completadas y registros de cambios */}
      <section className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setHistoryOpen((prev) => !prev)}
          aria-expanded={historyOpen}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-neutral-50 transition-colors"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
            {historyOpen ? (
              <ChevronDown className="w-4 h-4 text-neutral-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-neutral-500" />
            )}
            <History className="w-4 h-4 text-neutral-600" />
            <span>Historial de tareas completadas y movimientos</span>
          </div>
          <span className="font-mono text-xs tabular-nums text-neutral-600">
            {completedTasksHistory.length} completada(s) · {dataset.auditLog.length} registro(s)
          </span>
        </button>

        {historyOpen && (
          <div className="border-t border-neutral-200 p-4 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <div>
              <div className="font-medium text-neutral-900 mb-2">
                Tareas finalizadas ({completedTasksHistory.length})
              </div>
              {completedTasksHistory.length === 0 ? (
                <div className="text-neutral-500 py-3">
                  Aún no hay tareas marcadas como completadas. Al marcar una tarea se registrará su fecha de cierre aquí.
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-md">
                  {completedTasksHistory.map((t) => {
                    const proj = t.projectId ? projectMap.get(t.projectId)?.name : 'Transversal WGW';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTaskId(t.id)}
                        className="w-full px-3 py-2 text-left flex items-start justify-between gap-3 hover:bg-neutral-50"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-neutral-900 truncate">
                            <span className="font-mono text-neutral-500 mr-1.5">{t.code}</span>
                            {t.title}
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            {proj} · {t.executorResponsible ?? 'Sin responsable nominal'}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-emerald-700 whitespace-nowrap shrink-0">
                          {formatShortDate(t.completedDate)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <div className="font-medium text-neutral-900 mb-2">
                Bitácora reciente de cambios ({Math.min(dataset.auditLog.length, 15)})
              </div>
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-md max-h-72 overflow-y-auto">
                {dataset.auditLog.slice(0, 15).map((entry) => (
                  <div key={entry.id} className="px-3 py-2 flex items-start justify-between gap-3">
                    <div className="text-neutral-800">{entry.summary}</div>
                    <span className="font-mono tabular-nums text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
                      {formatShortDate(entry.timestamp.slice(0, 10))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Modal de creación y edición */}
      <TaskFormModal
        isOpen={formOpen}
        editingTask={editingTask}
        defaultDueDate={defaultDueDate}
        defaultStartDate={defaultStartDate}
        onClose={() => setFormOpen(false)}
      />

      {/* Drawer lateral de ficha y edición rápida */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/35"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-drawer-title"
          onClick={() => setSelectedTaskId(null)}
        >
          <div
            className="w-full max-w-xl bg-white h-full border-l border-neutral-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-neutral-200 flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className="font-mono text-neutral-800 font-medium">
                    {selectedTask.code}
                  </span>
                  <span aria-hidden="true">·</span>
                  <ValidationTag status={selectedTask.validationStatus} />
                </div>
                <h3
                  id="task-drawer-title"
                  className="font-display text-base font-semibold text-neutral-900 mt-1"
                >
                  {selectedTask.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditTask(selectedTask)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-md"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedTaskId(null)}
                  className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md"
                  aria-label="Cerrar ficha de tarea"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-neutral-50 border border-neutral-200 rounded-md">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => void handleToggleCompletion(selectedTask)}
                  className="inline-flex items-center gap-2 font-medium text-neutral-900 disabled:opacity-60"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center ${
                      selectedTask.status === 'Completada'
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-white border-neutral-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </span>
                  <span>
                    {selectedTask.status === 'Completada'
                      ? `Completada el ${formatShortDate(selectedTask.completedDate)}${canEdit ? ' (clic para reabrir)' : ''}`
                      : canEdit
                        ? 'Marcar tarea como completada'
                        : 'Tarea pendiente / en curso'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedTask.status}
                    disabled={!canEdit}
                    onChange={(e) =>
                      void handleStatusChange(selectedTask, e.target.value as TaskStatus)
                    }
                    className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white text-neutral-800 disabled:opacity-60"
                  >
                    {ALL_TASK_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {isAdmin && (
                    <select
                      value={findWeekIdForDate(selectedTask.dueDate, cycleWeeks)}
                      onChange={(e) => void handleReschedule(selectedTask, e.target.value)}
                      className="px-2 py-1 text-[11px] border border-neutral-200 rounded bg-white text-neutral-800"
                    >
                      {cycleWeeks.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                      <option value="unscheduled">Sin fecha límite</option>
                    </select>
                  )}
                </div>
              </div>

              <div>
                <div className="text-neutral-500 font-medium mb-1">Descripción</div>
                <p className="text-neutral-800 leading-relaxed">{selectedTask.description}</p>
              </div>

              <div className="grid grid-cols-2 gap-4 py-4 border-y border-neutral-200">
                <div>
                  <div className="text-neutral-500">Estado operativo</div>
                  <div className="mt-1">
                    <TaskStatusLabel
                      status={selectedTask.status}
                      isBlocked={selectedTask.isBlocked}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Fecha de finalización</div>
                  <div className="mt-1 font-mono tabular-nums text-neutral-800">
                    {selectedTask.completedDate
                      ? formatShortDate(selectedTask.completedDate)
                      : 'Pendiente de cierre'}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Proyecto asociado</div>
                  <div className="mt-1">
                    {selectedTask.projectId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(selectedTask.projectId!);
                          setSelectedTaskId(null);
                          setActiveModule('proyectos');
                        }}
                        className="inline-flex items-center gap-1 font-medium text-neutral-900 hover:underline"
                      >
                        <span>{projectMap.get(selectedTask.projectId)?.name}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-neutral-800">Transversal WGW Desarrollos</span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Área responsable</div>
                  <div className="mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAreaId(selectedTask.areaId);
                        setSelectedTaskId(null);
                        setActiveModule('areas');
                      }}
                      className="inline-flex items-center gap-1 font-medium text-neutral-900 hover:underline"
                    >
                      <span>{areaMap.get(selectedTask.areaId)?.name}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Frente de trabajo</div>
                  <div className="mt-1 text-neutral-800">
                    {workstreamMap.get(selectedTask.workstreamId)?.number}.{' '}
                    {workstreamMap.get(selectedTask.workstreamId)?.name}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Responsable ejecutor</div>
                  <div className="mt-1 text-neutral-800">
                    {selectedTask.executorResponsible ?? 'Pendiente de definir'}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Fecha de inicio</div>
                  <div className="mt-1 font-mono tabular-nums text-neutral-800">
                    {formatShortDate(selectedTask.startDate)}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Fecha límite</div>
                  <div className="mt-1 font-mono tabular-nums text-neutral-800">
                    {formatShortDate(selectedTask.dueDate)}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="text-neutral-500 font-medium mb-1">Entregable esperado</div>
                  <div className="text-neutral-800">{selectedTask.expectedDeliverable}</div>
                </div>
                <div>
                  <div className="text-neutral-500 font-medium mb-1">
                    KPI / Criterio de cumplimiento
                  </div>
                  <div className="text-neutral-800">
                    {selectedTask.kpiCriteria ?? 'Pendiente de definir'}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-neutral-500 font-medium mb-2">
                  Dependencias previas ({selectedTask.dependencies.length})
                </div>
                {selectedTask.dependencies.length === 0 ? (
                  <div className="text-neutral-500">Sin dependencias previas registradas.</div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedTask.dependencies.map((depId) => {
                      const dep = taskMap.get(depId);
                      if (!dep) return null;
                      return (
                        <button
                          key={depId}
                          type="button"
                          onClick={() => setSelectedTaskId(dep.id)}
                          className="w-full flex items-center justify-between gap-3 p-2.5 border border-neutral-200 rounded-md hover:bg-neutral-50 text-left"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-neutral-700 mr-2">{dep.code}</span>
                            <span className="text-neutral-900 font-medium">{dep.title}</span>
                          </div>
                          <TaskStatusLabel status={dep.status} isBlocked={dep.isBlocked} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="text-neutral-500 font-medium mb-2">
                  Comentarios y novedades ({selectedTask.comments.length})
                </div>
                <div className="space-y-2 mb-3">
                  {selectedTask.comments.map((c) => (
                    <div key={c.id} className="p-3 bg-neutral-50 border border-neutral-200 rounded-md">
                      <div className="flex items-center justify-between text-[11px] text-neutral-500 mb-1">
                        <span className="font-medium text-neutral-800">{c.author}</span>
                        <span className="font-mono tabular-nums">{formatShortDate(c.date)}</span>
                      </div>
                      <p className="text-neutral-700 leading-relaxed">{c.text}</p>
                    </div>
                  ))}
                </div>

                {canEdit && (
                  <form onSubmit={(e) => void handleAddComment(e)} noValidate className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commentAuthor}
                        onChange={(e) => setCommentAuthor(e.target.value)}
                        placeholder="Área / Autor"
                        className="w-32 px-2.5 py-1.5 border border-neutral-200 rounded-md text-neutral-800"
                      />
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Registrar novedad o avance..."
                        className="flex-1 px-2.5 py-1.5 border border-neutral-200 rounded-md text-neutral-800"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800"
                      >
                        Agregar
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div>
                <div className="text-neutral-500 font-medium mb-2">
                  Historial de modificaciones ({taskHistory.length})
                </div>
                {taskHistory.length === 0 ? (
                  <div className="text-neutral-500">
                    Sin modificaciones registradas en la nube para esta tarea.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-md max-h-56 overflow-y-auto">
                    {taskHistory.map((h) => (
                      <div key={h.id} className="p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-neutral-900">
                            {h.fieldLabel} · {h.changedByName}
                          </span>
                          <span className="font-mono tabular-nums text-neutral-500">
                            {formatShortDate(h.changedAt.slice(0, 10))} {h.changedAt.slice(11, 16)}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-600">
                          <span className="text-neutral-400">Antes:</span> {h.oldValue}{' '}
                          <span className="text-neutral-400 mx-1">→</span>{' '}
                          <span className="text-neutral-900">{h.newValue}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
              <span>
                Última actualización: {formatShortDate(selectedTask.updatedAt)}
                {selectedTask.lastModifiedByName ? ` · por ${selectedTask.lastModifiedByName}` : ''}
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setTaskToDelete(selectedTask)}
                  className="text-red-700 hover:underline font-medium"
                >
                  Eliminar tarea
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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
