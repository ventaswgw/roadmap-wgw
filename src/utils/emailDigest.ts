import { Project, Task, Workstream } from '../types/roadmap';

export interface DigestTaskItem {
  id: string;
  code: string;
  title: string;
  workstreamName: string;
  projectName: string;
  responsible: string;
  priority: string;
  dueDate: string;
  status: string;
}

export interface DailyDigestPayload {
  dateKey: string;
  timeZone: string;
  recipientEmail: string;
  appUrl: string;
  totalPendingTasks: number;
  overdue: DigestTaskItem[];
  dueToday: DigestTaskItem[];
  upcoming: DigestTaskItem[];
}

export function getArgentinaDateKey(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function buildDailyTaskDigest(params: {
  tasks: Task[];
  projects: Project[];
  workstreams: Workstream[];
  recipientEmail: string;
  appUrl: string;
  dateKey?: string;
}): DailyDigestPayload {
  const dateKey = params.dateKey ?? getArgentinaDateKey();
  const upcomingEnd = addDaysToIsoDate(dateKey, 3);

  const projectMap = new Map(params.projects.map((p) => [p.id, p.name]));
  const workstreamMap = new Map(params.workstreams.map((w) => [w.id, `${w.number}. ${w.name}`]));

  const pendingTasks = params.tasks.filter((t) => t.status !== 'Completada');

  const toDigestItem = (t: Task): DigestTaskItem => ({
    id: t.id,
    code: t.code,
    title: t.title,
    workstreamName: workstreamMap.get(t.workstreamId) ?? 'Sin frente',
    projectName: t.projectId ? projectMap.get(t.projectId) ?? 'Proyecto' : 'Transversal WGW',
    responsible: t.executorResponsible?.trim() || 'Pendiente de definir',
    priority: t.priority,
    dueDate: t.dueDate ?? 'Sin fecha',
    status: t.isBlocked ? `${t.status} (Bloqueada)` : t.status,
  });

  const byDueAsc = (a: Task, b: Task) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '');

  const overdue = pendingTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate < dateKey))
    .sort(byDueAsc)
    .map(toDigestItem);

  const dueToday = pendingTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate === dateKey))
    .sort(byDueAsc)
    .map(toDigestItem);

  const upcoming = pendingTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate > dateKey && t.dueDate <= upcomingEnd))
    .sort(byDueAsc)
    .map(toDigestItem);

  return {
    dateKey,
    timeZone: 'America/Argentina/Buenos_Aires',
    recipientEmail: params.recipientEmail,
    appUrl: params.appUrl,
    totalPendingTasks: pendingTasks.length,
    overdue,
    dueToday,
    upcoming,
  };
}
