# Security Specification — ROAD MAP | WGW DESARROLLOS

## 1. Data Invariants
1. **Zero Public Access**: Ningún usuario no autenticado (`request.auth == null`) ni con correo no verificado (`email_verified != true`) puede leer, listar ni escribir en ninguna colección.
2. **Pre-Authorized Active Users Only**: Todo acceso requiere un documento en `/users/{uid}` con `enabled == true` (o ser el administrador inicial verificado `ventas@wgwdesarrollos.com` durante la inicialización). Un usuario deshabilitado (`enabled == false`) pierde inmediatamente lectura y escritura en todas las colecciones.
3. **Strict RBAC Separation**:
   - **Administrador**: lectura y escritura completa en todas las colecciones, incluida la gestión de `/users/{userId}` (crear, editar rol, habilitar/deshabilitar) y eliminación de registros.
   - **Colaborador**: lectura completa del Road Map; creación y edición operativa de tareas (sin modificar responsables, fechas límite ni prioridades reservadas al Administrador, y sin eliminar registros), comentarios, métricas comerciales, oportunidades y operaciones de firma. Sin acceso de escritura a `/users`, `/projects`, `/areas`, `/workstreams`, `/milestones`, `/decisions`.
   - **Consulta**: acceso exclusivamente de lectura (`get`, `list`) sobre las colecciones operativas del Road Map; prohibida toda escritura o eliminación y prohibido listar `/users`.
4. **PII Isolation**: Los perfiles de usuario en `/users/{userId}` contienen correos electrónicos y roles. Solo el propio usuario (`get` de su propio doc) o un Administrador (`get` y `list`) pueden leerlos.
5. **Anti-Shadow-Fields & Validation Blueprints**: Toda creación o actualización valida tipos, tamaños máximos de cadenas, enumeraciones válidas y listas cerradas de claves permitidas (`hasAll` + `hasOnly` en create; `affectedKeys().hasOnly(...)` en update).
6. **Immutable Audit Trail**: Las entradas de `/audit_log/{logId}` son solo de inserción (`create`); nadie puede actualizar ni eliminar registros históricos.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Task Read**: `get /tasks/s1-01` con `auth == null` → `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: `get /tasks/s1-01` con `auth.token.email == 'ventas@wgwdesarrollos.com'` y `email_verified == false` → `PERMISSION_DENIED`.
3. **Self-Registration Privilege Escalation**: Usuario externo autenticado intenta `create /users/{ownUid}` con `{ role: 'Administrador', enabled: true }` → `PERMISSION_DENIED`.
4. **Disabled User Access Attempt**: Usuario con `/users/{uid}.enabled == false` intenta `list /tasks` o `update /tasks/s1-01` → `PERMISSION_DENIED`.
5. **Consulta (Read-Only) Task Mutation**: Usuario con `role == 'Consulta'` intenta `update /tasks/s1-01` (`status: 'Completada'`) → `PERMISSION_DENIED`.
6. **Consulta (Read-Only) Comment Injection**: Usuario con `role == 'Consulta'` intenta agregar comentario en `/tasks/s1-01` → `PERMISSION_DENIED`.
7. **Colaborador Deleting Task**: Usuario con `role == 'Colaborador'` intenta `delete /tasks/s1-01` → `PERMISSION_DENIED`.
8. **Colaborador Modifying Restricted Admin Fields**: Usuario con `role == 'Colaborador'` intenta cambiar `executorResponsible`, `dueDate` o `priority` en `/tasks/s1-01` → `PERMISSION_DENIED`.
9. **Colaborador Listing Users PII**: Usuario con `role == 'Colaborador'` intenta `list /users` o `get /users/{otherUid}` → `PERMISSION_DENIED`.
10. **Shadow Ghost Field Injection**: Admin o Colaborador envía `{ ...validTask, isSuperAdmin: true }` a `/tasks/t-new` → `PERMISSION_DENIED`.
11. **Oversized ID / Resource Poisoning**: Cliente intenta `create /tasks/<1500-char-id>` o `title` de 10,000 caracteres → `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Usuario intenta `update` o `delete` sobre `/audit_log/log-1` → `PERMISSION_DENIED`.
