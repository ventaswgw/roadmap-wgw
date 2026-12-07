import React from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { formatToastError, useToast } from '../context/ToastContext';

export const DataModelModal: React.FC = () => {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const { isDataModelOpen, setIsDataModelOpen, dataset, resetToInitialData } = useRoadMap();

  if (!isDataModelOpen) return null;

  const entities = [
    {
      name: 'Proyectos (projects)',
      count: dataset.projects.length,
      pk: 'id (ej. proj-soho)',
      relations: '1:N con Tareas, Hitos, Decisiones y Partidas Presupuestarias',
      notes: 'Incluye foco especial dual para INSPIRA SOHO (comercial vs comienzo de obra).',
    },
    {
      name: 'Áreas de trabajo (areas)',
      count: dataset.areas.length,
      pk: 'id (ej. area-com)',
      relations: '1:N con Tareas, Hitos y Decisiones',
      notes: 'Soporta confirmedLead = null hasta confirmación nominal de Dirección.',
    },
    {
      name: 'Frentes de trabajo (workstreams)',
      count: dataset.workstreams.length,
      pk: 'id (ws-1 .. ws-10)',
      relations: '1:N con Tareas',
      notes: 'Agrupa los 10 ejes transversales, incluyendo Coordinación de firmas y formalización.',
    },
    {
      name: 'Tareas (tasks)',
      count: dataset.tasks.length,
      pk: 'id / code (S1-xx, FIR-xx, RM-xx, SOHO-xx)',
      relations: 'N:1 a Proyecto, Área, Frente; N:N dependencias entre tareas',
      notes: 'Fuente única de cálculo para avances, atrasos y alertas.',
    },
    {
      name: 'Hitos estratégicos (milestones)',
      count: dataset.milestones.length,
      pk: 'id / code (H-01 .. H-07)',
      relations: 'N:M con Tareas relacionadas; N:1 con Proyecto y Área',
      notes: 'Semáforo automático calculado por fecha objetivo y estado de tareas vinculadas.',
    },
    {
      name: 'Decisiones de Dirección (decisions)',
      count: dataset.decisions.length,
      pk: 'id / code (D-01 .. D-06)',
      relations: 'N:M con Tareas dependientes; N:1 con Proyecto y Área',
      notes: 'Permite detectar bloqueos o demoras originadas por falta de aprobación.',
    },
    {
      name: 'Seguimiento de firmas (signatureOperations)',
      count: dataset.signatureOperations.length,
      pk: 'id / code (FIR-OP-xxx)',
      relations: 'N:1 con Proyecto y Oportunidad comercial (opportunityId)',
      notes: 'Controla documentación, fechas previstas/efectivas y separa reservas de operaciones firmadas.',
    },
    {
      name: 'Analítica comercial (commercialMetrics / opportunities)',
      count: dataset.commercialMetrics.length + dataset.opportunities.length,
      pk: 'id + clave compuesta anti-duplicados',
      relations: 'N:1 con Proyecto, Área, Canal, Portal y Campaña',
      notes: 'Embudo de 7 etapas sin inventar valores; lo no informado se muestra como Sin información.',
    },
    {
      name: 'Centros Presupuestarios (budgetItems)',
      count: dataset.budgetItems.length,
      pk: 'id + center (obra_soho | comercial_mkt)',
      relations: 'Separación estricta por campo discriminador center',
      notes: 'Se implementa operativamente sin sumar ambos centros entre sí.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-model-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="data-model-title" className="font-display text-base font-semibold text-neutral-900">
              Arquitectura y Modelo de Datos Único (Etapa 1)
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Todas las vistas sincronizan en tiempo real sobre Cloud Firestore. Origen: {dataset.meta.sourceDocument}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsDataModelOpen(false)}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-neutral-200 rounded-md p-4 bg-neutral-50">
              <div className="text-xs font-medium text-neutral-500">Fórmula de avance</div>
              <div className="font-mono text-xs text-neutral-900 mt-1.5">
                (Tareas Completadas / Total de tareas) × 100
              </div>
              <div className="text-[11px] text-neutral-500 mt-1.5">
                Estados operativos únicos: Pendiente, En proceso y Completada.
              </div>
            </div>
            <div className="border border-neutral-200 rounded-md p-4 bg-neutral-50">
              <div className="text-xs font-medium text-neutral-500">Regla de vencimiento</div>
              <div className="text-xs text-neutral-800 mt-1.5 leading-relaxed">
                Una tarea se marca vencida si <span className="font-mono">dueDate &lt; hoy</span> y{' '}
                <span className="font-mono">status ≠ Completada</span>. Las completadas registran{' '}
                <span className="font-mono">completedDate</span>.
              </div>
            </div>
            <div className="border border-neutral-200 rounded-md p-4 bg-neutral-50">
              <div className="text-xs font-medium text-neutral-500">Criterio de datos confirmados</div>
              <div className="text-xs text-neutral-800 mt-1.5 leading-relaxed">
                No se inventan responsables nominales, metas ni presupuestos. Los campos sin confirmar figuran como{' '}
                <span className="font-medium">Pendiente de definir</span> o{' '}
                <span className="font-medium">Borrador preliminar</span>.
              </div>
            </div>
          </div>

          <div className="border border-neutral-200 rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                  <th className="py-2.5 px-3 font-medium">Entidad</th>
                  <th className="py-2.5 px-3 font-medium text-right">Registros</th>
                  <th className="py-2.5 px-3 font-medium">Clave</th>
                  <th className="py-2.5 px-3 font-medium">Relaciones entre módulos</th>
                  <th className="py-2.5 px-3 font-medium">Reglas de negocio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {entities.map((ent) => (
                  <tr key={ent.name} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 px-3 font-medium text-neutral-900">{ent.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-800">
                      {ent.count}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-600">{ent.pk}</td>
                    <td className="py-2.5 px-3 text-neutral-700">{ent.relations}</td>
                    <td className="py-2.5 px-3 text-neutral-600">{ent.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-6 py-3 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
          <span>Base centralizada compartida · Cloud Firestore + RBAC</span>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resetToInitialData();
                    setIsDataModelOpen(false);
                    showSuccess('Cambios guardados correctamente.');
                  } catch (err) {
                    showError(formatToastError(err, 'No fue posible guardar los cambios.'));
                  }
                }}
                className="px-3 py-1.5 bg-white border border-neutral-200 text-neutral-700 rounded-md font-medium hover:bg-neutral-100 transition-colors"
              >
                Restablecer datos iniciales
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsDataModelOpen(false)}
              className="px-4 py-1.5 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
