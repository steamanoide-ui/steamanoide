import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Download,
  GraduationCap,
  Layers,
  LogOut,
  MessageCircle,
  Upload,
  X,
} from 'lucide-react';
import { getGroupTheme } from './constants/steamConfig';
import {
  downloadCompleteBackup,
  parseAndRestoreBackupFile,
} from './lib/backupService';
import {
  createCodedGroupAndEnroll,
  fetchAllWorkspaceData,
  joinGroupWithCode,
  loginReturningStudent,
  type WorkspaceData,
} from './lib/supabaseService';
import type { SessionUser } from './types';
import { LoginView } from './components/LoginView';
import { GroupsDirectoryView } from './components/GroupsDirectoryView';
import { GroupWorkspaceView } from './components/GroupWorkspaceView';
import { TeacherPanelView } from './components/TeacherPanelView';
import { SupabaseSetupBanner } from './components/SupabaseSetupBanner';

type ActiveScreen = 'workspace' | 'groups' | 'teacher';

export default function App() {
  const [session, setSession] = useState<SessionUser | null>(null);
  const [pendingSession, setPendingSession] = useState<SessionUser | null>(null);
  const [screen, setScreen] = useState<ActiveScreen>('workspace');
  const [selectedGroupId, setSelectedGroupId] = useState<string | number | undefined>(undefined);
  const [selectedGroupNumero, setSelectedGroupNumero] = useState<number>(1);
  const [selectedGroupCode, setSelectedGroupCode] = useState<string | undefined>(undefined);
  const [focusChatFlag, setFocusChatFlag] = useState<boolean>(false);

  const [workspace, setWorkspace] = useState<WorkspaceData>({
    status: {
      connected: true,
      permissionDenied: false,
      missingTables: [],
      etapa2MissingTables: [],
      etapa3MissingTables: [],
    },
    grupos: [],
    alumnos: [],
    etapas: [],
    evaluaciones: [],
    propuestas: [],
    votosEtapa2: [],
    rolesEtapa3: [],
  });
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [backupBanner, setBackupBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    restored?: boolean;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await fetchAllWorkspaceData();
      setWorkspace(data);
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleDownloadBackup = () => {
    try {
      const fileName = downloadCompleteBackup({
        workspace,
        session,
        pendingSession,
        screen,
        selectedGroupId,
        selectedGroupNumero,
        selectedGroupCode,
      });
      setBackupBanner({
        type: 'success',
        text: `Copia completa descargada: ${fileName}`,
      });
    } catch (err: unknown) {
      setBackupBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo generar la copia de respaldo.',
      });
    }
  };

  const handleTriggerRestore = () => {
    restoreInputRef.current?.click();
  };

  const handleRestoreFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const restored = await parseAndRestoreBackupFile(file);
      setWorkspace(restored.workspace);
      setPendingSession(restored.pendingSession);
      setSelectedGroupId(restored.selectedGroupId);
      setSelectedGroupNumero(restored.selectedGroupNumero);
      setSelectedGroupCode(restored.selectedGroupCode);
      setScreen(restored.screen);
      if (restored.session) {
        setSession(restored.session);
      }
      setBackupBanner({
        type: 'success',
        restored: true,
        text: `Copia restaurada (${restored.summary.fecha}): ${restored.summary.gruposCount} grupos, ${restored.summary.alumnosCount} usuarios, ${restored.summary.etapasCount} registros de Etapas 1–7, ${restored.summary.propuestasCount} propuestas y ${restored.summary.evaluacionesCount} rúbricas.`,
      });
    } catch (err: unknown) {
      setBackupBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo restaurar la copia seleccionada.',
      });
    }
  };

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleCreateCodedGroup = async (params: {
    documento: string;
    nombre: string;
    grado: string;
    correo?: string;
    grupoNumero: number;
  }) => {
    const { grupo, alumno, codigoGrupo } = await createCodedGroupAndEnroll(params);

    const nextUser: SessionUser = {
      role: 'student',
      rol: 'alumno',
      nombre: alumno.nombre,
      documento: alumno.documento || params.documento.trim(),
      grupoId: grupo.id,
      grupoNumero: grupo.numero,
      codigoGrupo,
      grado: grupo.grado,
      alumnoId: alumno.id,
    };

    setPendingSession(nextUser);
    await loadWorkspace();
    return { codigoGrupo };
  };

  const handleEnterCreatedGroup = () => {
    if (!pendingSession) return;
    setSession(pendingSession);
    setSelectedGroupId(pendingSession.grupoId);
    setSelectedGroupNumero(pendingSession.grupoNumero || 1);
    setSelectedGroupCode(pendingSession.codigoGrupo);
    setPendingSession(null);
    setFocusChatFlag(false);
    setScreen('workspace');
  };

  const handleJoinGroupByCode = async (params: {
    documento: string;
    nombre: string;
    grado: string;
    correo?: string;
    codigoGrupo: string;
  }) => {
    const { grupo, alumno } = await joinGroupWithCode(params);

    setSession({
      role: 'student',
      rol: 'alumno',
      nombre: alumno.nombre,
      documento: alumno.documento || params.documento.trim(),
      grupoId: grupo.id,
      grupoNumero: grupo.numero,
      codigoGrupo: grupo.codigo_grupo,
      grado: grupo.grado || alumno.grado || undefined,
      alumnoId: alumno.id,
    });
    setSelectedGroupId(grupo.id);
    setSelectedGroupNumero(grupo.numero);
    setSelectedGroupCode(grupo.codigo_grupo);
    setFocusChatFlag(false);
    setScreen('workspace');
    await loadWorkspace();
  };

  const handleReturningLogin = async (params: {
    documento: string;
    codigoGrupo: string;
  }) => {
    const { grupo, alumno } = await loginReturningStudent(params);

    setSession({
      role: 'student',
      rol: 'alumno',
      nombre: alumno.nombre,
      documento: alumno.documento || params.documento.trim(),
      grupoId: grupo.id,
      grupoNumero: grupo.numero,
      codigoGrupo: grupo.codigo_grupo,
      grado: grupo.grado || alumno.grado || undefined,
      alumnoId: alumno.id,
    });
    setSelectedGroupId(grupo.id);
    setSelectedGroupNumero(grupo.numero);
    setSelectedGroupCode(grupo.codigo_grupo);
    setFocusChatFlag(false);
    setScreen('workspace');
    await loadWorkspace();
  };

  const handleTeacherLogin = (nombre: string) => {
    setSession({
      role: 'teacher',
      rol: 'docente',
      nombre,
    });
    setScreen('teacher');
    void loadWorkspace();
  };

  const handleLogout = () => {
    setSession(null);
    setPendingSession(null);
    setFocusChatFlag(false);
  };

  const handleRequireMigration = () => {
    setWorkspace((prev) => ({
      ...prev,
      status: {
        connected: false,
        permissionDenied: false,
        needsMigration: true,
        missingTables: [],
        errorMessage:
          'Actualiza el esquema en Supabase para permitir 1 fila por alumno en Etapa 1 y códigos únicos sin sobrescribir.',
      },
    }));
  };

  const activeTheme = getGroupTheme(selectedGroupNumero);

  if (!session) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreFileChange}
          className="sr-only"
        />
        {backupBanner && (
          <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold ${
                backupBanner.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{backupBanner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBackupBanner(null)}
                aria-label="Cerrar aviso"
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        <LoginView
          grupos={workspace.grupos}
          supabaseStatus={workspace.status}
          retryingSupabase={loadingData}
          onRetrySupabase={() => void loadWorkspace()}
          onCreateCodedGroup={handleCreateCodedGroup}
          onEnterCreatedGroup={handleEnterCreatedGroup}
          onJoinGroupByCode={handleJoinGroupByCode}
          onReturningLogin={handleReturningLogin}
          onTeacherLogin={handleTeacherLogin}
          onDownloadBackup={handleDownloadBackup}
          onRestoreBackup={handleTriggerRestore}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20 md:pb-10">
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleRestoreFileChange}
        className="sr-only"
      />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 min-h-14 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          {/* Zone 1: Brand Wordmark + Backup / Restore Controls */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setFocusChatFlag(false);
                setScreen(session.role === 'teacher' ? 'teacher' : 'workspace');
              }}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            >
              <img
                src="/src/assets/images/steamanoide_emblem_1795758524570.jpg"
                alt="STEAMANOIDE"
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-lg border border-slate-200 object-cover"
              />
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                STEAMANOIDE
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-slate-700 shrink-0" />
                <span>Hacer copia de respaldo</span>
              </button>
              <button
                type="button"
                onClick={handleTriggerRestore}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-slate-700 shrink-0" />
                <span>Restaurar copia</span>
              </button>
            </div>
          </div>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => {
                if (session.role === 'student' && session.grupoNumero) {
                  setSelectedGroupId(session.grupoId);
                  setSelectedGroupNumero(session.grupoNumero);
                  setSelectedGroupCode(session.codigoGrupo);
                }
                setFocusChatFlag(false);
                setScreen('workspace');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 ${
                screen === 'workspace' && !focusChatFlag
                  ? 'text-slate-900 underline decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Mi Grupo
            </button>
            <button
              type="button"
              onClick={() => {
                setFocusChatFlag(false);
                setScreen('groups');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 ${
                screen === 'groups'
                  ? 'text-slate-900 underline decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              9 Grupos
            </button>
            <button
              type="button"
              onClick={() => {
                setFocusChatFlag(true);
                setScreen('workspace');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 ${
                screen === 'workspace' && focusChatFlag
                  ? 'text-slate-900 underline decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Mentor
            </button>
            <button
              type="button"
              onClick={() => {
                setFocusChatFlag(false);
                setScreen('teacher');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 ${
                screen === 'teacher'
                  ? 'text-slate-900 underline decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Panel Profe
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main>
        {backupBanner && (
          <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold ${
                backupBanner.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{backupBanner.text}</span>
              </div>
              <div className="flex items-center gap-2">
                {backupBanner.restored && (
                  <button
                    type="button"
                    onClick={() => {
                      setBackupBanner(null);
                      void loadWorkspace();
                    }}
                    className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100/50"
                  >
                    Recargar desde Supabase
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBackupBanner(null)}
                  aria-label="Cerrar aviso"
                  className="rounded-lg p-1 hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {!workspace.status.connected && (
          <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
            <SupabaseSetupBanner
              status={workspace.status}
              onRetry={() => void loadWorkspace()}
              retrying={loadingData}
            />
          </div>
        )}

        {screen === 'groups' && (
          <GroupsDirectoryView
            grupos={workspace.grupos}
            alumnos={workspace.alumnos}
            etapas={workspace.etapas}
            evaluaciones={workspace.evaluaciones}
            activeGroupId={session.grupoId}
            activeGroupNumero={session.grupoNumero}
            onSelectGroup={(sel) => {
              setSelectedGroupId(sel.grupoId);
              setSelectedGroupNumero(sel.grupoNumero);
              setSelectedGroupCode(sel.codigoGrupo);
              setFocusChatFlag(false);
              setScreen('workspace');
            }}
          />
        )}

        {screen === 'workspace' && (
          <GroupWorkspaceView
            grupoId={selectedGroupId}
            grupoNumero={selectedGroupNumero}
            codigoGrupo={selectedGroupCode}
            session={session}
            grupos={workspace.grupos}
            alumnos={workspace.alumnos}
            etapas={workspace.etapas}
            propuestas={workspace.propuestas}
            votosEtapa2={workspace.votosEtapa2}
            rolesEtapa3={workspace.rolesEtapa3}
            etapa2MissingTables={workspace.status.etapa2MissingTables}
            etapa3MissingTables={workspace.status.etapa3MissingTables}
            onSelectGroup={(sel) => {
              setSelectedGroupId(sel.grupoId);
              setSelectedGroupNumero(sel.grupoNumero);
              setSelectedGroupCode(sel.codigoGrupo);
              setFocusChatFlag(false);
            }}
            onBackToGroups={() => setScreen('groups')}
            onDataUpdated={loadWorkspace}
            onRequireMigration={handleRequireMigration}
            initialFocusChat={focusChatFlag}
          />
        )}

        {screen === 'teacher' && (
          <TeacherPanelView
            session={session}
            grupos={workspace.grupos}
            alumnos={workspace.alumnos}
            etapas={workspace.etapas}
            evaluaciones={workspace.evaluaciones}
            propuestas={workspace.propuestas}
            votosEtapa2={workspace.votosEtapa2}
            rolesEtapa3={workspace.rolesEtapa3}
            onRefresh={loadWorkspace}
            onOpenGroupWorkspace={(sel) => {
              setSelectedGroupId(sel.grupoId);
              setSelectedGroupNumero(sel.grupoNumero);
              setSelectedGroupCode(sel.codigoGrupo);
              setFocusChatFlag(false);
              setScreen('workspace');
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => {
              setFocusChatFlag(false);
              setScreen('workspace');
            }}
            style={
              screen === 'workspace' && !focusChatFlag
                ? { color: activeTheme.hex }
                : undefined
            }
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 text-slate-500"
          >
            <Compass className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Ruta</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFocusChatFlag(false);
              setScreen('groups');
            }}
            style={screen === 'groups' ? { color: activeTheme.hex } : undefined}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 text-slate-500"
          >
            <Layers className="h-5 w-5" />
            <span className="text-[11px] font-semibold">9 Grupos</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFocusChatFlag(true);
              setScreen('workspace');
            }}
            style={
              screen === 'workspace' && focusChatFlag
                ? { color: activeTheme.hex }
                : undefined
            }
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 text-slate-500"
          >
            <MessageCircle className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Mentor</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFocusChatFlag(false);
              setScreen('teacher');
            }}
            style={screen === 'teacher' ? { color: '#0F172A' } : undefined}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 text-slate-500"
          >
            <GraduationCap className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Profe</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
