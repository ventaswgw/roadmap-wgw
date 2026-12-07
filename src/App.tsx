/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AlertCircle, Lock, RotateCcw, X } from 'lucide-react';
import { AdminUsersView } from './components/AdminUsersView';
import { AreasDirectoryView } from './components/AreasDirectoryView';
import { DashboardView } from './components/DashboardView';
import { DataModelModal } from './components/DataModelModal';
import { DecisionsView } from './components/DecisionsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { MilestonesView } from './components/MilestonesView';
import { NotificationsSettingsView } from './components/NotificationsSettingsView';
import { ProjectsDirectoryView } from './components/ProjectsDirectoryView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { Sidebar } from './components/Sidebar';
import { SignaturesTrackingView } from './components/SignaturesTrackingView';
import { TasksExplorerView } from './components/TasksExplorerView';
import { TopBar } from './components/TopBar';
import { UpcomingStageView } from './components/UpcomingStageView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RoadMapProvider, useRoadMap } from './context/RoadMapContext';
import { ToastProvider } from './context/ToastContext';

const MainShell: React.FC = () => {
  const { activeModule, needsAdminSeed, syncError, clearSyncError, retrySync } = useRoadMap();
  const { isAdmin } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#F6F6F4] text-neutral-900">
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-5">
          {syncError && (
            <div className="bg-red-50 border border-red-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{syncError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={retrySync}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-red-200 rounded font-medium hover:bg-red-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reintentar</span>
                </button>
                <button
                  type="button"
                  onClick={clearSyncError}
                  className="p-1 text-red-700 hover:bg-red-100 rounded"
                  aria-label="Cerrar aviso de error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {needsAdminSeed && !isAdmin && (
            <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-900">
              La base centralizada en Firestore aún aguarda la primera inicialización por parte del Administrador del Road Map.
            </div>
          )}

          {activeModule === 'dashboard' && <DashboardView />}
          {activeModule === 'tareas' && <TasksExplorerView />}
          {activeModule === 'proyectos' && <ProjectsDirectoryView />}
          {activeModule === 'areas' && <AreasDirectoryView />}
          {activeModule === 'hitos' && <MilestonesView />}
          {activeModule === 'decisiones' && <DecisionsView />}
          {activeModule === 'firmas' && <SignaturesTrackingView />}
          {activeModule === 'reportes' && <ReportsAnalyticsView />}
          {activeModule === 'usuarios' && isAdmin && <AdminUsersView />}
          {activeModule === 'notificaciones' && isAdmin && <NotificationsSettingsView />}
          {(activeModule === 'cronograma' || activeModule === 'presupuestos') && (
            <UpcomingStageView module={activeModule} />
          )}
        </main>
      </div>

      <DataModelModal />
    </div>
  );
};

const AuthGate: React.FC = () => {
  const { authLoading, userProfile, verificationPendingUser } = useAuth();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F6F4] flex items-center justify-center p-6">
        <div className="bg-white border border-neutral-200 rounded-lg px-6 py-5 flex items-center gap-3 text-xs text-neutral-700">
          <Lock className="w-4 h-4 text-neutral-600" />
          <span>Verificando credenciales y sincronización con WGW Desarrollos...</span>
        </div>
      </div>
    );
  }

  if (!userProfile || verificationPendingUser) {
    return <LoginView />;
  }

  return (
    <RoadMapProvider>
      <MainShell />
    </RoadMapProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AuthGate />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
