import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import {
  CommercialChannelRecord,
  CommercialChannelType,
  CommercialOpportunity,
  FunnelStageProbabilities,
  OfferStatus,
  OpportunityStage,
  ReportFilterState,
} from '../types/roadmap';
import { formatShortDate } from '../utils/calculations';
import {
  aggregateFunnelTotals,
  analyzeComparativeDiagnostics,
  analyzeStageDropoffs,
  buildDimensionComparison,
  buildFunnelSummary,
  buildPreviousPeriodPair,
  buildTimeSeries,
  calculateSalesPotential,
  computeConversionRate,
  computeMetricRatesForTotals,
  computeRelativeDeltaPct,
  downloadCSVFile,
  downloadHtmlExecutiveReport,
  downloadSvgElement,
  filterCommercialRecords,
  filterOpportunities,
  formatMetricValue,
  formatPercentValue,
  OPPORTUNITY_STAGES,
} from '../utils/commercialAnalytics';
import {
  CommercialFunnelChart,
  HorizontalBarChart,
  PairedComparisonBarChart,
  TemporalLineChart,
} from './AnalyticsCharts';
import { ConfirmDialog } from './ConfirmDialog';

type ReportTab = 'executive' | 'stages' | 'potential' | 'comparisons' | 'data_export';

const CHANNELS: CommercialChannelType[] = [
  'Portal inmobiliario',
  'Pauta digital',
  'Web / Orgánico',
  'Inmobiliaria externa',
  'Referido / Directo',
];

const MONTHS = [
  { id: '2026-12', label: 'Diciembre 2026' },
  { id: '2027-01', label: 'Enero 2027' },
  { id: '2027-02', label: 'Febrero 2027' },
  { id: '2027-03', label: 'Marzo 2027' },
];

const OFFER_STATUSES: OfferStatus[] = ['Sin oferta', 'En negociación', 'Aceptada', 'Rechazada'];

export const ReportsAnalyticsView: React.FC = () => {
  const { canEdit, isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const inlineSaveToastRef = useRef<number | null>(null);
  const {
    dataset,
    cycleWeeks,
    referenceDate,
    upsertCommercialRecord,
    deleteCommercialRecord,
    upsertOpportunity,
    deleteOpportunity,
    updateProjectInventory,
    updateStageProbabilities,
  } = useRoadMap();

  const [activeTab, setActiveTab] = useState<ReportTab>('executive');
  const [filters, setFilters] = useState<ReportFilterState>({
    periodMode: 'quarterly',
    selectedWeekId: 'ALL',
    selectedMonth: 'ALL',
    customStart: dataset.meta.periodStart,
    customEnd: dataset.meta.periodEnd,
    projectId: 'ALL',
    sellerName: 'ALL',
    channel: 'ALL',
    portalName: 'ALL',
    campaignName: 'ALL',
    areaId: 'ALL',
  });

  const [compareDimension, setCompareDimension] = useState<
    'project' | 'month' | 'week' | 'seller' | 'channel'
  >('project');
  const [compareLeft, setCompareLeft] = useState<string>('');
  const [compareRight, setCompareRight] = useState<string>('');
  const [comparePeriodAutoPrev, setComparePeriodAutoPrev] = useState<boolean>(true);
  const [qualityMatrixDimension, setQualityMatrixDimension] = useState<
    'project' | 'channel' | 'seller'
  >('project');

  // Formularios de carga de métricas y oportunidades
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'opportunity'; item: CommercialOpportunity }
    | { kind: 'record'; item: CommercialChannelRecord }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const recordFormRef = useRef<HTMLElement | null>(null);
  const [recDate, setRecDate] = useState(referenceDate);
  const [recProjectId, setRecProjectId] = useState(dataset.projects[0]?.id ?? 'proj-soho');
  const [recAreaId, setRecAreaId] = useState('area-com');
  const [recSeller, setRecSeller] = useState('');
  const [recChannel, setRecChannel] = useState<CommercialChannelType>('Portal inmobiliario');
  const [recPortal, setRecPortal] = useState('');
  const [recCampaign, setRecCampaign] = useState('');
  const [recSource, setRecSource] =
    useState<CommercialChannelRecord['source']>('reporte_vendedor');
  const [recExposicion, setRecExposicion] = useState('');
  const [recVisualizaciones, setRecVisualizaciones] = useState('');
  const [recConsultas, setRecConsultas] = useState('');
  const [recVisitas, setRecVisitas] = useState('');
  const [recReuniones, setRecReuniones] = useState('');
  const [recOfertas, setRecOfertas] = useState('');
  const [recVentas, setRecVentas] = useState('');

  const [oppTitle, setOppTitle] = useState('');
  const [oppProjectId, setOppProjectId] = useState(dataset.projects[0]?.id ?? 'proj-soho');
  const [oppAreaId, setOppAreaId] = useState('area-com');
  const [oppSeller, setOppSeller] = useState('');
  const [oppChannel, setOppChannel] = useState<CommercialChannelType>('Portal inmobiliario');
  const [oppStage, setOppStage] = useState<OpportunityStage>('Consulta activa');
  const [oppOfferStatus, setOppOfferStatus] = useState<OfferStatus>('Sin oferta');
  const [oppUnitCode, setOppUnitCode] = useState('');
  const [oppValue, setOppValue] = useState('');
  const [oppCurrency, setOppCurrency] = useState<'USD' | 'ARS'>('USD');
  const [oppCustomProb, setOppCustomProb] = useState('');

  const funnelSvgRef = useRef<SVGSVGElement | null>(null);
  const lineSvgRef = useRef<SVGSVGElement | null>(null);
  const compareSvgRef = useRef<SVGSVGElement | null>(null);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );

  // Listas dinámicas para filtros desde registros reales
  const dynamicFilterOptions = useMemo(() => {
    const sellers = new Set<string>();
    const portals = new Set<string>();
    const campaigns = new Set<string>();
    for (const r of dataset.commercialMetrics) {
      if (r.sellerName) sellers.add(r.sellerName);
      if (r.portalName) portals.add(r.portalName);
      if (r.campaignName) campaigns.add(r.campaignName);
    }
    for (const o of dataset.opportunities) {
      if (o.sellerName) sellers.add(o.sellerName);
      if (o.portalName) portals.add(o.portalName);
      if (o.campaignName) campaigns.add(o.campaignName);
    }
    return {
      sellers: Array.from(sellers).sort((a, b) => a.localeCompare(b, 'es')),
      portals: Array.from(portals).sort((a, b) => a.localeCompare(b, 'es')),
      campaigns: Array.from(campaigns).sort((a, b) => a.localeCompare(b, 'es')),
    };
  }, [dataset.commercialMetrics, dataset.opportunities]);

  const filteredRecords = useMemo(
    () => filterCommercialRecords(dataset.commercialMetrics, filters, cycleWeeks),
    [dataset.commercialMetrics, filters, cycleWeeks]
  );

  const filteredOpportunities = useMemo(
    () => filterOpportunities(dataset.opportunities, filters, cycleWeeks),
    [dataset.opportunities, filters, cycleWeeks]
  );

  const funnelTotals = useMemo(
    () => aggregateFunnelTotals(filteredRecords),
    [filteredRecords]
  );

  const funnelSummary = useMemo(() => buildFunnelSummary(funnelTotals), [funnelTotals]);

  const potentialSummary = useMemo(
    () =>
      calculateSalesPotential(
        filteredOpportunities,
        dataset.funnelStageProbabilities,
        dataset.projects,
        dataset.projectInventory
      ),
    [
      filteredOpportunities,
      dataset.funnelStageProbabilities,
      dataset.projects,
      dataset.projectInventory,
    ]
  );

  const weeklySeries = useMemo(
    () => buildTimeSeries(filteredRecords, cycleWeeks, 'weekly'),
    [filteredRecords, cycleWeeks]
  );

  const monthlySeries = useMemo(
    () => buildTimeSeries(filteredRecords, cycleWeeks, 'monthly'),
    [filteredRecords, cycleWeeks]
  );

  const byProject = useMemo(
    () => buildDimensionComparison(filteredRecords, 'project', dataset.projects),
    [filteredRecords, dataset.projects]
  );

  const byChannel = useMemo(
    () => buildDimensionComparison(filteredRecords, 'channel', dataset.projects),
    [filteredRecords, dataset.projects]
  );

  const bySeller = useMemo(
    () => buildDimensionComparison(filteredRecords, 'seller', dataset.projects),
    [filteredRecords, dataset.projects]
  );

  const byPortal = useMemo(
    () => buildDimensionComparison(filteredRecords, 'portal', dataset.projects),
    [filteredRecords, dataset.projects]
  );

  // Tasa entrada visualizaciones / exposiciones y conversiones clave
  const entryRatePct = computeConversionRate(funnelTotals.visualizaciones, funnelTotals.exposicion);
  const queryPerViewPct = computeConversionRate(
    funnelTotals.consultas,
    funnelTotals.visualizaciones
  );
  const queryToVisitPct = computeConversionRate(funnelTotals.visitas, funnelTotals.consultas);
  const visitToMeetingPct = computeConversionRate(funnelTotals.reuniones, funnelTotals.visitas);
  const meetingToOfferPct = computeConversionRate(funnelTotals.ofertas, funnelTotals.reuniones);
  const offerToSalePct = computeConversionRate(funnelTotals.ventas, funnelTotals.ofertas);

  // Comparativa con período anterior (último mes vs anterior o última semana con datos vs previa)
  const periodComparison = useMemo(() => {
    const activeSeries = filters.periodMode === 'monthly' ? monthlySeries : weeklySeries;
    const withData = activeSeries.filter(
      (pt) =>
        pt.totals.consultas !== null ||
        pt.totals.exposicion !== null ||
        pt.totals.ventas !== null
    );
    if (withData.length < 2) {
      return null;
    }
    const current = withData[withData.length - 1];
    const previous = withData[withData.length - 2];
    return { current, previous };
  }, [filters.periodMode, monthlySeries, weeklySeries]);

  // Analítica comparativa derivada únicamente de datos cargados (sin mutar arreglos)
  const comparativeInsights = useMemo(
    () =>
      analyzeComparativeDiagnostics(
        byProject,
        byChannel,
        bySeller,
        funnelTotals,
        potentialSummary
      ),
    [byProject, byChannel, bySeller, funnelTotals, potentialSummary]
  );

  const stageDropoffAnalysis = useMemo(
    () => analyzeStageDropoffs(funnelTotals),
    [funnelTotals]
  );

  // Opciones dinámicas para el comparador lado a lado
  const comparisonOptions = useMemo(() => {
    if (compareDimension === 'project') {
      return byProject.map((p) => ({ id: p.id, label: p.label, totals: p.totals }));
    }
    if (compareDimension === 'month') {
      return monthlySeries.map((m) => ({ id: m.bucketId, label: m.label, totals: m.totals }));
    }
    if (compareDimension === 'week') {
      return weeklySeries.map((w) => ({ id: w.bucketId, label: w.label, totals: w.totals }));
    }
    if (compareDimension === 'seller') {
      return bySeller.map((s) => ({ id: s.id, label: s.label, totals: s.totals }));
    }
    return byChannel.map((c) => ({ id: c.id, label: c.label, totals: c.totals }));
  }, [compareDimension, byProject, monthlySeries, weeklySeries, bySeller, byChannel]);

  const isPeriodComparison = compareDimension === 'month' || compareDimension === 'week';

  const periodPair = useMemo(() => {
    if (!isPeriodComparison) return null;
    const series = compareDimension === 'month' ? monthlySeries : weeklySeries;
    return buildPreviousPeriodPair(series, compareLeft || undefined);
  }, [isPeriodComparison, compareDimension, monthlySeries, weeklySeries, compareLeft]);

  const leftCompareItem = useMemo(() => {
    if (isPeriodComparison && comparePeriodAutoPrev && periodPair?.current) {
      return {
        id: periodPair.current.bucketId,
        label: periodPair.current.label,
        totals: periodPair.current.totals,
      };
    }
    return comparisonOptions.find((o) => o.id === compareLeft) ?? comparisonOptions[0] ?? null;
  }, [isPeriodComparison, comparePeriodAutoPrev, periodPair, comparisonOptions, compareLeft]);

  const rightCompareItem = useMemo(() => {
    if (isPeriodComparison && comparePeriodAutoPrev) {
      if (!periodPair?.previous) return null;
      return {
        id: periodPair.previous.bucketId,
        label: `${periodPair.previous.label} (anterior)`,
        totals: periodPair.previous.totals,
      };
    }
    const fallbackRight =
      comparisonOptions.find((o) => o.id !== leftCompareItem?.id) ?? null;
    return comparisonOptions.find((o) => o.id === compareRight) ?? fallbackRight;
  }, [isPeriodComparison, comparePeriodAutoPrev, periodPair, comparisonOptions, compareRight, leftCompareItem]);

  const leftCompareRates = useMemo(
    () => (leftCompareItem ? computeMetricRatesForTotals(leftCompareItem.totals) : null),
    [leftCompareItem]
  );

  const rightCompareRates = useMemo(
    () => (rightCompareItem ? computeMetricRatesForTotals(rightCompareItem.totals) : null),
    [rightCompareItem]
  );

  const qualityMatrixRows = useMemo(() => {
    if (qualityMatrixDimension === 'project') return byProject;
    if (qualityMatrixDimension === 'channel') return byChannel;
    return bySeller;
  }, [qualityMatrixDimension, byProject, byChannel, bySeller]);

  const parseNullableInt = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  };

  const startEditRecord = (r: CommercialChannelRecord) => {
    setEditingRecordId(r.id);
    setRecDate(r.date);
    setRecProjectId(r.projectId);
    setRecAreaId(r.areaId);
    setRecSeller(r.sellerName ?? '');
    setRecChannel(r.channel);
    setRecPortal(r.portalName ?? '');
    setRecCampaign(r.campaignName ?? '');
    setRecSource(r.source);
    setRecExposicion(r.exposicion !== null ? String(r.exposicion) : '');
    setRecVisualizaciones(r.visualizaciones !== null ? String(r.visualizaciones) : '');
    setRecConsultas(r.consultas !== null ? String(r.consultas) : '');
    setRecVisitas(r.visitas !== null ? String(r.visitas) : '');
    setRecReuniones(r.reuniones !== null ? String(r.reuniones) : '');
    setRecOfertas(r.ofertas !== null ? String(r.ofertas) : '');
    setRecVentas(r.ventas !== null ? String(r.ventas) : '');
    recordFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cancelEditRecord = () => {
    setEditingRecordId(null);
    setRecDate(referenceDate);
    setRecSeller('');
    setRecPortal('');
    setRecCampaign('');
    setRecExposicion('');
    setRecVisualizaciones('');
    setRecConsultas('');
    setRecVisitas('');
    setRecReuniones('');
    setRecOfertas('');
    setRecVentas('');
  };

  const scheduleInlineSavedToast = () => {
    if (inlineSaveToastRef.current !== null) {
      window.clearTimeout(inlineSaveToastRef.current);
    }
    inlineSaveToastRef.current = window.setTimeout(() => {
      inlineSaveToastRef.current = null;
      showSuccess('Cambios guardados correctamente.');
    }, 700);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (!recDate.trim() || !isValidIsoDate(recDate)) {
      showError('Ingresá una fecha válida.');
      return;
    }
    if (!recProjectId) {
      showError('Seleccioná un proyecto.');
      return;
    }

    const numericFields = [
      recExposicion,
      recVisualizaciones,
      recConsultas,
      recVisitas,
      recReuniones,
      recOfertas,
      recVentas,
    ];
    for (const rawField of numericFields) {
      const trimmed = rawField.trim();
      if (trimmed !== '') {
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed) || parsed < 0) {
          showError('Ingresá valores numéricos válidos para las métricas.');
          return;
        }
      }
    }

    try {
      await upsertCommercialRecord(
        {
          date: recDate,
          projectId: recProjectId,
          areaId: recAreaId,
          sellerName: recSeller.trim() || null,
          channel: recChannel,
          portalName: recPortal.trim() || null,
          campaignName: recCampaign.trim() || null,
          source: recSource,
          exposicion: parseNullableInt(recExposicion),
          visualizaciones: parseNullableInt(recVisualizaciones),
          consultas: parseNullableInt(recConsultas),
          visitas: parseNullableInt(recVisitas),
          reuniones: parseNullableInt(recReuniones),
          ofertas: parseNullableInt(recOfertas),
          ventas: parseNullableInt(recVentas),
        },
        editingRecordId ?? undefined
      );

      showSuccess(
        editingRecordId
          ? 'Información actualizada correctamente.'
          : 'Registro guardado correctamente.'
      );
      setEditingRecordId(null);
      setRecExposicion('');
      setRecVisualizaciones('');
      setRecConsultas('');
      setRecVisitas('');
      setRecReuniones('');
      setRecOfertas('');
      setRecVentas('');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar los cambios.'));
    }
  };

  const handleSaveOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (!oppTitle.trim()) {
      showError('El campo Referencia de oportunidad es obligatorio.');
      return;
    }
    if (!oppProjectId) {
      showError('Seleccioná un proyecto.');
      return;
    }
    if (oppValue.trim() !== '') {
      const parsedVal = Number(oppValue);
      if (!Number.isFinite(parsedVal) || parsedVal < 0) {
        showError('Ingresá un valor estimado válido.');
        return;
      }
    }
    if (oppCustomProb.trim() !== '') {
      const parsedProb = Number(oppCustomProb);
      if (!Number.isFinite(parsedProb) || parsedProb < 0 || parsedProb > 100) {
        showError('La probabilidad personalizada debe estar entre 0 y 100.');
        return;
      }
    }

    try {
      await upsertOpportunity({
        title: oppTitle.trim(),
        projectId: oppProjectId,
        areaId: oppAreaId,
        sellerName: oppSeller.trim() || null,
        channel: oppChannel,
        portalName: null,
        campaignName: null,
        stage: oppStage,
        offerStatus: oppOfferStatus,
        unitCode: oppUnitCode.trim() || null,
        estimatedValue: oppValue.trim() ? Number(oppValue) : null,
        currency: oppCurrency,
        customProbability: oppCustomProb.trim() ? Number(oppCustomProb) : null,
      });
      setOppTitle('');
      setOppUnitCode('');
      setOppValue('');
      setOppCustomProb('');
      showSuccess('Registro guardado correctamente.');
    } catch (err) {
      showError(formatToastError(err, 'No fue posible guardar los cambios.'));
    }
  };

  const handleExportCSV = () => {
    if (filteredRecords.length === 0) {
      showError('No hay información suficiente para generar este análisis.');
      return;
    }
    try {
      const headers = [
        'Fecha',
        'Proyecto',
        'Canal',
        'Portal',
        'Campaña',
        'Vendedor',
        'Origen',
        'Exposición',
        'Visualizaciones',
        'Consultas',
        'Visitas',
        'Reuniones',
        'Ofertas',
        'Ventas',
      ];
      const rows = filteredRecords.map((r) => [
        r.date,
        projectMap.get(r.projectId)?.name ?? r.projectId,
        r.channel,
        r.portalName,
        r.campaignName,
        r.sellerName,
        r.source,
        r.exposicion,
        r.visualizaciones,
        r.consultas,
        r.visitas,
        r.reuniones,
        r.ofertas,
        r.ventas,
      ]);
      downloadCSVFile(`wgw_analitica_comercial_${referenceDate}.csv`, headers, rows);
      showSuccess('Archivo exportado correctamente.');
    } catch {
      showError('No fue posible generar el reporte.');
    }
  };

  const handleExportSvg = (svgEl: SVGSVGElement | null, filename: string) => {
    if (!svgEl || filteredRecords.length === 0) {
      showError('No hay información suficiente para generar este análisis.');
      return;
    }
    try {
      downloadSvgElement(svgEl, filename);
      showSuccess('Archivo exportado correctamente.');
    } catch {
      showError('No fue posible generar el reporte.');
    }
  };

  const handleExportExecutiveReport = (kind: 'weekly' | 'monthly' | 'project') => {
    if (filteredRecords.length === 0 && filteredOpportunities.length === 0) {
      showError('No hay información suficiente para generar este análisis.');
      return;
    }
    try {
      const titleMap = {
        weekly: 'Reporte Comercial Semanal — WGW Desarrollos',
        monthly: 'Reporte Mensual Ejecutivo — WGW Desarrollos',
        project: 'Reporte Comercial por Proyecto — WGW Desarrollos',
      };
      const subtitle = `Corte: ${formatShortDate(referenceDate)} · Período: ${dataset.meta.periodLabel} · Registros filtrados: ${filteredRecords.length}`;
      const sections: { heading: string; rows: [string, string][] }[] = [
        {
          heading: '1. Resumen del Embudo Comercial',
          rows: [
            ['Exposición', formatMetricValue(funnelTotals.exposicion)],
            ['Visualizaciones', formatMetricValue(funnelTotals.visualizaciones)],
            ['Tasa ingreso al anuncio (Visualiz. / Exposición)', formatPercentValue(entryRatePct)],
            ['Consultas recibidas', formatMetricValue(funnelTotals.consultas)],
            ['Visitas concretadas', formatMetricValue(funnelTotals.visitas)],
            ['Reuniones realizadas', formatMetricValue(funnelTotals.reuniones)],
            ['Ofertas recibidas', formatMetricValue(funnelTotals.ofertas)],
            ['Ventas concretadas', formatMetricValue(funnelTotals.ventas)],
            ['Conversión total (Exposición → Venta)', formatPercentValue(funnelSummary.totalConversionPct)],
          ],
        },
        {
          heading: '2. Desempeño por Proyecto',
          rows: byProject.map((p) => [
            p.label,
            `Expo: ${formatMetricValue(p.totals.exposicion)} | Vis: ${formatMetricValue(p.totals.visualizaciones)} | Cons: ${formatMetricValue(p.totals.consultas)} | Ventas: ${formatMetricValue(p.totals.ventas)}`,
          ]),
        },
        {
          heading: '3. Potencial de Venta Ponderado (Estimación)',
          rows: [
            ['Consultas activas en cartera', String(potentialSummary.activeQueriesCount)],
            ['Ofertas en negociación', String(potentialSummary.offersInNegotiationCount)],
            ['Operaciones próximas a concretarse', String(potentialSummary.nearClosingCount)],
            ['Ventas concretadas (cartera)', String(potentialSummary.confirmedSalesCount)],
            [
              'Unidades potenciales ponderadas (estimado)',
              potentialSummary.weightedPotentialUnits !== null
                ? String(potentialSummary.weightedPotentialUnits)
                : 'Sin información / Probabilidades sin configurar',
            ],
          ],
        },
        {
          heading: '4. Lectura Analítica Comparativa (Calidad, Conversión y Actividad)',
          rows: [
            ['Proyecto con mayor exposición', comparativeInsights.topExposureProject.headline],
            ['Proyecto con más consultas', comparativeInsights.topQueriesProject.headline],
            ['Canal con mejor conversión', comparativeInsights.bestConversionChannel.headline],
            ['Etapa con mayor pérdida de oportunidades', comparativeInsights.stageDropoff.headline],
            ['Proyecto con mayor potencial de venta', comparativeInsights.topPotentialProject.headline],
            ['Vendedores (actividad y resultados)', `${comparativeInsights.sellerPerformance.headline} · ${comparativeInsights.sellerPerformance.detail}`],
          ],
        },
      ];
      downloadHtmlExecutiveReport(`wgw_reporte_${kind}_${referenceDate}.html`, titleMap[kind], subtitle, sections);
      showSuccess('Reporte generado correctamente.');
    } catch {
      showError('No fue posible generar el reporte.');
    }
  };

  const resetFilters = () =>
    setFilters({
      periodMode: 'quarterly',
      selectedWeekId: 'ALL',
      selectedMonth: 'ALL',
      customStart: dataset.meta.periodStart,
      customEnd: dataset.meta.periodEnd,
      projectId: 'ALL',
      sellerName: 'ALL',
      channel: 'ALL',
      portalName: 'ALL',
      campaignName: 'ALL',
      areaId: 'ALL',
    });

  return (
    <div className="space-y-6">
      {/* Navegación interna de Reportes */}
      <div className="bg-white border border-neutral-200 rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center p-1 bg-neutral-100 rounded-md gap-1"
          role="tablist"
          aria-label="Secciones de reportes comerciales"
        >
          {[
            { id: 'executive' as const, label: 'Panel ejecutivo y Embudo' },
            { id: 'stages' as const, label: 'Etapas A–F' },
            { id: 'potential' as const, label: 'Potencial de venta' },
            { id: 'comparisons' as const, label: 'Comparación y análisis' },
            { id: 'data_export' as const, label: 'Carga y Exportación' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-md font-medium whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Exportar CSV / Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('data_export')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-md font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Cargar reporte / oportunidad</span>
          </button>
        </div>
      </div>

      {/* Filtros dinámicos globales para todos los gráficos */}
      <section className="bg-white border border-neutral-200 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-neutral-800">
            <Filter className="w-3.5 h-3.5 text-neutral-500" />
            <span>Filtros dinámicos de analítica comercial</span>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-neutral-600 hover:text-neutral-900"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restablecer</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <select
            value={filters.periodMode}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                periodMode: e.target.value as ReportFilterState['periodMode'],
              }))
            }
            aria-label="Modo de período"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="quarterly">Período: Ciclo completo (Dic–Mar)</option>
            <option value="monthly">Período: Mensual</option>
            <option value="weekly">Período: Semanal</option>
            <option value="custom">Período: Rango personalizado</option>
          </select>

          {filters.periodMode === 'weekly' && (
            <select
              value={filters.selectedWeekId}
              onChange={(e) => setFilters((f) => ({ ...f, selectedWeekId: e.target.value }))}
              aria-label="Semana"
              className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Todas las semanas</option>
              {cycleWeeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label} ({formatShortDate(w.startDate)} – {formatShortDate(w.endDate)})
                </option>
              ))}
            </select>
          )}

          {filters.periodMode === 'monthly' && (
            <select
              value={filters.selectedMonth}
              onChange={(e) => setFilters((f) => ({ ...f, selectedMonth: e.target.value }))}
              aria-label="Mes"
              className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
            >
              <option value="ALL">Todos los meses</option>
              {MONTHS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          )}

          {filters.periodMode === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={filters.customStart}
                onChange={(e) => setFilters((f) => ({ ...f, customStart: e.target.value }))}
                className="flex-1 px-2 py-1.5 border border-neutral-200 rounded-md font-mono"
              />
              <input
                type="date"
                value={filters.customEnd}
                onChange={(e) => setFilters((f) => ({ ...f, customEnd: e.target.value }))}
                className="flex-1 px-2 py-1.5 border border-neutral-200 rounded-md font-mono"
              />
            </div>
          )}

          <select
            value={filters.projectId}
            onChange={(e) => setFilters((f) => ({ ...f, projectId: e.target.value }))}
            aria-label="Proyecto"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Proyecto: Todos</option>
            {dataset.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filters.sellerName}
            onChange={(e) => setFilters((f) => ({ ...f, sellerName: e.target.value }))}
            aria-label="Vendedor"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Vendedor: Todos</option>
            <option value="UNASSIGNED">Sin vendedor asignado</option>
            {dynamicFilterOptions.sellers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={filters.channel}
            onChange={(e) => setFilters((f) => ({ ...f, channel: e.target.value }))}
            aria-label="Canal de origen"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Canal: Todos</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filters.portalName}
            onChange={(e) => setFilters((f) => ({ ...f, portalName: e.target.value }))}
            aria-label="Portal inmobiliario"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Portal: Todos</option>
            {dynamicFilterOptions.portals.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={filters.campaignName}
            onChange={(e) => setFilters((f) => ({ ...f, campaignName: e.target.value }))}
            aria-label="Campaña"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Campaña: Todas</option>
            {dynamicFilterOptions.campaigns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filters.areaId}
            onChange={(e) => setFilters((f) => ({ ...f, areaId: e.target.value }))}
            aria-label="Área comercial"
            className="px-2.5 py-2 border border-neutral-200 rounded-md bg-white text-neutral-800"
          >
            <option value="ALL">Área comercial: Todas</option>
            {dataset.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* TAB 1: PANEL EJECUTIVO Y EMBUDO */}
      {activeTab === 'executive' && (
        <div className="space-y-6">
          {/* 9 indicadores resumidos */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
            {[
              { label: 'Exposiciones', val: formatMetricValue(funnelTotals.exposicion) },
              { label: 'Visualizaciones', val: formatMetricValue(funnelTotals.visualizaciones) },
              { label: 'Consultas', val: formatMetricValue(funnelTotals.consultas) },
              { label: 'Visitas', val: formatMetricValue(funnelTotals.visitas) },
              { label: 'Reuniones', val: formatMetricValue(funnelTotals.reuniones) },
              { label: 'Ofertas', val: formatMetricValue(funnelTotals.ofertas) },
              { label: 'Ventas', val: formatMetricValue(funnelTotals.ventas) },
              {
                label: 'Conv. general',
                val: formatPercentValue(funnelSummary.totalConversionPct),
              },
              {
                label: 'Potencial pond.',
                val:
                  potentialSummary.weightedPotentialUnits !== null
                    ? `${potentialSummary.weightedPotentialUnits} u.`
                    : 'Sin información',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white border border-neutral-200 rounded-lg p-3.5"
              >
                <div className="text-[11px] text-neutral-500 truncate">{item.label}</div>
                <div
                  className={`mt-1 font-mono tabular-nums font-semibold ${
                    item.val === 'Sin información'
                      ? 'text-xs text-neutral-500 font-sans font-normal'
                      : 'text-lg text-neutral-900'
                  }`}
                >
                  {item.val}
                </div>
              </div>
            ))}
          </section>

          {/* Embudo Comercial 7 etapas */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200">
              <div>
                <h2 className="font-display text-sm font-semibold text-neutral-900">
                  Embudo comercial completo (7 etapas)
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Exposición y Visualizaciones se miden de forma separada. Los valores faltantes figuran como "Sin información".
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleExportSvg(funnelSvgRef.current, `wgw_embudo_${referenceDate}.svg`)
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md hover:bg-neutral-50 text-neutral-700"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar SVG</span>
              </button>
            </div>

            <CommercialFunnelChart
              steps={funnelSummary.steps}
              totalConversionPct={funnelSummary.totalConversionPct}
              biggestDropoffStage={funnelSummary.biggestDropoffStage}
              svgRef={funnelSvgRef}
            />
          </section>

          {/* Evolución temporal + Comparación de embudo por proyecto */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Evolución temporal del ciclo
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleExportSvg(lineSvgRef.current, `wgw_evolucion_${referenceDate}.svg`)
                  }
                  className="text-xs text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>SVG</span>
                </button>
              </div>
              <TemporalLineChart
                title="Consultas, Visitas, Reuniones y Ventas"
                xLabels={(filters.periodMode === 'monthly' ? monthlySeries : weeklySeries).map(
                  (p) => p.label
                )}
                series={[
                  {
                    label: 'Consultas',
                    color: '#1D4ED8',
                    values: (filters.periodMode === 'monthly' ? monthlySeries : weeklySeries).map(
                      (p) => p.totals.consultas
                    ),
                  },
                  {
                    label: 'Visitas',
                    color: '#D97706',
                    values: (filters.periodMode === 'monthly' ? monthlySeries : weeklySeries).map(
                      (p) => p.totals.visitas
                    ),
                  },
                  {
                    label: 'Reuniones',
                    color: '#475569',
                    values: (filters.periodMode === 'monthly' ? monthlySeries : weeklySeries).map(
                      (p) => p.totals.reuniones
                    ),
                  },
                  {
                    label: 'Ventas',
                    color: '#15803D',
                    values: (filters.periodMode === 'monthly' ? monthlySeries : weeklySeries).map(
                      (p) => p.totals.ventas
                    ),
                  },
                ]}
                svgRef={lineSvgRef}
              />
            </section>

            <section className="bg-white border border-neutral-200 rounded-lg p-5">
              <h3 className="font-display text-sm font-semibold text-neutral-900 pb-3 border-b border-neutral-200">
                Comparación de embudo por proyecto
              </h3>
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <th className="py-2 px-2.5 font-medium">Proyecto</th>
                      <th className="py-2 px-2 text-right font-medium">Expo.</th>
                      <th className="py-2 px-2 text-right font-medium">Visual.</th>
                      <th className="py-2 px-2 text-right font-medium">Cons.</th>
                      <th className="py-2 px-2 text-right font-medium">Visitas</th>
                      <th className="py-2 px-2 text-right font-medium">Reun.</th>
                      <th className="py-2 px-2 text-right font-medium">Ofer.</th>
                      <th className="py-2 px-2 text-right font-medium">Ventas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                    {byProject.map((row) => (
                      <tr key={row.id} className="hover:bg-neutral-50">
                        <td className="py-2 px-2.5 font-sans font-medium text-neutral-900">
                          {row.label}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-700">
                          {row.totals.exposicion ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-700">
                          {row.totals.visualizaciones ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-900">
                          {row.totals.consultas ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-700">
                          {row.totals.visitas ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-700">
                          {row.totals.reuniones ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-700">
                          {row.totals.ofertas ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-emerald-700">
                          {row.totals.ventas ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-[11px] text-neutral-500 mt-3">
                Guion (—) indica "Sin información" cargada para ese proyecto/etapa.
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: GRÁFICOS E INDICADORES POR ETAPA (A–F) */}
      {activeTab === 'stages' && (
        <div className="space-y-6">
          {/* A. Exposición y B. Visualizaciones */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-neutral-200 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-neutral-900">
                    A. Exposición
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Veces que un interesado ve un anuncio en un portal o canal.
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-neutral-900">
                  {formatMetricValue(funnelTotals.exposicion)}
                </span>
              </div>
              <TemporalLineChart
                title="Evolución de exposiciones"
                xLabels={weeklySeries.map((w) => w.label)}
                series={[
                  {
                    label: 'Exposiciones',
                    color: '#334155',
                    values: weeklySeries.map((w) => w.totals.exposicion),
                  },
                ]}
              />
              <HorizontalBarChart
                title="Exposición por proyecto"
                items={byProject.map((p) => ({ label: p.label, value: p.totals.exposicion }))}
              />
              <HorizontalBarChart
                title="Exposición por portal / canal"
                items={byPortal.map((p) => ({ label: p.label, value: p.totals.exposicion }))}
                barColor="#475569"
              />
            </section>

            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-neutral-200 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-neutral-900">
                    B. Visualizaciones y tasa de ingreso
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Tasa de ingreso al anuncio (Visualizaciones / Exposiciones):{' '}
                    <strong className="text-neutral-900 font-mono">
                      {formatPercentValue(entryRatePct)}
                    </strong>
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-neutral-900">
                  {formatMetricValue(funnelTotals.visualizaciones)}
                </span>
              </div>
              <TemporalLineChart
                title="Relación Exposiciones vs Visualizaciones"
                xLabels={weeklySeries.map((w) => w.label)}
                series={[
                  {
                    label: 'Exposiciones',
                    color: '#94A3B8',
                    values: weeklySeries.map((w) => w.totals.exposicion),
                  },
                  {
                    label: 'Visualizaciones',
                    color: '#1E293B',
                    values: weeklySeries.map((w) => w.totals.visualizaciones),
                  },
                ]}
              />
              <HorizontalBarChart
                title="Visualizaciones por proyecto (con tasa de ingreso)"
                items={byProject.map((p) => ({
                  label: p.label,
                  value: p.totals.visualizaciones,
                  secondaryLabel:
                    p.entryRatePct !== null ? `${p.entryRatePct}% ingreso` : 'Sin tasa',
                }))}
              />
            </section>
          </div>

          {/* C. Consultas recibidas */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="border-b border-neutral-200 pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  C. Consultas recibidas
                </h3>
                <p className="text-xs text-neutral-500">
                  Relación Consultas / Visualizaciones:{' '}
                  <strong className="font-mono text-neutral-900">
                    {formatPercentValue(queryPerViewPct)}
                  </strong>
                  {periodComparison && (
                    <>
                      {' · '}Último período ({periodComparison.current.label}):{' '}
                      <strong className="font-mono text-neutral-900">
                        {formatMetricValue(periodComparison.current.totals.consultas)}
                      </strong>{' '}
                      vs previo ({periodComparison.previous.label}):{' '}
                      <strong className="font-mono text-neutral-900">
                        {formatMetricValue(periodComparison.previous.totals.consultas)}
                      </strong>
                    </>
                  )}
                </p>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-blue-700">
                {formatMetricValue(funnelTotals.consultas)}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <TemporalLineChart
                title="Evolución semanal de consultas"
                xLabels={weeklySeries.map((w) => w.label)}
                series={[
                  {
                    label: 'Consultas',
                    color: '#1D4ED8',
                    values: weeklySeries.map((w) => w.totals.consultas),
                  },
                ]}
              />
              <TemporalLineChart
                title="Evolución mensual de consultas"
                xLabels={monthlySeries.map((m) => m.label)}
                series={[
                  {
                    label: 'Consultas',
                    color: '#1D4ED8',
                    values: monthlySeries.map((m) => m.totals.consultas),
                  },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <HorizontalBarChart
                title="Consultas por proyecto"
                items={byProject.map((p) => ({ label: p.label, value: p.totals.consultas }))}
                barColor="#1D4ED8"
              />
              <HorizontalBarChart
                title="Consultas por canal de origen"
                items={byChannel.map((c) => ({ label: c.label, value: c.totals.consultas }))}
                barColor="#1D4ED8"
              />
              <HorizontalBarChart
                title="Consultas por vendedor"
                items={bySeller.map((s) => ({ label: s.label, value: s.totals.consultas }))}
                barColor="#1D4ED8"
              />
            </div>
          </section>

          {/* D. Visitas y reuniones, E. Ofertas, F. Ventas */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-neutral-200 pb-3">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  D. Visitas y reuniones
                </h3>
                <div className="text-xs text-neutral-500 mt-1 space-y-0.5">
                  <div>
                    Visitas: <strong className="font-mono text-neutral-900">{formatMetricValue(funnelTotals.visitas)}</strong> · Reuniones:{' '}
                    <strong className="font-mono text-neutral-900">{formatMetricValue(funnelTotals.reuniones)}</strong>
                  </div>
                  <div>
                    Consultas → Visitas:{' '}
                    <strong className="font-mono text-neutral-900">{formatPercentValue(queryToVisitPct)}</strong> · Visitas → Reuniones:{' '}
                    <strong className="font-mono text-neutral-900">{formatPercentValue(visitToMeetingPct)}</strong>
                  </div>
                </div>
              </div>
              <TemporalLineChart
                title="Evolución de visitas y reuniones"
                xLabels={weeklySeries.map((w) => w.label)}
                series={[
                  {
                    label: 'Visitas',
                    color: '#D97706',
                    values: weeklySeries.map((w) => w.totals.visitas),
                  },
                  {
                    label: 'Reuniones',
                    color: '#475569',
                    values: weeklySeries.map((w) => w.totals.reuniones),
                  },
                ]}
              />
              <HorizontalBarChart
                title="Visitas por proyecto"
                items={byProject.map((p) => ({ label: p.label, value: p.totals.visitas }))}
                barColor="#D97706"
              />
            </section>

            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-neutral-200 pb-3">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  E. Ofertas recibidas
                </h3>
                <div className="text-xs text-neutral-500 mt-1">
                  Total ofertas: <strong className="font-mono text-neutral-900">{formatMetricValue(funnelTotals.ofertas)}</strong> · Reuniones → Ofertas:{' '}
                  <strong className="font-mono text-neutral-900">{formatPercentValue(meetingToOfferPct)}</strong>
                </div>
              </div>
              <TemporalLineChart
                title="Evolución de ofertas recibidas"
                xLabels={weeklySeries.map((w) => w.label)}
                series={[
                  {
                    label: 'Ofertas',
                    color: '#B45309',
                    values: weeklySeries.map((w) => w.totals.ofertas),
                  },
                ]}
              />
              <HorizontalBarChart
                title="Ofertas por proyecto"
                items={byProject.map((p) => ({ label: p.label, value: p.totals.ofertas }))}
                barColor="#B45309"
              />
              <div className="pt-2 border-t border-neutral-200 text-xs">
                <div className="font-medium text-neutral-800 mb-1.5">
                  Estado de ofertas registradas en oportunidades
                </div>
                {filteredOpportunities.length === 0 ? (
                  <div className="text-neutral-500">Sin información</div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                    {(['En negociación', 'Aceptada', 'Rechazada'] as const).map((st) => (
                      <div key={st} className="p-2 bg-neutral-50 border border-neutral-200 rounded">
                        <div className="text-[11px] font-sans text-neutral-500">{st}</div>
                        <div className="text-sm font-semibold text-neutral-900">
                          {filteredOpportunities.filter((o) => o.offerStatus === st).length}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-neutral-200 pb-3">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  F. Ventas concretadas
                </h3>
                <div className="text-xs text-neutral-500 mt-1">
                  Total ventas: <strong className="font-mono text-emerald-700">{formatMetricValue(funnelTotals.ventas)}</strong> · Ofertas → Ventas:{' '}
                  <strong className="font-mono text-neutral-900">{formatPercentValue(offerToSalePct)}</strong>
                </div>
              </div>
              <TemporalLineChart
                title="Evolución mensual de ventas"
                xLabels={monthlySeries.map((m) => m.label)}
                series={[
                  {
                    label: 'Ventas',
                    color: '#15803D',
                    values: monthlySeries.map((m) => m.totals.ventas),
                  },
                ]}
              />
              <HorizontalBarChart
                title="Ventas por proyecto"
                items={byProject.map((p) => ({ label: p.label, value: p.totals.ventas }))}
                barColor="#15803D"
              />
              <HorizontalBarChart
                title="Ventas por canal"
                items={byChannel.map((c) => ({ label: c.label, value: c.totals.ventas }))}
                barColor="#15803D"
              />
              <HorizontalBarChart
                title="Ventas por vendedor"
                items={bySeller.map((s) => ({ label: s.label, value: s.totals.ventas }))}
                barColor="#15803D"
              />
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: POSIBILIDAD Y POTENCIAL DE VENTA */}
      {activeTab === 'potential' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
              <div>
                <h2 className="font-display text-sm font-semibold text-neutral-900">
                  Posibilidad y potencial de venta ponderado
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Las probabilidades por etapa son configurables y representan estimaciones; las ventas concretadas y potenciales se informan por separado.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 border border-neutral-200 rounded-md">
                <div className="text-neutral-500">Consultas activas</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.activeQueriesCount}
                </div>
              </div>
              <div className="p-3 border border-neutral-200 rounded-md">
                <div className="text-neutral-500">En seguimiento / visita</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.inFollowUpCount}
                </div>
              </div>
              <div className="p-3 border border-neutral-200 rounded-md">
                <div className="text-neutral-500">Reuniones realizadas</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.meetingsStageCount}
                </div>
              </div>
              <div className="p-3 border border-neutral-200 rounded-md">
                <div className="text-neutral-500">Ofertas en negociación</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-amber-700 mt-1">
                  {potentialSummary.offersInNegotiationCount}
                </div>
              </div>
              <div className="p-3 border border-neutral-200 rounded-md">
                <div className="text-neutral-500">Próximas a concretarse</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-blue-700 mt-1">
                  {potentialSummary.nearClosingCount}
                </div>
              </div>
              <div className="p-3 border border-emerald-200 bg-emerald-50/40 rounded-md">
                <div className="text-emerald-800 font-medium">Ventas concretadas</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-emerald-700 mt-1">
                  {potentialSummary.confirmedSalesCount}
                </div>
              </div>
            </div>

            {/* Separación estricta Ventas Concretadas vs Potencial Estimado */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50">
                <div className="text-xs text-neutral-500">
                  Potencial ponderado (Estimación configurable)
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.weightedPotentialUnits !== null
                    ? `${potentialSummary.weightedPotentialUnits} unidades`
                    : 'Sin información'}
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">
                  {potentialSummary.missingProbabilitiesCount > 0
                    ? `${potentialSummary.missingProbabilitiesCount} oportunidad(es) sin probabilidad configurada.`
                    : 'Calculado sobre oportunidades abiertas con probabilidad asignada.'}
                </div>
              </div>

              <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50">
                <div className="text-xs text-neutral-500">Importe potencial ponderado (USD)</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.weightedPotentialAmountUSD !== null
                    ? `USD ${potentialSummary.weightedPotentialAmountUSD.toLocaleString('es-AR')}`
                    : 'Sin información'}
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">
                  Estimación basada en valores de unidad informados.
                </div>
              </div>

              <div className="p-4 border border-neutral-200 rounded-md bg-neutral-50">
                <div className="text-xs text-neutral-500">Importe potencial ponderado (ARS)</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-neutral-900 mt-1">
                  {potentialSummary.weightedPotentialAmountARS !== null
                    ? `ARS ${potentialSummary.weightedPotentialAmountARS.toLocaleString('es-AR')}`
                    : 'Sin información'}
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">
                  Estimación separada por moneda.
                </div>
              </div>
            </div>
          </div>

          {/* Probabilidades configurables por etapa + Inventario por proyecto */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-3">
              <div className="pb-2 border-b border-neutral-200">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Probabilidad de cierre por etapa (Estimación configurable)
                </h3>
                <p className="text-xs text-neutral-500">
                  Definí manualmente el % estimado por etapa. Vacío = sin configurar.
                </p>
              </div>
              <div className="space-y-2.5 text-xs">
                {(Object.keys(dataset.funnelStageProbabilities) as (keyof FunnelStageProbabilities)[]).map(
                  (stageKey) => {
                    const val = dataset.funnelStageProbabilities[stageKey];
                    return (
                      <div key={stageKey} className="flex items-center justify-between gap-4">
                        <span className="text-neutral-800">{stageKey}</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!canEdit}
                            value={val ?? ''}
                            placeholder="Sin configurar"
                            onChange={async (e) => {
                              if (!canEdit) {
                                showError('No tenés permisos para realizar esta acción.');
                                return;
                              }
                              const raw = e.target.value.trim();
                              const num = Number(raw);
                              if (raw !== '' && (!Number.isFinite(num) || num < 0 || num > 100)) {
                                showError('La probabilidad debe estar entre 0 y 100.');
                                return;
                              }
                              try {
                                await updateStageProbabilities({
                                  [stageKey]:
                                    raw === ''
                                      ? null
                                      : Math.max(0, Math.min(100, num)),
                                });
                                scheduleInlineSavedToast();
                              } catch (err) {
                                showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                              }
                            }}
                            className="w-28 px-2.5 py-1 border border-neutral-200 rounded font-mono text-right text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
                          />
                          <span className="text-neutral-500 font-mono">%</span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </section>

            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-3">
              <div className="pb-2 border-b border-neutral-200">
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Inventario y potencial por proyecto
                </h3>
                <p className="text-xs text-neutral-500">
                  Cargá unidades totales y vendidas cuando el inventario esté validado.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <th className="py-2 px-2 font-medium">Proyecto</th>
                      <th className="py-2 px-2 text-right font-medium">Totales</th>
                      <th className="py-2 px-2 text-right font-medium">Vendidas</th>
                      <th className="py-2 px-2 text-right font-medium">Disponibles</th>
                      <th className="py-2 px-2 text-right font-medium">Potencial est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                    {potentialSummary.byProject.map((row) => (
                      <tr key={row.projectId}>
                        <td className="py-2 px-2 font-sans font-medium text-neutral-900">
                          {row.projectName}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            disabled={!canEdit}
                            value={row.inventory?.totalUnits ?? ''}
                            placeholder="—"
                            onChange={async (e) => {
                              if (!canEdit) {
                                showError('No tenés permisos para realizar esta acción.');
                                return;
                              }
                              const raw = e.target.value.trim();
                              const num = Number(raw);
                              if (raw !== '' && (!Number.isFinite(num) || num < 0)) {
                                showError('Ingresá una cantidad de unidades válida.');
                                return;
                              }
                              try {
                                await updateProjectInventory(row.projectId, {
                                  totalUnits: raw === '' ? null : num,
                                });
                                scheduleInlineSavedToast();
                              } catch (err) {
                                showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                              }
                            }}
                            className="w-16 px-1.5 py-1 border border-neutral-200 rounded text-right disabled:bg-neutral-50 disabled:text-neutral-500"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            disabled={!canEdit}
                            value={row.inventory?.soldUnits ?? ''}
                            placeholder="—"
                            onChange={async (e) => {
                              if (!canEdit) {
                                showError('No tenés permisos para realizar esta acción.');
                                return;
                              }
                              const raw = e.target.value.trim();
                              const num = Number(raw);
                              if (raw !== '' && (!Number.isFinite(num) || num < 0)) {
                                showError('Ingresá una cantidad de unidades válida.');
                                return;
                              }
                              try {
                                await updateProjectInventory(row.projectId, {
                                  soldUnits: raw === '' ? null : num,
                                });
                                scheduleInlineSavedToast();
                              } catch (err) {
                                showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                              }
                            }}
                            className="w-16 px-1.5 py-1 border border-neutral-200 rounded text-right disabled:bg-neutral-50 disabled:text-neutral-500"
                          />
                        </td>
                        <td className="py-2 px-2 text-right text-neutral-800">
                          {row.inventory?.availableUnits !== null &&
                          row.inventory?.availableUnits !== undefined
                            ? row.inventory.availableUnits
                            : 'Sin info'}
                        </td>
                        <td className="py-2 px-2 text-right text-blue-700">
                          {row.weightedPotentialUnits !== null
                            ? `${row.weightedPotentialUnits} u.`
                            : 'Sin info'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Listado de oportunidades registradas */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5">
            <h3 className="font-display text-sm font-semibold text-neutral-900 pb-3 border-b border-neutral-200">
              Oportunidades registradas ({filteredOpportunities.length})
            </h3>
            {filteredOpportunities.length === 0 ? (
              <div className="py-6 text-xs text-neutral-500">
                Sin información: todavía no se registraron oportunidades individuales. Podés cargarlas en la pestaña{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('data_export')}
                  className="text-neutral-900 font-medium underline"
                >
                  Carga y Exportación
                </button>
                .
              </div>
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <th className="py-2 px-2.5 font-medium">Código</th>
                      <th className="py-2 px-2.5 font-medium">Oportunidad</th>
                      <th className="py-2 px-2.5 font-medium">Proyecto</th>
                      <th className="py-2 px-2.5 font-medium">Vendedor</th>
                      <th className="py-2 px-2.5 font-medium">Etapa</th>
                      <th className="py-2 px-2.5 font-medium">Oferta</th>
                      <th className="py-2 px-2.5 text-right font-medium">Valor est.</th>
                      <th className="py-2 px-2.5 text-right font-medium">Prob. est.</th>
                      <th className="py-2 px-2.5 text-right font-medium">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {filteredOpportunities.map((op) => {
                      const stageProb =
                        op.stage === 'Venta concretada'
                          ? 100
                          : op.customProbability ??
                            dataset.funnelStageProbabilities[op.stage] ??
                            null;
                      return (
                        <tr key={op.id} className="hover:bg-neutral-50">
                          <td className="py-2 px-2.5 font-mono text-[11px] text-neutral-600">
                            {op.code}
                          </td>
                          <td className="py-2 px-2.5 font-medium text-neutral-900">{op.title}</td>
                          <td className="py-2 px-2.5 text-neutral-700">
                            {projectMap.get(op.projectId)?.name}
                          </td>
                          <td className="py-2 px-2.5 text-neutral-700">
                            {op.sellerName ?? 'Sin asignar'}
                          </td>
                          <td className="py-2 px-2.5">
                            <select
                              value={op.stage}
                              disabled={!canEdit}
                              onChange={async (e) => {
                                if (!canEdit) {
                                  showError('No tenés permisos para realizar esta acción.');
                                  return;
                                }
                                try {
                                  await upsertOpportunity(
                                    { ...op, stage: e.target.value as OpportunityStage },
                                    op.id
                                  );
                                  showSuccess('Estado modificado correctamente.');
                                } catch (err) {
                                  showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                                }
                              }}
                              className="px-2 py-1 border border-neutral-200 rounded bg-white text-[11px] disabled:bg-neutral-50 disabled:text-neutral-500"
                            >
                              {OPPORTUNITY_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2.5 text-neutral-700">{op.offerStatus}</td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {op.estimatedValue !== null
                              ? `${op.currency} ${op.estimatedValue.toLocaleString('es-AR')}`
                              : 'Sin info'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                            {stageProb !== null ? `${stageProb}%` : 'Sin info'}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            {isAdmin ? (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'opportunity', item: op })}
                                className="p-1 text-neutral-400 hover:text-red-700"
                                aria-label={`Eliminar ${op.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[11px] text-neutral-400">—</span>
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
        </div>
      )}

      {/* TAB 4: COMPARACIÓN Y ANÁLISIS */}
      {activeTab === 'comparisons' && (
        <div className="space-y-6">
          {/* 1. Lectura analítica automática (6 ejes solicitados) */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-neutral-700" />
                <h2 className="font-display text-sm font-semibold text-neutral-900">
                  Diagnóstico comparativo automático (volumen, calidad y conversión)
                </h2>
              </div>
              <span className="text-[11px] text-neutral-500">
                Basado únicamente en métricas cargadas · El desempeño pondera conversión además de volumen
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {[
                {
                  label: 'Proyecto con mayor exposición',
                  headline: comparativeInsights.topExposureProject.headline,
                  detail: comparativeInsights.topExposureProject.detail,
                },
                {
                  label: 'Proyecto con más consultas y su calidad',
                  headline: comparativeInsights.topQueriesProject.headline,
                  detail: comparativeInsights.topQueriesProject.detail,
                },
                {
                  label: 'Canal con mejor conversión',
                  headline: comparativeInsights.bestConversionChannel.headline,
                  detail: comparativeInsights.bestConversionChannel.detail,
                },
                {
                  label: 'Etapa con mayor pérdida de oportunidades',
                  headline: comparativeInsights.stageDropoff.headline,
                  detail: comparativeInsights.stageDropoff.detail,
                },
                {
                  label: 'Proyecto con mayor potencial de venta',
                  headline: comparativeInsights.topPotentialProject.headline,
                  detail: comparativeInsights.topPotentialProject.detail,
                },
                {
                  label: 'Vendedores: actividad y resultados',
                  headline: comparativeInsights.sellerPerformance.headline,
                  detail: comparativeInsights.sellerPerformance.detail,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="p-4 border border-neutral-200 rounded-md bg-neutral-50/70 flex flex-col justify-between gap-1.5"
                >
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-neutral-500 font-medium">
                      {card.label}
                    </div>
                    <div className="font-semibold text-neutral-900 mt-1 tabular-nums">
                      {card.headline}
                    </div>
                  </div>
                  <div className="text-[11px] text-neutral-600 leading-relaxed">{card.detail}</div>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Comparador directo lado a lado (5 dimensiones + período vs anterior) */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-neutral-700" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-neutral-900">
                    Comparador directo lado a lado
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Compará proyectos, mes vs anterior, semana vs anterior, vendedores o canales en volumen y tasas de conversión.
                  </p>
                </div>
              </div>

              <div className="inline-flex flex-wrap items-center p-1 bg-neutral-100 rounded-md gap-1 text-xs">
                {(
                  [
                    { id: 'project', label: 'Proyecto vs Proyecto' },
                    { id: 'month', label: 'Mes vs Anterior' },
                    { id: 'week', label: 'Semana vs Anterior' },
                    { id: 'seller', label: 'Vendedor vs Vendedor' },
                    { id: 'channel', label: 'Canal vs Canal' },
                  ] as const
                ).map((dim) => (
                  <button
                    key={dim.id}
                    type="button"
                    onClick={() => {
                      setCompareDimension(dim.id);
                      setCompareLeft('');
                      setCompareRight('');
                    }}
                    className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      compareDimension === dim.id
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {dim.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Controles de selección A vs B */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-neutral-50 border border-neutral-200 rounded-md p-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-neutral-600 font-medium">
                  {isPeriodComparison ? 'Período base (A):' : 'Elemento A:'}
                </label>
                <select
                  value={leftCompareItem?.id ?? ''}
                  onChange={(e) => setCompareLeft(e.target.value)}
                  className="px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white text-neutral-900"
                >
                  {comparisonOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>

                <span className="text-neutral-400 px-1">vs</span>

                {isPeriodComparison && comparePeriodAutoPrev ? (
                  <span className="px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white text-neutral-700 font-medium">
                    {rightCompareItem
                      ? rightCompareItem.label
                      : 'Sin período anterior (inicio del ciclo)'}
                  </span>
                ) : (
                  <select
                    value={rightCompareItem?.id ?? ''}
                    onChange={(e) => setCompareRight(e.target.value)}
                    disabled={comparisonOptions.length < 2}
                    className="px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:text-neutral-400"
                  >
                    {comparisonOptions.length < 2 ? (
                      <option value="">Sin otro elemento para comparar</option>
                    ) : (
                      comparisonOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isPeriodComparison && (
                  <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={comparePeriodAutoPrev}
                      onChange={(e) => setComparePeriodAutoPrev(e.target.checked)}
                      className="rounded border-neutral-300"
                    />
                    <span>Emparejar automáticamente con período anterior</span>
                  </label>
                )}
                {leftCompareItem && rightCompareItem && (
                  <button
                    type="button"
                    onClick={() =>
                      handleExportSvg(
                        compareSvgRef.current,
                        `wgw_comparativa_${compareDimension}_${referenceDate}.svg`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-neutral-200 rounded-md text-neutral-700 hover:bg-neutral-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar gráfico SVG</span>
                  </button>
                )}
              </div>
            </div>

            {leftCompareItem && rightCompareItem ? (
              <div className="space-y-6">
                {/* Tabla comparativa de volumen + tasas de calidad */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                        <th className="py-2.5 px-3 font-medium">Métrica / Indicador</th>
                        <th className="py-2.5 px-3 text-right font-medium text-neutral-900">
                          {leftCompareItem.label}
                        </th>
                        <th className="py-2.5 px-3 text-right font-medium text-neutral-700">
                          {rightCompareItem.label}
                        </th>
                        <th className="py-2.5 px-3 text-right font-medium">Dif. absoluta</th>
                        <th className="py-2.5 px-3 text-right font-medium">Variación %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                      <tr className="bg-neutral-50/70">
                        <td
                          colSpan={5}
                          className="py-1.5 px-3 font-sans text-[11px] font-semibold uppercase tracking-wide text-neutral-500"
                        >
                          Volumen por etapa del embudo
                        </td>
                      </tr>
                      {(
                        [
                          ['1. Exposición', 'exposicion'],
                          ['2. Visualizaciones', 'visualizaciones'],
                          ['3. Consultas recibidas', 'consultas'],
                          ['4. Visitas concretadas', 'visitas'],
                          ['5. Reuniones realizadas', 'reuniones'],
                          ['6. Ofertas recibidas', 'ofertas'],
                          ['7. Ventas concretadas', 'ventas'],
                        ] as const
                      ).map(([label, key]) => {
                        const a = leftCompareItem.totals[key];
                        const b = rightCompareItem.totals[key];
                        const diff = a !== null && b !== null ? a - b : null;
                        const pctDelta = computeRelativeDeltaPct(a, b);
                        return (
                          <tr key={key} className="hover:bg-neutral-50/60">
                            <td className="py-2 px-3 font-sans font-medium text-neutral-900">
                              {label}
                            </td>
                            <td className="py-2 px-3 text-right text-neutral-900">
                              {formatMetricValue(a)}
                            </td>
                            <td className="py-2 px-3 text-right text-neutral-700">
                              {formatMetricValue(b)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right ${
                                diff === null
                                  ? 'text-neutral-400 font-sans'
                                  : diff > 0
                                    ? 'text-emerald-700'
                                    : diff < 0
                                      ? 'text-red-700'
                                      : 'text-neutral-600'
                              }`}
                            >
                              {diff === null
                                ? 'Sin información'
                                : diff > 0
                                  ? `+${diff.toLocaleString('es-AR')}`
                                  : diff.toLocaleString('es-AR')}
                            </td>
                            <td
                              className={`py-2 px-3 text-right ${
                                pctDelta === null
                                  ? 'text-neutral-400 font-sans'
                                  : pctDelta > 0
                                    ? 'text-emerald-700'
                                    : pctDelta < 0
                                      ? 'text-red-700'
                                      : 'text-neutral-600'
                              }`}
                            >
                              {pctDelta === null
                                ? 'Sin información'
                                : pctDelta > 0
                                  ? `+${pctDelta}%`
                                  : `${pctDelta}%`}
                            </td>
                          </tr>
                        );
                      })}

                      <tr className="bg-neutral-50/70">
                        <td
                          colSpan={5}
                          className="py-1.5 px-3 font-sans text-[11px] font-semibold uppercase tracking-wide text-neutral-500"
                        >
                          Calidad de consultas y tasas de conversión
                        </td>
                      </tr>
                      {leftCompareRates &&
                        rightCompareRates &&
                        (
                          [
                            ['Ingreso al anuncio (Visualiz. / Exposición)', 'entryRatePct'],
                            ['Generación de consultas (Consultas / Visualiz.)', 'queryPerViewPct'],
                            ['Calidad a visita (Visitas / Consultas)', 'queryToVisitPct'],
                            ['Avance a reunión (Reuniones / Consultas)', 'reunionToQueryPct'],
                            ['Avance a oferta (Ofertas / Consultas)', 'offerToQueryPct'],
                            ['Cierre sobre ofertas (Ventas / Ofertas)', 'offerToSalePct'],
                            ['Conversión final (Ventas / Consultas)', 'queryToSalePct'],
                          ] as const
                        ).map(([label, rateKey]) => {
                          const a = leftCompareRates[rateKey];
                          const b = rightCompareRates[rateKey];
                          const ppDiff =
                            a !== null && b !== null ? Math.round((a - b) * 10) / 10 : null;
                          return (
                            <tr key={rateKey} className="hover:bg-neutral-50/60">
                              <td className="py-2 px-3 font-sans font-medium text-neutral-800">
                                {label}
                              </td>
                              <td className="py-2 px-3 text-right text-neutral-900">
                                {formatPercentValue(a)}
                              </td>
                              <td className="py-2 px-3 text-right text-neutral-700">
                                {formatPercentValue(b)}
                              </td>
                              <td
                                className={`py-2 px-3 text-right ${
                                  ppDiff === null
                                    ? 'text-neutral-400 font-sans'
                                    : ppDiff > 0
                                      ? 'text-emerald-700'
                                      : ppDiff < 0
                                        ? 'text-red-700'
                                        : 'text-neutral-600'
                                }`}
                              >
                                {ppDiff === null
                                  ? 'Sin información'
                                  : ppDiff > 0
                                    ? `+${ppDiff} pp`
                                    : `${ppDiff} pp`}
                              </td>
                              <td className="py-2 px-3 text-right text-neutral-400 font-sans">—</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* Gráfico visual emparejado */}
                <div className="border border-neutral-200 rounded-md p-4">
                  <PairedComparisonBarChart
                    title={`Comparación visual: ${leftCompareItem.label} vs ${rightCompareItem.label}`}
                    leftLabel={leftCompareItem.label}
                    rightLabel={rightCompareItem.label}
                    svgRef={compareSvgRef}
                    rows={[
                      {
                        label: 'Exposición',
                        leftValue: leftCompareItem.totals.exposicion,
                        rightValue: rightCompareItem.totals.exposicion,
                      },
                      {
                        label: 'Visualizaciones',
                        leftValue: leftCompareItem.totals.visualizaciones,
                        rightValue: rightCompareItem.totals.visualizaciones,
                      },
                      {
                        label: 'Consultas',
                        leftValue: leftCompareItem.totals.consultas,
                        rightValue: rightCompareItem.totals.consultas,
                      },
                      {
                        label: 'Visitas concretadas',
                        leftValue: leftCompareItem.totals.visitas,
                        rightValue: rightCompareItem.totals.visitas,
                      },
                      {
                        label: 'Ofertas recibidas',
                        leftValue: leftCompareItem.totals.ofertas,
                        rightValue: rightCompareItem.totals.ofertas,
                      },
                      {
                        label: 'Ventas concretadas',
                        leftValue: leftCompareItem.totals.ventas,
                        rightValue: rightCompareItem.totals.ventas,
                      },
                      {
                        label: 'Calidad: Visita / Consulta',
                        leftValue: leftCompareRates?.queryToVisitPct ?? null,
                        rightValue: rightCompareRates?.queryToVisitPct ?? null,
                        isPercent: true,
                      },
                      {
                        label: 'Cierre: Venta / Consulta',
                        leftValue: leftCompareRates?.queryToSalePct ?? null,
                        rightValue: rightCompareRates?.queryToSalePct ?? null,
                        isPercent: true,
                      },
                    ]}
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs text-neutral-500 py-4 border border-dashed border-neutral-200 rounded-md px-4">
                {isPeriodComparison && comparePeriodAutoPrev && leftCompareItem && !rightCompareItem
                  ? `El período ${leftCompareItem.label} es el primero del ciclo (no existe período anterior para comparar). Seleccioná otro período más adelante o desactivá el emparejamiento automático.`
                  : 'Sin información suficiente para comparar dos elementos en esta dimensión. Cargá métricas comerciales en "Carga y Exportación".'}
              </div>
            )}
          </section>

          {/* 3. Matriz de Calidad, Actividad y Conversión (no evaluar solo por consultas) */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200">
              <div>
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Evaluación de calidad y conversión de consultas
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Cruza volumen de consultas con actividad comercial real (visitas, reuniones, ofertas) y tasa de conversión a venta.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-neutral-100 rounded-md gap-1 text-xs">
                {(
                  [
                    { id: 'project', label: 'Por proyecto' },
                    { id: 'channel', label: 'Por canal' },
                    { id: 'seller', label: 'Por vendedor' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setQualityMatrixDimension(tab.id)}
                    className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      qualityMatrixDimension === tab.id
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {qualityMatrixRows.length === 0 ? (
              <div className="py-6 text-xs text-neutral-500">
                Sin información cargada para analizar en esta dimensión.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <th className="py-2.5 px-3 font-medium">
                        {qualityMatrixDimension === 'project'
                          ? 'Proyecto'
                          : qualityMatrixDimension === 'channel'
                            ? 'Canal de captación'
                            : 'Vendedor'}
                      </th>
                      <th className="py-2.5 px-2 text-right font-medium">Exposición</th>
                      <th className="py-2.5 px-2 text-right font-medium">Consultas</th>
                      <th className="py-2.5 px-2 text-right font-medium">Actividad (Vis.+Reun.+Of.)</th>
                      <th className="py-2.5 px-2 text-right font-medium">Ventas</th>
                      <th className="py-2.5 px-2 text-right font-medium">Visita / Cons.</th>
                      <th className="py-2.5 px-2 text-right font-medium">Oferta / Cons.</th>
                      <th className="py-2.5 px-2 text-right font-medium">Venta / Cons.</th>
                      <th className="py-2.5 px-3 font-medium">Lectura volumen vs calidad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                    {qualityMatrixRows.map((row) => {
                      let reading = 'Sin datos suficientes';
                      if (row.totals.consultas !== null) {
                        if (row.queryToSalePct !== null && row.queryToSalePct > 0) {
                          reading = `Convierte ${row.queryToSalePct}% a venta (${row.queryToVisitPct ?? '—'}% visita)`;
                        } else if (row.offerToQueryPct !== null && row.offerToQueryPct > 0) {
                          reading = `Genera ofertas (${row.offerToQueryPct}%), sin cierre aún`;
                        } else if (row.queryToVisitPct !== null && row.queryToVisitPct > 0) {
                          reading = `Califica a visita (${row.queryToVisitPct}%), sin ofertas aún`;
                        } else if (row.totals.consultas > 0 && row.totals.visitas === 0) {
                          reading = 'Alto volumen sin conversión a visitas';
                        } else {
                          reading = 'Solo volumen de consultas (faltan etapas siguientes)';
                        }
                      }

                      return (
                        <tr key={row.id} className="hover:bg-neutral-50/70">
                          <td className="py-2.5 px-3 font-sans font-medium text-neutral-900">
                            {row.label}
                          </td>
                          <td className="py-2.5 px-2 text-right text-neutral-700">
                            {formatMetricValue(row.totals.exposicion)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-neutral-900 font-semibold">
                            {formatMetricValue(row.totals.consultas)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-neutral-700">
                            {formatMetricValue(row.commercialActivityCount)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-emerald-700 font-semibold">
                            {formatMetricValue(row.totals.ventas)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatPercentValue(row.queryToVisitPct)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatPercentValue(row.offerToQueryPct)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold text-neutral-900">
                            {formatPercentValue(row.queryToSalePct)}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-neutral-600">{reading}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. Análisis de pérdida de oportunidades por etapa */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
            <div className="pb-3 border-b border-neutral-200">
              <h3 className="font-display text-sm font-semibold text-neutral-900">
                Análisis de pérdida de oportunidades entre etapas del embudo
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                Separa la caída de alcance digital (Exposición → Visualizaciones → Consultas) de la pérdida real de oportunidades comerciales (Consultas → Visitas → Reuniones → Ofertas → Ventas).
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                    <th className="py-2.5 px-3 font-medium">Transición de etapa</th>
                    <th className="py-2.5 px-3 font-medium">Tramo</th>
                    <th className="py-2.5 px-2 text-right font-medium">Entrada</th>
                    <th className="py-2.5 px-2 text-right font-medium">Avanza</th>
                    <th className="py-2.5 px-2 text-right font-medium">Pérdida absoluta</th>
                    <th className="py-2.5 px-2 text-right font-medium">% Conversión</th>
                    <th className="py-2.5 px-2 text-right font-medium">% Caída</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                  {stageDropoffAnalysis.stageRows.map((row) => {
                    const isCommercialBottleneck =
                      row.category === 'Comercial' &&
                      stageDropoffAnalysis.commercialBiggestDropLabel === row.transition &&
                      row.lostCount !== null &&
                      row.lostCount > 0;
                    return (
                      <tr
                        key={row.transition}
                        className={isCommercialBottleneck ? 'bg-amber-50/40' : 'hover:bg-neutral-50/70'}
                      >
                        <td className="py-2.5 px-3 font-sans font-medium text-neutral-900">
                          {row.transition}
                          {isCommercialBottleneck && (
                            <span className="ml-2 text-[11px] font-medium text-amber-800">
                              · Mayor pérdida comercial
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-neutral-600">{row.category}</td>
                        <td className="py-2.5 px-2 text-right">{formatMetricValue(row.fromCount)}</td>
                        <td className="py-2.5 px-2 text-right">{formatMetricValue(row.toCount)}</td>
                        <td
                          className={`py-2.5 px-2 text-right ${
                            row.lostCount !== null && row.lostCount > 0
                              ? 'text-red-700'
                              : 'text-neutral-500'
                          }`}
                        >
                          {row.lostCount === null
                            ? 'Sin información'
                            : `-${row.lostCount.toLocaleString('es-AR')}`}
                        </td>
                        <td className="py-2.5 px-2 text-right text-neutral-900 font-semibold">
                          {formatPercentValue(row.conversionPct)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-neutral-600">
                          {formatPercentValue(row.lossPct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: CARGA DE DATOS Y EXPORTACIÓN DE REPORTES */}
      {activeTab === 'data_export' && (
        <div className="space-y-6">
          {/* Centro de exportación */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-neutral-200">
              <FileText className="w-4 h-4 text-neutral-700" />
              <h2 className="font-display text-sm font-semibold text-neutral-900">
                Descarga de reportes y exportación de datos
              </h2>
            </div>
            <div className="flex flex-wrap gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => handleExportExecutiveReport('weekly')}
                className="px-3.5 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800"
              >
                Reporte comercial semanal
              </button>
              <button
                type="button"
                onClick={() => handleExportExecutiveReport('monthly')}
                className="px-3.5 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800"
              >
                Reporte mensual ejecutivo
              </button>
              <button
                type="button"
                onClick={() => handleExportExecutiveReport('project')}
                className="px-3.5 py-2 bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-md font-medium hover:bg-neutral-200"
              >
                Reporte por proyecto
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-3.5 py-2 bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-md font-medium hover:bg-neutral-200"
              >
                Exportar datos filtrados (Excel / CSV)
              </button>
            </div>
          </section>

          {/* Formularios de carga real sin inventar datos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section
              ref={recordFormRef}
              className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-neutral-900">
                    {editingRecordId
                      ? 'Editar reporte comercial existente'
                      : 'Cargar reporte semanal de vendedor / portal / campaña'}
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Dejá vacío cualquier campo sin dato confirmado para que se conserve como "Sin información" (no se asume 0). Se previenen duplicados automáticamente.
                  </p>
                </div>
                {editingRecordId && (
                  <button
                    type="button"
                    onClick={cancelEditRecord}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-700 rounded"
                  >
                    <X className="w-3 h-3" />
                    <span>Cancelar edición</span>
                  </button>
                )}
              </div>

              <form noValidate onSubmit={handleSaveRecord} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Fecha *</label>
                    <input
                      type="date"
                      value={recDate}
                      onChange={(e) => setRecDate(e.target.value)}
                      required
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Proyecto *</label>
                    <select
                      value={recProjectId}
                      onChange={(e) => setRecProjectId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {dataset.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Canal</label>
                    <select
                      value={recChannel}
                      onChange={(e) => setRecChannel(e.target.value as CommercialChannelType)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Área</label>
                    <select
                      value={recAreaId}
                      onChange={(e) => setRecAreaId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {dataset.areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">
                      Vendedor / Inmobiliaria
                    </label>
                    <input
                      type="text"
                      value={recSeller}
                      onChange={(e) => setRecSeller(e.target.value)}
                      placeholder="Nombre o vacío si es campaña"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">
                      Portal inmobiliario
                    </label>
                    <input
                      type="text"
                      value={recPortal}
                      onChange={(e) => setRecPortal(e.target.value)}
                      placeholder="Ej.: ZonaProp, Argenprop..."
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Campaña</label>
                    <input
                      type="text"
                      value={recCampaign}
                      onChange={(e) => setRecCampaign(e.target.value)}
                      placeholder="Nombre de campaña"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Fuente</label>
                    <select
                      value={recSource}
                      onChange={(e) =>
                        setRecSource(e.target.value as CommercialChannelRecord['source'])
                      }
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      <option value="reporte_vendedor">Reporte semanal de vendedor</option>
                      <option value="portal_campana">Métricas de portal / campaña</option>
                      <option value="crm_manual">Seguimiento CRM</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-neutral-200">
                  {[
                    ['Exposición', recExposicion, setRecExposicion],
                    ['Visualizaciones', recVisualizaciones, setRecVisualizaciones],
                    ['Consultas', recConsultas, setRecConsultas],
                    ['Visitas', recVisitas, setRecVisitas],
                    ['Reuniones', recReuniones, setRecReuniones],
                    ['Ofertas', recOfertas, setRecOfertas],
                    ['Ventas', recVentas, setRecVentas],
                  ].map(([lbl, val, setter]) => (
                    <div key={lbl as string}>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                        {lbl as string}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={val as string}
                        onChange={(e) =>
                          (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)
                        }
                        placeholder="Sin info"
                        className="w-full px-2 py-1.5 border border-neutral-200 rounded-md font-mono"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  {editingRecordId && (
                    <button
                      type="button"
                      onClick={cancelEditRecord}
                      className="px-3.5 py-2 bg-neutral-100 text-neutral-700 rounded-md font-medium hover:bg-neutral-200"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!canEdit}
                    className="px-4 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {!canEdit
                      ? 'Solo lectura (Consulta)'
                      : editingRecordId
                        ? 'Guardar cambios del registro'
                        : 'Guardar registro en el embudo'}
                  </button>
                </div>
              </form>
            </section>

            {/* Registro de oportunidades individuales */}
            <section className="bg-white border border-neutral-200 rounded-lg p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-neutral-900">
                  Registrar oportunidad / oferta / potencial de venta
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Alimenta el panel de posibilidad y potencial de ventas ponderado.
                </p>
              </div>

              <form noValidate onSubmit={handleSaveOpportunity} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Referencia de oportunidad *
                  </label>
                  <input
                    type="text"
                    value={oppTitle}
                    onChange={(e) => setOppTitle(e.target.value)}
                    placeholder="Ej.: Consulta depto 2 amb — Canal Meta Ads"
                    required
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Proyecto</label>
                    <select
                      value={oppProjectId}
                      onChange={(e) => setOppProjectId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {dataset.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Etapa actual</label>
                    <select
                      value={oppStage}
                      onChange={(e) => setOppStage(e.target.value as OpportunityStage)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {OPPORTUNITY_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">
                      Estado de oferta
                    </label>
                    <select
                      value={oppOfferStatus}
                      onChange={(e) => setOppOfferStatus(e.target.value as OfferStatus)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {OFFER_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Vendedor</label>
                    <input
                      type="text"
                      value={oppSeller}
                      onChange={(e) => setOppSeller(e.target.value)}
                      placeholder="Pendiente / Nombre"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Canal</label>
                    <select
                      value={oppChannel}
                      onChange={(e) => setOppChannel(e.target.value as CommercialChannelType)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Área</label>
                    <select
                      value={oppAreaId}
                      onChange={(e) => setOppAreaId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md bg-white"
                    >
                      {dataset.areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">
                      Unidad / Código
                    </label>
                    <input
                      type="text"
                      value={oppUnitCode}
                      onChange={(e) => setOppUnitCode(e.target.value)}
                      placeholder="Opcional"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">
                      Valor unidad y moneda
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={oppCurrency}
                        onChange={(e) => setOppCurrency(e.target.value as 'USD' | 'ARS')}
                        className="px-2 py-1.5 border border-neutral-200 rounded-md bg-white"
                      >
                        <option value="USD">USD</option>
                        <option value="ARS">ARS</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={oppValue}
                        onChange={(e) => setOppValue(e.target.value)}
                        placeholder="Opcional"
                        className="flex-1 px-2.5 py-1.5 border border-neutral-200 rounded-md font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Probabilidad personalizada % (opcional; si queda vacío usa el % de la etapa)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={oppCustomProb}
                    onChange={(e) => setOppCustomProb(e.target.value)}
                    placeholder="Usar probabilidad de etapa"
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-md font-mono"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={!canEdit}
                    className="px-4 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {canEdit ? 'Registrar oportunidad' : 'Solo lectura (Consulta)'}
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* Tabla de registros comerciales cargados */}
          <section className="bg-white border border-neutral-200 rounded-lg p-5">
            <h3 className="font-display text-sm font-semibold text-neutral-900 pb-3 border-b border-neutral-200">
              Registros comerciales cargados ({filteredRecords.length})
            </h3>
            {filteredRecords.length === 0 ? (
              <div className="py-6 text-xs text-neutral-500">
                Sin información: todavía no hay reportes de canales ni vendedores cargados.
              </div>
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                      <th className="py-2 px-2 font-medium">Fecha</th>
                      <th className="py-2 px-2 font-medium">Proyecto</th>
                      <th className="py-2 px-2 font-medium">Canal / Portal</th>
                      <th className="py-2 px-2 font-medium">Vendedor</th>
                      <th className="py-2 px-2 text-right font-medium">Expo.</th>
                      <th className="py-2 px-2 text-right font-medium">Visual.</th>
                      <th className="py-2 px-2 text-right font-medium">Cons.</th>
                      <th className="py-2 px-2 text-right font-medium">Vis.</th>
                      <th className="py-2 px-2 text-right font-medium">Reun.</th>
                      <th className="py-2 px-2 text-right font-medium">Ofer.</th>
                      <th className="py-2 px-2 text-right font-medium">Vent.</th>
                      <th className="py-2 px-2 text-right font-medium">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
                    {filteredRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-neutral-50">
                        <td className="py-2 px-2">{formatShortDate(r.date)}</td>
                        <td className="py-2 px-2 font-sans text-neutral-900">
                          {projectMap.get(r.projectId)?.name}
                        </td>
                        <td className="py-2 px-2 font-sans text-neutral-700">
                          {r.channel}
                          {r.portalName ? ` · ${r.portalName}` : ''}
                        </td>
                        <td className="py-2 px-2 font-sans text-neutral-700">
                          {r.sellerName ?? 'Sin asignar'}
                        </td>
                        <td className="py-2 px-2 text-right">{r.exposicion ?? '—'}</td>
                        <td className="py-2 px-2 text-right">{r.visualizaciones ?? '—'}</td>
                        <td className="py-2 px-2 text-right">{r.consultas ?? '—'}</td>
                        <td className="py-2 px-2 text-right">{r.visitas ?? '—'}</td>
                        <td className="py-2 px-2 text-right">{r.reuniones ?? '—'}</td>
                        <td className="py-2 px-2 text-right">{r.ofertas ?? '—'}</td>
                        <td className="py-2 px-2 text-right text-emerald-700 font-semibold">
                          {r.ventas ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {canEdit || isAdmin ? (
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => startEditRecord(r)}
                                  className="p-1 text-neutral-400 hover:text-neutral-900"
                                  aria-label="Editar registro"
                                  title="Editar registro"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ kind: 'record', item: r })}
                                  className="p-1 text-neutral-400 hover:text-red-700"
                                  aria-label="Eliminar registro"
                                  title="Eliminar registro"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'opportunity'
            ? 'Confirmar eliminación de oportunidad'
            : 'Confirmar eliminación de registro comercial'
        }
        description={
          deleteTarget?.kind === 'opportunity'
            ? '¿Seguro que deseas eliminar esta oportunidad del embudo comercial?'
            : '¿Seguro que deseas eliminar este registro diario de métricas comerciales?'
        }
        detail={
          deleteTarget?.kind === 'opportunity'
            ? `${deleteTarget.item.code} · ${deleteTarget.item.title}`
            : deleteTarget?.kind === 'record'
              ? `${formatShortDate(deleteTarget.item.date)} · ${projectMap.get(deleteTarget.item.projectId)?.name ?? deleteTarget.item.projectId} (${deleteTarget.item.channel})`
              : undefined
        }
        confirmLabel="Eliminar"
        confirming={deletingTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeletingTarget(true);
          try {
            if (deleteTarget.kind === 'opportunity') {
              await deleteOpportunity(deleteTarget.item.id);
            } else {
              await deleteCommercialRecord(deleteTarget.item.id);
            }
            setDeleteTarget(null);
            showSuccess('Registro eliminado correctamente.');
          } catch (err) {
            showError(formatToastError(err, 'No fue posible guardar los cambios.'));
          } finally {
            setDeletingTarget(false);
          }
        }}
      />
    </div>
  );
};
