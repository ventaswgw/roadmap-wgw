import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Lock,
} from 'lucide-react';
import {
  DecisionStatus,
  MilestoneTrafficLight,
  PriorityLevel,
  TaskStatus,
  ValidationStatus,
} from '../types/roadmap';

export const TaskStatusLabel: React.FC<{ status: TaskStatus; isBlocked?: boolean }> = ({
  status,
  isBlocked,
}) => {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {status === 'Completada' ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Completada</span>
        </span>
      ) : status === 'En proceso' ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>En proceso</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600">
          <Circle className="w-3.5 h-3.5 shrink-0" />
          <span>Pendiente</span>
        </span>
      )}
      {isBlocked && status !== 'Completada' && (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
          <Lock className="w-3 h-3 shrink-0" />
          <span>Bloqueada</span>
        </span>
      )}
    </span>
  );
};

export const PriorityText: React.FC<{ priority: PriorityLevel }> = ({ priority }) => {
  const colorClass =
    priority === 'Crítica'
      ? 'text-red-700 font-semibold'
      : priority === 'Alta'
        ? 'text-amber-700 font-medium'
        : priority === 'Media'
          ? 'text-neutral-700 font-medium'
          : 'text-neutral-500';

  return <span className={`text-xs whitespace-nowrap ${colorClass}`}>{priority}</span>;
};

export const ValidationTag: React.FC<{ status: ValidationStatus }> = ({ status }) => {
  if (status === 'validada') {
    return (
      <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
        Validada
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
      Borrador preliminar
    </span>
  );
};

export const MilestoneSemaphore: React.FC<{
  light: MilestoneTrafficLight;
  label: string;
}> = ({ light, label }) => {
  const styles: Record<MilestoneTrafficLight, string> = {
    verde: 'text-emerald-700',
    amarillo: 'text-amber-700',
    rojo: 'text-red-700',
    gris: 'text-neutral-600',
  };

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles[light]}`}>
      {light === 'verde' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
      {light === 'amarillo' && <Clock className="w-3.5 h-3.5 shrink-0" />}
      {light === 'rojo' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
      {light === 'gris' && <Circle className="w-3.5 h-3.5 shrink-0" />}
      <span>{label}</span>
    </span>
  );
};

export const DecisionStatusText: React.FC<{ status: DecisionStatus }> = ({ status }) => {
  const styles: Record<DecisionStatus, string> = {
    Aprobada: 'text-emerald-700 font-medium',
    'En evaluación': 'text-amber-700 font-medium',
    Pendiente: 'text-red-700 font-medium',
    Postergada: 'text-neutral-600',
    Rechazada: 'text-neutral-600 line-through',
  };
  return <span className={`text-xs whitespace-nowrap ${styles[status]}`}>{status}</span>;
};
