import React from 'react';
import { ArrowRight, CalendarRange, Layers, Wallet } from 'lucide-react';
import { useRoadMap } from '../context/RoadMapContext';
import { ModuleId } from '../types/roadmap';

interface UpcomingStageViewProps {
  module: Extract<ModuleId, 'cronograma' | 'presupuestos'>;
}

export const UpcomingStageView: React.FC<UpcomingStageViewProps> = ({ module }) => {
  const { setActiveModule, setIsDataModelOpen, dataset } = useRoadMap();

  const configs = {
    cronograma: {
      icon: CalendarRange,
      stage: 'Etapa 3 · Cronograma, hitos y alertas',
      title: 'Vista Gantt / Timeline del ciclo dic 2026 – mar 2027',
      description:
        'En la Etapa 1 ya se encuentran cargadas las fechas preliminares de inicio/vencimiento, las dependencias previas y los 7 hitos estratégicos en la base única. En la Etapa 3 se construirá el gráfico Gantt interactivo por proyecto y por área.',
      items: [
        'Línea temporal diciembre 2026 – marzo 2027 con duración y solapamiento de tareas.',
        'Visualización de dependencias críticas y detección visual de atrasos.',
        'Anclaje de los 7 hitos estratégicos (10/12/2026 al 31/03/2027).',
      ],
    },
    presupuestos: {
      icon: Wallet,
      stage: 'Etapa 5 · Control presupuestario independiente',
      title: 'Arquitectura de dos centros presupuestarios separados',
      description:
        'El modelo de datos de Etapa 1 ya diferencia estrictamente ambos centros presupuestarios mediante el campo discriminador center (obra_soho | comercial_mkt) para impedir mezclas o sumatorias combinadas.',
      items: [
        'Centro 1: Presupuesto de comienzo de obra – INSPIRA SOHO (concepto, proveedor, estimado, cotizado, aprobado, ejecutado, respaldo).',
        'Centro 2: Presupuesto comercial y de marketing (pauta, portales, audiovisual, diseño, web, acciones comerciales y evento marzo 2027 como partida potencial no aprobada).',
        'Regla de integridad: sin suma automática entre ambos centros ni aprobación sin registro formal.',
      ],
    },
  };

  const cfg = configs[module];
  const Icon = cfg.icon;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-neutral-200 rounded-lg p-6 max-w-4xl">
        <div className="flex items-center gap-2 text-xs font-mono text-amber-700 font-medium">
          <Layers className="w-3.5 h-3.5" />
          <span>{cfg.stage}</span>
        </div>
        <div className="flex items-start gap-3 mt-2">
          <div className="p-2.5 bg-neutral-100 border border-neutral-200 rounded-md shrink-0">
            <Icon className="w-5 h-5 text-neutral-800" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-900">{cfg.title}</h2>
            <p className="text-sm text-neutral-600 mt-1.5 leading-relaxed">{cfg.description}</p>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-neutral-200">
          <div className="text-xs font-semibold text-neutral-900 mb-2.5">
            Alcance planificado sobre la base actual ({dataset.tasks.length} tareas registradas):
          </div>
          <ul className="space-y-2 text-xs text-neutral-700 list-disc pl-5">
            {cfg.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="mt-6 pt-5 border-t border-neutral-200 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveModule('tareas')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800"
          >
            <span>Explorar base de tareas (Etapa 1)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsDataModelOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-100 text-neutral-800 border border-neutral-200 rounded-md hover:bg-neutral-200"
          >
            <span>Ver modelo de datos</span>
          </button>
        </div>
      </section>
    </div>
  );
};
