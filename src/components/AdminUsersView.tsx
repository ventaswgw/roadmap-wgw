import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  KeyRound,
  Link2,
  Pencil,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  provisionSecondaryAuthUser,
} from '../firebase';
import { UserAccessProfile, UserRole } from '../types/roadmap';

const ROLES: UserRole[] = ['Administrador', 'Colaborador', 'Consulta'];

export const AdminUsersView: React.FC = () => {
  const { userProfile, isAdmin } = useAuth();
  const [users, setUsers] = useState<UserAccessProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Colaborador');
  const [submitting, setSubmitting] = useState(false);

  const [linkMode, setLinkMode] = useState(false);
  const [linkUid, setLinkUid] = useState('');
  const [linkEmail, setLinkEmail] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkRole, setLinkRole] = useState<UserRole>('Colaborador');

  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    const q = query(collection(db, 'users'), orderBy('email', 'asc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserAccessProfile));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'users');
      }
    );
    return () => unsub();
  }, [isAdmin]);

  if (!isAdmin || !userProfile) {
    return (
      <div className="bg-white border border-neutral-200 rounded-lg p-6 text-xs text-neutral-600">
        Acceso restringido exclusivamente al Administrador del Road Map.
      </div>
    );
  }

  const writeAudit = async (action: string, entityId: string, summary: string) => {
    const id = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'audit_log', id), {
      id,
      timestamp: new Date().toISOString(),
      entityType: 'user',
      entityId,
      action,
      summary: summary.slice(0, 480),
      actorUid: userProfile.uid,
      actorName: userProfile.displayName,
      actorEmail: userProfile.email,
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 8) {
      setFeedback({
        type: 'err',
        text: 'Completá nombre, correo válido y una contraseña temporal de al menos 8 caracteres.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const createdAuth = await provisionSecondaryAuthUser({
        email: newEmail.trim().toLowerCase(),
        password: newPassword,
        displayName: newName.trim(),
        sendVerification: true,
      });

      await setDoc(doc(db, 'users', createdAuth.uid), {
        uid: createdAuth.uid,
        email: createdAuth.email,
        displayName: newName.trim(),
        role: newRole,
        enabled: true,
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await writeAudit(
        'USER_CREATED',
        createdAuth.uid,
        `Alta de usuario autorizado: ${newName.trim()} (${createdAuth.email}) · Rol ${newRole}.`
      );

      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('Colaborador');
      setFeedback({
        type: 'ok',
        text: `Usuario ${createdAuth.email} creado y autorizado como ${newRole}. Se envió correo de verificación.`,
      });
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/email-already-in-use') {
        setFeedback({
          type: 'err',
          text: 'Ese correo ya existe en Firebase Authentication. Usá "Vincular UID existente" para habilitarlo en el tablero.',
        });
      } else {
        setFeedback({
          type: 'err',
          text:
            error instanceof Error
              ? error.message
              : 'No se pudo crear el usuario. Verificá la configuración de Firebase Authentication.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkUid = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const uid = linkUid.trim();
    const email = linkEmail.trim().toLowerCase();
    const name = linkName.trim();
    if (!uid || !email || !name) {
      setFeedback({
        type: 'err',
        text: 'Completá UID, correo electrónico y nombre visible para vincular el usuario.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await setDoc(doc(db, 'users', uid), {
        uid,
        email,
        displayName: name,
        role: linkRole,
        enabled: true,
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'USER_LINKED',
        uid,
        `Perfil RBAC vinculado: ${name} (${email}) · Rol ${linkRole}.`
      );
      setLinkUid('');
      setLinkEmail('');
      setLinkName('');
      setLinkMode(false);
      setFeedback({
        type: 'ok',
        text: `Usuario ${email} habilitado correctamente con rol ${linkRole}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'err',
        text:
          error instanceof Error
            ? `No se pudo vincular el perfil: ${error.message}`
            : 'No se pudo vincular el perfil en Firestore.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (target: UserAccessProfile, nextRole: UserRole) => {
    if (target.uid === userProfile.uid && nextRole !== 'Administrador') {
      setFeedback({
        type: 'err',
        text: 'No podés degradar tu propio rol de Administrador desde la sesión activa.',
      });
      return;
    }
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'USER_ROLE_UPDATED',
        target.uid,
        `Rol de ${target.displayName} (${target.email}) actualizado a ${nextRole}.`
      );
      setFeedback({ type: 'ok', text: `Rol de ${target.displayName} actualizado a ${nextRole}.` });
    } catch (error) {
      setFeedback({
        type: 'err',
        text:
          error instanceof Error
            ? `No se pudo actualizar el rol: ${error.message}`
            : 'No se pudo actualizar el rol del usuario.',
      });
    }
  };

  const handleSaveDisplayName = async (target: UserAccessProfile) => {
    const cleanName = nameDraft.trim().slice(0, 120);
    if (!cleanName) {
      setFeedback({ type: 'err', text: 'El nombre visible no puede quedar vacío.' });
      return;
    }
    setSavingName(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'USER_NAME_UPDATED',
        target.uid,
        `Nombre visible de ${target.email} actualizado a "${cleanName}".`
      );
      setEditingUid(null);
      setFeedback({ type: 'ok', text: `Nombre actualizado a ${cleanName}.` });
    } catch (error) {
      setFeedback({
        type: 'err',
        text:
          error instanceof Error
            ? `No se pudo actualizar el nombre: ${error.message}`
            : 'No se pudo actualizar el nombre del usuario.',
      });
    } finally {
      setSavingName(false);
    }
  };

  const handleToggleEnabled = async (target: UserAccessProfile) => {
    if (target.uid === userProfile.uid) {
      setFeedback({
        type: 'err',
        text: 'No podés deshabilitar tu propia cuenta activa.',
      });
      return;
    }
    const nextEnabled = !target.enabled;
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        enabled: nextEnabled,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        nextEnabled ? 'USER_ENABLED' : 'USER_DISABLED',
        target.uid,
        `Acceso de ${target.displayName} (${target.email}) ${nextEnabled ? 'habilitado' : 'deshabilitado'}.`
      );
      setFeedback({
        type: 'ok',
        text: nextEnabled
          ? `Acceso rehabilitado para ${target.email}.`
          : `Acceso revocado para ${target.email}. Su sesión se cerrará automáticamente.`,
      });
    } catch (error) {
      setFeedback({
        type: 'err',
        text:
          error instanceof Error
            ? `No se pudo cambiar el estado de acceso: ${error.message}`
            : 'No se pudo actualizar el acceso del usuario.',
      });
    }
  };

  const handleSendReset = async (email: string) => {
    setFeedback(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setFeedback({
        type: 'ok',
        text: `Se envió correo de restablecimiento de contraseña a ${email}.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: `No se pudo enviar el correo de recuperación a ${email}.`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-neutral-700" />
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Gestión de usuarios y control de acceso (RBAC)
              </h2>
            </div>
            <p className="text-xs text-neutral-600 mt-1">
              El registro público está bloqueado. Solo los usuarios habilitados aquí pueden acceder al Road Map WGW Desarrollos.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLinkMode((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-md whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{linkMode ? 'Crear usuario nuevo' : 'Vincular UID existente'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 text-xs">
          <div className="p-3.5 border border-neutral-200 rounded-md bg-neutral-50">
            <div className="font-semibold text-neutral-900">Administrador</div>
            <p className="text-neutral-600 mt-1 leading-relaxed">
              Control total: usuarios, notificaciones, eliminación de registros, fechas, prioridades, responsables y todos los módulos.
            </p>
          </div>
          <div className="p-3.5 border border-neutral-200 rounded-md bg-neutral-50">
            <div className="font-semibold text-neutral-900">Colaborador</div>
            <p className="text-neutral-600 mt-1 leading-relaxed">
              Crea y edita estados, avances, bloqueos y comentarios en tareas; carga analítica comercial y seguimiento de firmas. Sin borrado ni cambio de fechas/responsables.
            </p>
          </div>
          <div className="p-3.5 border border-neutral-200 rounded-md bg-neutral-50">
            <div className="font-semibold text-neutral-900">Consulta</div>
            <p className="text-neutral-600 mt-1 leading-relaxed">
              Solo lectura en todas las vistas, línea de tiempo, hitos, firmas y reportes. No puede modificar ningún registro.
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 p-3 rounded-md border flex items-start gap-2 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {!linkMode ? (
          <form onSubmit={handleCreateUser} className="mt-5 pt-5 border-t border-neutral-200 space-y-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-neutral-900">
              <UserPlus className="w-4 h-4 text-neutral-600" />
              <span>Dar de alta nuevo usuario autorizado</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Nombre y apellido *</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej.: Sofía Martínez"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Correo electrónico *</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="nombre@wgwdesarrollos.com"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Contraseña inicial *</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  minLength={8}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Rol asignado *</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-neutral-500">
                La contraseña no se almacena en texto plano: se gestiona exclusivamente mediante Firebase Authentication.
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 disabled:opacity-50 whitespace-nowrap"
              >
                {submitting ? 'Creando usuario...' : 'Crear y habilitar usuario'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleLinkUid} className="mt-5 pt-5 border-t border-neutral-200 space-y-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-neutral-900">
              <Link2 className="w-4 h-4 text-neutral-600" />
              <span>Vincular usuario creado en Firebase Console por UID</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">UID de Firebase Auth *</label>
                <input
                  type="text"
                  value={linkUid}
                  onChange={(e) => setLinkUid(e.target.value)}
                  placeholder="UID del usuario"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md font-mono text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Correo electrónico *</label>
                <input
                  type="email"
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  placeholder="usuario@wgwdesarrollos.com"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Nombre visible *</label>
                <input
                  type="text"
                  value={linkName}
                  onChange={(e) => setLinkName(e.target.value)}
                  placeholder="Nombre del usuario"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md text-neutral-900"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Rol asignado *</label>
                <select
                  value={linkRole}
                  onChange={(e) => setLinkRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-md bg-white text-neutral-900"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-neutral-900 text-white rounded-md font-medium hover:bg-neutral-800 disabled:opacity-50"
              >
                Vincular perfil RBAC
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-neutral-600" />
            <h3 className="font-display text-sm font-semibold text-neutral-900">
              Usuarios registrados ({users.length})
            </h3>
          </div>
          <span className="text-[11px] text-neutral-500">
            Al deshabilitar un usuario su sesión activa se revoca en tiempo real
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-neutral-500">
            Cargando nómina de usuarios autorizados...
          </div>
        ) : (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
                  <th className="py-2.5 px-3 font-medium">Usuario</th>
                  <th className="py-2.5 px-3 font-medium">Correo</th>
                  <th className="py-2.5 px-3 font-medium">Rol</th>
                  <th className="py-2.5 px-3 font-medium">Estado de acceso</th>
                  <th className="py-2.5 px-3 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {users.map((u) => {
                  const isSelf = u.uid === userProfile.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-neutral-50">
                      <td className="py-3 px-3">
                        {editingUid === u.uid ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={nameDraft}
                              onChange={(e) => setNameDraft(e.target.value)}
                              className="px-2 py-1 text-xs border border-neutral-300 rounded text-neutral-900 w-44"
                              aria-label={`Nuevo nombre para ${u.email}`}
                            />
                            <button
                              type="button"
                              disabled={savingName}
                              onClick={() => void handleSaveDisplayName(u)}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded disabled:opacity-50"
                              aria-label="Guardar nombre"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={savingName}
                              onClick={() => setEditingUid(null)}
                              className="p-1 text-neutral-500 hover:bg-neutral-100 rounded"
                              aria-label="Cancelar edición de nombre"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 font-medium text-neutral-900">
                            <span>{u.displayName}</span>
                            {isSelf && (
                              <span className="text-[11px] text-neutral-500 font-normal">
                                (Sesión actual)
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUid(u.uid);
                                setNameDraft(u.displayName);
                              }}
                              className="p-1 text-neutral-400 hover:text-neutral-800 rounded hover:bg-neutral-100"
                              title="Editar nombre visible"
                              aria-label={`Editar nombre de ${u.displayName}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <div className="font-mono text-[10px] text-neutral-400 mt-0.5">{u.uid}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-neutral-700">{u.email}</td>
                      <td className="py-3 px-3">
                        <select
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white text-neutral-900 disabled:opacity-60"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-xs font-medium ${
                            u.enabled ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.enabled ? 'Habilitado' : 'Deshabilitado'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSendReset(u.email)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-200 rounded bg-white hover:bg-neutral-100 text-neutral-700"
                            title="Enviar enlace para restablecer contraseña"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Resetear clave</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => void handleToggleEnabled(u)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded border disabled:opacity-40 ${
                              u.enabled
                                ? 'border-red-200 text-red-700 hover:bg-red-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.enabled ? 'Deshabilitar' : 'Habilitar'}
                          </button>
                        </div>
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
  );
};
