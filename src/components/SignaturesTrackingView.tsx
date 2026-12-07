import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  FileWarning,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { getSignatureChecklistStats } from '../data/signatureChecklistTemplate';
import {
  DocumentationStatus,
  OperationType,
  SignatureOperation,
  SignatureStatus,
} from '../types/roadmap';
import { evaluateSignatureOperation, formatShortDate } from '../utils/calculations';
import { downloadCSVFile } from '../utils/commercialAnalytics';
import { ConfirmDialog } from './ConfirmDialog';
import { SignatureDayChecklistModal } from './SignatureDayChecklistModal';

type SignaturesTab = 'pending' | 'all' | 'alerts';

const OPERATION_TYPES: OperationType[] = [
  'Reserva',
  'Boleto de compraventa',
  'Adhesión a fideicomiso',
  'Cesión',
  'Escritura',
  'Otro',
];

const DOC_STATUSES: DocumentationStatus[] = ['Pendiente', 'Incompleta', 'En revisión', 'Completa'];

const SIGNATURE_STATUSES: SignatureStatus[] = [
  'Pendiente de documentación',
  'En revisión',
  'Lista para firmar',
  'Firma coordinada',
  'Firmada',
  'Suspendida',
];

const STANDARD_DOC_CHECKLIST = [
  'DNI / CUIT del comprador',
  'Comprobante de domicilio / UIF',
  'Justificación de origen de fondos',
  'Recibo de reserva / seña',
  'Anexo de unidad y plano firmado',
  'Conformidad comercial / lista de precios',
  'Borrador de instrumento aprobado',
  'Poder / Estatuto societario',
];

export const SignaturesTrackingView: React.FC = () => {
  const { canEdit, isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const {
    dataset,
    referenceDate,
    setActiveModule,
    setSelectedProjectId,
    navigateToTasksWithFilter,
    upsertSignatureOperation,
    updateSignatureStatus,
    updateSignatureDayChecklist,
    deleteSignatureOperation,
  } = useRoadMap();

  const [activeTab, setActiveTab] = useState<SignaturesTab>('pending');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [docStatusFilter, setDocStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [onlyAlertsFilter, setOnlyAlertsFilter] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOp, setEditingOp] = useState<SignatureOperation | null>(null);
  const [savingOp, setSavingOp] = useState(false);
  const [opToDelete, setOpToDelete] = useState<SignatureOperation | null>(null);
  const [deletingOp, setDeletingOp] = useState(false);
  const [checklistOpId, setChecklistOpId] = useState<string | null>(null);
  const isStructuralLocked = Boolean(editingOp) && !isAdmin;

  const checklistOp = useMemo(
    () => dataset.signatureOperations.find((s) => s.id === checklistOpId) ?? null,
    [dataset.signatureOperations, checklistOpId]
  );

  // Campos del formulario
  const [projectId, setProjectId] = useState(dataset.projects[0]?.id ?? 'proj-soho');
  const [unitCode, setUnitCode] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [operationType, setOperationType] = useState<OperationType>('Boleto de compraventa');
  const [commercialResponsible, setCommercialResponsible] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [pendingDocInput, setPendingDocInput] = useState('');
  const [pendingDocumentation, setPendingDocumentation] = useState<string[]>([]);
  const [documentationStatus, setDocumentationStatus] =
    useState<DocumentationStatus>('Pendiente');
  const [plannedSignDate, setPlannedSignDate] = useState('');
  const [actualSignDate, setActualSignDate] = useState('');
  const [involvedInput, setInvolvedInput] = useState('');
  const [observations, setObservations] = useState('');
  const [status, setStatus] = useState<SignatureStatus>('Pendiente de documentación');

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );
  const opportunityMap = useMemo(
    () => new Map(dataset.opportunities.map((o) => [o.id, o])),
    [dataset.opportunities]
  );

  // Tareas del Frente 10 (ws-10)
  const firmasTasksStats = useMemo(() => {
    const tasks = dataset.tasks.filter((t) => t.workstreamId === 'ws-10');
    const completed = tasks.filter((t) => t.status === 'Completada').length;
    return { total: tasks.length, completed };
  }, [dataset.tasks]);

  const evaluatedOperations = useMemo(() => {
    return dataset.signatureOperations.map((op) => ({
      op,
      evalState: evaluateSignatureOperation(op, referenceDate),
    }));
  }, [dataset.signatureOperations, referenceDate]);

  const summary = useMemo(() => {
    let pendingCount = 0;
    let readyOrCoordinatedCount = 0;
    let formallySignedCount = 0;
    let reservationCount = 0;
    let upcomingOrOverdueCount = 0;
    let missingDocsCount = 0;
    let totalAlertsOps = 0;

    for (const { evalState, op } of evaluatedOperations) {
      if (evalState.isPendingSignature) pendingCount += 1;
      if (op.status === 'Lista para firmar' || op.status === 'Firma coordinada') {
        readyOrCoordinatedCount += 1;
      }
      if (evalState.isFormallySigned) formallySignedCount += 1;
      if (evalState.isReservationOnly && op.status !== 'Suspendida') reservationCount += 1;
      if (evalState.isOverdueDate || evalState.isUpcomingDate) upcomingOrOverdueCount += 1;
      if (evalState.hasMissingDocs) missingDocsCount += 1;
      if (evalState.hasAnyAlert) totalAlertsOps += 1;
    }

    return {
      total: evaluatedOperations.length,
      pendingCount,
      readyOrCoordinatedCount,
      formallySignedCount,
      reservationCount,
      upcomingOrOverdueCount,
      missingDocsCount,
      totalAlertsOps,
    };
  }, [evaluatedOperations]);

  const filteredList = useMemo(() => {
    return evaluatedOperations
      .filter(({ op, evalState }) => {
        if (activeTab === 'pending' && !evalState.isPendingSignature) return false;
        if (activeTab === 'alerts' && !evalState.hasAnyAlert) return false;

        if (projectFilter !== 'ALL' && op.projectId !== projectFilter) return false;
        if (statusFilter !== 'ALL' && op.status !== statusFilter) return false;
        if (docStatusFilter !== 'ALL' && op.documentationStatus !== docStatusFilter) return false;
        if (typeFilter !== 'ALL' && op.operationType !== typeFilter) return false;
        if (onlyAlertsFilter && !evalState.hasAnyAlert) return false;

        if (search.trim()) {
          const q = search.toLowerCase();
          const projName = projectMap.get(op.projectId)?.name.toLowerCase() ?? '';
          const hit =
            op.code.toLowerCase().includes(q) ||
            op.unitCode.toLowerCase().includes(q) ||
            op.buyerName.toLowerCase().includes(q) ||
            projName.includes(q) ||
            (op.commercialResponsible?.toLowerCase().includes(q) ?? false);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Priorizar alertas críticas/fechas más próximas
        const dateA = a.op.plannedSignDate ?? '9999-12-31';
        const dateB = b.op.plannedSignDate ?? '9999-12-31';
        if (dateA !== dateB) return dateA < dateB ? -1 : 1;
        return a.op.code.localeCompare(b.op.code);
      });
  }, [
    evaluatedOperations,
    activeTab,
    projectFilter,
    statusFilter,
    docStatusFilter,
    typeFilter,
    onlyAlertsFilter,
    search,
    projectMap,
  ]);

  const resetFilters = () => {
    setSearch('');
    setProjectFilter('ALL');
    setStatusFilter('ALL');
    setDocStatusFilter('ALL');
    setTypeFilter('ALL');
    setOnlyAlertsFilter(false);
  };

  const openCreateModal = () => {
    setEditingOp(null);
    setProjectId(dataset.projects[0]?.id ?? 'proj-soho');
    setUnitCode('');
    setBuyerName('');
    setOperationType('Boleto de compraventa');
    setCommercialResponsible('');
    setOpportunityId('');
    setPendingDocInput('');
    setPendingDocumentation([]);
    setDocumentationStatus('Pendiente');
    setPlannedSignDate('');
    setActualSignDate('');
    setInvolvedInput('');
    setObservations('');
    setStatus('Pendiente de documentación');
    setModalOpen(true);
  };

  const openEditModal = (op: SignatureOperation) => {
    setEditingOp(op);
    setProjectId(op.projectId);
    setUnitCode(op.unitCode);
    setBuyerName(op.buyerName);
    setOperationType(op.operationType);
    setCommercialResponsible(op.commercialResponsible ?? '');
    setOpportunityId(op.opportunityId ?? '');
    setPendingDocInput('');
    setPendingDocumentation(op.pendingDocumentation);
    setDocumentationStatus(op.documentationStatus);
    setPlannedSignDate(op.plannedSignDate ?? '');
    setActualSignDate(op.actualSignDate ?? '');
    setInvolvedInput(op.involvedResponsibles.join(', '));
    setObservations(op.observations);
    setStatus(op.status);
    setModalOpen(true);
  };

  const handleSelectOpportunity = (selectedOppId: string) => {
    setOpportunityId(selectedOppId);
    if (!selectedOppId) return;
    const opp = opportunityMap.get(selectedOppId);
    if (!opp) return;
    setProjectId(opp.projectId);
    if (opp.unitCode && !unitCode.trim()) setUnitCode(opp.unitCode);
    if (opp.sellerName && !commercialResponsible.trim()) setCommercialResponsible(opp.sellerName);
  };

  const toggleChecklistDoc = (item: string) => {
    setPendingDocumentation((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const addCustomPendingDoc = () => {
    const clean = pendingDocInput.trim();
    if (!clean) return;
    if (!pendingDocumentation.includes(clean)) {
      setPendingDocumentation((prev) => [...prev, clean]);
    }
    setPendingDocInput('');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }

    if (!projectId) {
      showError('Seleccioná un proyecto.');
      return;
    }
    if (!unitCode.trim()) {
      showError('El campo Unidad es obligatorio.');
      return;
    }
    if (!buyerName.trim()) {
      showError('El campo Comprador es obligatorio.');
      return;
    }
    if (
      (plannedSignDate.trim() && !isValidIsoDate(plannedSignDate)) ||
      (actualSignDate.trim() && !isValidIsoDate(actualSignDate))
    ) {
      showError('Ingresá una fecha válida.');
      return;
    }

    if (operationType === 'Reserva' && status === 'Firmada') {
      showError(
        'Una Reserva no equivale a una operación formalmente firmada. Seleccioná Boleto, Adhesión, Cesión o Escritura.'
      );
      return;
    }

    const involvedList = involvedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingOp(true);
    try {
      await upsertSignatureOperation(
        {
          projectId,
          unitCode,
          buyerName,
          operationType,
          commercialResponsible: commercialResponsible.trim() || null,
          opportunityId: opportunityId || null,
          pendingDocumentation,
          documentationStatus,
          plannedSignDate: plannedSignDate || null,
          actualSignDate: status === 'Firmada' ? actualSignDate || referenceDate : actualSignDate || null,
          involvedResponsibles: involvedList,
          observations,
          status,
        },
        editingOp?.id
      );
      setModalOpen(false);
      showSuccess(
        editingOp
          ? 'Información actualizada correctamente.'
          : 'Registro guardado correctamente.'
      );
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar los cambios.'));
    } finally {
      setSavingOp(false);
    }
  };

  const handleInlineStatusChange = async (op: SignatureOperation, nextStatus: SignatureStatus) => {
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (op.operationType === 'Reserva' && nextStatus === 'Firmada') {
      showError(
        `${op.code} es una Reserva. Editá el tipo de operación antes de marcarla como Firmada.`
      );
      return;
    }
    try {
      await updateSignatureStatus(op.id, nextStatus);
      showSuccess('Estado modificado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar los cambios.'));
    }
  };

  const handleExportCSV = () => {
    if (filteredList.length === 0) {
      showError('No hay información suficiente para generar este análisis.');
      return;
    }
    try {
      const headers = [
        'Código',
        'Proyecto',
        'Unidad',
        'Comprador',
        'Tipo de operación',
        'Es reserva',
        'Estado general',
        'Estado documentación',
        'Documentación pendiente',
        'Responsable comercial',
        'Operación comercial vinculada',
        'Fecha prevista de firma',
        'Fecha efectiva de firma',
        'Responsables intervinientes',
        'Checklist firma',
        'Observaciones',
      ];
      const rows = filteredList.map(({ op }) => {
        const proj = projectMap.get(op.projectId)?.name ?? op.projectId;
        const opp = op.opportunityId ? opportunityMap.get(op.opportunityId) : null;
        const clStats = getSignatureChecklistStats(op);
        return [
          op.code,
          proj,
          op.unitCode,
          op.buyerName,
          op.operationType,
          op.operationType === 'Reserva' ? 'Sí (no formalizada)' : 'No',
          op.status,
          op.documentationStatus,
          op.pendingDocumentation.join(' | '),
          op.commercialResponsible ?? 'Pendiente',
          opp ? `${opp.code} - ${opp.title}` : 'Sin vincular',
          op.plannedSignDate ?? 'Sin definir',
          op.actualSignDate ?? 'Sin firma efectiva',
          op.involvedResponsibles.join(' | '),
          `${clStats.checkedCount}/${clStats.totalCount} (${clStats.finalStatus})`,
          op.observations,
        ];
      });
      downloadCSVFile(`wgw_seguimiento_firmas_${referenceDate}.csv`, headers, rows);
      showSuccess('Archivo exportado correctamente.');
    } catch {
      showError('No fue posible generar el reporte.');
    }
  };

  const hasFilters =
    search !== '' ||
    projectFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    docStatusFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    onlyAlertsFilter;

  return (
    <div className="space-y-6">
      {/* Encabezado ejecutivo y regla de separación Reserva vs Formalización */}
      <section className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-neutral-200">
          <div className="max-w-3xl">
            <div className="text-xs font-medium text-neutral-500">
              Frente 10 · Coordinación de firmas y formalización de operaciones
            </div>
            <h2 className="font-display text-xl font-semibold text-neutral-900 mt-1 text-balance">
              Seguimiento operativo de firmas, documentación y formalización
            </h2>
            <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
              Control de reservas, boletos, adhesiones, cesiones y escrituras por proyecto y operación comercial.
              Las <strong className="text-neutral-900">reservas</strong> se contabilizan por separado y nunca se
              computan como operaciones formalmente firmadas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                navigateToTasksWithFilter({ workstreamId: 'ws-10' }, 'timeline')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-800 border border-neutral-200 rounded-md whitespace-nowrap"
            >
              <span>
                Tareas del frente ({firmasTasksStats.completed}/{firmasTasksStats.total})
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 hover:bg-neutral-800 text-white rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Registrar operación</span>
              </button>
            )}
          </div>
        </div>

        {/* KPIs con separación estricta entre Reservas y Formalmente firmadas */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-5">
          <div className="p-3.5 border border-neutral-200 rounded-md bg-white">
            <div className="text-xs text-neutral-500">Pendientes de firma</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-neutral-900 mt-1">
              {summary.pendingCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">En circuito activo</div>
          </div>

          <div className="p-3.5 border border-neutral-200 rounded-md bg-white">
            <div className="text-xs text-neutral-500">Listas / Firma coordinada</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-blue-700 mt-1">
              {summary.readyOrCoordinatedCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">Habilitadas o con turno</div>
          </div>

          <div className="p-3.5 border border-neutral-200 rounded-md bg-white">
            <div className="text-xs text-neutral-500">Alertas activas</div>
            <div
              className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${
                summary.totalAlertsOps > 0 ? 'text-red-700' : 'text-neutral-700'
              }`}
            >
              {summary.totalAlertsOps}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              {summary.upcomingOrOverdueCount} fecha(s) · {summary.missingDocsCount} doc. faltante
            </div>
          </div>

          <div className="p-3.5 border border-neutral-200 rounded-md bg-white">
            <div className="text-xs text-neutral-500">Formalmente firmadas</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-emerald-700 mt-1">
              {summary.formallySignedCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              Boleto / Adhesión / Escritura
            </div>
          </div>

          <div className="p-3.5 border border-neutral-200 rounded-md bg-neutral-50">
            <div className="text-xs text-neutral-500">Reservas sin formalizar</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-amber-700 mt-1">
              {summary.reservationCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5">
              No computan como firmadas
            </div>
          </div>
        </div>
      </section>

      {/* Pestañas y barra de filtros */}
      <section className="bg-white border border-neutral-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="inline-flex flex-wrap items-center p-1 bg-neutral-100 rounded-md gap-1"
            role="tablist"
            aria-label="Vistas de seguimiento de firmas"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pending'}
              onClick={() => setActiveTab('pending')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'pending'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Pendientes de firma ({summary.pendingCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Todas las operaciones ({summary.total})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'alerts'}
              onClick={() => setActiveTab('alerts')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'alerts'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Alertas de fechas y documentación ({summary.totalAlertsOps})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-500 font-mono tabular-nums">
            <span>
              Mostrando {filteredList.length} de {summary.total}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-1">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar unidad, comprador, código..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-900"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filtrar por proyecto"
            className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Proyecto: Todos</option>
            {dataset.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrar por tipo de operación"
            className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Tipo: Todos</option>
            {OPERATION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por estado general"
            className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Estado: Todos</option>
            {SIGNATURE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={docStatusFilter}
            onChange={(e) => setDocStatusFilter(e.target.value)}
            aria-label="Filtrar por estado de documentación"
            className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Documentación: Todas</option>
            {DOC_STATUSES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAlertsFilter}
              onChange={(e) => setOnlyAlertsFilter(e.target.checked)}
              className="rounded border-neutral-300 accent-red-700"
            />
            <span>Mostrar solo operaciones con alerta de fecha próxima o documentación faltante</span>
          </label>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>
      </section>

      {/* Tabla operativa de seguimiento de firmas */}
      <section className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
        {dataset.signatureOperations.length === 0 ? (
          <div className="p-10 text-center max-w-xl mx-auto space-y-3">
            <FileCheck2 className="w-7 h-7 text-neutral-400 mx-auto" />
            <div className="text-sm font-semibold text-neutral-900">
              Aún no hay operaciones registradas en seguimiento de firmas
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Registrá reservas, boletos, adhesiones a fideicomiso, cesiones o escrituras para controlar
              documentación faltante, fechas previstas/efectivas de firma y su vínculo con cada proyecto y
              oportunidad comercial.
            </p>
            {canEdit && (
              <div className="pt-1 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar primera operación</span>
                </button>
              </div>
            )}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="text-sm font-medium text-neutral-900">
              No hay operaciones que coincidan con la vista o filtros actuales
            </div>
            <p className="text-xs text-neutral-500">
              Cambiá a "Todas las operaciones" o restablecé los filtros.
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-md"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Código</th>
                  <th className="py-2.5 px-3 font-medium min-w-[170px]">Proyecto / Unidad</th>
                  <th className="py-2.5 px-3 font-medium min-w-[160px]">Comprador y operación</th>
                  <th className="py-2.5 px-3 font-medium min-w-[180px]">Documentación y faltantes</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Fechas de firma</th>
                  <th className="py-2.5 px-3 font-medium min-w-[150px]">Responsables</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Estado general</th>
                  <th className="py-2.5 px-3 font-medium whitespace-nowrap">Checklist día</th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredList.map(({ op, evalState }) => {
                  const project = projectMap.get(op.projectId);
                  const linkedOpp = op.opportunityId
                    ? opportunityMap.get(op.opportunityId)
                    : null;
                  const clStats = getSignatureChecklistStats(op);

                  return (
                    <tr
                      key={op.id}
                      className={`transition-colors ${
                        evalState.isOverdueDate
                          ? 'bg-red-50/35 hover:bg-red-50/60'
                          : 'hover:bg-neutral-50'
                      }`}
                    >
                      <td className="py-3 px-3 align-top font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                        <div>{op.code}</div>
                        {evalState.isReservationOnly && (
                          <div className="font-sans text-[10px] font-medium text-amber-700 mt-0.5">
                            Reserva (sin formalizar)
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProjectId(op.projectId);
                            setActiveModule('proyectos');
                          }}
                          className="font-medium text-neutral-900 hover:underline text-left"
                        >
                          {project?.name ?? op.projectId}
                        </button>
                        <div className="text-[11px] text-neutral-600 mt-0.5 font-mono">
                          Unidad: <strong className="text-neutral-900">{op.unitCode}</strong>
                        </div>
                        {linkedOpp && (
                          <button
                            type="button"
                            onClick={() => setActiveModule('reportes')}
                            className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline mt-0.5"
                          >
                            <span>
                              Vínculo: {linkedOpp.code} ({linkedOpp.stage})
                            </span>
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-neutral-900">{op.buyerName}</div>
                        <div className="text-[11px] text-neutral-600 mt-0.5">
                          {op.operationType}
                        </div>
                        {op.observations && (
                          <div className="text-[11px] text-neutral-500 mt-1 line-clamp-2 max-w-[220px]">
                            {op.observations}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div
                          className={`text-[11px] font-medium ${
                            op.documentationStatus === 'Completa'
                              ? 'text-emerald-700'
                              : op.documentationStatus === 'En revisión'
                                ? 'text-blue-700'
                                : 'text-amber-700'
                          }`}
                        >
                          Doc.: {op.documentationStatus}
                        </div>
                        {op.pendingDocumentation.length > 0 ? (
                          <div className="text-[11px] text-red-700 mt-0.5 flex items-start gap-1">
                            <FileWarning className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>Falta: {op.pendingDocumentation.join(', ')}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            Sin ítems pendientes
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top font-mono tabular-nums whitespace-nowrap">
                        <div className="text-[11px] text-neutral-700">
                          Prev.: {formatShortDate(op.plannedSignDate)}
                        </div>
                        {op.actualSignDate && (
                          <div className="text-[11px] text-emerald-700 mt-0.5">
                            Efec.: {formatShortDate(op.actualSignDate)}
                          </div>
                        )}
                        {evalState.isOverdueDate && (
                          <div className="font-sans text-[11px] text-red-700 font-medium flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>Prevista vencida</span>
                          </div>
                        )}
                        {evalState.isUpcomingDate && !evalState.isOverdueDate && (
                          <div className="font-sans text-[11px] text-amber-700 font-medium flex items-center gap-1 mt-0.5">
                            <CalendarClock className="w-3 h-3 shrink-0" />
                            <span>En {evalState.daysUntilSign} día(s)</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="text-[11px] text-neutral-800">
                          Com.:{' '}
                          <span
                            className={
                              op.commercialResponsible ? 'font-medium' : 'text-amber-700'
                            }
                          >
                            {op.commercialResponsible ?? 'Pendiente'}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          Interv.:{' '}
                          {op.involvedResponsibles.length > 0
                            ? op.involvedResponsibles.join(', ')
                            : 'Sin asignar'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <select
                          value={op.status}
                          disabled={!canEdit}
                          onChange={(e) =>
                            void handleInlineStatusChange(op, e.target.value as SignatureStatus)
                          }
                          aria-label={`Estado general de ${op.code}`}
                          className={`px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white disabled:bg-neutral-50 disabled:cursor-not-allowed ${
                            op.status === 'Firmada'
                              ? 'text-emerald-700'
                              : op.status === 'Firma coordinada' ||
                                  op.status === 'Lista para firmar'
                                ? 'text-blue-700'
                                : op.status === 'Suspendida'
                                  ? 'text-neutral-500'
                                  : 'text-amber-800'
                          }`}
                        >
                          {SIGNATURE_STATUSES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              disabled={op.operationType === 'Reserva' && st === 'Firmada'}
                            >
                              {st}
                            </option>
                          ))}
                        </select>
                        {evalState.isFormallySigned && (
                          <div className="text-[10px] text-emerald-700 mt-1 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Operación formalizada</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setChecklistOpId(op.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border rounded transition-colors ${
                            clStats.finalStatus === 'Completo'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'
                          }`}
                        >
                          <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono tabular-nums">
                            {clStats.checkedCount}/{clStats.totalCount}
                          </span>
                          <span>· {clStats.finalStatus}</span>
                        </button>
                      </td>

                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(op)}
                              className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-100"
                              aria-label={`Editar ${op.code}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setOpToDelete(op)}
                                className="p-1.5 text-neutral-400 hover:text-red-700 rounded hover:bg-red-50"
                                aria-label={`Eliminar ${op.code}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-neutral-400">Solo lectura</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal de creación / edición de operación de firma */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sig-modal-title"
        >
          <div className="bg-white border border-neutral-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
              <div>
                <h3
                  id="sig-modal-title"
                  className="font-display text-base font-semibold text-neutral-900"
                >
                  {editingOp
                    ? `Editar seguimiento de firma · ${editingOp.code}`
                    : 'Registrar operación en seguimiento de firmas'}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Vinculada al proyecto y operación comercial. Las reservas no computan como firma formal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleFormSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              {isStructuralLocked && (
                <div className="p-3 border border-neutral-200 bg-neutral-50 text-neutral-700 rounded-md">
                  Tu rol <strong>Colaborador</strong> habilita actualizar estado general, documentación pendiente, fecha efectiva de firma y observaciones. Los datos estructurales de la operación son editables solo por Administrador.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Vincular oportunidad comercial (opcional)
                  </label>
                  <select
                    value={opportunityId}
                    disabled={isStructuralLocked}
                    onChange={(e) => handleSelectOpportunity(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                  >
                    <option value="">Sin vincular a oportunidad específica</option>
                    {dataset.opportunities.map((opp) => (
                      <option key={opp.id} value={opp.id}>
                        {opp.code} · {opp.title} ({opp.stage})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Proyecto *</label>
                  <select
                    value={projectId}
                    disabled={isStructuralLocked}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                  >
                    {dataset.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Unidad *</label>
                  <input
                    type="text"
                    value={unitCode}
                    disabled={isStructuralLocked}
                    onChange={(e) => setUnitCode(e.target.value)}
                    placeholder="Ej.: UF 4B / Depto 302"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                    required
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Comprador *</label>
                  <input
                    type="text"
                    value={buyerName}
                    disabled={isStructuralLocked}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Nombre completo o razón social"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                    required
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Tipo de operación
                  </label>
                  <select
                    value={operationType}
                    disabled={isStructuralLocked}
                    onChange={(e) => {
                      const nextType = e.target.value as OperationType;
                      setOperationType(nextType);
                      if (nextType === 'Reserva' && status === 'Firmada') {
                        setStatus('Pendiente de documentación');
                      }
                    }}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                  >
                    {OPERATION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Responsable comercial
                  </label>
                  <input
                    type="text"
                    value={commercialResponsible}
                    disabled={isStructuralLocked}
                    onChange={(e) => setCommercialResponsible(e.target.value)}
                    placeholder="Vendedor / Inmobiliaria asignada"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Estado general</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SignatureStatus)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    {SIGNATURE_STATUSES.map((st) => (
                      <option
                        key={st}
                        value={st}
                        disabled={operationType === 'Reserva' && st === 'Firmada'}
                      >
                        {st}
                      </option>
                    ))}
                  </select>
                  {operationType === 'Reserva' && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      Las reservas no pueden marcarse como "Firmada"; convertí a Boleto/Adhesión/Escritura al formalizar.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Estado de documentación
                  </label>
                  <select
                    value={documentationStatus}
                    onChange={(e) =>
                      setDocumentationStatus(e.target.value as DocumentationStatus)
                    }
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  >
                    {DOC_STATUSES.map((ds) => (
                      <option key={ds} value={ds}>
                        {ds}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Fecha prevista de firma
                  </label>
                  <input
                    type="date"
                    value={plannedSignDate}
                    disabled={isStructuralLocked}
                    onChange={(e) => setPlannedSignDate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Fecha efectiva de firma
                  </label>
                  <input
                    type="date"
                    value={actualSignDate}
                    onChange={(e) => setActualSignDate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Responsables intervinientes (separados por coma)
                </label>
                <input
                  type="text"
                  value={involvedInput}
                  disabled={isStructuralLocked}
                  onChange={(e) => setInvolvedInput(e.target.value)}
                  placeholder="Ej.: Comercial, Administración, Escribanía, Legal"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-100 disabled:text-neutral-500"
                />
              </div>

              <div className="border border-neutral-200 rounded-md p-3.5 bg-neutral-50 space-y-2.5">
                <div className="font-medium text-neutral-800">
                  Documentación pendiente (marcá los faltantes o agregá uno específico)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {STANDARD_DOC_CHECKLIST.map((doc) => (
                    <label
                      key={doc}
                      className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={pendingDocumentation.includes(doc)}
                        onChange={() => toggleChecklistDoc(doc)}
                        className="rounded border-neutral-300 accent-amber-700"
                      />
                      <span>{doc}</span>
                    </label>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={pendingDocInput}
                    onChange={(e) => setPendingDocInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomPendingDoc();
                      }
                    }}
                    placeholder="Agregar otro documento faltante..."
                    className="flex-1 px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white text-neutral-900"
                  />
                  <button
                    type="button"
                    onClick={addCustomPendingDoc}
                    className="px-3 py-1.5 bg-white border border-neutral-200 rounded-md text-neutral-800 hover:bg-neutral-100 font-medium"
                  >
                    Agregar ítem
                  </button>
                </div>
                {pendingDocumentation.length > 0 && (
                  <div className="text-[11px] text-red-700 pt-1">
                    Pendientes actuales ({pendingDocumentation.length}):{' '}
                    {pendingDocumentation.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleChecklistDoc(item)}
                        className="inline-flex items-center gap-1 mr-2 underline hover:text-red-900"
                      >
                        {item} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Observaciones</label>
                <textarea
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  rows={2}
                  placeholder="Aclaraciones de escribanía, forma de pago, condiciones especiales..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                />
              </div>

              <div className="pt-4 border-t border-neutral-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingOp}
                  className="px-4 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
                >
                  {savingOp
                    ? 'Guardando...'
                    : editingOp
                      ? 'Guardar cambios'
                      : 'Guardar operación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(opToDelete)}
        title="Confirmar eliminación de operación"
        description="¿Seguro que deseas eliminar esta operación de firma del seguimiento?"
        detail={
          opToDelete
            ? `${opToDelete.code} · Unidad ${opToDelete.unitCode} (${opToDelete.buyerName})`
            : undefined
        }
        confirmLabel="Eliminar operación"
        confirming={deletingOp}
        onCancel={() => setOpToDelete(null)}
        onConfirm={async () => {
          if (!opToDelete) return;
          setDeletingOp(true);
          try {
            await deleteSignatureOperation(opToDelete.id);
            setOpToDelete(null);
            showSuccess('Registro eliminado correctamente.');
          } catch (err) {
            showError(formatToastError(err, 'No fue posible guardar los cambios.'));
          } finally {
            setDeletingOp(false);
          }
        }}
      />

      {checklistOp && (
        <SignatureDayChecklistModal
          operation={checklistOp}
          projectName={projectMap.get(checklistOp.projectId)?.name ?? checklistOp.projectId}
          canEdit={canEdit}
          referenceDate={referenceDate}
          onClose={() => setChecklistOpId(null)}
          onSave={(dayChecklist) => updateSignatureDayChecklist(checklistOp.id, dayChecklist)}
        />
      )}
    </div>
  );
};
