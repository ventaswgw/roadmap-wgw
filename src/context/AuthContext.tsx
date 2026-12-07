import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { UserAccessProfile, UserRole } from '../types/roadmap';

interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserAccessProfile | null;
  role: UserRole | null;
  isAdmin: boolean;
  canEdit: boolean;
  isReadOnly: boolean;
  authLoading: boolean;
  authError: string | null;
  verificationPendingUser: User | null;
  clearAuthError: () => void;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function translateFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo electrónico o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada en autenticación.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar.';
    case 'auth/network-request-failed':
      return 'Sin conexión con el servicio de autenticación. Verificá tu acceso a internet.';
    case 'auth/operation-not-allowed':
      return 'El proveedor Correo/Contraseña aún no está habilitado en Firebase Authentication.';
    default:
      return 'No se pudo iniciar sesión. Verificá tus credenciales o consultá al administrador.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [verificationPendingUser, setVerificationPendingUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserAccessProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!user) {
        setFirebaseUser(null);
        setVerificationPendingUser(null);
        setUserProfile(null);
        setAuthLoading(false);
        return;
      }

      if (!user.emailVerified) {
        setFirebaseUser(user);
        setVerificationPendingUser(user);
        setUserProfile(null);
        setAuthLoading(false);
        return;
      }

      setVerificationPendingUser(null);
      setFirebaseUser(user);
      setAuthLoading(true);

      const userRef = doc(db, 'users', user.uid);
      unsubscribeProfile = onSnapshot(
        userRef,
        async (snapshot) => {
          if (!snapshot.exists()) {
            const normalizedEmail = (user.email ?? '').trim().toLowerCase();
            if (normalizedEmail === BOOTSTRAP_ADMIN_EMAIL) {
              try {
                const bootstrapProfile: UserAccessProfile = {
                  uid: user.uid,
                  email: normalizedEmail,
                  displayName: user.displayName?.trim() || 'Dirección WGW',
                  role: 'Administrador',
                  enabled: true,
                  createdByUid: user.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                };
                await setDoc(userRef, bootstrapProfile);
                return;
              } catch (err) {
                handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
              }
            }

            setUserProfile(null);
            setAuthError(
              'Tu cuenta no tiene un perfil autorizado activo. Solicitá alta al Administrador del Road Map.'
            );
            setAuthLoading(false);
            await signOut(auth).catch(() => undefined);
            return;
          }

          const data = snapshot.data() as UserAccessProfile;
          if (!data.enabled) {
            setUserProfile(null);
            setAuthError(
              'Tu acceso fue deshabilitado por el Administrador. Se cerró la sesión activa.'
            );
            setAuthLoading(false);
            await signOut(auth).catch(() => undefined);
            return;
          }

          setUserProfile(data);
          setAuthError(null);
          setAuthLoading(false);
        },
        (error) => {
          setAuthLoading(false);
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        }
      );
    });

    return () => {
      if (unsubscribeProfile) unsubscribeProfile();
      unsubscribeAuth();
    };
  }, []);

  const loginWithEmail = async (email: string, password: string): Promise<void> => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      const msg = translateFirebaseAuthError(error);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const requestPasswordReset = async (email: string): Promise<void> => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Ingresá tu correo electrónico para recuperar la contraseña.');
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/invalid-email') {
        throw new Error('El formato del correo electrónico no es válido.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Demasiadas solicitudes. Esperá unos minutos.');
      }
      // Por seguridad, no enumerar usuarios inexistentes; si es otro error de red, informar
      if (code === 'auth/network-request-failed') {
        throw new Error('Error de red al enviar el correo de recuperación.');
      }
    }
  };

  const resendVerificationEmail = async (): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('No hay una sesión activa para verificar.');
    }
    await sendEmailVerification(current);
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    if (current.emailVerified) {
      setVerificationPendingUser(null);
      setFirebaseUser({ ...current });
      // Forzar re-evaluación limpia del perfil mediante re-suscripción: recargar token dispara listener si re-monta o podemos signOut/re-check?
      // Mejor: trigger directo via reload -> usar window.location.reload() o manejar el perfil aquí
      window.location.reload();
      return true;
    }
    return false;
  };

  const logout = async (): Promise<void> => {
    setAuthError(null);
    setUserProfile(null);
    setVerificationPendingUser(null);
    await signOut(auth);
  };

  const value = useMemo<AuthContextValue>(() => {
    const role = userProfile?.role ?? null;
    const isAdmin = role === 'Administrador';
    const canEdit = role === 'Administrador' || role === 'Colaborador';
    const isReadOnly = role === 'Consulta';

    return {
      firebaseUser,
      userProfile,
      role,
      isAdmin,
      canEdit,
      isReadOnly,
      authLoading,
      authError,
      verificationPendingUser,
      clearAuthError: () => setAuthError(null),
      loginWithEmail,
      requestPasswordReset,
      resendVerificationEmail,
      refreshVerificationStatus,
      logout,
    };
  }, [firebaseUser, userProfile, authLoading, authError, verificationPendingUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
