import {
  AlertItem,
  Area,
  Decision,
  Milestone,
  MilestoneTrafficLight,
  PriorityWeights,
  Project,
  SignatureOperation,
  Task,
  TaskStatus,
} from '../types/roadmap';

// Fecha de referencia del ciclo en hora de Argentina (America/Argentina/Buenos_Aires, YYYY-MM-DD)
export function getReferenceDateISO(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // fallback manual a UTC-3
  }
  const artMs = Date.now() - 3 * 60 * 60 * 1000;
  return new Date(artMs).toISOString().slice(0, 10);
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const from = new Date(`${fromISO}T00:00:00`);
  const to = new Date(`${toISO}T00:00:00`);
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

export interface TaskTemporalEvaluation {
  isOverdue: boolean; // vencida y NO completada
  daysOverdue: number;
  isUpcoming: boolean; // vence en los próximos 7 días (0..7) y NO completada
  daysUntilDue: number | null;
  historicalDelayDays: number; // si finalizó después de dueDate
  isUnassigned: boolean;
}

export function evaluateTaskTemporalState(
  task: Task,
  referenceDate: string = getReferenceDateISO()
): TaskTemporalEvaluation {
  const isUnassigned = !task.executorResponsible || task.executorResponsible.trim() === '';

  if (!task.dueDate) {
    return {
      isOverdue: false,
      daysOverdue: 0,
      isUpcoming: false,
      daysUntilDue: null,
      historicalDelayDays: 0,
      isUnassigned,
    };
  }

  if (task.status === 'Completada') {
    const historicalDelayDays =
      task.completedDate && task.completedDate > task.dueDate
        ? diffDaysISO(task.dueDate, task.completedDate)
        : 0;
    return {
      isOverdue: false,
      daysOverdue: 0,
      isUpcoming: false,
      daysUntilDue: null,
      historicalDelayDays,
      isUnassigned,
    };
  }

  const daysUntilDue = diffDaysISO(referenceDate, task.dueDate);
  const isOverdue = daysUntilDue < 0;
  const daysOverdue = isOverdue ? Math.abs(daysUntilDue) : 0;
  const isUpcoming = daysUntilDue >= 0 && daysUntilDue <= 7;

  return {
    isOverdue,
    daysOverdue,
    isUpcoming,
    daysUntilDue,
    historicalDelayDays: 0,
    isUnassigned,
  };
}

export function getEffectiveTaskProgress(task: Task): number {
  return task.status === 'Completada' ? 100 : 0;
}

export interface WeightedProgressResult {
  percentage: number;
  totalTasks: number;
  totalWeight: number;
  completedCount: number;
  inProgressCount: number;
  pendingCount: number;
  blockedCount: number;
  overdueCount: number;
  upcomingCount: number;
  unassignedCount: number;
}

export function calculateWeightedProgress(
  tasks: Task[],
  _weights?: PriorityWeights,
  referenceDate: string = getReferenceDateISO()
): WeightedProgressResult {
  if (tasks.length === 0) {
    return {
      percentage: 0,
      totalTasks: 0,
      totalWeight: 0,
      completedCount: 0,
      inProgressCount: 0,
      pendingCount: 0,
      blockedCount: 0,
      overdueCount: 0,
      upcomingCount: 0,
      unassignedCount: 0,
    };
  }

  let completedCount = 0;
  let inProgressCount = 0;
  let pendingCount = 0;
  let blockedCount = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let unassignedCount = 0;

  for (const task of tasks) {
    if (task.status === 'Completada') completedCount += 1;
    else if (task.status === 'En proceso') inProgressCount += 1;
    else pendingCount += 1;

    if (task.isBlocked && task.status !== 'Completada') {
      blockedCount += 1;
    }

    const evalState = evaluateTaskTemporalState(task, referenceDate);
    if (evalState.isOverdue) overdueCount += 1;
    if (evalState.isUpcoming) upcomingCount += 1;
    if (evalState.isUnassigned) unassignedCount += 1;
  }

  // Regla explícita: porcentaje de avance considerando únicamente las tareas completadas sobre el total de tareas
  const percentage = Math.round((completedCount / tasks.length) * 1000) / 10;

  return {
    percentage,
    totalTasks: tasks.length,
    totalWeight: tasks.length,
    completedCount,
    inProgressCount,
    pendingCount,
    blockedCount,
    overdueCount,
    upcomingCount,
    unassignedCount,
  };
}

export function evaluateMilestoneTrafficLight(
  milestone: Milestone,
  tasks: Task[],
  referenceDate: string = getReferenceDateISO()
): { light: MilestoneTrafficLight; label: string; computedProgress: number } {
  const linkedTasks = tasks.filter((t) => milestone.relatedTaskIds.includes(t.id));
  const completedLinked = linkedTasks.filter((t) => t.status === 'Completada').length;
  const computedProgress =
    linkedTasks.length > 0 ? Math.round((completedLinked / linkedTasks.length) * 100) : 0;

  if (milestone.status === 'Cumplido') {
    return { light: 'verde', label: 'Cumplido', computedProgress: 100 };
  }

  const hasBlockedTask = linkedTasks.some(
    (t) => Boolean(t.isBlocked) && t.status !== 'Completada'
  );
  const hasOverdueTask = linkedTasks.some(
    (t) => evaluateTaskTemporalState(t, referenceDate).isOverdue
  );

  if (milestone.targetDate) {
    const daysRemaining = diffDaysISO(referenceDate, milestone.targetDate);
    if (daysRemaining < 0 || hasOverdueTask) {
      return { light: 'rojo', label: 'Atrasado / Riesgo alto', computedProgress };
    }
    if (daysRemaining <= 14 || hasBlockedTask) {
      return { light: 'amarillo', label: 'Próximo o en riesgo', computedProgress };
    }
  } else if (hasBlockedTask) {
    return { light: 'amarillo', label: 'En riesgo por bloqueo', computedProgress };
  }

  const hasStartedTask = linkedTasks.some(
    (t) => t.status === 'En proceso' || t.status === 'Completada'
  );
  if (milestone.status === 'En curso' || hasStartedTask) {
    return { light: 'amarillo', label: 'En preparación', computedProgress };
  }

  return { light: 'gris', label: 'Pendiente de iniciar', computedProgress };
}

export interface SignatureAlertEvaluation {
  isPendingSignature: boolean;
  isFormallySigned: boolean;
  isReservationOnly: boolean;
  isOverdueDate: boolean;
  isUpcomingDate: boolean;
  daysUntilSign: number | null;
  hasMissingDocs: boolean;
  hasReservationMismatch: boolean;
  hasAnyAlert: boolean;
}

export function evaluateSignatureOperation(
  op: SignatureOperation,
  referenceDate: string = getReferenceDateISO()
): SignatureAlertEvaluation {
  const isReservationOnly = op.operationType === 'Reserva';
  const isFormallySigned = op.status === 'Firmada' && !isReservationOnly;
  const isPendingSignature = op.status !== 'Firmada' && op.status !== 'Suspendida';
  const hasReservationMismatch = isReservationOnly && op.status === 'Firmada';

  let daysUntilSign: number | null = null;
  let isOverdueDate = false;
  let isUpcomingDate = false;

  if (op.plannedSignDate && isPendingSignature) {
    daysUntilSign = diffDaysISO(referenceDate, op.plannedSignDate);
    isOverdueDate = daysUntilSign < 0;
    isUpcomingDate = daysUntilSign >= 0 && daysUntilSign <= 7;
  }

  const hasMissingDocs =
    isPendingSignature &&
    (op.pendingDocumentation.length > 0 ||
      op.documentationStatus === 'Pendiente' ||
      op.documentationStatus === 'Incompleta');

  const hasAnyAlert =
    isOverdueDate || isUpcomingDate || hasMissingDocs || hasReservationMismatch;

  return {
    isPendingSignature,
    isFormallySigned,
    isReservationOnly,
    isOverdueDate,
    isUpcomingDate,
    daysUntilSign,
    hasMissingDocs,
    hasReservationMismatch,
    hasAnyAlert,
  };
}

export function generateAutomaticAlerts(
  tasks: Task[],
  milestones: Milestone[],
  decisions: Decision[],
  projects: Project[],
  areas: Area[],
  referenceDate: string = getReferenceDateISO(),
  signatureOperations: SignatureOperation[] = []
): AlertItem[] {
  const alerts: AlertItem[] = [];
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const areaMap = new Map(areas.map((a) => [a.id, a]));

  // 1. Tareas vencidas (atrasadas)
  for (const task of tasks) {
    const evalState = evaluateTaskTemporalState(task, referenceDate);
    if (evalState.isOverdue) {
      const areaName = areaMap.get(task.areaId)?.shortName ?? 'Sin área';
      alerts.push({
        id: `alert-overdue-${task.id}`,
        type: 'overdue_task',
        severity: 'critical',
        title: `${task.code} vencida (${evalState.daysOverdue} d)`,
        detail: `${task.title} · ${areaName} · Venció ${formatShortDate(task.dueDate)}`,
        relatedModule: 'tareas',
        taskFilterOverride: { temporalFilter: 'OVERDUE' },
        entityId: task.id,
      });
    }
  }

  // 2. Tareas bloqueadas
  for (const task of tasks) {
    if (task.isBlocked && task.status !== 'Completada') {
      const projName = task.projectId ? projectMap.get(task.projectId)?.name : 'Transversal';
      alerts.push({
        id: `alert-blocked-${task.id}`,
        type: 'blocked_task',
        severity: 'critical',
        title: `${task.code} bloqueada`,
        detail: `${task.title} · ${projName}`,
        relatedModule: 'tareas',
        taskFilterOverride: { temporalFilter: 'BLOCKED' },
        entityId: task.id,
      });
    }
  }

  // 3. Hitos próximos a vencer (<= 14 días) o atrasados
  for (const ms of milestones) {
    if (ms.status !== 'Cumplido' && ms.targetDate) {
      const days = diffDaysISO(referenceDate, ms.targetDate);
      if (days <= 14) {
        alerts.push({
          id: `alert-ms-${ms.id}`,
          type: 'upcoming_milestone',
          severity: days < 0 ? 'critical' : 'warning',
          title:
            days < 0
              ? `Hito ${ms.code} vencido`
              : `Hito ${ms.code} próximo (${days} días)`,
          detail: `${ms.title} · Fecha objetivo: ${ms.targetDateLabel}`,
          relatedModule: 'hitos',
          entityId: ms.id,
        });
      }
    }
  }

  // 4. Dependencias que comprometen fechas
  for (const task of tasks) {
    if (task.status === 'Completada' || task.dependencies.length === 0) continue;
    for (const depId of task.dependencies) {
      const depTask = taskMap.get(depId);
      if (!depTask) continue;
      const depEval = evaluateTaskTemporalState(depTask, referenceDate);
      if (
        (depTask.isBlocked && depTask.status !== 'Completada') ||
        depEval.isOverdue ||
        (task.startDate &&
          depTask.dueDate &&
          depTask.dueDate > task.startDate &&
          depTask.status !== 'Completada')
      ) {
        alerts.push({
          id: `alert-dep-${task.id}-${depId}`,
          type: 'dependency_risk',
          severity: 'warning',
          title: `Dependencia compromete ${task.code}`,
          detail: `${task.code} depende de ${depTask.code} (${depTask.status})`,
          relatedModule: 'tareas',
          taskFilterOverride: { search: task.code },
          entityId: task.id,
        });
      }
    }
  }

  // 5. Decisiones pendientes que afectan tareas
  const openDecisions = decisions.filter(
    (d) => d.status === 'Pendiente' || d.status === 'En evaluación'
  );
  for (const dec of openDecisions) {
    if (dec.dependentTaskIds.length > 0) {
      alerts.push({
        id: `alert-dec-${dec.id}`,
        type: 'pending_decision',
        severity: dec.status === 'Pendiente' ? 'warning' : 'info',
        title: `${dec.code}: ${dec.topic}`,
        detail: `Impacta ${dec.dependentTaskIds.length} tarea(s) · Requiere Dirección (${dec.requiredDateLabel})`,
        relatedModule: 'decisiones',
        entityId: dec.id,
      });
    }
  }

  // 6. Resumen de tareas sin responsable nominal confirmado
  const unassignedCount = tasks.filter(
    (t) => !t.executorResponsible || t.executorResponsible.trim() === ''
  ).length;
  if (unassignedCount > 0) {
    alerts.push({
      id: 'alert-unassigned-summary',
      type: 'unassigned_task',
      severity: 'warning',
      title: `${unassignedCount} tareas sin responsable nominal`,
      detail: 'Pendiente de confirmación de responsables ejecutores por área/proyecto.',
      relatedModule: 'tareas',
      taskFilterOverride: { temporalFilter: 'UNASSIGNED' },
      entityId: 'unassigned',
    });
  }

  // 7. Alertas de seguimiento de firmas (fechas próximas/vencidas y documentación faltante)
  for (const op of signatureOperations) {
    const evalSig = evaluateSignatureOperation(op, referenceDate);
    const projName = projectMap.get(op.projectId)?.name ?? op.projectId;
    if (evalSig.isOverdueDate) {
      alerts.push({
        id: `alert-sig-overdue-${op.id}`,
        type: 'signature_upcoming',
        severity: 'critical',
        title: `Firma ${op.code} vencida (${op.unitCode})`,
        detail: `${projName} · ${op.buyerName} · Prevista ${formatShortDate(op.plannedSignDate)}`,
        relatedModule: 'firmas',
        entityId: op.id,
      });
    } else if (evalSig.isUpcomingDate) {
      alerts.push({
        id: `alert-sig-upcoming-${op.id}`,
        type: 'signature_upcoming',
        severity: 'warning',
        title: `Firma ${op.code} próxima (${evalSig.daysUntilSign}d)`,
        detail: `${projName} · ${op.unitCode} · ${op.buyerName} · ${formatShortDate(op.plannedSignDate)}`,
        relatedModule: 'firmas',
        entityId: op.id,
      });
    }
    if (evalSig.hasMissingDocs) {
      alerts.push({
        id: `alert-sig-docs-${op.id}`,
        type: 'signature_missing_docs',
        severity: evalSig.isOverdueDate || evalSig.isUpcomingDate ? 'critical' : 'warning',
        title: `Documentación pendiente en firma ${op.code}`,
        detail: `${projName} · ${op.unitCode} · ${op.pendingDocumentation.length} ítem(s) pendiente(s)`,
        relatedModule: 'firmas',
        entityId: op.id,
      });
    }
  }

  return alerts;
}

export function formatShortDate(isoDate: string | null): string {
  if (!isoDate) return 'Pendiente';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatDayMonth(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  if (!m || !d) return isoDate;
  return `${d}/${m}`;
}

function addDaysISO(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function generateCycleWeeks(
  periodStart: string = '2026-12-03',
  periodEnd: string = '2027-03-31',
  referenceDate: string = getReferenceDateISO()
): import('../types/roadmap').WeekBucket[] {
  const weeks: import('../types/roadmap').WeekBucket[] = [];

  // Semana 1 explícita del 03/12/2026 al 10/12/2026 con objetivo semanal de diagnóstico
  const w1Start = periodStart <= '2026-12-03' ? '2026-12-03' : periodStart;
  const w1End = '2026-12-10';
  let cursor = w1Start;
  let weekNumber = 1;

  if (w1Start <= periodEnd) {
    const effectiveW1End = w1End <= periodEnd ? w1End : periodEnd;
    weeks.push({
      weekNumber: 1,
      id: 'week-01',
      label: 'Semana 01',
      startDate: w1Start,
      endDate: effectiveW1End,
      isCurrent: referenceDate >= w1Start && referenceDate <= effectiveW1End,
      objective:
        'Completar el diagnóstico inicial de la gestión comercial, marketing y canales de venta de WGW Desarrollos.',
    });
    cursor = addDaysISO(effectiveW1End, 1);
    weekNumber = 2;
  }

  // Semana 2 enlaza 11/12/2026 al domingo 20/12/2026 para alinear lunes–domingo desde la Semana 3
  if (cursor <= periodEnd && cursor === '2026-12-11') {
    const w2End = '2026-12-20' <= periodEnd ? '2026-12-20' : periodEnd;
    weeks.push({
      weekNumber: 2,
      id: 'week-02',
      label: 'Semana 02',
      startDate: cursor,
      endDate: w2End,
      isCurrent: referenceDate >= cursor && referenceDate <= w2End,
    });
    cursor = addDaysISO(w2End, 1);
    weekNumber = 3;
  }

  while (cursor <= periodEnd) {
    const dt = new Date(`${cursor}T12:00:00Z`);
    const dayOfWeek = dt.getUTCDay();
    const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    let end = addDaysISO(cursor, daysUntilSunday);
    if (end > periodEnd) {
      end = periodEnd;
    }

    const isCurrent = referenceDate >= cursor && referenceDate <= end;
    weeks.push({
      weekNumber,
      id: `week-${String(weekNumber).padStart(2, '0')}`,
      label: `Semana ${String(weekNumber).padStart(2, '0')}`,
      startDate: cursor,
      endDate: end,
      isCurrent,
    });

    cursor = addDaysISO(end, 1);
    weekNumber += 1;
  }

  if (weeks.length > 0 && !weeks.some((w) => w.isCurrent)) {
    if (referenceDate < weeks[0].startDate) {
      weeks[0].isCurrent = true;
    } else {
      weeks[weeks.length - 1].isCurrent = true;
    }
  }

  return weeks;
}

export function findWeekIdForDate(
  dueDate: string | null,
  weeks: import('../types/roadmap').WeekBucket[]
): string {
  if (!dueDate || weeks.length === 0) return 'unscheduled';
  if (dueDate < weeks[0].startDate) return weeks[0].id;
  for (const w of weeks) {
    if (dueDate >= w.startDate && dueDate <= w.endDate) return w.id;
  }
  return 'unscheduled';
}

export function getSuggestedDateInWeek(
  week: import('../types/roadmap').WeekBucket
): string {
  const dt = new Date(`${week.startDate}T12:00:00Z`);
  const dayOfWeek = dt.getUTCDay();
  if (dayOfWeek >= 1 && dayOfWeek <= 5) {
    const friday = addDaysISO(week.startDate, 5 - dayOfWeek);
    return friday <= week.endDate ? friday : week.endDate;
  }
  return week.endDate;
}

export const ALL_TASK_STATUSES: TaskStatus[] = ['Pendiente', 'En proceso', 'Completada'];
