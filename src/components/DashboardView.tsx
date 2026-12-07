import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarRange,
  Clock,
  Flag,
  Scale,
  Users,
} from 'lucide-react';
import { useRoadMap } from '../context/RoadMapContext';
import {
  ALL_TASK_STATUSES,
  calculateWeightedProgress,
  evaluateMilestoneTrafficLight,
  evaluateTaskTemporalState,
  findWeekIdForDate,
  formatDayMonth,
  formatShortDate,
} from '../utils/calculations';
import {
  DecisionStatusText,
  MilestoneSemaphore,
  PriorityText,
  TaskStatusLabel,
} from './StatusText';

export const DashboardView: React.FC = () => {
  const {
    dataset,
    cycleWeeks,
    globalStats,
    alerts,
    referenceDate,
    getProjectStats,
    getAreaStats,
    navigateToTasksWithFilter,
    setTaskViewMode,
    setActiveModule,
    setSelectedProjectId,
    setSelectedAreaId,
    setSelectedTaskId,
  } = useRoadMap();

  const currentWeek = cycleWeeks.find((w) => w.isCurrent) ?? cycleWeeks[0];
  const currentWeekTasks = currentWeek
    ? dataset.tasks.filter((t) => findWeekIdForDate(t.dueDate, cycleWeeks) === currentWeek.id)
    : [];
  const currentWeekStats = calculateWeightedProgress(
    currentWeekTasks,
    dataset.weights,
    referenceDate
  );

  const openDecisions = dataset.decisions.filter(
    (d) => d.status === 'Pendiente' || d.status === 'En evaluación'
  );

  const upcomingTasks = [...dataset.tasks]
    .filter((t) => t.status !== 'Completada' && t.dueDate !== null)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .slice(0, 6);

  const statusDistribution = ALL_TASK_STATUSES.map((st) => {
    const count = dataset.tasks.filter((t) => t.status === st).length;
    const pct = globalStats.totalTasks > 0 ? Math.round((count / globalStats.totalTasks) * 100) : 0;
    return { status: st, count, pct };
  });

  const kpiCards = [
    {
      label: 'Total de tareas',
      value: globalStats.totalTasks,
      sub: 'Base activa del plan',
      tone: 'text-neutral-900',
      onClick: () => navigateToTasksWithFilter({}, 'timeline'),
    },
    {
      label: 'Completadas',
      value: globalStats.completedCount,
      sub: 'Tareas finalizadas',
      tone: 'text-emerald-700',
      onClick: () => navigateToTasksWithFilter({ status: 'Completada' }, 'timeline'),
    },
    {
      label: 'En proceso',
      value: globalStats.inProgressCount,
      sub: 'Iniciadas en ejecución',
      tone: 'text-blue-700',
      onClick: () => navigateToTasksWithFilter({ status: 'En proceso' }, 'timeline'),
    },
    {
      label: 'Pendientes',
      value: globalStats.pendingCount,
      sub: 'Todavía no iniciadas',
      tone: 'text-neutral-700',
      onClick: () => navigateToTasksWithFilter({ status: 'Pendiente' }, 'timeline'),
    },
    {
      label: 'Vencidas',
      value: globalStats.overdueCount,
      sub: 'Fecha límite superada',
      tone: globalStats.overdueCount > 0 ? 'text-red-700' : 'text-neutral-700',
      onClick: () => navigateToTasksWithFilter({ temporalFilter: 'OVERDUE' }, 'timeline'),
    },
    {
      label: 'Bloqueadas',
      value: globalStats.blockedCount,
      sub: 'Requieren destrabe',
      tone: globalStats.blockedCount > 0 ? 'text-red-700' : 'text-neutral-700',
      onClick: () => navigateToTasksWithFilter({ temporalFilter: 'BLOCKED' }, 'timeline'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Encabezado ejecutivo de avance global */}
      <section className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 pb-6 border-b border-neutral-200">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-neutral-500">
              Ciclo de gestión comercial, marketing y organización · {dataset.meta.periodLabel}
            </div>
            <h2 className="font-display text-2xl font-semibold text-neutral-900 mt-1 text-balance">
              Estado general del Road Map WGW Desarrollos
            </h2>
            <p className="text-sm text-neutral-600 mt-1.5 leading-relaxed">
              Indicadores calculados en tiempo real sobre una única base de {globalStats.totalTasks} tareas,{' '}
              {dataset.projects.length} proyectos, {dataset.areas.length} áreas y {dataset.milestones.length}{' '}
              hitos estratégicos. Los campos sin confirmación nominal figuran como pendientes.
            </p>
            {currentWeek && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setTaskViewMode('timeline');
                    setActiveModule('tareas');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 transition-colors whitespace-nowrap"
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Abrir línea de tiempo semanal</span>
                </button>
                <span className="text-xs text-neutral-600 font-mono tabular-nums">
                  {currentWeek.label} ({formatDayMonth(currentWeek.startDate)} –{' '}
                  {formatShortDate(currentWeek.endDate)}): {currentWeekStats.completedCount}/
                  {currentWeekStats.totalTasks} completadas ({currentWeekStats.percentage}%)
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-6 shrink-0 bg-neutral-50 border border-neutral-200 rounded-md px-5 py-4">
            <div>
              <div className="text-xs text-neutral-500">Avance general del Road Map</div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-neutral-900 mt-0.5">
                {globalStats.percentage}%
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {globalStats.completedCount} completadas sobre {globalStats.totalTasks} tareas
              </div>
            </div>
            <div className="h-12 w-px bg-neutral-200 hidden sm:block" aria-hidden="true" />
            <div className="hidden sm:flex flex-col gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveModule('hitos')}
                className="flex items-center justify-between gap-4 text-neutral-700 hover:text-neutral-900"
              >
                <span className="flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5 text-amber-700" />
                  <span>Próximos hitos</span>
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {dataset.milestones.filter((m) => m.status !== 'Cumplido').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('decisiones')}
                className="flex items-center justify-between gap-4 text-neutral-700 hover:text-neutral-900"
              >
                <span className="flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-red-700" />
                  <span>Decisiones Dirección</span>
                </span>
                <span className="font-mono tabular-nums font-semibold">{openDecisions.length}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Grilla de indicadores clicables */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-5">
          {kpiCards.map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className="text-left p-3.5 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 hover:border-neutral-300 transition-colors group focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-neutral-500 truncate">{kpi.label}</span>
                <ArrowRight className="w-3 h-3 text-neutral-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
              </div>
              <div className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${kpi.tone}`}>
                {kpi.value}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1 truncate">{kpi.sub}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Panel destacado de alertas automáticas + Distribución de estados */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-neutral-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-neutral-200">
            <div>
              <h3 className="font-display text-sm font-semibold text-neutral-900">
                Panel de alertas automáticas
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Detección en vivo de atrasos, bloqueos, dependencias críticas, responsables pendientes y decisiones.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-neutral-600">
              {alerts.length} activas
            </span>
          </div>

          <div className="divide-y divide-neutral-200 mt-2 flex-1">
            {alerts.slice(0, 7).map((alert) => (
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
                className="w-full py-3 px-2 -mx-2 rounded-md flex items-start justify-between gap-4 text-left hover:bg-neutral-50"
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
                    <div className="text-xs text-neutral-500 mt-0.5 truncate">{alert.detail}</div>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-neutral-600 whitespace-nowrap shrink-0 flex items-center gap-1">
                  <span>Ver</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Distribución por estado */}
        <section className="bg-white border border-neutral-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Distribución de tareas por estado
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Estados operativos únicos compartidos por todas las vistas del tablero.
            </p>

            <div className="mt-5 space-y-4">
              {statusDistribution.map((row) => {
                const barColor =
                  row.status === 'Completada'
                    ? 'bg-emerald-600'
                    : row.status === 'En proceso'
                      ? 'bg-blue-600'
                      : 'bg-neutral-400';
                return (
                  <button
                    key={row.status}
                    type="button"
                    onClick={() => navigateToTasksWithFilter({ status: row.status }, 'timeline')}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <TaskStatusLabel status={row.status} />
                      <span className="font-mono tabular-nums text-neutral-700">
                        {row.count} ({row.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-neutral-100 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${barColor} transition-all duration-200`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-neutral-200 flex items-center justify-between text-xs text-neutral-600">
            <span>Sin responsable nominal</span>
            <button
              type="button"
              onClick={() =>
                navigateToTasksWithFilter({ temporalFilter: 'UNASSIGNED' }, 'responsible')
              }
              className="font-mono tabular-nums font-semibold text-amber-700 hover:underline"
            >
              {globalStats.unassignedCount} tareas
            </button>
          </div>
        </section>
      </div>

      {/* Avance por proyecto y por área */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-neutral-600" />
              <h3 className="font-display text-sm font-semibold text-neutral-900">
                Avance por proyecto
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('proyectos')}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              Ver fichas
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {dataset.projects.map((proj) => {
              const stats = getProjectStats(proj.id);
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(proj.id);
                    setActiveModule('proyectos');
                  }}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-neutral-900 truncate group-hover:underline">
                        {proj.name}
                      </span>
                      <span className="text-neutral-400" aria-hidden="true">
                        ·
                      </span>
                      <PriorityText priority={proj.priority} />
                    </div>
                    <div className="font-mono tabular-nums text-neutral-800 shrink-0">
                      {stats.percentage}%{' '}
                      <span className="text-neutral-400">({stats.totalTasks} t.)</span>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-neutral-100 rounded-sm overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-slate-800"
                      style={{ width: `${Math.max(stats.percentage, 2)}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-neutral-500 mt-1">
                    <span>{proj.status}</span>
                    {stats.blockedCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-red-700 font-medium">
                          {stats.blockedCount} bloqueada(s)
                        </span>
                      </>
                    )}
                    {stats.overdueCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-red-700 font-medium">
                          {stats.overdueCount} atrasada(s)
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-neutral-600" />
              <h3 className="font-display text-sm font-semibold text-neutral-900">
                Avance por área de trabajo
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('areas')}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              Ver áreas
            </button>
          </div>

          <div className="mt-4 space-y-3.5">
            {dataset.areas.map((area) => {
              const stats = getAreaStats(area.id);
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => {
                    setSelectedAreaId(area.id);
                    setActiveModule('areas');
                  }}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-neutral-900 truncate group-hover:underline">
                      {area.name}
                    </span>
                    <span className="font-mono tabular-nums text-neutral-800 shrink-0">
                      {stats.percentage}%{' '}
                      <span className="text-neutral-400">({stats.totalTasks} t.)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-neutral-100 rounded-sm overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-slate-700"
                      style={{ width: `${stats.totalTasks === 0 ? 0 : Math.max(stats.percentage, 2)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Hitos estratégicos, Próximos vencimientos y Decisiones pendientes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Hitos estratégicos
            </h3>
            <button
              type="button"
              onClick={() => setActiveModule('hitos')}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              Detalle
            </button>
          </div>
          <div className="divide-y divide-neutral-200 mt-2">
            {dataset.milestones.map((ms) => {
              const sem = evaluateMilestoneTrafficLight(ms, dataset.tasks, referenceDate);
              return (
                <div key={ms.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-neutral-900 truncate">
                      {ms.code} · {ms.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">{ms.targetDateLabel}</div>
                  </div>
                  <MilestoneSemaphore light={sem.light} label={sem.label} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Próximos vencimientos
            </h3>
            <button
              type="button"
              onClick={() => navigateToTasksWithFilter({ temporalFilter: 'UPCOMING' })}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              Ver en tabla
            </button>
          </div>
          <div className="divide-y divide-neutral-200 mt-2">
            {upcomingTasks.map((task) => {
              const tEval = evaluateTaskTemporalState(task, referenceDate);
              const area = dataset.areas.find((a) => a.id === task.areaId);
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    setSelectedTaskId(task.id);
                    setActiveModule('tareas');
                  }}
                  className="w-full py-2.5 text-left flex items-start justify-between gap-3 hover:bg-neutral-50 rounded-sm px-1 -mx-1"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-neutral-900 truncate">
                      {task.code} · {task.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {area?.shortName} · <span className="font-mono tabular-nums">{formatShortDate(task.dueDate)}</span>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                      tEval.isOverdue
                        ? 'text-red-700 font-semibold'
                        : tEval.isUpcoming
                          ? 'text-amber-700 font-medium'
                          : 'text-neutral-600'
                    }`}
                  >
                    {tEval.isOverdue
                      ? `-${tEval.daysOverdue}d`
                      : tEval.daysUntilDue !== null
                        ? `${tEval.daysUntilDue}d`
                        : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Decisiones pendientes de Dirección
            </h3>
            <button
              type="button"
              onClick={() => setActiveModule('decisiones')}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              Todas
            </button>
          </div>
          <div className="divide-y divide-neutral-200 mt-2">
            {openDecisions.map((dec) => (
              <div key={dec.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-neutral-900 truncate">
                    {dec.code} · {dec.topic}
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    Req: {dec.requiredDateLabel} · Impacta {dec.dependentTaskIds.length} tarea(s)
                  </div>
                </div>
                <DecisionStatusText status={dec.status} />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Actividad reciente del equipo */}
      <section className="bg-white border border-neutral-200 rounded-lg p-5">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
          <div>
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Actividad reciente del equipo
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Movimientos sincronizados en tiempo real con trazabilidad de usuario y fecha.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-neutral-500">
            Últimos {Math.min(dataset.auditLog.length, 8)} registros
          </span>
        </div>

        {dataset.auditLog.length === 0 ? (
          <div className="py-5 text-xs text-neutral-500">
            Sin movimientos registrados todavía.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 mt-2">
            {dataset.auditLog.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="text-neutral-900 font-medium">{entry.summary}</span>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    {entry.actorName
                      ? `${entry.actorName}${entry.actorEmail ? ` (${entry.actorEmail})` : ''}`
                      : 'Sistema Road Map'}
                  </div>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-neutral-500 whitespace-nowrap shrink-0">
                  {formatShortDate(entry.timestamp.slice(0, 10))} · {entry.timestamp.slice(11, 16)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
