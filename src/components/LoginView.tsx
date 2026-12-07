import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const LoginView: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const {
    authError,
    clearAuthError,
    loginWithEmail,
    requestPasswordReset,
    verificationPendingUser,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();

    if (!email.trim()) {
      const msg = 'El campo Correo electrónico es obligatorio.';
      setLocalError(msg);
      showError(msg);
      return;
    }
    if (!password) {
      const msg = 'El campo Contraseña es obligatorio.';
      setLocalError(msg);
      showError(msg);
      return;
    }

    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      setLocalError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();

    if (!email.trim()) {
      const msg = 'El campo Correo electrónico es obligatorio.';
      setLocalError(msg);
      showError(msg);
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      const okMsg =
        'Si el correo corresponde a una cuenta habilitada, recibirás un enlace para restablecer tu contraseña.';
      setInfoMessage(okMsg);
      showSuccess('Correo de recuperación enviado correctamente.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo enviar el correo.';
      setLocalError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setInfoMessage(
        'Correo de verificación enviado. Revisá Recibidos y Spam (remitente noreply@gen-lang-client-0030463718.firebaseapp.com).'
      );
      showSuccess('Correo de verificación enviado correctamente.');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      const msg =
        code === 'auth/too-many-requests'
          ? 'Firebase limitó temporalmente los envíos por demasiadas solicitudes. Esperá unos minutos o revisá Spam por el correo ya enviado.'
          : 'No se pudo enviar el correo de verificación en este momento. Intentá nuevamente en unos minutos.';
      setLocalError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerified = async () => {
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const ok = await refreshVerificationStatus();
      if (!ok) {
        const msg =
          'Tu correo todavía figura sin verificar. Abrí el enlace enviado a tu casilla e intentá de nuevo.';
        setLocalError(msg);
        showError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const visibleError = localError ?? authError;

  return (
    <div className="min-h-screen bg-[#F6F6F4] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="bg-[#14171C] text-white px-6 py-5 rounded-t-lg border border-b-0 border-neutral-900">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-display text-sm font-semibold tracking-tight">
                WGW DESARROLLOS
              </div>
              <h1 className="font-display text-lg font-semibold text-white mt-1">
                Road Map WGW Desarrollos
              </h1>
            </div>
            <div className="w-9 h-9 rounded-md bg-white/10 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-amber-400" />
            </div>
          </div>
          <p className="text-xs text-neutral-400 mt-1.5">
            Acceso privado · Gestión comercial, marketing y coordinación operativa
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-b-lg p-6 space-y-5">
          {verificationPendingUser ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <MailCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-neutral-900">
                    Verificación de correo requerida
                  </h2>
                  <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                    Al crear el usuario desde Firebase Console, el correo{' '}
                    <span className="font-mono text-neutral-900">
                      {verificationPendingUser.email}
                    </span>{' '}
                    inicia sin verificar. Hacé clic en <strong>Enviar correo de verificación</strong> y abrí el enlace recibido (revisá Spam si no aparece en Recibidos).
                  </p>
                </div>
              </div>

              {visibleError && (
                <div className="p-3 border border-red-200 bg-red-50 rounded-md flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{visibleError}</span>
                </div>
              )}

              {infoMessage && (
                <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-md flex items-start gap-2 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCheckVerified}
                  className="w-full py-2.5 px-4 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 disabled:opacity-50"
                >
                  {submitting ? 'Verificando...' : 'Ya verifiqué mi correo'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResendVerification}
                  className="w-full py-2 px-4 text-xs font-medium bg-neutral-100 text-neutral-800 hover:bg-neutral-200 rounded-md disabled:opacity-50"
                >
                  Enviar correo de verificación
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full py-2 px-4 text-xs font-medium text-neutral-600 hover:text-neutral-900"
                >
                  Cerrar sesión e ingresar con otro usuario
                </button>
              </div>
            </div>
          ) : mode === 'login' ? (
            <form noValidate onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-neutral-900">
                  Iniciar sesión
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Ingresá con tus credenciales corporativas previamente autorizadas.
                </p>
              </div>

              {visibleError && (
                <div
                  role="alert"
                  className="p-3 border border-red-200 bg-red-50 rounded-md flex items-start gap-2 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{visibleError}</span>
                </div>
              )}

              {infoMessage && (
                <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-md flex items-start gap-2 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-neutral-700 mb-1"
                >
                  Correo electrónico
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@wgwdesarrollos.com"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-md text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-500"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-neutral-700 mb-1"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 pr-10 text-xs border border-neutral-200 rounded-md text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    setInfoMessage(null);
                    clearAuthError();
                    setMode('reset');
                  }}
                  className="text-xs text-neutral-600 hover:text-neutral-900 hover:underline inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>¿Olvidaste tu contraseña?</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 transition-colors disabled:opacity-60"
              >
                {submitting ? 'Validando acceso...' : 'Ingresar'}
              </button>
            </form>
          ) : (
            <form noValidate onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-neutral-900">
                  Recuperar contraseña
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Te enviaremos un enlace seguro para definir una nueva contraseña.
                </p>
              </div>

              {visibleError && (
                <div
                  role="alert"
                  className="p-3 border border-red-200 bg-red-50 rounded-md flex items-start gap-2 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{visibleError}</span>
                </div>
              )}

              {infoMessage && (
                <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-md flex items-start gap-2 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-medium text-neutral-700 mb-1"
                >
                  Correo electrónico autorizado
                </label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@wgwdesarrollos.com"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-md text-neutral-900 focus:outline-none focus:border-neutral-500"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800 transition-colors disabled:opacity-60"
              >
                {submitting ? 'Enviando enlace...' : 'Enviar correo de recuperación'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  setInfoMessage(null);
                  clearAuthError();
                  setMode('login');
                }}
                className="w-full py-2 px-4 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md inline-flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver al inicio de sesión</span>
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-neutral-200 text-[11px] text-neutral-500 leading-relaxed">
            Sin registro público habilitado. El alta y administración de usuarios se gestiona internamente desde Dirección.
          </div>
        </div>
      </div>
    </div>
  );
};
