import React from 'react';
import {
  Bell,
  Building2,
  CheckSquare,
  Cloud,
  FileCheck2,
  FileSpreadsheet,
  Flag,
  LayoutDashboard,
  Scale,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { ModuleId } from '../types/roadmap';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  stageLabel?: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard ejecutivo', icon: LayoutDashboard },
  { id: 'tareas', label: 'Road Map / Tareas', icon: CheckSquare },
  { id: 'proyectos', label: 'Proyectos', icon: Building2 },
  { id: 'areas', label: 'Áreas de trabajo', icon: Users },
  { id: 'hitos', label: 'Hitos y alertas', icon: Flag },
  { id: 'decisiones', label: 'Decisiones pendientes', icon: Scale },
  { id: 'firmas', label: 'Seguimiento de firmas', icon: FileCheck2 },
  { id: 'reportes', label: 'Reportes y analítica', icon: FileSpreadsheet },
  { id: 'usuarios', label: 'Gestión de usuarios', icon: Shield, adminOnly: true },
  { id: 'notificaciones', label: 'Notificaciones', icon: Bell, adminOnly: true },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { isAdmin } = useAuth();
  const { activeModule, setActiveModule, globalStats, dataset, syncStatus } = useRoadMap();
  const pendingDecisions = dataset.decisions.filter(
    (d) => d.status === 'Pendiente' || d.status === 'En evaluación'
  ).length;

  const handleSelect = (id: ModuleId) => {
    setActiveModule(id);
    onCloseMobile();
  };

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const navContent = (
    <div className="flex flex-col h-full bg-[#14171C] text-neutral-200 select-none">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
        <div>
          <div className="font-display text-sm font-semibold tracking-tight text-white">
            WGW DESARROLLOS
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">
            Road Map · Dic 2026 – Mar 2027
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-neutral-400 hover:text-white rounded-md focus-visible:outline-2 focus-visible:outline-white"
          aria-label="Cerrar menú"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Navegación principal">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeModule === item.id;
          let rightCount: string | null = null;
          if (item.id === 'tareas') rightCount = String(globalStats.totalTasks);
          else if (item.id === 'proyectos') rightCount = String(dataset.projects.length);
          else if (item.id === 'areas') rightCount = String(dataset.areas.length);
          else if (item.id === 'decisiones') rightCount = String(pendingDecisions);
          else if (item.id === 'hitos') rightCount = String(dataset.milestones.length);
          else if (item.id === 'firmas') {
            const pendingSignatures = dataset.signatureOperations.filter(
              (s) => s.status !== 'Firmada' && s.status !== 'Suspendida'
            ).length;
            rightCount = String(pendingSignatures);
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-white ${
                isActive
                  ? 'bg-white/12 text-white font-medium'
                  : 'text-neutral-300 hover:bg-white/6 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-neutral-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.stageLabel ? (
                <span className="text-[10px] font-mono text-neutral-400 whitespace-nowrap shrink-0">
                  {item.stageLabel}
                </span>
              ) : rightCount ? (
                <span className="text-[11px] font-mono tabular-nums text-neutral-400 whitespace-nowrap shrink-0">
                  {rightCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-neutral-400">Planificación</span>
          <span className="font-mono text-amber-300 font-medium">Semanal activa</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-neutral-400">Avance general</span>
          <span className="font-mono tabular-nums text-white font-medium">
            {globalStats.percentage}%
          </span>
        </div>
        <div className="pt-1 border-t border-white/10 flex items-start gap-2 text-[11px] text-neutral-400 leading-snug">
          <Cloud className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
          <span>
            {syncStatus === 'saving'
              ? 'Guardando cambios en Firestore...'
              : syncStatus === 'error'
                ? 'Error de sincronización en nube'
                : 'Base compartida · Firestore en tiempo real'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[260px] shrink-0 border-r border-neutral-200 min-h-screen">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[272px] max-w-[85vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
};
