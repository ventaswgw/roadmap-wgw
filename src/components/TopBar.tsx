import React from 'react';
import { Database, LogOut, Menu } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRoadMap } from '../context/RoadMapContext';
import { ModuleId } from '../types/roadmap';
import { formatShortDate } from '../utils/calculations';

const MODULE_TITLES: Record<ModuleId, string> = {
  dashboard: 'Dashboard ejecutivo',
  tareas: 'Planificación semanal / Tareas',
  cronograma: 'Cronograma del ciclo',
  proyectos: 'Gestión por proyecto',
  areas: 'Gestión por área de trabajo',
  hitos: 'Hitos estratégicos y alertas',
  presupuestos: 'Control presupuestario',
  decisiones: 'Decisiones pendientes de Dirección',
  firmas: 'Coordinación de firmas y operaciones',
  reportes: 'Reportes y analítica comercial',
  usuarios: 'Gestión de usuarios y roles',
  notificaciones: 'Recordatorios automáticos por correo',
};

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileMenu }) => {
  const { userProfile, logout } = useAuth();
  const { activeModule, dataset, referenceDate, setIsDataModelOpen, syncStatus, retrySync } =
    useRoadMap();

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-neutral-200 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 text-neutral-600 hover:text-neutral-900 rounded-md focus-visible:outline-2 focus-visible:outline-slate-900"
          aria-label="Abrir menú de navegación"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-neutral-500 whitespace-nowrap">
            {dataset.meta.title}
          </span>
          <span className="hidden sm:inline text-neutral-300" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-neutral-900 truncate">
            {MODULE_TITLES[activeModule]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        <span className="hidden xl:inline text-xs text-neutral-500 font-mono tabular-nums whitespace-nowrap">
          Corte: {formatShortDate(referenceDate)}
        </span>

        {syncStatus === 'error' ? (
          <button
            type="button"
            onClick={retrySync}
            className="text-xs font-medium text-red-700 hover:underline whitespace-nowrap"
          >
            Error de guardado · Reintentar
          </button>
        ) : (
          <span
            className={`hidden md:inline text-xs whitespace-nowrap ${
              syncStatus === 'saving'
                ? 'text-amber-700 font-medium'
                : syncStatus === 'connecting'
                  ? 'text-neutral-500'
                  : 'text-emerald-700'
            }`}
          >
            {syncStatus === 'saving'
              ? 'Guardando...'
              : syncStatus === 'connecting'
                ? 'Conectando...'
                : 'Guardado en la nube'}
          </span>
        )}

        {userProfile && (
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-neutral-700 border-l border-neutral-200 pl-3 whitespace-nowrap">
            <span className="font-medium text-neutral-900 truncate max-w-[140px]">
              {userProfile.displayName}
            </span>
            <span className="text-neutral-300" aria-hidden="true">
              ·
            </span>
            <span className="text-neutral-600">{userProfile.role}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsDataModelOpen(true)}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-slate-900"
        >
          <Database className="w-3.5 h-3.5 text-neutral-600" />
          <span>Modelo de datos</span>
        </button>

        <button
          type="button"
          onClick={() => void logout()}
          title="Cerrar sesión"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 bg-white hover:bg-neutral-50 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Cerrar sesión</span>
        </button>
      </div>
    </header>
  );
};
