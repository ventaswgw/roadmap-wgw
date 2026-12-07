import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConcurrencyConflictError, useRoadMap } from '../context/RoadMapContext';
import { formatToastError, isValidIsoDate, useToast } from '../context/ToastContext';
import { PriorityLevel, Task, TaskStatus, ValidationStatus } from '../types/roadmap';
import { ALL_TASK_STATUSES } from '../utils/calculations';

interface TaskFormModalProps {
  isOpen: boolean;
  editingTask: Task | null;
  defaultDueDate?: string | null;
  defaultStartDate?: string | null;
  onClose: () => void;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  editingTask,
  defaultDueDate = null,
  defaultStartDate = null,
  onClose,
}) => {
  const { isAdmin, canEdit } = useAuth();
  const { dataset, createTask, updateTask, referenceDate } = useRoadMap();
  const { showSuccess, showError } = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState<string>('GENERAL');
  const [areaId, setAreaId] = useState<string>(dataset.areas[0]?.id ?? 'area-coord');
  const [workstreamId, setWorkstreamId] = useState<string>(dataset.workstreams[0]?.id ?? 'ws-1');
  const [executorResponsible, setExecutorResponsible] = useState('');
  const [coordinatorResponsible, setCoordinatorResponsible] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('Alta');
  const [status, setStatus] = useState<TaskStatus>('Pendiente');
  const [isBlocked, setIsBlocked] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [expectedDeliverable, setExpectedDeliverable] = useState('');
  const [kpiCriteria, setKpiCriteria] = useState('');
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('borrador');
  const [sohoTrack, setSohoTrack] = useState<'none' | 'comercial' | 'obra'>('none');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [baseVersion, setBaseVersion] = useState<number>(1);
  const [conflictBanner, setConflictBanner] = useState<{
    message: string;
    latestVersion: number;
  } | null>(null);

  const liveServerTask = useMemo(
    () => (editingTask ? dataset.tasks.find((t) => t.id === editingTask.id) ?? editingTask : null),
    [dataset.tasks, editingTask]
  );

  const loadFormFromTask = (task: Task) => {
    setTitle(task.title);
    setDescription(task.description);
    setProjectId(task.projectId ?? 'GENERAL');
    setAreaId(task.areaId);
    setWorkstreamId(task.workstreamId);
    setExecutorResponsible(task.executorResponsible ?? '');
    setCoordinatorResponsible(task.coordinatorResponsible ?? '');
    setStartDate(task.startDate ?? '');
    setDueDate(task.dueDate ?? '');
    setPriority(task.priority);
    setStatus(task.status);
    setIsBlocked(Boolean(task.isBlocked));
    setProgress(task.progress);
    setExpectedDeliverable(task.expectedDeliverable);
    setKpiCriteria(task.kpiCriteria ?? '');
    setValidationStatus(task.validationStatus);
    setSohoTrack(task.sohoTrack ?? 'none');
    setBaseVersion(typeof task.version === 'number' ? task.version : 1);
    setConflictBanner(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setConflictBanner(null);
    if (editingTask) {
      loadFormFromTask(editingTask);
    } else {
      setTitle('');
      setDescription('');
      setProjectId('GENERAL');
      setAreaId(dataset.areas[0]?.id ?? 'area-coord');
      setWorkstreamId(dataset.workstreams[0]?.id ?? 'ws-1');
      setExecutorResponsible('');
      setCoordinatorResponsible('');
      setStartDate(defaultStartDate ?? referenceDate);
      setDueDate(defaultDueDate ?? '');
      setPriority('Alta');
      setStatus('Pendiente');
      setIsBlocked(false);
      setProgress(0);
      setExpectedDeliverable('');
      setKpiCriteria('');
      setValidationStatus('borrador');
      setSohoTrack('none');
      setBaseVersion(1);
    }
  }, [isOpen, editingTask, defaultDueDate, defaultStartDate, dataset.areas, dataset.workstreams, referenceDate]);

  useEffect(() => {
    if (!isOpen || !editingTask || !liveServerTask) return;
    const serverVer = typeof liveServerTask.version === 'number' ? liveServerTask.version : 1;
    if (serverVer > baseVersion) {
      setConflictBanner({
        message: `Otro usuario (${liveServerTask.lastModifiedByName ?? 'equipo'}) actualizó esta tarea mientras la estabas editando.`,
        latestVersion: serverVer,
      });
    }
  }, [isOpen, editingTask, liveServerTask, baseVersion]);

  if (!isOpen) return null;

  const isEditing = Boolean(editingTask);
  const restrictAdminFields = isEditing && !isAdmin;

  const persistForm = async (forceOverwrite: boolean) => {
    if (!canEdit) {
      showError('No tenés permisos para realizar esta acción.');
      return;
    }
    if (!title.trim()) {
      const msg = 'El campo Nombre de la tarea es obligatorio.';
      setErrorMsg(msg);
      showError(msg);
      return;
    }
    if (!restrictAdminFields) {
      if ((startDate && !isValidIsoDate(startDate)) || (dueDate && !isValidIsoDate(dueDate))) {
        const msg = 'Ingresá una fecha válida.';
        setErrorMsg(msg);
        showError(msg);
        return;
      }
      if (startDate && dueDate && startDate > dueDate) {
        const msg = 'La fecha de inicio no puede ser posterior a la fecha límite.';
        setErrorMsg(msg);
        showError(msg);
        return;
      }
    }

    const resolvedProjectId = projectId === 'GENERAL' ? null : projectId;
    const resolvedTrack =
      resolvedProjectId === 'proj-soho' && sohoTrack !== 'none' ? sohoTrack : null;

    setSaving(true);
    setErrorMsg('');
    try {
      if (editingTask) {
        const patch: Partial<Task> = {
          title: title.trim(),
          description: description.trim() || editingTask.description,
          status,
          isBlocked: status === 'Completada' ? false : isBlocked,
          progress: status === 'Completada' ? 100 : status === 'En proceso' ? 50 : 0,
          expectedDeliverable: expectedDeliverable.trim() || editingTask.expectedDeliverable,
          kpiCriteria: kpiCriteria.trim() || null,
          validationStatus,
          sohoTrack: resolvedTrack,
        };

        if (isAdmin) {
          patch.projectId = resolvedProjectId;
          patch.areaId = areaId;
          patch.workstreamId = workstreamId;
          patch.executorResponsible = executorResponsible.trim() || null;
          patch.coordinatorResponsible = coordinatorResponsible.trim() || null;
          patch.startDate = startDate || null;
          patch.dueDate = dueDate || null;
          patch.priority = priority;
        }

        await updateTask(editingTask.id, patch, undefined, {
          expectedVersion: baseVersion,
          forceOverwrite,
        });
        showSuccess(
          status === 'Completada' && editingTask.status !== 'Completada'
            ? 'Tarea marcada como completada.'
            : 'Tarea actualizada correctamente.'
        );
      } else {
        await createTask({
          title,
          description,
          projectId: resolvedProjectId,
          areaId,
          workstreamId,
          executorResponsible: executorResponsible.trim() || null,
          coordinatorResponsible: coordinatorResponsible.trim() || null,
          startDate: startDate || null,
          dueDate: dueDate || null,
          priority,
          status,
          isBlocked: status === 'Completada' ? false : isBlocked,
          progress: status === 'Completada' ? 100 : status === 'En proceso' ? 50 : 0,
          expectedDeliverable,
          kpiCriteria: kpiCriteria.trim() || null,
          validationStatus,
          sohoTrack: resolvedTrack,
        });
        showSuccess('Tarea creada correctamente.');
      }

      onClose();
    } catch (err) {
      if (err instanceof ConcurrencyConflictError) {
        setConflictBanner({
          message: `Conflicto de edición simultánea: ${err.conflict.modifiedByName ?? 'otro usuario'} guardó la versión ${err.conflict.actualVersion} antes que vos.`,
          latestVersion: err.conflict.actualVersion,
        });
        showError('Otro usuario actualizó esta tarea antes que vos.');
      } else {
        const friendly = formatToastError(err, 'No fue posible guardar la tarea.');
        setErrorMsg(friendly);
        showError(friendly);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void persistForm(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-form-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 id="task-form-title" className="font-display text-base font-semibold text-neutral-900">
              {editingTask ? `Editar tarea · ${editingTask.code}` : 'Nueva tarea del Road Map'}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Los cambios se sincronizan en tiempo real con todo el equipo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md"
            aria-label="Cerrar formulario"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 border border-red-200 bg-red-50 text-red-800 rounded-md">
              {errorMsg}
            </div>
          )}

          {conflictBanner && liveServerTask && (
            <div className="p-3.5 border border-amber-300 bg-amber-50 text-amber-950 rounded-md space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Actualización concurrente detectada</div>
                  <p className="mt-0.5 leading-relaxed">{conflictBanner.message}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadFormFromTask(liveServerTask)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded font-medium text-amber-900 hover:bg-amber-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Recargar versión actual del servidor</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persistForm(true)}
                  className="px-3 py-1.5 bg-neutral-900 text-white rounded font-medium hover:bg-neutral-800"
                >
                  Sobrescribir con mis cambios
                </button>
              </div>
            </div>
          )}

          {restrictAdminFields && (
            <div className="p-2.5 border border-neutral-200 bg-neutral-50 text-neutral-600 rounded-md">
              Rol Colaborador: podés editar título, descripción, estado, bloqueo, entregable y KPI. La reasignación de responsables, fechas y prioridad está reservada al Administrador.
            </div>
          )}

          <div>
            <label className="block font-medium text-neutral-700 mb-1">
              Nombre de la tarea *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej.: Validar lista de precios lanzamiento SOHO"
              className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 focus:outline-none focus:border-neutral-400"
              required
            />
          </div>

          <div>
            <label className="block font-medium text-neutral-700 mb-1">Descripción</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Alcance operativo, criterios y detalles relevantes..."
              className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 focus:outline-none focus:border-neutral-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Proyecto asociado</label>
              <select
                value={projectId}
                disabled={restrictAdminFields}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              >
                <option value="GENERAL">Transversal / General WGW</option>
                {dataset.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Área responsable</label>
              <select
                value={areaId}
                disabled={restrictAdminFields}
                onChange={(e) => setAreaId(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              >
                {dataset.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Frente de trabajo</label>
              <select
                value={workstreamId}
                disabled={restrictAdminFields}
                onChange={(e) => setWorkstreamId(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              >
                {dataset.workstreams.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.number}. {w.name}
                  </option>
                ))}
              </select>
            </div>

            {projectId === 'proj-soho' && (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Línea INSPIRA SOHO
                </label>
                <select
                  value={sohoTrack}
                  onChange={(e) => setSohoTrack(e.target.value as 'none' | 'comercial' | 'obra')}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                >
                  <option value="none">General proyecto</option>
                  <option value="comercial">Línea A · Lanzamiento comercial</option>
                  <option value="obra">Línea B · Comienzo de obra</option>
                </select>
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Responsable ejecutor (dejar vacío si está pendiente)
              </label>
              <input
                type="text"
                value={executorResponsible}
                disabled={restrictAdminFields}
                onChange={(e) => setExecutorResponsible(e.target.value)}
                placeholder="Pendiente de definir"
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Responsable de coordinación
              </label>
              <input
                type="text"
                value={coordinatorResponsible}
                disabled={restrictAdminFields}
                onChange={(e) => setCoordinatorResponsible(e.target.value)}
                placeholder="Pendiente de definir"
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Fecha de inicio</label>
              <input
                type="date"
                value={startDate}
                disabled={restrictAdminFields}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Fecha límite / vencimiento
              </label>
              <input
                type="date"
                value={dueDate}
                disabled={restrictAdminFields}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Estado</label>
              <select
                value={status}
                onChange={(e) => {
                  const next = e.target.value as TaskStatus;
                  setStatus(next);
                  if (next === 'Completada') {
                    setProgress(100);
                    setIsBlocked(false);
                  } else if (next === 'Pendiente') {
                    setProgress(0);
                  } else {
                    setProgress(50);
                  }
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
              >
                {ALL_TASK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Prioridad</label>
              <select
                value={priority}
                disabled={restrictAdminFields}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900 disabled:bg-neutral-50 disabled:text-neutral-500"
              >
                <option value="Crítica">Crítica</option>
                <option value="Alta">Alta</option>
                <option value="Media">Media</option>
                <option value="Baja">Baja</option>
              </select>
            </div>

            <div className="flex items-center pt-4">
              <label className="inline-flex items-center gap-2 text-xs text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={status === 'Completada' ? false : isBlocked}
                  disabled={status === 'Completada'}
                  onChange={(e) => setIsBlocked(e.target.checked)}
                  className="rounded border-neutral-300 accent-red-700"
                />
                <span>Marcar con bloqueo activo (alerta independiente)</span>
              </label>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Estado de validación del dato
              </label>
              <select
                value={validationStatus}
                onChange={(e) => setValidationStatus(e.target.value as ValidationStatus)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
              >
                <option value="borrador">Borrador preliminar</option>
                <option value="validada">Validada</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Entregable esperado
              </label>
              <input
                type="text"
                value={expectedDeliverable}
                onChange={(e) => setExpectedDeliverable(e.target.value)}
                placeholder="Documento, reporte o aprobación esperada"
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                KPI o criterio de cumplimiento
              </label>
              <input
                type="text"
                value={kpiCriteria}
                onChange={(e) => setKpiCriteria(e.target.value)}
                placeholder="Criterio verificable de cierre"
                className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] text-neutral-500">
              {editingTask ? `Versión base: v${baseVersion}` : 'Nueva tarea'}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !canEdit}
                className="px-4 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 rounded-md disabled:opacity-50"
              >
                {saving ? 'Guardando...' : editingTask ? 'Guardar cambios' : 'Crear tarea'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
