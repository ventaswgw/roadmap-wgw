import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { INITIAL_ROADMAP_DATA } from '../data/initialData';
import { BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AlertItem,
  Area,
  AuditLogEntry,
  CommercialChannelRecord,
  CommercialOpportunity,
  ConcurrencyConflictInfo,
  Decision,
  FunnelStageProbabilities,
  Milestone,
  ModuleId,
  Project,
  ProjectInventoryRecord,
  RoadMapDataset,
  SignatureDayChecklist,
  SignatureOperation,
  SignatureStatus,
  Task,
  TaskFilterState,
  TaskHistoryEntry,
  TaskStatus,
  TaskViewMode,
  WeekBucket,
  Workstream,
} from '../types/roadmap';
import { ALL_CHECKLIST_ITEM_IDS } from '../data/signatureChecklistTemplate';
import {
  calculateWeightedProgress,
  generateAutomaticAlerts,
  generateCycleWeeks,
  getReferenceDateISO,
  getSuggestedDateInWeek,
  WeightedProgressResult,
} from '../utils/calculations';
import { useAuth } from './AuthContext';

const LEGACY_STORAGE_KEY = 'wgw_roadmap_dataset_v3';

export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'error';

export class ConcurrencyConflictError extends Error {
  public readonly conflict: ConcurrencyConflictInfo;

  constructor(conflict: ConcurrencyConflictInfo) {
    super(
      `Conflicto de edición simultánea en tarea ${conflict.taskId}: versión esperada ${conflict.expectedVersion}, actual ${conflict.actualVersion}.`
    );
    this.name = 'ConcurrencyConflictError';
    this.conflict = conflict;
  }
}

const DEFAULT_FILTERS: TaskFilterState = {
  search: '',
  projectId: 'ALL',
  areaId: 'ALL',
  workstreamId: 'ALL',
  responsible: 'ALL',
  status: 'ALL',
  priority: 'ALL',
  temporalFilter: 'ALL',
  validationFilter: 'ALL',
};

export interface CreateTaskInput {
  title: string;
  description: string;
  workstreamId: string;
  projectId: string | null;
  areaId: string;
  executorResponsible: string | null;
  coordinatorResponsible: string | null;
  startDate: string | null;
  dueDate: string | null;
  priority: Task['priority'];
  status: TaskStatus;
  isBlocked?: boolean;
  progress: number;
  expectedDeliverable: string;
  kpiCriteria: string | null;
  validationStatus: Task['validationStatus'];
  sohoTrack?: Task['sohoTrack'];
  budgetCenterRef?: Task['budgetCenterRef'];
  dependencies?: string[];
}

export interface UpdateTaskOptions {
  expectedVersion?: number;
  forceOverwrite?: boolean;
}

export type CreateCommercialRecordInput = Omit<CommercialChannelRecord, 'id' | 'updatedAt'>;
export type CreateOpportunityInput = Omit<
  CommercialOpportunity,
  'id' | 'code' | 'createdAt' | 'updatedAt'
>;
export type CreateSignatureOperationInput = Omit<
  SignatureOperation,
  'id' | 'code' | 'updatedAt'
>;

export type UpdateMilestonePatch = Partial<
  Pick<
    Milestone,
    | 'status'
    | 'responsible'
    | 'targetDate'
    | 'targetDateLabel'
    | 'evidence'
    | 'comments'
    | 'validationStatus'
  >
>;

export type UpdateDecisionPatch = Partial<
  Pick<
    Decision,
    | 'status'
    | 'resolution'
    | 'approvalDate'
    | 'requiredDate'
    | 'requiredDateLabel'
    | 'validationStatus'
  >
>;

export type CreateProjectInput = Omit<Project, 'id' | 'isSpecialFocus'> & {
  isSpecialFocus?: boolean;
};

export type UpdateProjectPatch = Partial<
  Pick<
    Project,
    | 'name'
    | 'location'
    | 'description'
    | 'status'
    | 'priority'
    | 'commercialObjective'
    | 'launchWindow'
    | 'constructionStartGoal'
    | 'observations'
    | 'validationStatus'
  >
>;

interface RoadMapContextValue {
  dataset: RoadMapDataset;
  activeModule: ModuleId;
  setActiveModule: (module: ModuleId) => void;
  taskViewMode: TaskViewMode;
  setTaskViewMode: (mode: TaskViewMode) => void;
  taskFilters: TaskFilterState;
  setTaskFilters: React.Dispatch<React.SetStateAction<TaskFilterState>>;
  resetTaskFilters: () => void;
  navigateToTasksWithFilter: (
    override: Partial<TaskFilterState>,
    preferredView?: TaskViewMode
  ) => void;
  selectedTaskId: string | null;
  setSelectedTaskId: (id: string | null) => void;
  selectedProjectId: string;
  setSelectedProjectId: (id: string) => void;
  selectedAreaId: string;
  setSelectedAreaId: (id: string) => void;
  isDataModelOpen: boolean;
  setIsDataModelOpen: (open: boolean) => void;
  referenceDate: string;
  cycleWeeks: WeekBucket[];
  globalStats: WeightedProgressResult;
  alerts: AlertItem[];
  syncStatus: SyncStatus;
  syncError: string | null;
  clearSyncError: () => void;
  lastSavedAt: string | null;
  needsAdminSeed: boolean;
  retrySync: () => void;
  seedInitialDatasetIfEmpty: () => Promise<void>;
  getProjectStats: (projectId: string) => WeightedProgressResult;
  getAreaStats: (areaId: string) => WeightedProgressResult;
  getProjectTasks: (projectId: string) => Task[];
  getAreaTasks: (areaId: string) => Task[];
  toggleTaskCompletion: (taskId: string) => Promise<void>;
  toggleTaskBlocked: (taskId: string) => Promise<void>;
  updateTask: (
    taskId: string,
    patch: Partial<Task>,
    logSummary?: string,
    options?: UpdateTaskOptions
  ) => Promise<void>;
  createTask: (input: CreateTaskInput) => Promise<Task>;
  deleteTask: (taskId: string) => Promise<void>;
  rescheduleTaskToWeek: (taskId: string, weekId: string) => Promise<void>;
  addTaskComment: (taskId: string, author: string, text: string) => Promise<void>;
  upsertCommercialRecord: (
    input: CreateCommercialRecordInput,
    existingId?: string
  ) => Promise<{ status: 'created' | 'updated' | 'merged_duplicate' }>;
  deleteCommercialRecord: (recordId: string) => Promise<void>;
  upsertOpportunity: (input: CreateOpportunityInput, existingId?: string) => Promise<void>;
  deleteOpportunity: (opportunityId: string) => Promise<void>;
  upsertSignatureOperation: (
    input: CreateSignatureOperationInput,
    existingId?: string
  ) => Promise<SignatureOperation>;
  updateSignatureStatus: (
    signatureId: string,
    status: SignatureStatus,
    actualSignDate?: string | null
  ) => Promise<void>;
  updateSignatureDayChecklist: (
    signatureId: string,
    dayChecklist: SignatureDayChecklist
  ) => Promise<void>;
  deleteSignatureOperation: (signatureId: string) => Promise<void>;
  updateProjectInventory: (
    projectId: string,
    patch: Partial<Omit<ProjectInventoryRecord, 'projectId'>>
  ) => Promise<void>;
  updateStageProbabilities: (patch: Partial<FunnelStageProbabilities>) => Promise<void>;
  updateMilestone: (milestoneId: string, patch: UpdateMilestonePatch) => Promise<void>;
  updateDecision: (decisionId: string, patch: UpdateDecisionPatch) => Promise<void>;
  updateAreaLead: (
    areaId: string,
    confirmedLead: string | null,
    validationStatus: Area['validationStatus']
  ) => Promise<void>;
  createProject: (input: CreateProjectInput) => Promise<Project>;
  updateProject: (projectId: string, patch: UpdateProjectPatch) => Promise<void>;
  resetToInitialData: () => Promise<void>;
}

const RoadMapContext = createContext<RoadMapContextValue | null>(null);

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function normalizeLegacyStatus(
  rawStatus: string,
  rawBlocked?: boolean
): { status: TaskStatus; isBlocked: boolean } {
  if (rawStatus === 'Completada' || rawStatus === 'Finalizada') {
    return { status: 'Completada', isBlocked: false };
  }
  if (rawStatus === 'En proceso' || rawStatus === 'En curso' || rawStatus === 'En revisión') {
    return { status: 'En proceso', isBlocked: Boolean(rawBlocked) };
  }
  if (rawStatus === 'Bloqueada') {
    return { status: 'Pendiente', isBlocked: true };
  }
  return { status: 'Pendiente', isBlocked: Boolean(rawBlocked) };
}

function buildSeedDatasetFromLocalIfAvailable(): RoadMapDataset {
  try {
    const rawV3 = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<RoadMapDataset>;
      if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.projects)) {
        const migratedTasks: Task[] = parsed.tasks.map((t) => {
          const norm = normalizeLegacyStatus(String(t.status), t.isBlocked);
          return {
            ...t,
            status: norm.status,
            isBlocked: norm.isBlocked,
            version: typeof t.version === 'number' && t.version >= 1 ? t.version : 1,
            preCompletionStatus:
              t.preCompletionStatus &&
              (t.preCompletionStatus === 'Pendiente' || t.preCompletionStatus === 'En proceso')
                ? t.preCompletionStatus
                : undefined,
          };
        });
        return {
          ...INITIAL_ROADMAP_DATA,
          ...parsed,
          tasks: migratedTasks,
          workstreams:
            Array.isArray(parsed.workstreams) && parsed.workstreams.length >= 10
              ? parsed.workstreams
              : INITIAL_ROADMAP_DATA.workstreams,
          commercialMetrics: Array.isArray(parsed.commercialMetrics) ? parsed.commercialMetrics : [],
          opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities : [],
          signatureOperations: Array.isArray(parsed.signatureOperations)
            ? parsed.signatureOperations
            : [],
          projectInventory: parsed.projectInventory ?? INITIAL_ROADMAP_DATA.projectInventory,
          funnelStageProbabilities:
            parsed.funnelStageProbabilities ?? INITIAL_ROADMAP_DATA.funnelStageProbabilities,
          meta: {
            ...(parsed.meta ?? INITIAL_ROADMAP_DATA.meta),
            periodStart: INITIAL_ROADMAP_DATA.meta.periodStart,
            storageMode: 'firestore',
          },
        };
      }
    }
  } catch {
    // ignorar errores de parseo de caché local
  }
  return {
    ...INITIAL_ROADMAP_DATA,
    tasks: INITIAL_ROADMAP_DATA.tasks.map((t) => ({ ...t, version: 1 })),
    meta: {
      ...INITIAL_ROADMAP_DATA.meta,
      storageMode: 'firestore',
    },
  };
}

function buildRecordCompositeKey(r: Omit<CommercialChannelRecord, 'id' | 'updatedAt'>): string {
  return [
    r.date,
    r.projectId,
    r.areaId,
    r.channel,
    (r.portalName ?? '').trim().toLowerCase(),
    (r.campaignName ?? '').trim().toLowerCase(),
    (r.sellerName ?? '').trim().toLowerCase(),
    r.source,
  ].join('|');
}

function truncateHistoryVal(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'Sin definir';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  const str = String(val);
  return str.length > 950 ? `${str.slice(0, 947)}...` : str;
}

const TRACKED_TASK_FIELDS: Array<{ key: keyof Task; label: string }> = [
  { key: 'title', label: 'Título' },
  { key: 'description', label: 'Descripción' },
  { key: 'status', label: 'Estado' },
  { key: 'isBlocked', label: 'Bloqueo activo' },
  { key: 'priority', label: 'Prioridad' },
  { key: 'executorResponsible', label: 'Responsable ejecutor' },
  { key: 'coordinatorResponsible', label: 'Responsable coordinación' },
  { key: 'startDate', label: 'Fecha de inicio' },
  { key: 'dueDate', label: 'Fecha límite' },
  { key: 'projectId', label: 'Proyecto' },
  { key: 'areaId', label: 'Área' },
  { key: 'workstreamId', label: 'Frente de trabajo' },
  { key: 'expectedDeliverable', label: 'Entregable esperado' },
  { key: 'kpiCriteria', label: 'KPI / Criterio' },
  { key: 'validationStatus', label: 'Validación' },
  { key: 'sohoTrack', label: 'Línea SOHO' },
];

const INITIAL_TASK_ORDER = new Map(INITIAL_ROADMAP_DATA.tasks.map((t, idx) => [t.id, idx]));
const INITIAL_PROJECT_ORDER = new Map(INITIAL_ROADMAP_DATA.projects.map((p, idx) => [p.id, idx]));
const INITIAL_AREA_ORDER = new Map(INITIAL_ROADMAP_DATA.areas.map((a, idx) => [a.id, idx]));

export const RoadMapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { userProfile, isAdmin, canEdit } = useAuth();

  const [dataset, setDataset] = useState<RoadMapDataset>(() => ({
    ...INITIAL_ROADMAP_DATA,
    meta: { ...INITIAL_ROADMAP_DATA.meta, storageMode: 'firestore' },
  }));
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [taskViewMode, setTaskViewMode] = useState<TaskViewMode>('timeline');
  const [taskFilters, setTaskFilters] = useState<TaskFilterState>(DEFAULT_FILTERS);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    INITIAL_ROADMAP_DATA.projects[0].id
  );
  const [selectedAreaId, setSelectedAreaId] = useState<string>(INITIAL_ROADMAP_DATA.areas[0].id);
  const [isDataModelOpen, setIsDataModelOpen] = useState<boolean>(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [needsAdminSeed, setNeedsAdminSeed] = useState<boolean>(false);
  const [listenerNonce, setListenerNonce] = useState<number>(0);

  const pendingSavesRef = useRef<number>(0);
  const seedingInProgressRef = useRef<boolean>(false);
  const ensuredCatalogProjectsRef = useRef<boolean>(false);

  const referenceDate = getReferenceDateISO();

  const beginWrite = useCallback(() => {
    pendingSavesRef.current += 1;
    setSyncStatus('saving');
    setSyncError(null);
  }, []);

  const endWriteSuccess = useCallback(() => {
    pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
    setLastSavedAt(new Date().toISOString());
    if (pendingSavesRef.current === 0) {
      setSyncStatus('synced');
    }
  }, []);

  const endWriteFailure = useCallback((message: string) => {
    pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
    setSyncStatus('error');
    setSyncError(message);
  }, []);

  const writeSeedDatasetToFirestore = useCallback(
    async (seed: RoadMapDataset) => {
      if (seedingInProgressRef.current) return;
      seedingInProgressRef.current = true;
      beginWrite();
      try {
        // Fase 1: catálogos base primero, porque firestore.rules valida exists() sobre workstreams, areas y projects
        const baseOps: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
        for (const p of seed.projects) {
          baseOps.push({ ref: doc(db, 'projects', p.id), data: stripUndefined({ ...p }) });
        }
        for (const a of seed.areas) {
          baseOps.push({ ref: doc(db, 'areas', a.id), data: stripUndefined({ ...a }) });
        }
        for (const w of seed.workstreams) {
          baseOps.push({ ref: doc(db, 'workstreams', w.id), data: stripUndefined({ ...w }) });
        }

        for (let i = 0; i < baseOps.length; i += 350) {
          const baseBatch = writeBatch(db);
          for (const op of baseOps.slice(i, i + 350)) {
            baseBatch.set(op.ref, op.data);
          }
          await baseBatch.commit();
        }

        // Fase 2: entidades dependientes
        const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
        for (const t of seed.tasks) {
          const safeUpdatedAt =
            typeof t.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t.updatedAt)
              ? t.updatedAt.slice(0, 32)
              : referenceDate;
          ops.push({
            ref: doc(db, 'tasks', t.id),
            data: stripUndefined({
              ...t,
              title: String(t.title ?? '').slice(0, 240),
              description: String(t.description ?? '').slice(0, 4000),
              expectedDeliverable: String(t.expectedDeliverable ?? '').slice(0, 1000),
              kpiCriteria: t.kpiCriteria ? String(t.kpiCriteria).slice(0, 500) : null,
              comments: Array.isArray(t.comments) ? t.comments.slice(0, 200) : [],
              dependencies: Array.isArray(t.dependencies) ? t.dependencies.slice(0, 50) : [],
              updatedAt: safeUpdatedAt,
              version: typeof t.version === 'number' && t.version >= 1 ? t.version : 1,
            }),
          });
        }
        for (const m of seed.milestones) {
          ops.push({ ref: doc(db, 'milestones', m.id), data: stripUndefined({ ...m }) });
        }
        for (const d of seed.decisions) {
          ops.push({ ref: doc(db, 'decisions', d.id), data: stripUndefined({ ...d }) });
        }
        for (const cm of seed.commercialMetrics) {
          ops.push({
            ref: doc(db, 'commercial_metrics', cm.id),
            data: stripUndefined({ ...cm }),
          });
        }
        for (const opp of seed.opportunities) {
          ops.push({
            ref: doc(db, 'opportunities', opp.id),
            data: stripUndefined({ ...opp }),
          });
        }
        for (const sig of seed.signatureOperations) {
          ops.push({
            ref: doc(db, 'signature_operations', sig.id),
            data: stripUndefined({ ...sig }),
          });
        }
        for (const log of seed.auditLog.slice(0, 50)) {
          ops.push({
            ref: doc(db, 'audit_log', log.id),
            data: stripUndefined({
              ...log,
              summary: String(log.summary ?? '').slice(0, 500),
            }),
          });
        }

        for (let i = 0; i < ops.length; i += 350) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + 350)) {
            batch.set(op.ref, op.data);
          }
          await batch.commit();
        }

        await setDoc(doc(db, 'roadmap_meta', 'main'), {
          title: seed.meta.title,
          periodLabel: seed.meta.periodLabel,
          periodStart: seed.meta.periodStart,
          periodEnd: seed.meta.periodEnd,
          sourceDocument: seed.meta.sourceDocument,
          stage: seed.meta.stage,
          weights: seed.weights,
          projectInventory: seed.projectInventory,
          funnelStageProbabilities: seed.funnelStageProbabilities,
          updatedAt: serverTimestamp(),
        });

        if (userProfile?.uid) {
          const notifRef = doc(db, 'notification_config', 'main');
          const notifSnap = await getDoc(notifRef);
          if (!notifSnap.exists()) {
            const origin = typeof window !== 'undefined' ? window.location.origin.slice(0, 300) : '';
            await setDoc(notifRef, {
              id: 'main',
              enabled: true,
              recipientEmail: BOOTSTRAP_ADMIN_EMAIL,
              sendTime: '09:00',
              timeZone: 'America/Argentina/Buenos_Aires',
              includeWeekends: false,
              appUrl: origin,
              updatedAt: serverTimestamp(),
              updatedByUid: userProfile.uid,
            });
          }
        }

        setNeedsAdminSeed(false);
        endWriteSuccess();
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        endWriteFailure(`No se pudo inicializar la base de datos en Firestore (${detail}).`);
        handleFirestoreError(error, OperationType.WRITE, 'roadmap_meta/main');
      } finally {
        seedingInProgressRef.current = false;
      }
    },
    [beginWrite, endWriteSuccess, endWriteFailure, referenceDate, userProfile?.uid]
  );

  const seedInitialDatasetIfEmpty = useCallback(async () => {
    if (!isAdmin) return;
    const metaSnap = await getDoc(doc(db, 'roadmap_meta', 'main'));
    if (!metaSnap.exists()) {
      await writeSeedDatasetToFirestore(buildSeedDatasetFromLocalIfAvailable());
    } else {
      setNeedsAdminSeed(false);
    }
  }, [isAdmin, writeSeedDatasetToFirestore]);

  useEffect(() => {
    if (!userProfile || !userProfile.enabled) {
      setSyncStatus('connecting');
      return;
    }

    let active = true;
    setSyncStatus('connecting');
    setSyncError(null);

    const bootstrapAndListen = async () => {
      try {
        const metaSnap = await getDoc(doc(db, 'roadmap_meta', 'main'));
        if (!active) return;

        if (!metaSnap.exists()) {
          if (userProfile.role === 'Administrador') {
            await writeSeedDatasetToFirestore(buildSeedDatasetFromLocalIfAvailable());
          } else {
            setNeedsAdminSeed(true);
            setSyncStatus('synced');
          }
        } else {
          setNeedsAdminSeed(false);
          // Incorporar nuevos desarrollos de catálogo (ej. NORD III) en despliegues ya inicializados
          if (userProfile.role === 'Administrador' && !ensuredCatalogProjectsRef.current) {
            ensuredCatalogProjectsRef.current = true;
            const nord3Seed = INITIAL_ROADMAP_DATA.projects.find((p) => p.id === 'proj-nord-3');
            if (nord3Seed) {
              const nord3Ref = doc(db, 'projects', nord3Seed.id);
              const nord3Snap = await getDoc(nord3Ref);
              if (!active) return;
              if (!nord3Snap.exists()) {
                const batch = writeBatch(db);
                batch.set(nord3Ref, stripUndefined({ ...nord3Seed }));
                const audit = createAuditEntryPayload(
                  'project',
                  nord3Seed.id,
                  'PROJECT_CREATED',
                  `Proyecto ${nord3Seed.code} (${nord3Seed.name}) incorporado al portafolio.`
                );
                batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
                await batch.commit();

                await runTransaction(db, async (tx) => {
                  const metaRef = doc(db, 'roadmap_meta', 'main');
                  const freshMeta = await tx.get(metaRef);
                  if (!freshMeta.exists()) return;
                  const metaData = freshMeta.data() as {
                    projectInventory?: RoadMapDataset['projectInventory'];
                  };
                  const currentInventory = metaData.projectInventory ?? {};
                  if (!currentInventory[nord3Seed.id]) {
                    tx.update(metaRef, {
                      projectInventory: {
                        ...currentInventory,
                        [nord3Seed.id]: {
                          projectId: nord3Seed.id,
                          totalUnits: null,
                          soldUnits: null,
                          availableUnits: null,
                          updatedAt: null,
                        },
                      },
                      updatedAt: serverTimestamp(),
                    });
                  }
                });
              }
            }
          }
        }
      } catch (error) {
        if (!active) return;
        const detail = error instanceof Error ? error.message : String(error);
        setSyncStatus('error');
        setSyncError(`No se pudo verificar la inicialización en Firestore: ${detail}`);
      }
    };

    void bootstrapAndListen();

    const unsubscribers: Array<() => void> = [];

    const onSnapErr = (path: string) => (error: unknown) => {
      if (!active) return;
      setSyncStatus('error');
      setSyncError(`Error de sincronización en ${path}`);
      handleFirestoreError(error, OperationType.GET, path);
    };

    const markSynced = () => {
      if (!active) return;
      if (pendingSavesRef.current === 0) {
        setSyncStatus('synced');
      }
    };

    unsubscribers.push(
      onSnapshot(
        doc(db, 'roadmap_meta', 'main'),
        (snap) => {
          if (!snap.exists()) return;
          setNeedsAdminSeed(false);
          const data = snap.data() as {
            title?: string;
            periodLabel?: string;
            periodStart?: string;
            periodEnd?: string;
            sourceDocument?: string;
            stage?: number;
            weights?: RoadMapDataset['weights'];
            projectInventory?: RoadMapDataset['projectInventory'];
            funnelStageProbabilities?: RoadMapDataset['funnelStageProbabilities'];
          };
          setDataset((prev) => ({
            ...prev,
            meta: {
              title: data.title ?? prev.meta.title,
              periodLabel: data.periodLabel ?? prev.meta.periodLabel,
              periodStart: data.periodStart ?? prev.meta.periodStart,
              periodEnd: data.periodEnd ?? prev.meta.periodEnd,
              sourceDocument: data.sourceDocument ?? prev.meta.sourceDocument,
              stage: typeof data.stage === 'number' ? data.stage : prev.meta.stage,
              storageMode: 'firestore',
            },
            weights: data.weights ?? prev.weights,
            projectInventory: data.projectInventory ?? prev.projectInventory,
            funnelStageProbabilities:
              data.funnelStageProbabilities ?? prev.funnelStageProbabilities,
          }));
          markSynced();
        },
        onSnapErr('roadmap_meta/main')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'projects'),
        (snap) => {
          if (snap.empty) return;
          const items = snap.docs
            .map((d) => d.data() as Project)
            .sort((a, b) => {
              const oa = INITIAL_PROJECT_ORDER.get(a.id) ?? 999;
              const ob = INITIAL_PROJECT_ORDER.get(b.id) ?? 999;
              if (oa !== ob) return oa - ob;
              return a.code.localeCompare(b.code);
            });
          setDataset((prev) => ({ ...prev, projects: items }));
          markSynced();
        },
        onSnapErr('projects')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'areas'),
        (snap) => {
          if (snap.empty) return;
          const items = snap.docs
            .map((d) => d.data() as Area)
            .sort((a, b) => {
              const oa = INITIAL_AREA_ORDER.get(a.id) ?? 999;
              const ob = INITIAL_AREA_ORDER.get(b.id) ?? 999;
              if (oa !== ob) return oa - ob;
              return a.name.localeCompare(b.name, 'es');
            });
          setDataset((prev) => ({ ...prev, areas: items }));
          markSynced();
        },
        onSnapErr('areas')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'workstreams'),
        (snap) => {
          if (snap.empty) return;
          const items = snap.docs
            .map((d) => d.data() as Workstream)
            .sort((a, b) => a.number - b.number);
          setDataset((prev) => ({ ...prev, workstreams: items }));
          markSynced();
        },
        onSnapErr('workstreams')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'tasks'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Task)
            .sort((a, b) => {
              const oa = INITIAL_TASK_ORDER.get(a.id);
              const ob = INITIAL_TASK_ORDER.get(b.id);
              if (oa !== undefined && ob !== undefined) return oa - ob;
              if (oa !== undefined) return -1;
              if (ob !== undefined) return 1;
              return a.code.localeCompare(b.code);
            });
          setDataset((prev) => ({ ...prev, tasks: items }));
          markSynced();
        },
        onSnapErr('tasks')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'milestones'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Milestone)
            .sort((a, b) => a.code.localeCompare(b.code));
          setDataset((prev) => ({ ...prev, milestones: items }));
          markSynced();
        },
        onSnapErr('milestones')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'decisions'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Decision)
            .sort((a, b) => a.code.localeCompare(b.code));
          setDataset((prev) => ({ ...prev, decisions: items }));
          markSynced();
        },
        onSnapErr('decisions')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'commercial_metrics'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as CommercialChannelRecord)
            .sort((a, b) => b.date.localeCompare(a.date));
          setDataset((prev) => ({ ...prev, commercialMetrics: items }));
          markSynced();
        },
        onSnapErr('commercial_metrics')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'opportunities'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as CommercialOpportunity)
            .sort((a, b) => b.code.localeCompare(a.code));
          setDataset((prev) => ({ ...prev, opportunities: items }));
          markSynced();
        },
        onSnapErr('opportunities')
      )
    );

    unsubscribers.push(
      onSnapshot(
        collection(db, 'signature_operations'),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as SignatureOperation)
            .sort((a, b) => b.code.localeCompare(a.code));
          setDataset((prev) => ({ ...prev, signatureOperations: items }));
          markSynced();
        },
        onSnapErr('signature_operations')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'audit_log'), orderBy('timestamp', 'desc'), limit(120)),
        (snap) => {
          const items = snap.docs.map((d) => d.data() as AuditLogEntry);
          setDataset((prev) => ({ ...prev, auditLog: items }));
          markSynced();
        },
        onSnapErr('audit_log')
      )
    );

    return () => {
      active = false;
      for (const unsub of unsubscribers) unsub();
    };
  }, [userProfile, listenerNonce, writeSeedDatasetToFirestore]);

  const retrySync = useCallback(() => {
    setListenerNonce((n) => n + 1);
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
    if (pendingSavesRef.current === 0) {
      setSyncStatus('synced');
    }
  }, []);

  const cycleWeeks = useMemo(
    () => generateCycleWeeks(dataset.meta.periodStart, dataset.meta.periodEnd, referenceDate),
    [dataset.meta.periodStart, dataset.meta.periodEnd, referenceDate]
  );

  const globalStats = useMemo(
    () => calculateWeightedProgress(dataset.tasks, dataset.weights, referenceDate),
    [dataset.tasks, dataset.weights, referenceDate]
  );

  const alerts = useMemo(
    () =>
      generateAutomaticAlerts(
        dataset.tasks,
        dataset.milestones,
        dataset.decisions,
        dataset.projects,
        dataset.areas,
        referenceDate,
        dataset.signatureOperations
      ),
    [
      dataset.tasks,
      dataset.milestones,
      dataset.decisions,
      dataset.projects,
      dataset.areas,
      referenceDate,
      dataset.signatureOperations,
    ]
  );

  const resetTaskFilters = () => setTaskFilters(DEFAULT_FILTERS);

  const navigateToTasksWithFilter = (
    override: Partial<TaskFilterState>,
    preferredView?: TaskViewMode
  ) => {
    setTaskFilters({ ...DEFAULT_FILTERS, ...override });
    if (preferredView) setTaskViewMode(preferredView);
    setActiveModule('tareas');
  };

  const getProjectTasks = (projectId: string) =>
    dataset.tasks.filter((t) => t.projectId === projectId);

  const getAreaTasks = (areaId: string) => dataset.tasks.filter((t) => t.areaId === areaId);

  const getProjectStats = (projectId: string) =>
    calculateWeightedProgress(getProjectTasks(projectId), dataset.weights, referenceDate);

  const getAreaStats = (areaId: string) =>
    calculateWeightedProgress(getAreaTasks(areaId), dataset.weights, referenceDate);

  const createAuditEntryPayload = (
    entityType: AuditLogEntry['entityType'],
    entityId: string,
    action: string,
    summary: string
  ): AuditLogEntry => ({
    id: `log-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: new Date().toISOString(),
    entityType,
    entityId,
    action,
    summary: summary.slice(0, 495),
    actorUid: userProfile?.uid ?? null,
    actorName: userProfile?.displayName ?? null,
    actorEmail: userProfile?.email ?? null,
  });

  const requireEditPermission = () => {
    if (!userProfile || !canEdit) {
      throw new Error('Tu rol actual es solo lectura y no permite modificar información.');
    }
  };

  const requireAdminPermission = () => {
    if (!userProfile || !isAdmin) {
      throw new Error('Esta acción está restringida exclusivamente al Administrador.');
    }
  };

  const updateTask = async (
    taskId: string,
    patch: Partial<Task>,
    logSummary?: string,
    options?: UpdateTaskOptions
  ): Promise<void> => {
    requireEditPermission();
    if (!userProfile) return;

    // Colaborador no puede alterar campos administrativos restringidos por reglas
    const sanitizedPatch: Partial<Task> = { ...patch };
    if (!isAdmin) {
      delete sanitizedPatch.executorResponsible;
      delete sanitizedPatch.coordinatorResponsible;
      delete sanitizedPatch.startDate;
      delete sanitizedPatch.dueDate;
      delete sanitizedPatch.priority;
      delete sanitizedPatch.projectId;
      delete sanitizedPatch.areaId;
      delete sanitizedPatch.workstreamId;
      delete sanitizedPatch.dependencies;
      delete sanitizedPatch.budgetCenterRef;
    }

    beginWrite();
    try {
      await runTransaction(db, async (tx) => {
        const taskRef = doc(db, 'tasks', taskId);
        const snap = await tx.get(taskRef);
        if (!snap.exists()) {
          throw new Error('La tarea ya no existe en la base de datos.');
        }

        const current = snap.data() as Task;
        const serverVersion = typeof current.version === 'number' ? current.version : 1;

        if (
          options?.expectedVersion !== undefined &&
          !options?.forceOverwrite &&
          serverVersion !== options.expectedVersion
        ) {
          throw new ConcurrencyConflictError({
            taskId,
            expectedVersion: options.expectedVersion,
            actualVersion: serverVersion,
            modifiedByName: current.lastModifiedByName ?? null,
            modifiedAt: current.lastModifiedAt ?? null,
          });
        }

        const nowIso = new Date().toISOString();
        const merged: Task = {
          ...current,
          ...sanitizedPatch,
          updatedAt: referenceDate,
          version: serverVersion + 1,
          lastModifiedByUid: userProfile.uid,
          lastModifiedByName: userProfile.displayName,
          lastModifiedByEmail: userProfile.email,
          lastModifiedAt: nowIso,
        };

        if (sanitizedPatch.status === 'Completada' && current.status !== 'Completada') {
          merged.preCompletionStatus = current.status;
          merged.preCompletionProgress = current.progress;
          merged.progress = 100;
          merged.isBlocked = false;
          merged.completedDate = sanitizedPatch.completedDate ?? referenceDate;
        } else if (
          sanitizedPatch.status &&
          sanitizedPatch.status !== 'Completada' &&
          current.status === 'Completada'
        ) {
          merged.preCompletionStatus = sanitizedPatch.status;
          merged.completedDate = null;
          merged.progress = sanitizedPatch.status === 'Pendiente' ? 0 : 50;
        } else if (sanitizedPatch.status === 'Pendiente') {
          merged.progress = 0;
        } else if (sanitizedPatch.status === 'En proceso' && merged.progress === 0) {
          merged.progress = 50;
        }

        const cleanMerged = stripUndefined({ ...merged });
        tx.set(taskRef, cleanMerged);

        // Registrar diffs por campo en /tasks/{taskId}/history
        let idx = 0;
        for (const fieldDef of TRACKED_TASK_FIELDS) {
          const prevVal = current[fieldDef.key];
          const nextVal = merged[fieldDef.key];
          if (JSON.stringify(prevVal ?? null) !== JSON.stringify(nextVal ?? null)) {
            const histId = `hist-${Date.now()}-${idx++}-${Math.floor(Math.random() * 1000)}`;
            const entry: TaskHistoryEntry = {
              id: histId,
              taskId,
              changedByUid: userProfile.uid,
              changedByName: userProfile.displayName || userProfile.email,
              changedByEmail: userProfile.email,
              changedAt: nowIso,
              field: String(fieldDef.key),
              fieldLabel: fieldDef.label,
              oldValue: truncateHistoryVal(prevVal),
              newValue: truncateHistoryVal(nextVal),
            };
            tx.set(doc(db, 'tasks', taskId, 'history', histId), entry);
          }
        }

        const summaryText =
          logSummary ?? `Actualización en ${current.code}: ${current.title}`;
        const audit = createAuditEntryPayload('task', taskId, 'TASK_UPDATED', summaryText);
        tx.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      });
      endWriteSuccess();
    } catch (error) {
      if (error instanceof ConcurrencyConflictError) {
        pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        setSyncStatus(pendingSavesRef.current === 0 ? 'synced' : 'saving');
        throw error;
      }
      endWriteFailure('Error al guardar cambios de la tarea en Firestore.');
      handleFirestoreError(error, OperationType.UPDATE, `tasks/${taskId}`);
    }
  };

  const toggleTaskCompletion = async (taskId: string): Promise<void> => {
    requireEditPermission();
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target) return;

    const isCurrentlyDone = target.status === 'Completada';
    if (!isCurrentlyDone) {
      await updateTask(
        taskId,
        {
          status: 'Completada',
          isBlocked: false,
          progress: 100,
          completedDate: referenceDate,
        },
        `${target.code} marcada como Completada (${referenceDate}).`
      );
    } else {
      const restoredStatus: TaskStatus =
        target.preCompletionStatus && target.preCompletionStatus !== 'Completada'
          ? target.preCompletionStatus
          : 'Pendiente';
      await updateTask(
        taskId,
        {
          status: restoredStatus,
          progress: restoredStatus === 'Pendiente' ? 0 : 50,
          completedDate: null,
        },
        `${target.code} reabierta desde Completada.`
      );
    }
  };

  const toggleTaskBlocked = async (taskId: string): Promise<void> => {
    requireEditPermission();
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'Completada') return;
    const nextBlocked = !target.isBlocked;
    await updateTask(
      taskId,
      { isBlocked: nextBlocked },
      nextBlocked
        ? `${target.code} marcada con bloqueo activo.`
        : `${target.code} desbloqueada.`
    );
  };

  const createTask = async (input: CreateTaskInput): Promise<Task> => {
    requireEditPermission();
    if (!userProfile) {
      throw new Error('Sesión no disponible.');
    }

    const nextNumber = dataset.tasks.length + 1;
    const isDone = input.status === 'Completada';
    const nowIso = new Date().toISOString();
    const newTask: Task = {
      id: `t-${Date.now()}`,
      code: `RM-${String(nextNumber).padStart(2, '0')}`,
      title: input.title.trim(),
      description: input.description.trim() || 'Tarea operativa agregada desde el tablero.',
      workstreamId: input.workstreamId,
      projectId: input.projectId,
      areaId: input.areaId,
      executorResponsible:
        input.executorResponsible && input.executorResponsible.trim() !== ''
          ? input.executorResponsible.trim()
          : null,
      coordinatorResponsible:
        input.coordinatorResponsible && input.coordinatorResponsible.trim() !== ''
          ? input.coordinatorResponsible.trim()
          : null,
      startDate: input.startDate,
      dueDate: input.dueDate,
      completedDate: isDone ? referenceDate : null,
      priority: input.priority,
      status: input.status,
      isBlocked: isDone ? false : Boolean(input.isBlocked),
      progress: isDone ? 100 : input.status === 'En proceso' ? Math.max(input.progress, 50) : 0,
      dependencies: input.dependencies ?? [],
      expectedDeliverable: input.expectedDeliverable.trim() || 'Entregable operativo definido.',
      kpiCriteria: input.kpiCriteria?.trim() || null,
      budgetCenterRef: input.budgetCenterRef ?? null,
      sohoTrack: input.sohoTrack ?? null,
      comments: [],
      validationStatus: input.validationStatus,
      updatedAt: referenceDate,
      version: 1,
      lastModifiedByUid: userProfile.uid,
      lastModifiedByName: userProfile.displayName,
      lastModifiedByEmail: userProfile.email,
      lastModifiedAt: nowIso,
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'tasks', newTask.id), stripUndefined({ ...newTask }));

      const histId = `hist-${Date.now()}-create`;
      const histEntry: TaskHistoryEntry = {
        id: histId,
        taskId: newTask.id,
        changedByUid: userProfile.uid,
        changedByName: userProfile.displayName || userProfile.email,
        changedByEmail: userProfile.email,
        changedAt: nowIso,
        field: 'created',
        fieldLabel: 'Creación',
        oldValue: '—',
        newValue: `${newTask.code} · ${newTask.title}`,
      };
      batch.set(doc(db, 'tasks', newTask.id, 'history', histId), histEntry);

      const audit = createAuditEntryPayload(
        'task',
        newTask.id,
        'TASK_CREATED',
        `Nueva tarea creada: ${newTask.code} · ${newTask.title}`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));

      await batch.commit();
      endWriteSuccess();
      return newTask;
    } catch (error) {
      endWriteFailure('No se pudo crear la tarea en Firestore.');
      handleFirestoreError(error, OperationType.CREATE, `tasks/${newTask.id}`);
    }
  };

  const deleteTask = async (taskId: string): Promise<void> => {
    requireAdminPermission();
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target) return;

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'tasks', taskId));

      for (const t of dataset.tasks) {
        if (t.id !== taskId && t.dependencies.includes(taskId)) {
          batch.update(doc(db, 'tasks', t.id), {
            dependencies: t.dependencies.filter((d) => d !== taskId),
          });
        }
      }
      for (const m of dataset.milestones) {
        if (m.relatedTaskIds.includes(taskId)) {
          batch.update(doc(db, 'milestones', m.id), {
            relatedTaskIds: m.relatedTaskIds.filter((id) => id !== taskId),
          });
        }
      }
      for (const d of dataset.decisions) {
        if (d.dependentTaskIds.includes(taskId)) {
          batch.update(doc(db, 'decisions', d.id), {
            dependentTaskIds: d.dependentTaskIds.filter((id) => id !== taskId),
          });
        }
      }

      const audit = createAuditEntryPayload(
        'task',
        taskId,
        'TASK_DELETED',
        `Tarea eliminada: ${target.code} · ${target.title}`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));

      await batch.commit();
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null);
      }
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo eliminar la tarea.');
      handleFirestoreError(error, OperationType.DELETE, `tasks/${taskId}`);
    }
  };

  const rescheduleTaskToWeek = async (taskId: string, weekId: string): Promise<void> => {
    requireAdminPermission();
    if (weekId === 'unscheduled') {
      await updateTask(taskId, { dueDate: null }, 'Tarea pasada a sin fecha límite.');
      return;
    }
    const targetWeek = cycleWeeks.find((w) => w.id === weekId);
    if (!targetWeek) return;
    const newDueDate = getSuggestedDateInWeek(targetWeek);
    const task = dataset.tasks.find((t) => t.id === taskId);
    const adjustedStart =
      task?.startDate && task.startDate > newDueDate ? targetWeek.startDate : task?.startDate ?? null;

    await updateTask(
      taskId,
      {
        dueDate: newDueDate,
        startDate: adjustedStart,
      },
      `${task?.code ?? taskId} reprogramada a ${targetWeek.label} (${newDueDate}).`
    );
  };

  const addTaskComment = async (taskId: string, author: string, text: string): Promise<void> => {
    requireEditPermission();
    if (!userProfile) return;
    const cleanText = text.trim();
    if (!cleanText) return;

    beginWrite();
    try {
      await runTransaction(db, async (tx) => {
        const taskRef = doc(db, 'tasks', taskId);
        const snap = await tx.get(taskRef);
        if (!snap.exists()) return;
        const current = snap.data() as Task;
        const serverVersion = typeof current.version === 'number' ? current.version : 1;
        const nowIso = new Date().toISOString();
        const commentObj = {
          id: `c-${Date.now()}`,
          author: author.trim() || userProfile.displayName || 'Coordinación',
          date: referenceDate,
          text: cleanText,
        };
        const updatedTask: Task = {
          ...current,
          updatedAt: referenceDate,
          version: serverVersion + 1,
          lastModifiedByUid: userProfile.uid,
          lastModifiedByName: userProfile.displayName,
          lastModifiedByEmail: userProfile.email,
          lastModifiedAt: nowIso,
          comments: [...(current.comments ?? []), commentObj],
        };
        tx.set(taskRef, stripUndefined({ ...updatedTask }));

        const histId = `hist-${Date.now()}-comment`;
        const histEntry: TaskHistoryEntry = {
          id: histId,
          taskId,
          changedByUid: userProfile.uid,
          changedByName: userProfile.displayName || userProfile.email,
          changedByEmail: userProfile.email,
          changedAt: nowIso,
          field: 'comments',
          fieldLabel: 'Nuevo comentario',
          oldValue: '—',
          newValue: truncateHistoryVal(`${commentObj.author}: ${cleanText}`),
        };
        tx.set(doc(db, 'tasks', taskId, 'history', histId), histEntry);

        const audit = createAuditEntryPayload(
          'task',
          taskId,
          'TASK_COMMENT_ADDED',
          `Nuevo comentario en ${current.code} por ${commentObj.author}.`
        );
        tx.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      });
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo agregar el comentario.');
      handleFirestoreError(error, OperationType.UPDATE, `tasks/${taskId}`);
    }
  };

  const upsertCommercialRecord = async (
    input: CreateCommercialRecordInput,
    existingId?: string
  ): Promise<{ status: 'created' | 'updated' | 'merged_duplicate' }> => {
    requireEditPermission();
    const normalizedInput: CreateCommercialRecordInput = {
      ...input,
      sellerName: input.sellerName?.trim() || null,
      portalName: input.portalName?.trim() || null,
      campaignName: input.campaignName?.trim() || null,
    };
    const compositeKey = buildRecordCompositeKey(normalizedInput);

    beginWrite();
    try {
      if (existingId) {
        const record: CommercialChannelRecord = {
          ...normalizedInput,
          id: existingId,
          updatedAt: referenceDate,
        };
        await setDoc(doc(db, 'commercial_metrics', existingId), stripUndefined({ ...record }));
        endWriteSuccess();
        return { status: 'updated' };
      }

      const duplicate = dataset.commercialMetrics.find(
        (r) => buildRecordCompositeKey(r) === compositeKey
      );
      if (duplicate) {
        const merged: CommercialChannelRecord = {
          ...duplicate,
          ...normalizedInput,
          id: duplicate.id,
          updatedAt: referenceDate,
        };
        await setDoc(doc(db, 'commercial_metrics', duplicate.id), stripUndefined({ ...merged }));
        endWriteSuccess();
        return { status: 'merged_duplicate' };
      }

      const created: CommercialChannelRecord = {
        ...normalizedInput,
        id: `cm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        updatedAt: referenceDate,
      };
      await setDoc(doc(db, 'commercial_metrics', created.id), stripUndefined({ ...created }));
      endWriteSuccess();
      return { status: 'created' };
    } catch (error) {
      endWriteFailure('Error al guardar métricas comerciales.');
      handleFirestoreError(error, OperationType.WRITE, 'commercial_metrics');
    }
  };

  const deleteCommercialRecord = async (recordId: string): Promise<void> => {
    requireAdminPermission();
    beginWrite();
    try {
      await deleteDoc(doc(db, 'commercial_metrics', recordId));
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo eliminar el registro comercial.');
      handleFirestoreError(error, OperationType.DELETE, `commercial_metrics/${recordId}`);
    }
  };

  const upsertOpportunity = async (
    input: CreateOpportunityInput,
    existingId?: string
  ): Promise<void> => {
    requireEditPermission();
    beginWrite();
    try {
      if (existingId) {
        const current = dataset.opportunities.find((op) => op.id === existingId);
        if (!current) {
          endWriteSuccess();
          return;
        }
        const updated: CommercialOpportunity = {
          ...current,
          ...input,
          id: existingId,
          updatedAt: referenceDate,
        };
        await setDoc(doc(db, 'opportunities', existingId), stripUndefined({ ...updated }));
        endWriteSuccess();
        return;
      }

      const nextNum = dataset.opportunities.length + 1;
      const created: CommercialOpportunity = {
        ...input,
        id: `opp-${Date.now()}`,
        code: `OP-${String(nextNum).padStart(3, '0')}`,
        createdAt: referenceDate,
        updatedAt: referenceDate,
      };
      await setDoc(doc(db, 'opportunities', created.id), stripUndefined({ ...created }));
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo guardar la oportunidad comercial.');
      handleFirestoreError(error, OperationType.WRITE, 'opportunities');
    }
  };

  const deleteOpportunity = async (opportunityId: string): Promise<void> => {
    requireAdminPermission();
    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'opportunities', opportunityId));
      for (const sig of dataset.signatureOperations) {
        if (sig.opportunityId === opportunityId) {
          batch.update(doc(db, 'signature_operations', sig.id), { opportunityId: null });
        }
      }
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo eliminar la oportunidad.');
      handleFirestoreError(error, OperationType.DELETE, `opportunities/${opportunityId}`);
    }
  };

  const upsertSignatureOperation = async (
    input: CreateSignatureOperationInput,
    existingId?: string
  ): Promise<SignatureOperation> => {
    requireEditPermission();
    const cleanInput: CreateSignatureOperationInput = {
      ...input,
      unitCode: input.unitCode.trim(),
      buyerName: input.buyerName.trim(),
      commercialResponsible: input.commercialResponsible?.trim() || null,
      opportunityId: input.opportunityId || null,
      pendingDocumentation: input.pendingDocumentation.map((d) => d.trim()).filter(Boolean),
      involvedResponsibles: input.involvedResponsibles.map((r) => r.trim()).filter(Boolean),
      observations: input.observations.trim(),
      actualSignDate:
        input.status === 'Firmada' ? input.actualSignDate || referenceDate : input.actualSignDate,
    };

    beginWrite();
    try {
      if (existingId) {
        const current = dataset.signatureOperations.find((s) => s.id === existingId);
        const updatedOp: SignatureOperation = isAdmin
          ? {
              ...cleanInput,
              ...(current?.dayChecklist ? { dayChecklist: current.dayChecklist } : {}),
              id: existingId,
              code: current?.code ?? 'FIR-OP',
              updatedAt: referenceDate,
            }
          : {
              ...(current ?? cleanInput),
              id: existingId,
              code: current?.code ?? 'FIR-OP',
              status: cleanInput.status,
              actualSignDate: cleanInput.actualSignDate,
              documentationStatus: cleanInput.documentationStatus,
              pendingDocumentation: cleanInput.pendingDocumentation,
              observations: cleanInput.observations,
              updatedAt: referenceDate,
            };

        const batch = writeBatch(db);
        batch.set(doc(db, 'signature_operations', existingId), stripUndefined({ ...updatedOp }));
        const audit = createAuditEntryPayload(
          'signature',
          existingId,
          'SIGNATURE_UPDATED',
          `${updatedOp.code} (${updatedOp.unitCode}) actualizada a estado "${updatedOp.status}".`
        );
        batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
        await batch.commit();
        endWriteSuccess();
        return updatedOp;
      }

      const nextNum = dataset.signatureOperations.length + 1;
      const created: SignatureOperation = {
        ...cleanInput,
        id: `sig-${Date.now()}`,
        code: `FIR-OP-${String(nextNum).padStart(3, '0')}`,
        updatedAt: referenceDate,
      };
      const batch = writeBatch(db);
      batch.set(doc(db, 'signature_operations', created.id), stripUndefined({ ...created }));
      const audit = createAuditEntryPayload(
        'signature',
        created.id,
        'SIGNATURE_CREATED',
        `Nueva operación de firma ${created.code} (${created.unitCode} · ${created.operationType}).`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
      return created;
    } catch (error) {
      endWriteFailure('No se pudo guardar la operación de firma.');
      handleFirestoreError(error, OperationType.WRITE, 'signature_operations');
    }
  };

  const updateSignatureStatus = async (
    signatureId: string,
    status: SignatureStatus,
    actualSignDate?: string | null
  ): Promise<void> => {
    requireEditPermission();
    const target = dataset.signatureOperations.find((s) => s.id === signatureId);
    if (!target) return;

    const nextActual =
      status === 'Firmada'
        ? actualSignDate ?? target.actualSignDate ?? referenceDate
        : actualSignDate !== undefined
          ? actualSignDate
          : status === 'Pendiente de documentación' || status === 'En revisión'
            ? null
            : target.actualSignDate;

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'signature_operations', signatureId), {
        status,
        actualSignDate: nextActual,
        updatedAt: referenceDate,
      });
      const audit = createAuditEntryPayload(
        'signature',
        signatureId,
        'SIGNATURE_STATUS_CHANGED',
        `${target.code} (${target.unitCode}) cambió a "${status}".`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar el estado de firma.');
      handleFirestoreError(error, OperationType.UPDATE, `signature_operations/${signatureId}`);
    }
  };

  const updateSignatureDayChecklist = async (
    signatureId: string,
    dayChecklist: SignatureDayChecklist
  ): Promise<void> => {
    requireEditPermission();
    const target = dataset.signatureOperations.find((s) => s.id === signatureId);
    if (!target) return;

    const cleanCheckedItems: Record<string, boolean> = {};
    for (const itemId of ALL_CHECKLIST_ITEM_IDS) {
      cleanCheckedItems[itemId] = Boolean(dayChecklist.checkedItems?.[itemId]);
    }
    const checkedCount = Object.values(cleanCheckedItems).filter(Boolean).length;

    const trimOrNull = (val: string | null | undefined, maxLen: number): string | null => {
      if (!val) return null;
      const trimmed = val.trim();
      return trimmed ? trimmed.slice(0, maxLen) : null;
    };

    const validRequiresCert: SignatureDayChecklist['requiresCert'] =
      dayChecklist.requiresCert === 'Sí' || dayChecklist.requiresCert === 'No'
        ? dayChecklist.requiresCert
        : '';
    const validCertResponsible: SignatureDayChecklist['certResponsible'] =
      dayChecklist.certResponsible === 'WGW' ||
      dayChecklist.certResponsible === 'Cliente' ||
      dayChecklist.certResponsible === 'Escribanía' ||
      dayChecklist.certResponsible === 'Otro'
        ? dayChecklist.certResponsible
        : '';
    const validSealing: SignatureDayChecklist['sealingWithWgw'] =
      dayChecklist.sealingWithWgw === 'Sí' || dayChecklist.sealingWithWgw === 'No'
        ? dayChecklist.sealingWithWgw
        : '';

    const rawReviewDate = dayChecklist.reviewDate ? dayChecklist.reviewDate.trim() : '';
    const validReviewDate = /^\d{4}-\d{2}-\d{2}$/.test(rawReviewDate) ? rawReviewDate : null;

    const actorLabel = (userProfile?.displayName || userProfile?.email || '').trim();
    const cleanChecklist: SignatureDayChecklist = {
      broker: trimOrNull(dayChecklist.broker, 120),
      signTime: trimOrNull(dayChecklist.signTime, 40),
      signLocation: trimOrNull(dayChecklist.signLocation, 160),
      wgwResponsible: (dayChecklist.wgwResponsible ?? '').trim().slice(0, 120),
      requiresCert: validRequiresCert,
      certResponsible: validCertResponsible,
      sealingWithWgw: validSealing,
      checkedItems: cleanCheckedItems,
      observations: (dayChecklist.observations ?? '').trim().slice(0, 2000),
      finalStatus: dayChecklist.finalStatus === 'Completo' ? 'Completo' : 'Pendiente',
      reviewDate: validReviewDate,
      updatedBy: actorLabel ? actorLabel.slice(0, 120) : null,
      updatedAt: new Date().toISOString().slice(0, 64),
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'signature_operations', signatureId), {
        dayChecklist: cleanChecklist,
        updatedAt: referenceDate,
      });
      const audit = createAuditEntryPayload(
        'signature',
        signatureId,
        'SIGNATURE_CHECKLIST_UPDATED',
        `Checklist día de firma de ${target.code} (${target.unitCode}): ${checkedCount}/${ALL_CHECKLIST_ITEM_IDS.length} ítems · Estado "${cleanChecklist.finalStatus}".`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo guardar el checklist de firma.');
      handleFirestoreError(error, OperationType.UPDATE, `signature_operations/${signatureId}`);
    }
  };

  const deleteSignatureOperation = async (signatureId: string): Promise<void> => {
    requireAdminPermission();
    const target = dataset.signatureOperations.find((s) => s.id === signatureId);
    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'signature_operations', signatureId));
      if (target) {
        const audit = createAuditEntryPayload(
          'signature',
          signatureId,
          'SIGNATURE_DELETED',
          `Operación de firma eliminada: ${target.code} (${target.unitCode}).`
        );
        batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      }
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo eliminar la operación de firma.');
      handleFirestoreError(error, OperationType.DELETE, `signature_operations/${signatureId}`);
    }
  };

  const updateProjectInventory = async (
    projectId: string,
    patch: Partial<Omit<ProjectInventoryRecord, 'projectId'>>
  ): Promise<void> => {
    requireEditPermission();
    const current = dataset.projectInventory[projectId] ?? {
      projectId,
      totalUnits: null,
      soldUnits: null,
      availableUnits: null,
      updatedAt: null,
    };
    const merged: ProjectInventoryRecord = {
      ...current,
      ...patch,
      projectId,
      updatedAt: referenceDate,
    };
    if (
      patch.availableUnits === undefined &&
      merged.totalUnits !== null &&
      merged.soldUnits !== null
    ) {
      merged.availableUnits = Math.max(0, merged.totalUnits - merged.soldUnits);
    }

    const nextInventory = {
      ...dataset.projectInventory,
      [projectId]: merged,
    };

    beginWrite();
    try {
      await runTransaction(db, async (tx) => {
        const metaRef = doc(db, 'roadmap_meta', 'main');
        tx.update(metaRef, {
          projectInventory: nextInventory,
          updatedAt: serverTimestamp(),
        });
      });
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar el inventario del proyecto.');
      handleFirestoreError(error, OperationType.UPDATE, 'roadmap_meta/main');
    }
  };

  const updateStageProbabilities = async (
    patch: Partial<FunnelStageProbabilities>
  ): Promise<void> => {
    requireEditPermission();
    const nextProbs: FunnelStageProbabilities = {
      ...dataset.funnelStageProbabilities,
      ...patch,
    };

    beginWrite();
    try {
      await runTransaction(db, async (tx) => {
        const metaRef = doc(db, 'roadmap_meta', 'main');
        tx.update(metaRef, {
          funnelStageProbabilities: nextProbs,
          updatedAt: serverTimestamp(),
        });
      });
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudieron actualizar las probabilidades del embudo.');
      handleFirestoreError(error, OperationType.UPDATE, 'roadmap_meta/main');
    }
  };

  const updateMilestone = async (
    milestoneId: string,
    patch: UpdateMilestonePatch
  ): Promise<void> => {
    requireAdminPermission();
    const current = dataset.milestones.find((m) => m.id === milestoneId);
    if (!current) return;

    const rawResponsible =
      patch.responsible !== undefined ? patch.responsible : current.responsible;
    const cleanResponsible =
      rawResponsible && rawResponsible.trim() !== ''
        ? rawResponsible.trim().slice(0, 120)
        : null;

    const rawTargetDate =
      patch.targetDate !== undefined ? patch.targetDate : current.targetDate;
    const cleanTargetDate =
      rawTargetDate && /^\d{4}-\d{2}-\d{2}$/.test(rawTargetDate.trim())
        ? rawTargetDate.trim()
        : null;

    const cleanTargetDateLabel = (
      patch.targetDateLabel !== undefined ? patch.targetDateLabel : current.targetDateLabel
    )
      .trim()
      .slice(0, 120);

    const rawEvidence = patch.evidence !== undefined ? patch.evidence : current.evidence;
    const cleanEvidence =
      rawEvidence && rawEvidence.trim() !== '' ? rawEvidence.trim().slice(0, 1000) : null;

    const cleanComments = (patch.comments !== undefined ? patch.comments : current.comments)
      .trim()
      .slice(0, 2000);

    const updatedMilestone: Milestone = {
      id: current.id,
      code: current.code,
      title: current.title,
      description: current.description,
      projectId: current.projectId,
      areaId: current.areaId,
      responsible: cleanResponsible,
      targetDate: cleanTargetDate,
      targetDateLabel: cleanTargetDateLabel || 'A definir',
      relatedTaskIds: current.relatedTaskIds.slice(0, 50),
      completionCriteria: current.completionCriteria,
      status: patch.status ?? current.status,
      evidence: cleanEvidence,
      comments: cleanComments,
      validationStatus: patch.validationStatus ?? current.validationStatus,
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'milestones', milestoneId), updatedMilestone);
      const audit = createAuditEntryPayload(
        'milestone',
        milestoneId,
        'MILESTONE_UPDATED',
        `Hito ${current.code} actualizado a estado "${updatedMilestone.status}".`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar el hito en Firestore.');
      handleFirestoreError(error, OperationType.UPDATE, `milestones/${milestoneId}`);
    }
  };

  const updateDecision = async (
    decisionId: string,
    patch: UpdateDecisionPatch
  ): Promise<void> => {
    requireAdminPermission();
    const current = dataset.decisions.find((d) => d.id === decisionId);
    if (!current) return;

    const nextStatus = patch.status ?? current.status;

    const rawRequiredDate =
      patch.requiredDate !== undefined ? patch.requiredDate : current.requiredDate;
    const cleanRequiredDate =
      rawRequiredDate && /^\d{4}-\d{2}-\d{2}$/.test(rawRequiredDate.trim())
        ? rawRequiredDate.trim()
        : null;

    const cleanRequiredDateLabel = (
      patch.requiredDateLabel !== undefined ? patch.requiredDateLabel : current.requiredDateLabel
    )
      .trim()
      .slice(0, 120);

    const rawResolution =
      patch.resolution !== undefined ? patch.resolution : current.resolution;
    const cleanResolution =
      rawResolution && rawResolution.trim() !== '' ? rawResolution.trim().slice(0, 1000) : null;

    let rawApprovalDate =
      patch.approvalDate !== undefined ? patch.approvalDate : current.approvalDate;
    if (nextStatus === 'Aprobada' && !rawApprovalDate) {
      rawApprovalDate = referenceDate;
    } else if (
      (nextStatus === 'Pendiente' || nextStatus === 'En evaluación') &&
      patch.approvalDate === undefined
    ) {
      rawApprovalDate = null;
    }
    const cleanApprovalDate =
      rawApprovalDate && /^\d{4}-\d{2}-\d{2}$/.test(rawApprovalDate.trim())
        ? rawApprovalDate.trim()
        : null;

    const updatedDecision: Decision = {
      id: current.id,
      code: current.code,
      topic: current.topic,
      description: current.description,
      projectId: current.projectId,
      areaId: current.areaId,
      raisedByAreaId: current.raisedByAreaId,
      requiredDate: cleanRequiredDate,
      requiredDateLabel: cleanRequiredDateLabel || 'A definir',
      status: nextStatus,
      scheduleImpact: current.scheduleImpact,
      dependentTaskIds: current.dependentTaskIds.slice(0, 50),
      resolution: cleanResolution,
      approvalDate: cleanApprovalDate,
      validationStatus: patch.validationStatus ?? current.validationStatus,
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'decisions', decisionId), updatedDecision);
      const audit = createAuditEntryPayload(
        'decision',
        decisionId,
        'DECISION_UPDATED',
        `Decisión ${current.code} actualizada a estado "${updatedDecision.status}".`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar la decisión en Firestore.');
      handleFirestoreError(error, OperationType.UPDATE, `decisions/${decisionId}`);
    }
  };

  const updateAreaLead = async (
    areaId: string,
    confirmedLead: string | null,
    validationStatus: Area['validationStatus']
  ): Promise<void> => {
    requireAdminPermission();
    const current = dataset.areas.find((a) => a.id === areaId);
    if (!current) return;

    const cleanLead =
      confirmedLead && confirmedLead.trim() !== '' ? confirmedLead.trim().slice(0, 120) : null;

    const updatedArea: Area = {
      id: current.id,
      name: current.name,
      shortName: current.shortName,
      description: current.description,
      responsibilities: current.responsibilities.slice(0, 30),
      confirmedLead: cleanLead,
      validationStatus,
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'areas', areaId), updatedArea);
      const audit = createAuditEntryPayload(
        'project',
        areaId,
        'AREA_LEAD_UPDATED',
        `Área ${current.shortName}: titular actualizado a "${cleanLead ?? 'Pendiente de confirmar'}".`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar el responsable del área.');
      handleFirestoreError(error, OperationType.UPDATE, `areas/${areaId}`);
    }
  };

  const createProject = async (input: CreateProjectInput): Promise<Project> => {
    requireAdminPermission();
    const cleanName = input.name.trim().slice(0, 160);
    if (!cleanName) {
      throw new Error('El nombre del proyecto es obligatorio.');
    }

    const rawCode = input.code.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40);
    if (!rawCode) {
      throw new Error('El código del proyecto es obligatorio.');
    }

    const slugBase = cleanName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const id = `proj-${slugBase || 'item'}-${Date.now().toString().slice(-4)}`.slice(0, 120);

    const newProject: Project = {
      id,
      code: rawCode,
      name: cleanName,
      location: input.location && input.location.trim() !== '' ? input.location.trim().slice(0, 200) : null,
      description: input.description.trim().slice(0, 2000),
      commercialObjective:
        input.commercialObjective && input.commercialObjective.trim() !== ''
          ? input.commercialObjective.trim().slice(0, 500)
          : null,
      priority: input.priority,
      status: input.status,
      isSpecialFocus: Boolean(input.isSpecialFocus),
      launchWindow:
        input.launchWindow && input.launchWindow.trim() !== ''
          ? input.launchWindow.trim().slice(0, 120)
          : null,
      constructionStartGoal:
        input.constructionStartGoal && input.constructionStartGoal.trim() !== ''
          ? input.constructionStartGoal.trim().slice(0, 120)
          : null,
      validationStatus: input.validationStatus,
      observations: input.observations.trim().slice(0, 2000),
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', newProject.id), stripUndefined({ ...newProject }));
      const audit = createAuditEntryPayload(
        'project',
        newProject.id,
        'PROJECT_CREATED',
        `Proyecto ${newProject.code} (${newProject.name}) agregado al portafolio.`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();

      await runTransaction(db, async (tx) => {
        const metaRef = doc(db, 'roadmap_meta', 'main');
        const metaSnap = await tx.get(metaRef);
        if (!metaSnap.exists()) return;
        const metaData = metaSnap.data() as {
          projectInventory?: RoadMapDataset['projectInventory'];
        };
        const currentInv = metaData.projectInventory ?? {};
        tx.update(metaRef, {
          projectInventory: {
            ...currentInv,
            [newProject.id]: {
              projectId: newProject.id,
              totalUnits: null,
              soldUnits: null,
              availableUnits: null,
              updatedAt: null,
            },
          },
          updatedAt: serverTimestamp(),
        });
      });

      endWriteSuccess();
      return newProject;
    } catch (error) {
      endWriteFailure('No se pudo crear el proyecto.');
      handleFirestoreError(error, OperationType.WRITE, `projects/${newProject.id}`);
    }
  };

  const updateProject = async (projectId: string, patch: UpdateProjectPatch): Promise<void> => {
    requireAdminPermission();
    const current = dataset.projects.find((p) => p.id === projectId);
    if (!current) return;

    const cleanName =
      patch.name !== undefined && patch.name.trim() !== ''
        ? patch.name.trim().slice(0, 160)
        : current.name;

    const rawLocation = patch.location !== undefined ? patch.location : current.location;
    const cleanLocation =
      rawLocation && rawLocation.trim() !== '' ? rawLocation.trim().slice(0, 200) : null;

    const cleanDescription = (
      patch.description !== undefined ? patch.description : current.description
    )
      .trim()
      .slice(0, 2000);

    const rawObjective =
      patch.commercialObjective !== undefined
        ? patch.commercialObjective
        : current.commercialObjective;
    const cleanObjective =
      rawObjective && rawObjective.trim() !== '' ? rawObjective.trim().slice(0, 500) : null;

    const rawLaunch =
      patch.launchWindow !== undefined ? patch.launchWindow : current.launchWindow;
    const cleanLaunch =
      rawLaunch && rawLaunch.trim() !== '' ? rawLaunch.trim().slice(0, 120) : null;

    const rawConstruction =
      patch.constructionStartGoal !== undefined
        ? patch.constructionStartGoal
        : current.constructionStartGoal;
    const cleanConstruction =
      rawConstruction && rawConstruction.trim() !== '' ? rawConstruction.trim().slice(0, 120) : null;

    const cleanObservations = (
      patch.observations !== undefined ? patch.observations : current.observations
    )
      .trim()
      .slice(0, 2000);

    const updatedProject: Project = {
      id: current.id,
      code: current.code,
      name: cleanName,
      location: cleanLocation,
      description: cleanDescription,
      commercialObjective: cleanObjective,
      priority: patch.priority ?? current.priority,
      status: patch.status ?? current.status,
      isSpecialFocus: current.isSpecialFocus,
      launchWindow: cleanLaunch,
      constructionStartGoal: cleanConstruction,
      validationStatus: patch.validationStatus ?? current.validationStatus,
      observations: cleanObservations,
    };

    beginWrite();
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', projectId), updatedProject);
      const audit = createAuditEntryPayload(
        'project',
        projectId,
        'PROJECT_UPDATED',
        `Proyecto ${current.code} (${updatedProject.name}) actualizado.`
      );
      batch.set(doc(db, 'audit_log', audit.id), stripUndefined({ ...audit }));
      await batch.commit();
      endWriteSuccess();
    } catch (error) {
      endWriteFailure('No se pudo actualizar la ficha del proyecto.');
      handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
    }
  };

  const resetToInitialData = async (): Promise<void> => {
    requireAdminPermission();
    await writeSeedDatasetToFirestore({
      ...INITIAL_ROADMAP_DATA,
      tasks: INITIAL_ROADMAP_DATA.tasks.map((t) => ({ ...t, version: 1 })),
      meta: { ...INITIAL_ROADMAP_DATA.meta, storageMode: 'firestore' },
    });
    setSelectedTaskId(null);
  };

  return (
    <RoadMapContext.Provider
      value={{
        dataset,
        activeModule,
        setActiveModule,
        taskViewMode,
        setTaskViewMode,
        taskFilters,
        setTaskFilters,
        resetTaskFilters,
        navigateToTasksWithFilter,
        selectedTaskId,
        setSelectedTaskId,
        selectedProjectId,
        setSelectedProjectId,
        selectedAreaId,
        setSelectedAreaId,
        isDataModelOpen,
        setIsDataModelOpen,
        referenceDate,
        cycleWeeks,
        globalStats,
        alerts,
        syncStatus,
        syncError,
        clearSyncError,
        lastSavedAt,
        needsAdminSeed,
        retrySync,
        seedInitialDatasetIfEmpty,
        getProjectStats,
        getAreaStats,
        getProjectTasks,
        getAreaTasks,
        toggleTaskCompletion,
        toggleTaskBlocked,
        updateTask,
        createTask,
        deleteTask,
        rescheduleTaskToWeek,
        addTaskComment,
        upsertCommercialRecord,
        deleteCommercialRecord,
        upsertOpportunity,
        deleteOpportunity,
        upsertSignatureOperation,
        updateSignatureStatus,
        updateSignatureDayChecklist,
        deleteSignatureOperation,
        updateProjectInventory,
        updateStageProbabilities,
        updateMilestone,
        updateDecision,
        updateAreaLead,
        createProject,
        updateProject,
        resetToInitialData,
      }}
    >
      {children}
    </RoadMapContext.Provider>
  );
};

export function useRoadMap(): RoadMapContextValue {
  const ctx = useContext(RoadMapContext);
  if (!ctx) throw new Error('useRoadMap must be used inside RoadMapProvider');
  return ctx;
}
