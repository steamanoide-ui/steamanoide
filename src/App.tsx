import { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  GraduationCap,
  Layers,
  LogOut,
  MessageCircle,
} from 'lucide-react';
import { getGroupTheme } from './constants/steamConfig';
import {
  fetchAllWorkspaceData,
  type WorkspaceData,
} from './lib/supabaseService';
import {
  createLocalGroup,
  getLocalAlumnos,
  getLocalGroups,
  joinLocalGroupByCode,
} from './lib/localGroupsStorage';
import type { SessionUser } from './types';
import { LoginView } from './components/LoginView';
import { GroupsDirectoryView } from './components/GroupsDirectoryView';
import { GroupWorkspaceView } from './components/GroupWorkspaceView';
import { TeacherPanelView } from './components/TeacherPanelView';
import { SupabaseSetupBanner } from './components/SupabaseSetupBanner';

type ActiveScreen = 'workspace' | 'groups' | 'teacher';

export default function App() {
  const [session, setSession] = useState<SessionUser | null>(null);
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
    },
    grupos: [],
    alumnos: [],
    etapas: [],
    evaluaciones: [],
  });
  const [loadingData, setLoadingData] = useState<boolean>(true);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await fetchAllWorkspaceData();
      const localGroups = getLocalGroups();
      const localAlumnos = getLocalAlumnos();

      const existingGroupCodes = new Set(
        data.grupos.map((g) => (g.codigo_grupo || '').toUpperCase()).filter(Boolean)
      );
      const mergedGrupos = [
        ...data.grupos,
        ...localGroups.filter(
          (lg) => !existingGroupCodes.has((lg.codigo_grupo || '').toUpperCase())
        ),
      ];

      const existingAlumnoKeys = new Set(
        data.alumnos.map(
          (a) => `${(a.codigo || '').toUpperCase()}::${a.nombre.trim().toLowerCase()}`
        )
      );
      const mergedAlumnos = [
        ...data.alumnos,
        ...localAlumnos.filter(
          (la) =>
            !existingAlumnoKeys.has(
              `${(la.codigo || '').toUpperCase()}::${la.nombre.trim().toLowerCase()}`
            )
        ),
      ];

      setWorkspace({
        ...data,
        grupos: mergedGrupos,
        alumnos: mergedAlumnos,
      });
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleCreateCodedGroup = async (params: {
    nombre: string;
    grado: string;
    grupoNumero: number;
    codigo: string;
  }) => {
    const { grupo, alumno } = createLocalGroup({
      nombre: params.nombre,
      grado: params.grado,
      grupoNumero: params.grupoNumero,
    });

    setWorkspace((prev) => ({
      ...prev,
      grupos: [...prev.grupos, grupo],
      alumnos: [...prev.alumnos, alumno],
    }));

    setSession({
      role: 'student',
      nombre: alumno.nombre,
      grupoId: grupo.id,
      grupoNumero: grupo.numero,
      codigoGrupo: grupo.codigo_grupo,
      grado: grupo.grado,
      alumnoId: alumno.id,
    });
    setSelectedGroupId(grupo.id);
    setSelectedGroupNumero(grupo.numero);
    setSelectedGroupCode(grupo.codigo_grupo);
    setFocusChatFlag(false);
    setScreen('workspace');

    return { codigoGrupo: grupo.codigo_grupo || '' };
  };

  const handleJoinGroupByCode = async (params: {
    nombre: string;
    codigoGrupo: string;
  }) => {
    const { grupo, alumno } = joinLocalGroupByCode({
      nombre: params.nombre,
      codigoGrupo: params.codigoGrupo,
    });

    setWorkspace((prev) => {
      const hasGroup = prev.grupos.some(
        (g) => (g.codigo_grupo || '').toUpperCase() === (grupo.codigo_grupo || '').toUpperCase()
      );
      const hasAlumno = prev.alumnos.some(
        (a) =>
          (a.codigo || '').toUpperCase() === (alumno.codigo || '').toUpperCase() &&
          a.nombre.trim().toLowerCase() === alumno.nombre.trim().toLowerCase()
      );
      return {
        ...prev,
        grupos: hasGroup ? prev.grupos : [...prev.grupos, grupo],
        alumnos: hasAlumno ? prev.alumnos : [...prev.alumnos, alumno],
      };
    });

    setSession({
      role: 'student',
      nombre: alumno.nombre,
      grupoId: grupo.id,
      grupoNumero: grupo.numero,
      codigoGrupo: grupo.codigo_grupo,
      grado: grupo.grado,
      alumnoId: alumno.id,
    });
    setSelectedGroupId(grupo.id);
    setSelectedGroupNumero(grupo.numero);
    setSelectedGroupCode(grupo.codigo_grupo);
    setFocusChatFlag(false);
    setScreen('workspace');
  };

  const handleTeacherLogin = (nombre: string) => {
    setSession({
      role: 'teacher',
      nombre,
    });
    setScreen('teacher');
    void loadWorkspace();
  };

  const handleLogout = () => {
    setSession(null);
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
        <LoginView
          grupos={workspace.grupos}
          supabaseStatus={workspace.status}
          retryingSupabase={loadingData}
          onRetrySupabase={() => void loadWorkspace()}
          onCreateCodedGroup={handleCreateCodedGroup}
          onJoinGroupByCode={handleJoinGroupByCode}
          onTeacherLogin={handleTeacherLogin}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-20 md:pb-10">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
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
