/**
 * Verification specification for the "Dirty Dozen" security payloads against firestore.rules.
 * Validates schema boundaries, RBAC roles (Administrador, Colaborador, Consulta),
 * disabled-user revocation, email_verified checks, and anti-shadow-field enforcement.
 */

export type AppRole = 'Administrador' | 'Colaborador' | 'Consulta';

export interface MockAuth {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface DirtyPayloadCase {
  id: number;
  name: string;
  actor: { auth: MockAuth | null; role?: AppRole; enabled?: boolean };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on tasks',
    actor: { auth: null },
    operation: 'get',
    path: '/tasks/s1-01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email spoofing without email_verified',
    actor: {
      auth: { uid: 'spoof-1', email: 'ventas@wgwdesarrollos.com', emailVerified: false },
    },
    operation: 'get',
    path: '/tasks/s1-01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Public self-registration role escalation',
    actor: {
      auth: { uid: 'stranger-1', email: 'stranger@example.com', emailVerified: true },
    },
    operation: 'create',
    path: '/users/stranger-1',
    payload: {
      uid: 'stranger-1',
      email: 'stranger@example.com',
      displayName: 'Stranger',
      role: 'Administrador',
      enabled: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Disabled user attempting read/write',
    actor: {
      auth: { uid: 'u-disabled', email: 'ex@wgwdesarrollos.com', emailVerified: true },
      role: 'Administrador',
      enabled: false,
    },
    operation: 'list',
    path: '/tasks',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Consulta role attempting task status update',
    actor: {
      auth: { uid: 'u-viewer', email: 'consulta@wgwdesarrollos.com', emailVerified: true },
      role: 'Consulta',
      enabled: true,
    },
    operation: 'update',
    path: '/tasks/s1-01',
    payload: { status: 'Completada' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Consulta role attempting commercial metric write',
    actor: {
      auth: { uid: 'u-viewer', email: 'consulta@wgwdesarrollos.com', emailVerified: true },
      role: 'Consulta',
      enabled: true,
    },
    operation: 'create',
    path: '/commercial_metrics/cm-1',
    payload: { projectId: 'proj-soho', consultas: 10 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Colaborador attempting task deletion',
    actor: {
      auth: { uid: 'u-collab', email: 'colab@wgwdesarrollos.com', emailVerified: true },
      role: 'Colaborador',
      enabled: true,
    },
    operation: 'delete',
    path: '/tasks/s1-01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Colaborador modifying admin-restricted task priority/dueDate/responsible',
    actor: {
      auth: { uid: 'u-collab', email: 'colab@wgwdesarrollos.com', emailVerified: true },
      role: 'Colaborador',
      enabled: true,
    },
    operation: 'update',
    path: '/tasks/s1-01',
    payload: { priority: 'Baja', dueDate: '2027-03-30', executorResponsible: 'Otro' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Non-admin listing user PII collection',
    actor: {
      auth: { uid: 'u-collab', email: 'colab@wgwdesarrollos.com', emailVerified: true },
      role: 'Colaborador',
      enabled: true,
    },
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Shadow ghost field injection on task creation',
    actor: {
      auth: { uid: 'u-admin', email: 'ventas@wgwdesarrollos.com', emailVerified: true },
      role: 'Administrador',
      enabled: true,
    },
    operation: 'create',
    path: '/tasks/t-ghost',
    payload: { id: 't-ghost', title: 'Test', ghostAdminBypass: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid document ID / oversized string payload',
    actor: {
      auth: { uid: 'u-admin', email: 'ventas@wgwdesarrollos.com', emailVerified: true },
      role: 'Administrador',
      enabled: true,
    },
    operation: 'create',
    path: `/tasks/${'a'.repeat(200)}`,
    payload: { id: 'a'.repeat(200), title: 'x'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit log tampering (update or delete)',
    actor: {
      auth: { uid: 'u-admin', email: 'ventas@wgwdesarrollos.com', emailVerified: true },
      role: 'Administrador',
      enabled: true,
    },
    operation: 'delete',
    path: '/audit_log/log-1',
    expected: 'PERMISSION_DENIED',
  },
];
