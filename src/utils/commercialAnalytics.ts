import {
  CommercialChannelRecord,
  CommercialOpportunity,
  FunnelStageKey,
  FunnelStageProbabilities,
  OpportunityStage,
  Project,
  ProjectInventoryRecord,
  ReportFilterState,
  WeekBucket,
} from '../types/roadmap';
import { findWeekIdForDate, formatDayMonth } from './calculations';

export const FUNNEL_STAGES: { key: FunnelStageKey; label: string; shortLabel: string }[] = [
  { key: 'exposicion', label: 'Exposición', shortLabel: 'Exposición' },
  { key: 'visualizaciones', label: 'Visualizaciones', shortLabel: 'Visualiz.' },
  { key: 'consultas', label: 'Consultas recibidas', shortLabel: 'Consultas' },
  { key: 'visitas', label: 'Visitas concretadas', shortLabel: 'Visitas' },
  { key: 'reuniones', label: 'Reuniones realizadas', shortLabel: 'Reuniones' },
  { key: 'ofertas', label: 'Ofertas recibidas', shortLabel: 'Ofertas' },
  { key: 'ventas', label: 'Ventas concretadas', shortLabel: 'Ventas' },
];

export const OPPORTUNITY_STAGES: OpportunityStage[] = [
  'Consulta activa',
  'En seguimiento',
  'Visita realizada',
  'Reunión realizada',
  'Oferta recibida',
  'Próxima a concretarse',
  'Venta concretada',
];

export type NullableMetricTotals = Record<FunnelStageKey, number | null>;

export function sumNullableMetric(
  records: CommercialChannelRecord[],
  key: FunnelStageKey
): number | null {
  let hasData = false;
  let total = 0;
  for (const r of records) {
    const val = r[key];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      hasData = true;
      total += val;
    }
  }
  return hasData ? total : null;
}

export function aggregateFunnelTotals(
  records: CommercialChannelRecord[]
): NullableMetricTotals {
  return {
    exposicion: sumNullableMetric(records, 'exposicion'),
    visualizaciones: sumNullableMetric(records, 'visualizaciones'),
    consultas: sumNullableMetric(records, 'consultas'),
    visitas: sumNullableMetric(records, 'visitas'),
    reuniones: sumNullableMetric(records, 'reuniones'),
    ofertas: sumNullableMetric(records, 'ofertas'),
    ventas: sumNullableMetric(records, 'ventas'),
  };
}

export function computeConversionRate(
  numerator: number | null,
  denominator: number | null
): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function formatMetricValue(val: number | null): string {
  if (val === null) return 'Sin información';
  return val.toLocaleString('es-AR');
}

export function formatPercentValue(val: number | null): string {
  if (val === null) return 'Sin información';
  return `${val}%`;
}

export function filterCommercialRecords(
  records: CommercialChannelRecord[],
  filters: ReportFilterState,
  weeks: WeekBucket[]
): CommercialChannelRecord[] {
  return records.filter((r) => {
    if (filters.projectId !== 'ALL' && r.projectId !== filters.projectId) return false;
    if (filters.areaId !== 'ALL' && r.areaId !== filters.areaId) return false;
    if (filters.channel !== 'ALL' && r.channel !== filters.channel) return false;
    if (filters.portalName !== 'ALL' && (r.portalName ?? '') !== filters.portalName) return false;
    if (filters.campaignName !== 'ALL' && (r.campaignName ?? '') !== filters.campaignName)
      return false;

    if (filters.sellerName === 'UNASSIGNED') {
      if (r.sellerName && r.sellerName.trim() !== '') return false;
    } else if (filters.sellerName !== 'ALL') {
      if ((r.sellerName ?? '') !== filters.sellerName) return false;
    }

    if (filters.periodMode === 'weekly' && filters.selectedWeekId !== 'ALL') {
      const wId = findWeekIdForDate(r.date, weeks);
      if (wId !== filters.selectedWeekId) return false;
    } else if (filters.periodMode === 'monthly' && filters.selectedMonth !== 'ALL') {
      if (!r.date.startsWith(filters.selectedMonth)) return false;
    } else if (filters.periodMode === 'custom') {
      if (filters.customStart && r.date < filters.customStart) return false;
      if (filters.customEnd && r.date > filters.customEnd) return false;
    }

    return true;
  });
}

export function filterOpportunities(
  opportunities: CommercialOpportunity[],
  filters: ReportFilterState,
  weeks: WeekBucket[]
): CommercialOpportunity[] {
  return opportunities.filter((op) => {
    if (filters.projectId !== 'ALL' && op.projectId !== filters.projectId) return false;
    if (filters.areaId !== 'ALL' && op.areaId !== filters.areaId) return false;
    if (filters.channel !== 'ALL' && op.channel !== filters.channel) return false;
    if (filters.portalName !== 'ALL' && (op.portalName ?? '') !== filters.portalName) return false;
    if (filters.campaignName !== 'ALL' && (op.campaignName ?? '') !== filters.campaignName)
      return false;

    if (filters.sellerName === 'UNASSIGNED') {
      if (op.sellerName && op.sellerName.trim() !== '') return false;
    } else if (filters.sellerName !== 'ALL') {
      if ((op.sellerName ?? '') !== filters.sellerName) return false;
    }

    const refDate = op.updatedAt || op.createdAt;
    if (filters.periodMode === 'weekly' && filters.selectedWeekId !== 'ALL') {
      if (findWeekIdForDate(refDate, weeks) !== filters.selectedWeekId) return false;
    } else if (filters.periodMode === 'monthly' && filters.selectedMonth !== 'ALL') {
      if (!refDate.startsWith(filters.selectedMonth)) return false;
    } else if (filters.periodMode === 'custom') {
      if (filters.customStart && refDate < filters.customStart) return false;
      if (filters.customEnd && refDate > filters.customEnd) return false;
    }

    return true;
  });
}

export interface FunnelStepSummary {
  key: FunnelStageKey;
  label: string;
  shortLabel: string;
  count: number | null;
  stepConversionPct: number | null;
  dropoffCount: number | null;
}

export function buildFunnelSummary(totals: NullableMetricTotals): {
  steps: FunnelStepSummary[];
  totalConversionPct: number | null;
  biggestDropoffStage: string | null;
} {
  let biggestDrop = -1;
  let biggestDropLabel: string | null = null;

  const steps: FunnelStepSummary[] = FUNNEL_STAGES.map((stage, idx) => {
    const count = totals[stage.key];
    if (idx === 0) {
      return {
        ...stage,
        count,
        stepConversionPct: null,
        dropoffCount: null,
      };
    }

    const prevKey = FUNNEL_STAGES[idx - 1].key;
    const prevCount = totals[prevKey];
    const stepConversionPct = computeConversionRate(count, prevCount);
    const dropoffCount =
      count !== null && prevCount !== null ? Math.max(0, prevCount - count) : null;

    if (dropoffCount !== null && dropoffCount > biggestDrop) {
      biggestDrop = dropoffCount;
      biggestDropLabel = `${FUNNEL_STAGES[idx - 1].shortLabel} → ${stage.shortLabel}`;
    }

    return {
      ...stage,
      count,
      stepConversionPct,
      dropoffCount,
    };
  });

  const totalConversionPct = computeConversionRate(totals.ventas, totals.exposicion);

  return {
    steps,
    totalConversionPct,
    biggestDropoffStage: biggestDrop > 0 ? biggestDropLabel : null,
  };
}

export interface TimeSeriesPoint {
  bucketId: string;
  label: string;
  totals: NullableMetricTotals;
}

export function buildTimeSeries(
  records: CommercialChannelRecord[],
  weeks: WeekBucket[],
  granularity: 'weekly' | 'monthly'
): TimeSeriesPoint[] {
  if (granularity === 'monthly') {
    const months = [
      { id: '2026-12', label: 'Dic 2026' },
      { id: '2027-01', label: 'Ene 2027' },
      { id: '2027-02', label: 'Feb 2027' },
      { id: '2027-03', label: 'Mar 2027' },
    ];
    return months.map((m) => ({
      bucketId: m.id,
      label: m.label,
      totals: aggregateFunnelTotals(records.filter((r) => r.date.startsWith(m.id))),
    }));
  }

  return weeks.map((w) => ({
    bucketId: w.id,
    label: `S${String(w.weekNumber).padStart(2, '0')} (${formatDayMonth(w.startDate)})`,
    totals: aggregateFunnelTotals(
      records.filter((r) => r.date >= w.startDate && r.date <= w.endDate)
    ),
  }));
}

export interface DimensionComparisonRow {
  id: string;
  label: string;
  totals: NullableMetricTotals;
  entryRatePct: number | null; // visualizaciones / exposiciones
  queryPerViewPct: number | null; // consultas / visualizaciones
  queryToVisitPct: number | null;
  visitToMeetingPct: number | null;
  meetingToOfferPct: number | null;
  offerToSalePct: number | null;
  reunionToQueryPct: number | null;
  offerToQueryPct: number | null;
  queryToSalePct: number | null;
  commercialActivityCount: number | null; // visitas + reuniones + ofertas
}

export function buildDimensionComparison(
  records: CommercialChannelRecord[],
  groupBy: 'project' | 'channel' | 'seller' | 'portal',
  projects: Project[]
): DimensionComparisonRow[] {
  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const buckets = new Map<string, { label: string; rows: CommercialChannelRecord[] }>();

  if (groupBy === 'project') {
    for (const p of projects) {
      buckets.set(p.id, { label: p.name, rows: [] });
    }
  }

  for (const r of records) {
    let key = '';
    let label = '';
    if (groupBy === 'project') {
      key = r.projectId;
      label = projectMap.get(r.projectId) ?? r.projectId;
    } else if (groupBy === 'channel') {
      key = r.channel;
      label = r.channel;
    } else if (groupBy === 'seller') {
      key = r.sellerName?.trim() || 'Sin asignar';
      label = key;
    } else {
      key = r.portalName?.trim() || 'Sin portal especificado';
      label = key;
    }

    const existing = buckets.get(key) ?? { label, rows: [] };
    existing.rows.push(r);
    buckets.set(key, existing);
  }

  return Array.from(buckets.entries()).map(([id, data]) => {
    const totals = aggregateFunnelTotals(data.rows);
    const hasActivity =
      totals.visitas !== null || totals.reuniones !== null || totals.ofertas !== null;
    const commercialActivityCount = hasActivity
      ? (totals.visitas ?? 0) + (totals.reuniones ?? 0) + (totals.ofertas ?? 0)
      : null;

    return {
      id,
      label: data.label,
      totals,
      entryRatePct: computeConversionRate(totals.visualizaciones, totals.exposicion),
      queryPerViewPct: computeConversionRate(totals.consultas, totals.visualizaciones),
      queryToVisitPct: computeConversionRate(totals.visitas, totals.consultas),
      visitToMeetingPct: computeConversionRate(totals.reuniones, totals.visitas),
      meetingToOfferPct: computeConversionRate(totals.ofertas, totals.reuniones),
      offerToSalePct: computeConversionRate(totals.ventas, totals.ofertas),
      reunionToQueryPct: computeConversionRate(totals.reuniones, totals.consultas),
      offerToQueryPct: computeConversionRate(totals.ofertas, totals.consultas),
      queryToSalePct: computeConversionRate(totals.ventas, totals.consultas),
      commercialActivityCount,
    };
  });
}

export function computeRelativeDeltaPct(
  current: number | null,
  previous: number | null
): number | null {
  if (current === null || previous === null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computeMetricRatesForTotals(totals: NullableMetricTotals): {
  entryRatePct: number | null;
  queryPerViewPct: number | null;
  queryToVisitPct: number | null;
  visitToMeetingPct: number | null;
  meetingToOfferPct: number | null;
  offerToSalePct: number | null;
  reunionToQueryPct: number | null;
  offerToQueryPct: number | null;
  queryToSalePct: number | null;
  commercialActivityCount: number | null;
} {
  const hasActivity =
    totals.visitas !== null || totals.reuniones !== null || totals.ofertas !== null;
  return {
    entryRatePct: computeConversionRate(totals.visualizaciones, totals.exposicion),
    queryPerViewPct: computeConversionRate(totals.consultas, totals.visualizaciones),
    queryToVisitPct: computeConversionRate(totals.visitas, totals.consultas),
    visitToMeetingPct: computeConversionRate(totals.reuniones, totals.visitas),
    meetingToOfferPct: computeConversionRate(totals.ofertas, totals.reuniones),
    offerToSalePct: computeConversionRate(totals.ventas, totals.ofertas),
    reunionToQueryPct: computeConversionRate(totals.reuniones, totals.consultas),
    offerToQueryPct: computeConversionRate(totals.ofertas, totals.consultas),
    queryToSalePct: computeConversionRate(totals.ventas, totals.consultas),
    commercialActivityCount: hasActivity
      ? (totals.visitas ?? 0) + (totals.reuniones ?? 0) + (totals.ofertas ?? 0)
      : null,
  };
}

export interface StageDropoffAnalysis {
  commercialBiggestDropLabel: string | null;
  commercialBiggestDropCount: number | null;
  commercialBiggestDropConvPct: number | null;
  commercialLowestConvLabel: string | null;
  commercialLowestConvPct: number | null;
  digitalBiggestDropLabel: string | null;
  digitalBiggestDropCount: number | null;
  digitalBiggestDropConvPct: number | null;
  stageRows: {
    transition: string;
    category: 'Digital' | 'Comercial';
    fromCount: number | null;
    toCount: number | null;
    lostCount: number | null;
    conversionPct: number | null;
    lossPct: number | null;
  }[];
}

export function analyzeStageDropoffs(totals: NullableMetricTotals): StageDropoffAnalysis {
  const stageRows: StageDropoffAnalysis['stageRows'] = [];
  let commercialBiggestDropLabel: string | null = null;
  let commercialBiggestDropCount: number | null = null;
  let commercialBiggestDropConvPct: number | null = null;

  let commercialLowestConvLabel: string | null = null;
  let commercialLowestConvPct: number | null = null;

  let digitalBiggestDropLabel: string | null = null;
  let digitalBiggestDropCount: number | null = null;
  let digitalBiggestDropConvPct: number | null = null;

  for (let i = 1; i < FUNNEL_STAGES.length; i++) {
    const prev = FUNNEL_STAGES[i - 1];
    const curr = FUNNEL_STAGES[i];
    const fromCount = totals[prev.key];
    const toCount = totals[curr.key];
    const transition = `${prev.shortLabel} → ${curr.shortLabel}`;
    const category: 'Digital' | 'Comercial' = i <= 2 ? 'Digital' : 'Comercial';
    const conversionPct = computeConversionRate(toCount, fromCount);
    const lostCount =
      fromCount !== null && toCount !== null ? Math.max(0, fromCount - toCount) : null;
    const lossPct =
      conversionPct !== null ? Math.round((100 - conversionPct) * 10) / 10 : null;

    stageRows.push({
      transition,
      category,
      fromCount,
      toCount,
      lostCount,
      conversionPct,
      lossPct,
    });

    if (category === 'Comercial') {
      if (lostCount !== null && (commercialBiggestDropCount === null || lostCount > commercialBiggestDropCount)) {
        commercialBiggestDropCount = lostCount;
        commercialBiggestDropLabel = transition;
        commercialBiggestDropConvPct = conversionPct;
      }
      if (conversionPct !== null && (commercialLowestConvPct === null || conversionPct < commercialLowestConvPct)) {
        commercialLowestConvPct = conversionPct;
        commercialLowestConvLabel = transition;
      }
    } else if (
      lostCount !== null &&
      (digitalBiggestDropCount === null || lostCount > digitalBiggestDropCount)
    ) {
      digitalBiggestDropCount = lostCount;
      digitalBiggestDropLabel = transition;
      digitalBiggestDropConvPct = conversionPct;
    }
  }

  return {
    commercialBiggestDropLabel,
    commercialBiggestDropCount,
    commercialBiggestDropConvPct,
    commercialLowestConvLabel,
    commercialLowestConvPct,
    digitalBiggestDropLabel,
    digitalBiggestDropCount,
    digitalBiggestDropConvPct,
    stageRows,
  };
}

export interface ComparativeDiagnostics {
  topExposureProject: {
    headline: string;
    detail: string;
  };
  topQueriesProject: {
    headline: string;
    detail: string;
  };
  bestConversionChannel: {
    headline: string;
    detail: string;
  };
  stageDropoff: {
    headline: string;
    detail: string;
  };
  topPotentialProject: {
    headline: string;
    detail: string;
  };
  sellerPerformance: {
    headline: string;
    detail: string;
  };
}

export function analyzeComparativeDiagnostics(
  byProject: DimensionComparisonRow[],
  byChannel: DimensionComparisonRow[],
  bySeller: DimensionComparisonRow[],
  funnelTotals: NullableMetricTotals,
  potentialSummary: SalesPotentialSummary
): ComparativeDiagnostics {
  // 1. Mayor exposición por proyecto
  const expoProjects = [...byProject]
    .filter((p) => p.totals.exposicion !== null)
    .sort((a, b) => (b.totals.exposicion ?? 0) - (a.totals.exposicion ?? 0));
  const topExpo = expoProjects[0];
  const topExposureProject = topExpo
    ? {
        headline: `${topExpo.label} (${formatMetricValue(topExpo.totals.exposicion)} exposiciones)`,
        detail: `Visualizaciones: ${formatMetricValue(topExpo.totals.visualizaciones)} · Tasa de ingreso: ${formatPercentValue(topExpo.entryRatePct)}`,
      }
    : {
        headline: 'Sin información',
        detail: 'Sin registros de exposición cargados para los filtros vigentes.',
      };

  // 2. Mayor cantidad de consultas + análisis de calidad y conversión
  const queryProjects = [...byProject]
    .filter((p) => p.totals.consultas !== null)
    .sort((a, b) => (b.totals.consultas ?? 0) - (a.totals.consultas ?? 0));
  const topQueryProj = queryProjects[0];
  const bestQualityQueryProj = [...byProject]
    .filter((p) => (p.totals.consultas ?? 0) > 0 && (p.queryToSalePct !== null || p.queryToVisitPct !== null))
    .sort((a, b) => {
      const scoreA = (a.queryToSalePct ?? -1) * 1000 + (a.queryToVisitPct ?? -1);
      const scoreB = (b.queryToSalePct ?? -1) * 1000 + (b.queryToVisitPct ?? -1);
      return scoreB - scoreA;
    })[0];

  const topQueriesProject = topQueryProj
    ? {
        headline: `${topQueryProj.label} (${formatMetricValue(topQueryProj.totals.consultas)} consultas)`,
        detail:
          bestQualityQueryProj && bestQualityQueryProj.id !== topQueryProj.id
            ? `Visita/Cons.: ${formatPercentValue(topQueryProj.queryToVisitPct)} · Venta/Cons.: ${formatPercentValue(topQueryProj.queryToSalePct)}. Mejor conversión de consultas: ${bestQualityQueryProj.label} (${formatPercentValue(bestQualityQueryProj.queryToSalePct ?? bestQualityQueryProj.queryToVisitPct)}).`
            : `Calidad: Visita/Consulta ${formatPercentValue(topQueryProj.queryToVisitPct)} · Oferta/Consulta ${formatPercentValue(topQueryProj.offerToQueryPct)} · Venta/Consulta ${formatPercentValue(topQueryProj.queryToSalePct)}.`,
      }
    : {
        headline: 'Sin información',
        detail: 'Sin consultas registradas para evaluar volumen y calidad.',
      };

  // 3. Canales que convierten mejor (contraste volumen vs conversión)
  const channelsWithConv = [...byChannel]
    .filter(
      (c) =>
        c.queryToSalePct !== null ||
        c.offerToQueryPct !== null ||
        c.queryToVisitPct !== null
    )
    .sort((a, b) => {
      const primaryA = a.queryToSalePct ?? -1;
      const primaryB = b.queryToSalePct ?? -1;
      if (primaryB !== primaryA) return primaryB - primaryA;
      const secondaryA = a.offerToQueryPct ?? a.queryToVisitPct ?? -1;
      const secondaryB = b.offerToQueryPct ?? b.queryToVisitPct ?? -1;
      return secondaryB - secondaryA;
    });
  const topConvChannel = channelsWithConv[0];
  const topVolChannel = [...byChannel]
    .filter((c) => c.totals.consultas !== null)
    .sort((a, b) => (b.totals.consultas ?? 0) - (a.totals.consultas ?? 0))[0];

  const bestConversionChannel = topConvChannel
    ? {
        headline: `${topConvChannel.label} (${
          topConvChannel.queryToSalePct !== null
            ? `${topConvChannel.queryToSalePct}% Venta/Consulta`
            : topConvChannel.offerToQueryPct !== null
              ? `${topConvChannel.offerToQueryPct}% Oferta/Consulta`
              : `${topConvChannel.queryToVisitPct}% Visita/Consulta`
        })`,
        detail:
          topVolChannel && topVolChannel.id !== topConvChannel.id
            ? `Visita/Cons.: ${formatPercentValue(topConvChannel.queryToVisitPct)}. Nota: ${topVolChannel.label} aporta más consultas (${formatMetricValue(topVolChannel.totals.consultas)}), pero con menor tasa de cierre (${formatPercentValue(topVolChannel.queryToSalePct ?? topVolChannel.queryToVisitPct)}).`
            : `Consultas: ${formatMetricValue(topConvChannel.totals.consultas)} · Visita/Consulta: ${formatPercentValue(topConvChannel.queryToVisitPct)} · Ventas: ${formatMetricValue(topConvChannel.totals.ventas)}.`,
      }
    : {
        headline: 'Sin información',
        detail: 'Faltan métricas de consultas junto con visitas, ofertas o ventas por canal.',
      };

  // 4. Etapa donde se pierden más oportunidades (separando embudo comercial vs digital)
  const dropoff = analyzeStageDropoffs(funnelTotals);
  let stageDropoff: ComparativeDiagnostics['stageDropoff'];
  if (dropoff.commercialBiggestDropLabel && dropoff.commercialBiggestDropCount !== null) {
    const lowConvNote =
      dropoff.commercialLowestConvLabel &&
      dropoff.commercialLowestConvLabel !== dropoff.commercialBiggestDropLabel
        ? ` · Menor conversión comercial: ${dropoff.commercialLowestConvLabel} (${formatPercentValue(dropoff.commercialLowestConvPct)})`
        : '';
    const digitalNote = dropoff.digitalBiggestDropLabel
      ? ` · En alcance digital: ${dropoff.digitalBiggestDropLabel} (-${formatMetricValue(dropoff.digitalBiggestDropCount)})`
      : '';
    stageDropoff = {
      headline: `${dropoff.commercialBiggestDropLabel} (-${formatMetricValue(dropoff.commercialBiggestDropCount)} oportunidades)`,
      detail: `Conversión en ese tramo: ${formatPercentValue(dropoff.commercialBiggestDropConvPct)}${lowConvNote}${digitalNote}`,
    };
  } else if (dropoff.digitalBiggestDropLabel && dropoff.digitalBiggestDropCount !== null) {
    stageDropoff = {
      headline: `${dropoff.digitalBiggestDropLabel} (-${formatMetricValue(dropoff.digitalBiggestDropCount)})`,
      detail: `Conversión en tramo digital: ${formatPercentValue(dropoff.digitalBiggestDropConvPct)}. Sin datos suficientes en etapas comerciales posteriores.`,
    };
  } else {
    stageDropoff = {
      headline: 'Sin información',
      detail: 'No hay suficientes etapas consecutivas con datos para detectar pérdidas.',
    };
  }

  // 5. Proyectos con mayor potencial de venta
  const weightedProjects = [...potentialSummary.byProject]
    .filter((p) => p.weightedPotentialUnits !== null)
    .sort((a, b) => (b.weightedPotentialUnits ?? 0) - (a.weightedPotentialUnits ?? 0));
  const activePipelineProjects = [...potentialSummary.byProject]
    .filter((p) => p.activePipelineCount > 0)
    .sort((a, b) => b.activePipelineCount - a.activePipelineCount);

  let topPotentialProject: ComparativeDiagnostics['topPotentialProject'];
  if (weightedProjects[0]) {
    const p = weightedProjects[0];
    topPotentialProject = {
      headline: `${p.projectName} (${p.weightedPotentialUnits} u. ponderadas)`,
      detail: `Cartera abierta: ${p.activePipelineCount} oportunidades · Ventas cerradas en cartera: ${p.confirmedSales}.`,
    };
  } else if (activePipelineProjects[0]) {
    const p = activePipelineProjects[0];
    topPotentialProject = {
      headline: `${p.projectName} (${p.activePipelineCount} oportunidades activas)`,
      detail:
        'Unidades ponderadas: Sin información (configurar % de probabilidad por etapa para ponderar).',
    };
  } else {
    topPotentialProject = {
      headline: 'Sin información',
      detail: 'Sin oportunidades activas ni probabilidades de etapa registradas.',
    };
  }

  // 6. Vendedores con mayor actividad y mejores resultados
  const namedSellers = bySeller.filter(
    (s) =>
      s.commercialActivityCount !== null ||
      s.totals.ventas !== null ||
      s.totals.consultas !== null
  );
  const topActivitySeller = [...namedSellers]
    .filter((s) => s.commercialActivityCount !== null)
    .sort((a, b) => (b.commercialActivityCount ?? 0) - (a.commercialActivityCount ?? 0))[0];
  const topResultSeller = [...namedSellers]
    .filter((s) => s.totals.ventas !== null || s.queryToSalePct !== null || s.queryToVisitPct !== null)
    .sort((a, b) => {
      const salesDiff = (b.totals.ventas ?? -1) - (a.totals.ventas ?? -1);
      if (salesDiff !== 0) return salesDiff;
      return (b.queryToSalePct ?? b.queryToVisitPct ?? -1) - (a.queryToSalePct ?? a.queryToVisitPct ?? -1);
    })[0];

  let sellerPerformance: ComparativeDiagnostics['sellerPerformance'];
  if (!topActivitySeller && !topResultSeller) {
    sellerPerformance = {
      headline: 'Sin información',
      detail: 'Todavía no hay métricas comerciales atribuidas por vendedor.',
    };
  } else if (topActivitySeller && topResultSeller && topActivitySeller.id === topResultSeller.id) {
    sellerPerformance = {
      headline: `${topActivitySeller.label} (Actividad: ${formatMetricValue(topActivitySeller.commercialActivityCount)} · Ventas: ${formatMetricValue(topActivitySeller.totals.ventas)})`,
      detail: `Visitas: ${formatMetricValue(topActivitySeller.totals.visitas)} · Reuniones: ${formatMetricValue(topActivitySeller.totals.reuniones)} · Ofertas: ${formatMetricValue(topActivitySeller.totals.ofertas)} · Venta/Consulta: ${formatPercentValue(topActivitySeller.queryToSalePct)}.`,
    };
  } else {
    const actText = topActivitySeller
      ? `Mayor actividad: ${topActivitySeller.label} (${formatMetricValue(topActivitySeller.commercialActivityCount)} gestiones)`
      : 'Mayor actividad: Sin información';
    const resText = topResultSeller
      ? `Mejores resultados: ${topResultSeller.label} (${formatMetricValue(topResultSeller.totals.ventas)} ventas · Venta/Cons.: ${formatPercentValue(topResultSeller.queryToSalePct)})`
      : 'Mejores resultados: Sin información';
    sellerPerformance = {
      headline: actText,
      detail: resText,
    };
  }

  return {
    topExposureProject,
    topQueriesProject,
    bestConversionChannel,
    stageDropoff,
    topPotentialProject,
    sellerPerformance,
  };
}

export function buildPreviousPeriodPair(
  series: TimeSeriesPoint[],
  selectedBucketId?: string
): { current: TimeSeriesPoint | null; previous: TimeSeriesPoint | null } {
  if (series.length === 0) return { current: null, previous: null };

  let targetIdx = -1;
  if (selectedBucketId) {
    targetIdx = series.findIndex((pt) => pt.bucketId === selectedBucketId);
  }

  if (targetIdx === -1) {
    // Último período con al menos un dato cargado; si ninguno tiene datos, tomar el segundo período disponible
    for (let i = series.length - 1; i >= 0; i--) {
      const t = series[i].totals;
      const hasAny = Object.values(t).some((v) => v !== null);
      if (hasAny) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      targetIdx = series.length > 1 ? 1 : 0;
    }
  }

  return {
    current: series[targetIdx] ?? null,
    previous: targetIdx > 0 ? series[targetIdx - 1] : null,
  };
}

export interface SalesPotentialSummary {
  activeQueriesCount: number;
  inFollowUpCount: number;
  meetingsStageCount: number;
  offersInNegotiationCount: number;
  nearClosingCount: number;
  confirmedSalesCount: number;
  weightedPotentialUnits: number | null; // null si faltan probabilidades configuradas
  weightedPotentialAmountUSD: number | null;
  weightedPotentialAmountARS: number | null;
  missingProbabilitiesCount: number;
  byProject: {
    projectId: string;
    projectName: string;
    activePipelineCount: number;
    confirmedSales: number;
    weightedPotentialUnits: number | null;
    inventory: ProjectInventoryRecord | null;
  }[];
}

export function calculateSalesPotential(
  opportunities: CommercialOpportunity[],
  stageProbabilities: FunnelStageProbabilities,
  projects: Project[],
  inventoryMap: Record<string, ProjectInventoryRecord>
): SalesPotentialSummary {
  const activeQueriesCount = opportunities.filter((o) => o.stage === 'Consulta activa').length;
  const inFollowUpCount = opportunities.filter(
    (o) => o.stage === 'En seguimiento' || o.stage === 'Visita realizada'
  ).length;
  const meetingsStageCount = opportunities.filter((o) => o.stage === 'Reunión realizada').length;
  const offersInNegotiationCount = opportunities.filter(
    (o) => o.offerStatus === 'En negociación' || o.stage === 'Oferta recibida'
  ).length;
  const nearClosingCount = opportunities.filter(
    (o) => o.stage === 'Próxima a concretarse'
  ).length;
  const confirmedSalesCount = opportunities.filter(
    (o) => o.stage === 'Venta concretada'
  ).length;

  const openOps = opportunities.filter(
    (o) => o.stage !== 'Venta concretada' && o.offerStatus !== 'Rechazada'
  );

  let hasAnyWeightedUnit = false;
  let weightedUnitsSum = 0;
  let missingProbabilitiesCount = 0;

  let hasUSD = false;
  let usdSum = 0;
  let hasARS = false;
  let arsSum = 0;

  for (const op of openOps) {
    const prob =
      op.customProbability !== null
        ? op.customProbability
        : stageProbabilities[op.stage as Exclude<OpportunityStage, 'Venta concretada'>];

    if (prob === null || prob === undefined) {
      missingProbabilitiesCount += 1;
      continue;
    }

    hasAnyWeightedUnit = true;
    const factor = Math.max(0, Math.min(100, prob)) / 100;
    weightedUnitsSum += factor;

    if (typeof op.estimatedValue === 'number' && op.estimatedValue > 0) {
      if (op.currency === 'USD') {
        hasUSD = true;
        usdSum += op.estimatedValue * factor;
      } else {
        hasARS = true;
        arsSum += op.estimatedValue * factor;
      }
    }
  }

  const byProject = projects.map((proj) => {
    const projOps = opportunities.filter((o) => o.projectId === proj.id);
    const projOpen = projOps.filter(
      (o) => o.stage !== 'Venta concretada' && o.offerStatus !== 'Rechazada'
    );
    let projHasWeighted = false;
    let projWeighted = 0;
    for (const op of projOpen) {
      const prob =
        op.customProbability !== null
          ? op.customProbability
          : stageProbabilities[op.stage as Exclude<OpportunityStage, 'Venta concretada'>];
      if (prob !== null && prob !== undefined) {
        projHasWeighted = true;
        projWeighted += Math.max(0, Math.min(100, prob)) / 100;
      }
    }

    return {
      projectId: proj.id,
      projectName: proj.name,
      activePipelineCount: projOpen.length,
      confirmedSales: projOps.filter((o) => o.stage === 'Venta concretada').length,
      weightedPotentialUnits: projHasWeighted ? Math.round(projWeighted * 100) / 100 : null,
      inventory: inventoryMap[proj.id] ?? null,
    };
  });

  return {
    activeQueriesCount,
    inFollowUpCount,
    meetingsStageCount,
    offersInNegotiationCount,
    nearClosingCount,
    confirmedSalesCount,
    weightedPotentialUnits: hasAnyWeightedUnit ? Math.round(weightedUnitsSum * 100) / 100 : null,
    weightedPotentialAmountUSD: hasUSD ? Math.round(usdSum) : null,
    weightedPotentialAmountARS: hasARS ? Math.round(arsSum) : null,
    missingProbabilitiesCount,
    byProject,
  };
}

export function downloadCSVFile(filename: string, headers: string[], rows: (string | number | null)[][]): void {
  const escapeCell = (cell: string | number | null) => {
    if (cell === null || cell === undefined) return '"Sin información"';
    const str = String(cell).replace(/"/g, '""');
    return `"${str}"`;
  };

  const lines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string): void {
  if (!svgEl) return;
  const serializer = new XMLSerializer();
  const source = serializer.serializeToString(svgEl);
  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadHtmlExecutiveReport(
  filename: string,
  title: string,
  subtitle: string,
  sections: { heading: string; rows: [string, string][] }[]
): void {
  const htmlSections = sections
    .map(
      (sec) => `
      <section style="margin-bottom:24px;">
        <h2 style="font-size:14px;border-bottom:1px solid #e5e5e5;padding-bottom:6px;margin-bottom:10px;color:#171717;">${sec.heading}</h2>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <tbody>
            ${sec.rows
              .map(
                ([k, v]) => `
              <tr>
                <td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;color:#525252;width:45%;">${k}</td>
                <td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;color:#171717;font-weight:600;text-align:right;">${v}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
    )
    .join('');

  const doc = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:32px auto;padding:0 20px;color:#171717;">
  <header style="border-bottom:2px solid #171717;padding-bottom:12px;margin-bottom:24px;">
    <div style="font-size:11px;color:#737373;">WGW DESARROLLOS · ROAD MAP</div>
    <h1 style="font-size:20px;margin:4px 0;">${title}</h1>
    <div style="font-size:12px;color:#525252;">${subtitle}</div>
  </header>
  ${htmlSections}
  <footer style="margin-top:32px;font-size:11px;color:#737373;">
    Nota: Los valores indicados como "Sin información" corresponden a métricas aún no cargadas. El potencial de ventas es una estimación configurable y no representa ventas confirmadas.
  </footer>
</body>
</html>`;

  const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
