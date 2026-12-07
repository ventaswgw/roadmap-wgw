export type ModuleId =
  | 'dashboard'
  | 'tareas'
  | 'cronograma'
  | 'proyectos'
  | 'areas'
  | 'hitos'
  | 'presupuestos'
  | 'decisiones'
  | 'firmas'
  | 'reportes'
  | 'usuarios'
  | 'notificaciones';

export type TaskStatus = 'Pendiente' | 'En proceso' | 'Completada';

export type TaskViewMode = 'timeline' | 'kanban' | 'table' | 'responsible';

export type PriorityLevel = 'Crítica' | 'Alta' | 'Media' | 'Baja';

export type ValidationStatus = 'validada' | 'borrador';

export type MilestoneTrafficLight = 'verde' | 'amarillo' | 'rojo' | 'gris';

export type DecisionStatus =
  | 'Pendiente'
  | 'En evaluación'
  | 'Aprobada'
  | 'Rechazada'
  | 'Postergada';

export type BudgetCenterId = 'obra_soho' | 'comercial_mkt';

export interface PriorityWeights {
  Crítica: number;
  Alta: number;
  Media: number;
  Baja: number;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  location: string | null;
  description: string;
  commercialObjective: string | null;
  priority: PriorityLevel;
  status: 'En preparación' | 'Comercialización activa' | 'Pendiente de definición';
  isSpecialFocus: boolean;
  launchWindow: string | null;
  constructionStartGoal: string | null;
  validationStatus: ValidationStatus;
  observations: string;
}

export interface Area {
  id: string;
  name: string;
  shortName: string;
  description: string;
  responsibilities: string[];
  confirmedLead: string | null;
  validationStatus: ValidationStatus;
}

export interface Workstream {
  id: string;
  number: number;
  name: string;
  description: string;
}

export interface TaskComment {
  id: string;
  author: string;
  date: string;
  text: string;
}

export interface Task {
  id: string;
  code: string;
  title: string;
  description: string;
  workstreamId: string;
  projectId: string | null; // null cuando aplica de forma transversal a toda la empresa
  areaId: string;
  executorResponsible: string | null; // null = Pendiente de definir (no inventar nombres)
  coordinatorResponsible: string | null;
  startDate: string | null; // ISO YYYY-MM-DD
  dueDate: string | null; // ISO YYYY-MM-DD
  completedDate: string | null; // ISO YYYY-MM-DD
  priority: PriorityLevel;
  status: TaskStatus;
  isBlocked?: boolean; // Situación de bloqueo independiente del estado operativo
  progress: number; // 0 - 100
  dependencies: string[]; // IDs de otras tareas
  expectedDeliverable: string;
  kpiCriteria: string | null;
  budgetCenterRef: BudgetCenterId | null;
  sohoTrack?: 'comercial' | 'obra' | null;
  comments: TaskComment[];
  validationStatus: ValidationStatus;
  updatedAt: string;
  preCompletionStatus?: TaskStatus;
  preCompletionProgress?: number;
  version?: number;
  lastModifiedByUid?: string | null;
  lastModifiedByName?: string | null;
  lastModifiedByEmail?: string | null;
  lastModifiedAt?: string | null;
}

export type UserRole = 'Administrador' | 'Colaborador' | 'Consulta';

export interface UserAccessProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  enabled: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskHistoryEntry {
  id: string;
  taskId: string;
  changedByUid: string;
  changedByName: string;
  changedByEmail: string;
  changedAt: string;
  field: string;
  fieldLabel: string;
  oldValue: string;
  newValue: string;
}

export interface ConcurrencyConflictInfo {
  taskId: string;
  expectedVersion: number;
  actualVersion: number;
  modifiedByName: string | null;
  modifiedAt: string | null;
}

export interface NotificationConfig {
  id: string;
  enabled: boolean;
  recipientEmail: string;
  sendTime: string; // HH:MM
  timeZone: string; // America/Argentina/Buenos_Aires
  includeWeekends: boolean;
  appUrl?: string;
  updatedAt?: unknown;
  updatedByUid: string;
}

export interface NotificationLog {
  id: string;
  dateKey: string; // YYYY-MM-DD
  sentAt: string;
  recipientEmail: string;
  mode: 'scheduled' | 'manual_test';
  status: 'sent' | 'error' | 'skipped';
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  subject: string;
  errorMessage?: string | null;
}

export interface WeekBucket {
  weekNumber: number;
  id: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  isCurrent: boolean;
  objective?: string;
}

export interface Milestone {
  id: string;
  code: string;
  title: string;
  description: string;
  projectId: string | null;
  areaId: string | null;
  responsible: string | null;
  targetDate: string | null; // ISO YYYY-MM-DD para cálculos temporales
  targetDateLabel: string; // Etiqueta fiel al documento ("Última semana de enero de 2027", etc.)
  relatedTaskIds: string[];
  completionCriteria: string;
  status: 'Pendiente' | 'En curso' | 'Cumplido';
  evidence: string | null;
  comments: string;
  validationStatus: ValidationStatus;
}

export interface Decision {
  id: string;
  code: string;
  topic: string;
  description: string;
  projectId: string | null;
  areaId: string;
  raisedByAreaId: string;
  requiredDate: string | null;
  requiredDateLabel: string;
  status: DecisionStatus;
  scheduleImpact: string;
  dependentTaskIds: string[];
  resolution: string | null;
  approvalDate: string | null;
  validationStatus: ValidationStatus;
}

export interface BudgetItem {
  id: string;
  center: BudgetCenterId;
  concept: string;
  category: string;
  projectId: string | null;
  areaId: string;
  provider: string | null;
  estimatedAmount: number | null;
  quotedAmount: number | null;
  approvedAmount: number | null;
  executedAmount: number | null;
  currency: 'USD' | 'ARS';
  date: string | null;
  approvalStatus: 'Pendiente' | 'En revisión' | 'Aprobada' | 'Rechazada';
  approvalRecord: string | null;
  responsible: string | null;
  observations: string;
  isPotentialEvent?: boolean;
  validationStatus: ValidationStatus;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  entityType:
    | 'task'
    | 'milestone'
    | 'decision'
    | 'budget'
    | 'project'
    | 'signature'
    | 'user'
    | 'notification'
    | 'commercial';
  entityId: string;
  action: string;
  summary: string;
  actorUid?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
}

export interface TaskFilterState {
  search: string;
  projectId: string; // 'ALL' | 'GENERAL' | project.id
  areaId: string; // 'ALL' | area.id
  workstreamId: string; // 'ALL' | workstream.id
  responsible: string; // 'ALL' | 'UNASSIGNED' | string
  status: string; // 'ALL' | TaskStatus
  priority: string; // 'ALL' | PriorityLevel
  temporalFilter: 'ALL' | 'OVERDUE' | 'UPCOMING' | 'BLOCKED' | 'UNASSIGNED';
  validationFilter: 'ALL' | ValidationStatus;
}

export interface AlertItem {
  id: string;
  type:
    | 'overdue_task'
    | 'upcoming_milestone'
    | 'blocked_task'
    | 'unassigned_task'
    | 'dependency_risk'
    | 'pending_decision'
    | 'signature_upcoming'
    | 'signature_missing_docs';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  relatedModule: ModuleId;
  taskFilterOverride?: Partial<TaskFilterState>;
  entityId: string;
}

export type CommercialChannelType =
  | 'Portal inmobiliario'
  | 'Pauta digital'
  | 'Web / Orgánico'
  | 'Inmobiliaria externa'
  | 'Referido / Directo';

export type FunnelStageKey =
  | 'exposicion'
  | 'visualizaciones'
  | 'consultas'
  | 'visitas'
  | 'reuniones'
  | 'ofertas'
  | 'ventas';

export type OpportunityStage =
  | 'Consulta activa'
  | 'En seguimiento'
  | 'Visita realizada'
  | 'Reunión realizada'
  | 'Oferta recibida'
  | 'Próxima a concretarse'
  | 'Venta concretada';

export type OfferStatus = 'Sin oferta' | 'En negociación' | 'Aceptada' | 'Rechazada';

export interface CommercialChannelRecord {
  id: string;
  date: string; // YYYY-MM-DD
  projectId: string;
  areaId: string;
  sellerName: string | null;
  channel: CommercialChannelType;
  portalName: string | null;
  campaignName: string | null;
  source: 'reporte_vendedor' | 'portal_campana' | 'crm_manual';
  // Cada métrica es null si no fue informada ("Sin información"), nunca asumida como 0
  exposicion: number | null;
  visualizaciones: number | null;
  consultas: number | null;
  visitas: number | null;
  reuniones: number | null;
  ofertas: number | null;
  ventas: number | null;
  notes?: string;
  updatedAt: string;
}

export interface CommercialOpportunity {
  id: string;
  code: string;
  title: string;
  projectId: string;
  areaId: string;
  sellerName: string | null;
  channel: CommercialChannelType;
  portalName: string | null;
  campaignName: string | null;
  stage: OpportunityStage;
  offerStatus: OfferStatus;
  unitCode: string | null;
  estimatedValue: number | null;
  currency: 'USD' | 'ARS';
  customProbability: number | null; // 0..100; si es null usa la probabilidad configurable de la etapa
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface ProjectInventoryRecord {
  projectId: string;
  totalUnits: number | null;
  soldUnits: number | null;
  availableUnits: number | null;
  updatedAt: string | null;
}

export type FunnelStageProbabilities = Record<
  Exclude<OpportunityStage, 'Venta concretada'>,
  number | null
>;

export interface ReportFilterState {
  periodMode: 'weekly' | 'monthly' | 'quarterly' | 'custom';
  selectedWeekId: string; // 'ALL' | weekId
  selectedMonth: string; // 'ALL' | 'YYYY-MM'
  customStart: string;
  customEnd: string;
  projectId: string; // 'ALL' | projectId
  sellerName: string; // 'ALL' | sellerName | 'UNASSIGNED'
  channel: string; // 'ALL' | CommercialChannelType
  portalName: string; // 'ALL' | portalName
  campaignName: string; // 'ALL' | campaignName
  areaId: string; // 'ALL' | areaId
}

export type OperationType =
  | 'Reserva'
  | 'Boleto de compraventa'
  | 'Adhesión a fideicomiso'
  | 'Cesión'
  | 'Escritura'
  | 'Otro';

export type DocumentationStatus = 'Pendiente' | 'Incompleta' | 'En revisión' | 'Completa';

export type SignatureStatus =
  | 'Pendiente de documentación'
  | 'En revisión'
  | 'Lista para firmar'
  | 'Firma coordinada'
  | 'Firmada'
  | 'Suspendida';

export interface SignatureDayChecklist {
  broker: string | null;
  signTime: string | null;
  signLocation: string | null;
  wgwResponsible: string;
  requiresCert: '' | 'Sí' | 'No';
  certResponsible: '' | 'WGW' | 'Cliente' | 'Escribanía' | 'Otro';
  sealingWithWgw: '' | 'Sí' | 'No';
  checkedItems: Record<string, boolean>;
  observations: string;
  finalStatus: 'Pendiente' | 'Completo';
  reviewDate: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface SignatureOperation {
  id: string;
  code: string;
  projectId: string;
  unitCode: string;
  buyerName: string;
  operationType: OperationType;
  commercialResponsible: string | null;
  opportunityId: string | null;
  pendingDocumentation: string[];
  documentationStatus: DocumentationStatus;
  plannedSignDate: string | null;
  actualSignDate: string | null;
  involvedResponsibles: string[];
  observations: string;
  status: SignatureStatus;
  dayChecklist?: SignatureDayChecklist | null;
  updatedAt: string;
}

export interface RoadMapDataset {
  meta: {
    title: string;
    periodLabel: string;
    periodStart: string;
    periodEnd: string;
    sourceDocument: string;
    stage: number;
    storageMode: 'local_memory' | 'local_storage' | 'firestore';
  };
  weights: PriorityWeights;
  projects: Project[];
  areas: Area[];
  workstreams: Workstream[];
  tasks: Task[];
  milestones: Milestone[];
  decisions: Decision[];
  budgetItems: BudgetItem[];
  commercialMetrics: CommercialChannelRecord[];
  opportunities: CommercialOpportunity[];
  signatureOperations: SignatureOperation[];
  projectInventory: Record<string, ProjectInventoryRecord>;
  funnelStageProbabilities: FunnelStageProbabilities;
  auditLog: AuditLogEntry[];
}
