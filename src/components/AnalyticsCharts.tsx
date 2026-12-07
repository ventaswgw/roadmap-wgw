import React, { useState } from 'react';
import {
  formatMetricValue,
  formatPercentValue,
  FunnelStepSummary,
} from '../utils/commercialAnalytics';

interface FunnelChartProps {
  steps: FunnelStepSummary[];
  totalConversionPct: number | null;
  biggestDropoffStage: string | null;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

export const CommercialFunnelChart: React.FC<FunnelChartProps> = ({
  steps,
  totalConversionPct,
  biggestDropoffStage,
  svgRef,
}) => {
  const numericCounts = steps
    .map((s) => s.count)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const maxVal = numericCounts.length > 0 ? Math.max(...numericCounts) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-neutral-600">
            Conversión total (Exposición → Venta):{' '}
            <strong className="font-mono tabular-nums text-neutral-900">
              {formatPercentValue(totalConversionPct)}
            </strong>
          </span>
          <span className="text-neutral-600">
            Mayor pérdida entre etapas:{' '}
            <strong className="text-neutral-900">
              {biggestDropoffStage ?? 'Sin información'}
            </strong>
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox="0 0 760 328"
          className="w-full min-w-[620px] h-auto"
          role="img"
          aria-label="Embudo comercial de 7 etapas"
        >
          <rect x="0" y="0" width="760" height="328" fill="#FFFFFF" />
          {steps.map((step, idx) => {
            const y = 12 + idx * 45;
            const hasVal = step.count !== null;
            const ratio =
              hasVal && maxVal > 0 ? Math.max(0.08, Math.min(1, step.count! / maxVal)) : 0;
            const barWidth = hasVal ? Math.round(ratio * 260) : 0;
            const centerX = 330;
            const barX = centerX - Math.round(barWidth / 2);

            const fillColor =
              idx === 6
                ? '#15803D'
                : idx >= 4
                  ? '#1E293B'
                  : idx >= 2
                    ? '#334155'
                    : '#475569';

            return (
              <g key={step.key}>
                {/* Etiqueta izquierda */}
                <text
                  x="12"
                  y={y + 21}
                  fontSize="12"
                  fontWeight="600"
                  fill="#171717"
                  fontFamily="DM Sans, system-ui, sans-serif"
                >
                  {idx + 1}. {step.label}
                </text>

                {/* Guía de fondo */}
                <rect
                  x="200"
                  y={y + 4}
                  width="260"
                  height="28"
                  rx="4"
                  fill="#F5F5F4"
                  stroke="#E5E5E5"
                  strokeWidth="1"
                />

                {/* Barra proporcional del embudo */}
                {hasVal && (
                  <rect
                    x={barX}
                    y={y + 4}
                    width={barWidth}
                    height="28"
                    rx="4"
                    fill={fillColor}
                  />
                )}

                {/* Valor numérico */}
                <text
                  x="476"
                  y={y + 22}
                  fontSize="12"
                  fontWeight="600"
                  fill={hasVal ? '#171717' : '#737373'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatMetricValue(step.count)}
                </text>

                {/* Conversión desde etapa previa y pérdida */}
                <text
                  x="600"
                  y={y + 16}
                  fontSize="11"
                  fill="#525252"
                  fontFamily="DM Sans, system-ui, sans-serif"
                >
                  {idx === 0
                    ? 'Base de alcance'
                    : `Conv: ${formatPercentValue(step.stepConversionPct)}`}
                </text>
                {idx > 0 && (
                  <text
                    x="600"
                    y={y + 30}
                    fontSize="10"
                    fill={step.dropoffCount !== null && step.dropoffCount > 0 ? '#B91C1C' : '#737373'}
                    fontFamily="DM Sans, system-ui, sans-serif"
                  >
                    {step.dropoffCount === null
                      ? 'Pérdida: Sin información'
                      : `Pérdida: -${step.dropoffCount.toLocaleString('es-AR')}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface LineSeries {
  label: string;
  color: string;
  values: (number | null)[];
}

interface TemporalLineChartProps {
  title: string;
  xLabels: string[];
  series: LineSeries[];
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

export const TemporalLineChart: React.FC<TemporalLineChartProps> = ({
  title,
  xLabels,
  series,
  svgRef,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const allValues = series
    .flatMap((s) => s.values)
    .filter((v): v is number => typeof v === 'number');

  if (allValues.length === 0) {
    return (
      <div className="border border-neutral-200 rounded-md p-6 text-center bg-neutral-50/50">
        <div className="text-xs font-medium text-neutral-800">{title}</div>
        <div className="text-xs text-neutral-500 mt-1">
          Sin información registrada para el período y filtros seleccionados.
        </div>
      </div>
    );
  }

  const maxVal = Math.max(...allValues, 1);
  const width = 680;
  const height = 220;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xForIndex = (i: number) =>
    xLabels.length <= 1 ? padL + plotW / 2 : padL + (i / (xLabels.length - 1)) * plotW;
  const yForVal = (v: number) => padT + plotH - (v / maxVal) * plotH;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-neutral-900">{title}</div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5 text-neutral-700">
              <span
                className="w-2.5 h-0.5 inline-block"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[480px] h-auto"
          role="img"
          aria-label={title}
        >
          <rect x="0" y="0" width={width} height={height} fill="#FFFFFF" />
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + plotH * (1 - t);
            const val = Math.round(maxVal * t);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#E5E5E5"
                  strokeWidth="1"
                />
                <text
                  x={padL - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#737373"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {series.map((s) => {
            const segments: string[] = [];
            let activeSegment = '';
            s.values.forEach((v, idx) => {
              if (v === null) {
                if (activeSegment) {
                  segments.push(activeSegment);
                  activeSegment = '';
                }
                return;
              }
              const x = xForIndex(idx);
              const y = yForVal(v);
              activeSegment += activeSegment ? ` L ${x} ${y}` : `M ${x} ${y}`;
            });
            if (activeSegment) segments.push(activeSegment);

            return (
              <g key={s.label}>
                {segments.map((d, si) => (
                  <path
                    key={si}
                    d={d}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {s.values.map((v, idx) => {
                  if (v === null) return null;
                  return (
                    <circle
                      key={idx}
                      cx={xForIndex(idx)}
                      cy={yForVal(v)}
                      r={hoverIdx === idx ? 4.5 : 3}
                      fill={s.color}
                    />
                  );
                })}
              </g>
            );
          })}

          {xLabels.map((lbl, idx) => {
            const showLabel =
              xLabels.length <= 8 || idx === 0 || idx === xLabels.length - 1 || idx % 3 === 0;
            const x = xForIndex(idx);
            return (
              <g key={lbl + idx}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#737373"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {lbl}
                  </text>
                )}
                <rect
                  x={x - Math.max(8, plotW / Math.max(1, xLabels.length) / 2)}
                  y={padT}
                  width={Math.max(16, plotW / Math.max(1, xLabels.length))}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {hoverIdx !== null && xLabels[hoverIdx] && (
        <div className="text-[11px] font-mono tabular-nums text-neutral-700 bg-neutral-50 border border-neutral-200 rounded px-3 py-1.5 flex flex-wrap gap-4">
          <span className="font-semibold text-neutral-900">{xLabels[hoverIdx]}</span>
          {series.map((s) => (
            <span key={s.label}>
              {s.label}: {formatMetricValue(s.values[hoverIdx] ?? null)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

interface BarItem {
  label: string;
  value: number | null;
  secondaryLabel?: string;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  items: BarItem[];
  barColor?: string;
}> = ({ title, items, barColor = '#1E293B' }) => {
  const numericVals = items
    .map((i) => i.value)
    .filter((v): v is number => typeof v === 'number');
  const maxVal = numericVals.length > 0 ? Math.max(...numericVals, 1) : 0;

  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold text-neutral-900">{title}</div>
      {items.length === 0 ? (
        <div className="text-xs text-neutral-500 py-4">Sin información</div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct =
              item.value !== null && maxVal > 0
                ? Math.max(item.value > 0 ? 3 : 0, Math.round((item.value / maxVal) * 100))
                : 0;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-neutral-800 truncate">{item.label}</span>
                  <span className="font-mono tabular-nums text-neutral-900 shrink-0">
                    {formatMetricValue(item.value)}
                    {item.secondaryLabel && (
                      <span className="text-neutral-500 ml-1.5 font-sans">
                        ({item.secondaryLabel})
                      </span>
                    )}
                  </span>
                </div>
                <div className="h-2 w-full bg-neutral-100 rounded-sm overflow-hidden">
                  {item.value !== null && (
                    <div
                      className="h-full transition-all duration-200"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface PairedComparisonRow {
  label: string;
  leftValue: number | null;
  rightValue: number | null;
  isPercent?: boolean;
}

export const PairedComparisonBarChart: React.FC<{
  title: string;
  leftLabel: string;
  rightLabel: string;
  rows: PairedComparisonRow[];
  svgRef?: React.RefObject<SVGSVGElement | null>;
}> = ({ title, leftLabel, rightLabel, rows, svgRef }) => {
  const hasAnyNumeric = rows.some((r) => r.leftValue !== null || r.rightValue !== null);

  if (!hasAnyNumeric) {
    return (
      <div className="border border-neutral-200 rounded-md p-6 text-center bg-neutral-50/50">
        <div className="text-xs font-medium text-neutral-800">{title}</div>
        <div className="text-xs text-neutral-500 mt-1">
          Sin información suficiente para graficar la comparativa entre ambos elementos.
        </div>
      </div>
    );
  }

  const rowHeight = 44;
  const headerHeight = 28;
  const height = headerHeight + rows.length * rowHeight + 10;
  const width = 720;
  const barAreaX = 185;
  const barAreaW = 350;

  const formatCell = (v: number | null, isPct?: boolean) =>
    isPct ? formatPercentValue(v) : formatMetricValue(v);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-neutral-900">{title}</div>
          <div className="text-[11px] text-neutral-500">
            Escala relativa por fila para comparar volumen y conversión en simultáneo
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-neutral-800 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs inline-block bg-slate-800" aria-hidden="true" />
            <span>{leftLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-neutral-600 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs inline-block bg-slate-400" aria-hidden="true" />
            <span>{rightLabel}</span>
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[560px] h-auto"
          role="img"
          aria-label={title}
        >
          <rect x="0" y="0" width={width} height={height} fill="#FFFFFF" />

          {/* Encabezado */}
          <text
            x="10"
            y="18"
            fontSize="10"
            fontWeight="600"
            fill="#737373"
            fontFamily="DM Sans, system-ui, sans-serif"
          >
            Métrica
          </text>
          <text
            x={barAreaX}
            y="18"
            fontSize="10"
            fontWeight="600"
            fill="#737373"
            fontFamily="DM Sans, system-ui, sans-serif"
          >
            Comparativa visual
          </text>
          <text
            x={width - 10}
            y="18"
            textAnchor="end"
            fontSize="10"
            fontWeight="600"
            fill="#737373"
            fontFamily="DM Sans, system-ui, sans-serif"
          >
            Valores (A / B)
          </text>
          <line x1="8" y1="24" x2={width - 8} y2="24" stroke="#E5E5E5" strokeWidth="1" />

          {rows.map((row, idx) => {
            const y = headerHeight + idx * rowHeight;
            const maxInRow = Math.max(row.leftValue ?? 0, row.rightValue ?? 0, row.isPercent ? 1 : 0);
            const leftW =
              row.leftValue !== null && maxInRow > 0
                ? Math.max(row.leftValue > 0 ? 6 : 0, Math.round((row.leftValue / maxInRow) * barAreaW))
                : 0;
            const rightW =
              row.rightValue !== null && maxInRow > 0
                ? Math.max(row.rightValue > 0 ? 6 : 0, Math.round((row.rightValue / maxInRow) * barAreaW))
                : 0;

            return (
              <g key={row.label}>
                <text
                  x="10"
                  y={y + 22}
                  fontSize="11.5"
                  fontWeight="500"
                  fill="#171717"
                  fontFamily="DM Sans, system-ui, sans-serif"
                >
                  {row.label}
                </text>

                {/* Fondo barras */}
                <rect x={barAreaX} y={y + 7} width={barAreaW} height="10" rx="2" fill="#F5F5F4" />
                <rect x={barAreaX} y={y + 21} width={barAreaW} height="10" rx="2" fill="#F5F5F4" />

                {/* Barra A */}
                {row.leftValue !== null && (
                  <rect x={barAreaX} y={y + 7} width={leftW} height="10" rx="2" fill="#1E293B" />
                )}

                {/* Barra B */}
                {row.rightValue !== null && (
                  <rect x={barAreaX} y={y + 21} width={rightW} height="10" rx="2" fill="#94A3B8" />
                )}

                {/* Valores a la derecha */}
                <text
                  x={width - 10}
                  y={y + 15}
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight="600"
                  fill={row.leftValue !== null ? '#1E293B' : '#A3A3A3'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatCell(row.leftValue, row.isPercent)}
                </text>
                <text
                  x={width - 10}
                  y={y + 30}
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight="500"
                  fill={row.rightValue !== null ? '#64748B' : '#A3A3A3'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatCell(row.rightValue, row.isPercent)}
                </text>

                <line
                  x1="8"
                  y1={y + rowHeight - 2}
                  x2={width - 8}
                  y2={y + rowHeight - 2}
                  stroke="#F5F5F4"
                  strokeWidth="1"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
