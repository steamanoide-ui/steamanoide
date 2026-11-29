import { useEffect, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Edit3,
  Image as ImageIcon,
  KeyRound,
  Lock,
  MessageSquare,
  Save,
  Send,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { GROUP_THEMES, STAGES, getGroupTheme } from '../constants/steamConfig';
import {
  compressAndUploadPhoto,
  matchesGroupScope,
  resolveEtapa2GroupState,
  saveEtapaToSupabase,
  updateGrupoProyecto,
} from '../lib/supabaseService';
import type {
  AlumnoRecord,
  ChatMensaje,
  EtapaComentario,
  EtapaRecord,
  GrupoRecord,
  PropuestaRecord,
  SessionUser,
  VotoEtapa2Record,
} from '../types';
import { Etapa2Workspace, formatCOP } from './Etapa2Workspace';
import { SocraticChatPanel } from './SocraticChatPanel';

interface GroupWorkspaceViewProps {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  session: SessionUser;
  grupos: GrupoRecord[];
  alumnos: AlumnoRecord[];
  etapas: EtapaRecord[];
  propuestas: PropuestaRecord[];
  votosEtapa2: VotoEtapa2Record[];
  etapa2MissingTables?: string[];
  onSelectGroup: (selection: {
    grupoId?: string | number;
    grupoNumero: number;
    codigoGrupo?: string;
  }) => void;
  onBackToGroups: () => void;
  onDataUpdated: () => Promise<void>;
  onRequireMigration?: () => void;
  initialFocusChat?: boolean;
}

export function GroupWorkspaceView({
  grupoId,
  grupoNumero,
  codigoGrupo,
  session,
  grupos,
  alumnos,
  etapas,
  propuestas,
  votosEtapa2,
  etapa2MissingTables = [],
  onSelectGroup,
  onBackToGroups,
  onDataUpdated,
  onRequireMigration,
  initialFocusChat = false,
}: GroupWorkspaceViewProps) {
  const theme = getGroupTheme(grupoNumero);

  const grupoRecord = grupos.find((g) => {
    if (codigoGrupo && g.codigo_grupo === codigoGrupo) return true;
    if (grupoId !== undefined && String(g.id) === String(grupoId)) return true;
    return !codigoGrupo && !g.codigo_grupo && g.numero === grupoNumero;
  });

  const activeCode = codigoGrupo || grupoRecord?.codigo_grupo || '';
  const activeGrupoId = grupoId ?? grupoRecord?.id;

  const members = alumnos.filter((a) => {
    if ((a.rol || 'alumno').toLowerCase() === 'docente') return false;
    if (activeCode && a.codigo) {
      return a.codigo.toUpperCase() === activeCode.toUpperCase();
    }
    if (activeGrupoId !== undefined && a.grupo_id !== null && a.grupo_id !== undefined) {
      return String(a.grupo_id) === String(activeGrupoId) && !a.codigo;
    }
    return !a.codigo && a.grupo_numero === grupoNumero;
  });

  const memberNamesSet = new Set(
    members.map((m) => m.nombre.trim().toLowerCase())
  );

  const groupEtapas = etapas.filter((e) => {
    if (activeCode) {
      if (e.codigo_grupo) {
        return e.codigo_grupo.toUpperCase() === activeCode.toUpperCase();
      }
      const owner = (e.alumno_nombre || e.creado_por || e.ultimo_editor || '')
        .trim()
        .toLowerCase();
      if (owner && memberNamesSet.has(owner)) {
        return e.grupo_numero === grupoNumero;
      }
      return false;
    }
    if (activeGrupoId !== undefined && e.grupo_id !== null && e.grupo_id !== undefined) {
      return String(e.grupo_id) === String(activeGrupoId) && !e.codigo_grupo;
    }
    return !e.codigo_grupo && e.grupo_numero === grupoNumero;
  });

  const [activeStageNum, setActiveStageNum] = useState<number>(1);
  const activeStage = STAGES.find((s) => s.numero === activeStageNum) ?? STAGES[0];

  const groupPropuestas = propuestas.filter((p) =>
    matchesGroupScope(p, activeCode, grupoNumero)
  );
  const groupVotos = votosEtapa2.filter((v) =>
    matchesGroupScope(v, activeCode, grupoNumero)
  );
  const { winner: winningProposal } = resolveEtapa2GroupState(
    groupPropuestas,
    groupVotos
  );
  const isStage3Locked = !winningProposal;

  // For teachers inspecting Etapa 1 inside workspace, allow picking which student's row to view
  const stage1Rows = groupEtapas.filter((e) => e.etapa_numero === 1);
  const [teacherSelectedStudent, setTeacherSelectedStudent] = useState<string>('');

  const targetOwnerName =
    session.role === 'teacher'
      ? teacherSelectedStudent || stage1Rows[0]?.alumno_nombre || session.nombre
      : session.nombre;

  // Etapa 1: 1 row per student (codigo_grupo + alumno_nombre)
  // Etapas 2..7: 1 row per group (codigo_grupo)
  const savedStageRecord =
    activeStageNum === 1
      ? stage1Rows.find(
          (e) =>
            (e.alumno_nombre || e.creado_por || e.ultimo_editor || '')
              .trim()
              .toLowerCase() === targetOwnerName.trim().toLowerCase()
        )
      : groupEtapas.find((e) => e.etapa_numero === activeStageNum);

  const [contenido, setContenido] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [actividadesDone, setActividadesDone] = useState<string[]>([]);
  const [completada, setCompletada] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMensaje[]>([]);
  const [comentarios, setComentarios] = useState<EtapaComentario[]>([]);
  const [nuevoComentario, setNuevoComentario] = useState('');
  const [savingComment, setSavingComment] = useState(false);

  const [proyectoTitulo, setProyectoTitulo] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [savingTitle, setSavingTitle] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingStage, setSavingStage] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [mobileTab, setMobileTab] = useState<'trabajo' | 'mentor'>(
    initialFocusChat ? 'mentor' : 'trabajo'
  );

  useEffect(() => {
    setProyectoTitulo(grupoRecord?.proyecto_titulo || '');
  }, [grupoNumero, activeGrupoId, grupoRecord?.proyecto_titulo]);

  useEffect(() => {
    setContenido(savedStageRecord?.contenido || '');
    setFotoUrl(savedStageRecord?.foto_url || '');
    setActividadesDone(savedStageRecord?.actividades_completadas || []);
    setCompletada(Boolean(savedStageRecord?.completada));
    setChatHistory(savedStageRecord?.chat_historial || []);
    setComentarios(savedStageRecord?.comentarios || []);
    setSaveMessage('');
    setSaveError('');
  }, [
    grupoNumero,
    activeGrupoId,
    activeStageNum,
    targetOwnerName,
    savedStageRecord?.id,
    savedStageRecord?.updated_at,
  ]);

  useEffect(() => {
    if (initialFocusChat) {
      setMobileTab('mentor');
    }
  }, [initialFocusChat]);

  const completedStagesSet = new Set(
    groupEtapas.filter((e) => e.completada).map((e) => e.etapa_numero)
  );
  if (winningProposal) {
    completedStagesSet.add(2);
  }
  const completedStagesCount = completedStagesSet.size;

  // Aggregate comments for Stage 1 across the group so teammates & teacher see who worked
  const visibleComments: EtapaComentario[] = (() => {
    if (activeStageNum === 1) {
      const merged = new Map<string, EtapaComentario>();
      stage1Rows.forEach((row) => {
        (row.comentarios ?? []).forEach((c) => merged.set(c.id, c));
      });
      comentarios.forEach((c) => merged.set(c.id, c));
      return Array.from(merged.values()).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
    }
    return comentarios;
  })();

  const toggleActivity = (id: string) => {
    setActividadesDone((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCopyGroupCode = async () => {
    if (!activeCode) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveError('');
    setUploadingPhoto(true);
    try {
      const url = await compressAndUploadPhoto(file, grupoNumero, activeStageNum);
      setFotoUrl(url);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveStage = async (
    overrideContent?: string,
    overrideComments?: EtapaComentario[],
    overrideChat?: ChatMensaje[]
  ) => {
    setSavingStage(true);
    setSaveMessage('');
    setSaveError('');
    try {
      await saveEtapaToSupabase({
        grupoId: activeGrupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        alumnoNombre: activeStageNum === 1 ? targetOwnerName : session.nombre,
        etapaNumero: activeStageNum,
        titulo: activeStage.titulo,
        contenido: overrideContent !== undefined ? overrideContent : contenido,
        foto_url: fotoUrl,
        actividades_completadas: actividadesDone,
        completada,
        chat_historial: overrideChat !== undefined ? overrideChat : chatHistory,
        comentarios: overrideComments !== undefined ? overrideComments : comentarios,
        ultimo_editor: session.nombre,
      });
      await onDataUpdated();
      const nowTime = new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSaveMessage(`Guardado en Supabase (${nowTime})`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error al guardar en Supabase. Revisa los permisos de la tabla etapas.';
      if (msg.includes('NEEDS_MIGRATION_SQL')) {
        onRequireMigration?.();
        setSaveError(msg.replace('NEEDS_MIGRATION_SQL: ', ''));
      } else {
        setSaveError(msg);
      }
    } finally {
      setSavingStage(false);
    }
  };

  const handleSaveMessages = async (updatedMessages: ChatMensaje[]) => {
    setChatHistory(updatedMessages);
    try {
      await saveEtapaToSupabase({
        grupoId: activeGrupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        alumnoNombre: activeStageNum === 1 ? targetOwnerName : session.nombre,
        etapaNumero: activeStageNum,
        titulo: activeStage.titulo,
        contenido,
        foto_url: fotoUrl,
        actividades_completadas: actividadesDone,
        completada,
        chat_historial: updatedMessages,
        comentarios,
        ultimo_editor: session.nombre,
      });
      await onDataUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('NEEDS_MIGRATION_SQL')) {
        onRequireMigration?.();
      }
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nuevoComentario.trim();
    if (!clean || savingComment) return;

    setSavingComment(true);
    setSaveError('');
    const newComment: EtapaComentario = {
      id: `cmt-${Date.now()}`,
      autor: session.nombre,
      rol: session.role,
      texto: clean,
      created_at: new Date().toISOString(),
    };

    const nextComments = [...comentarios, newComment];
    setComentarios(nextComments);
    setNuevoComentario('');

    try {
      await saveEtapaToSupabase({
        grupoId: activeGrupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        alumnoNombre: activeStageNum === 1 ? targetOwnerName : session.nombre,
        etapaNumero: activeStageNum,
        titulo: activeStage.titulo,
        contenido,
        foto_url: fotoUrl,
        actividades_completadas: actividadesDone,
        completada,
        chat_historial: chatHistory,
        comentarios: nextComments,
        ultimo_editor: session.nombre,
      });
      await onDataUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el comentario.';
      if (msg.includes('NEEDS_MIGRATION_SQL')) {
        onRequireMigration?.();
      }
      setSaveError(msg.replace('NEEDS_MIGRATION_SQL: ', ''));
    } finally {
      setSavingComment(false);
    }
  };

  const handleApplyFormulatedProblem = (formulatedText: string) => {
    setContenido(formulatedText);
    setMobileTab('trabajo');
    setSaveMessage('Problema pasado a tu Etapa 1. Revisa y presiona "Guardar en Supabase".');
  };

  const handleSaveProjectTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTitle(true);
    try {
      await updateGrupoProyecto({
        grupoId: activeGrupoId,
        grupoNumero,
        proyecto_titulo: proyectoTitulo,
      });
      await onDataUpdated();
      setEditingTitle(false);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo actualizar el título.');
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      {/* Colored Group Identity Header */}
      <div
        style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
        className="mb-6 rounded-3xl border p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToGroups}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                9 Grupos
              </button>
              <span
                style={{ backgroundColor: theme.hex }}
                className="inline-flex items-center rounded-lg px-2.5 py-1 font-display text-xs font-bold text-white"
              >
                {grupoRecord?.nombre || theme.nombreDefault}
              </span>
              {activeCode && (
                <button
                  type="button"
                  onClick={handleCopyGroupCode}
                  title="Copiar código único del grupo"
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <KeyRound className="h-3 w-3 text-slate-500" />
                  <span>{activeCode}</span>
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-400" />
                  )}
                </button>
              )}
              <span className="text-xs font-semibold tabular-nums text-slate-700">
                {completedStagesCount} de 7 etapas listas
              </span>
            </div>

            {editingTitle ? (
              <form onSubmit={handleSaveProjectTitle} className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={proyectoTitulo}
                  onChange={(e) => setProyectoTitulo(e.target.value)}
                  placeholder="Nombre de su proyecto STEAM..."
                  className="min-h-[44px] flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingTitle}
                  style={{ backgroundColor: theme.hex }}
                  className="min-h-[44px] rounded-xl px-4 text-sm font-bold text-white"
                >
                  {savingTitle ? 'Guardando...' : 'Guardar título'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTitle(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                  {grupoRecord?.proyecto_titulo || `Proyecto del Grupo ${grupoNumero}`}
                </h1>
                <button
                  type="button"
                  onClick={() => setEditingTitle(true)}
                  aria-label="Editar nombre del proyecto"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/80 text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <Users className="h-3.5 w-3.5" />
              <span>Integrantes:</span>
              <span className="font-medium text-slate-800">
                {members.length > 0
                  ? members.map((m) => m.nombre).join(', ')
                  : 'Aún no hay alumnos registrados en este grupo'}
              </span>
            </div>
          </div>

          {/* Quick 9-group color switcher */}
          <div className="flex flex-wrap gap-1.5">
            {GROUP_THEMES.map((gTheme) => {
              const active = gTheme.numero === grupoNumero && !activeCode;
              return (
                <button
                  key={gTheme.numero}
                  type="button"
                  onClick={() =>
                    onSelectGroup({
                      grupoNumero: gTheme.numero,
                    })
                  }
                  style={{
                    backgroundColor: active ? gTheme.hex : '#FFFFFF',
                    borderColor: active ? gTheme.hex : gTheme.softBorder,
                    color: active ? '#FFFFFF' : gTheme.textAccent,
                  }}
                  className="min-h-[40px] min-w-[40px] rounded-xl border px-2.5 font-display text-xs font-bold tabular-nums transition-transform active:scale-95"
                >
                  E{gTheme.numero}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ruta de 7 Etapas */}
      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-slate-700">
            Ruta de 7 etapas
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Etapa {activeStageNum} de 7
          </span>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2">
          {STAGES.map((st) => {
            const stRecords = groupEtapas.filter((e) => e.etapa_numero === st.numero);
            const isActive = st.numero === activeStageNum;
            const isLocked = st.numero === 3 && isStage3Locked;
            const isDone =
              st.numero === 1 && session.role === 'student'
                ? Boolean(
                    stRecords.find(
                      (e) =>
                        (e.alumno_nombre || e.creado_por || e.ultimo_editor || '')
                          .trim()
                          .toLowerCase() === session.nombre.trim().toLowerCase()
                    )?.completada
                  )
                : st.numero === 2
                ? Boolean(winningProposal) || stRecords.some((e) => e.completada)
                : stRecords.some((e) => e.completada);

            return (
              <button
                key={st.numero}
                type="button"
                onClick={() => setActiveStageNum(st.numero)}
                style={{
                  backgroundColor: isActive ? theme.hex : '#FFFFFF',
                  borderColor: isActive ? theme.hex : isDone ? theme.softBorder : '#E2E8F0',
                  color: isActive ? '#FFFFFF' : isLocked ? '#64748B' : '#0F172A',
                }}
                className="flex min-h-[46px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all whitespace-nowrap"
              >
                <span
                  style={{
                    backgroundColor: isActive
                      ? 'rgba(255,255,255,0.22)'
                      : isDone
                      ? theme.badgeBg
                      : '#F1F5F9',
                    color: isActive ? '#FFFFFF' : isDone ? theme.textAccent : '#475569',
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-bold tabular-nums"
                >
                  {isLocked && !isActive ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : isDone && !isActive ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    st.numero
                  )}
                </span>
                <span>{st.titulo}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile switch between Stage Work and Socratic Mentor */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('trabajo')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
            mobileTab === 'trabajo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Actividades y Evidencia
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('mentor')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
            mobileTab === 'mentor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Mentor ({chatHistory.length})
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Stage Content, Activities, Writing, Photo Upload & Comments */}
        <div
          className={`lg:col-span-7 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 ${
            mobileTab === 'mentor' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                style={{ color: theme.textAccent }}
                className="font-mono text-xs font-bold uppercase tracking-wide"
              >
                Etapa {activeStage.numero} de 7 ·{' '}
                {activeStageNum === 1 ? 'Individual por alumno' : 'Colaborativa por grupo'}
              </span>
              {savedStageRecord?.updated_at && (
                <span className="text-xs text-slate-400 tabular-nums">
                  Último guardado:{' '}
                  {new Date(savedStageRecord.updated_at).toLocaleDateString('es-ES', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            <h2 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
              {activeStage.nombreCompleto}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
              {activeStage.explicacionCorta}
            </p>

            {/* Ownership Indicator for Etapa 1 vs Etapa 2 */}
            {activeStageNum === 1 ? (
              <div
                style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
                className="mt-3 flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-2 font-semibold text-slate-800">
                  <UserCheck className="h-4 w-4 shrink-0" style={{ color: theme.hex }} />
                  <span>
                    Espacio propio de: <strong>{targetOwnerName}</strong>
                  </span>
                </div>
                <span className="text-slate-600 tabular-nums">
                  {stage1Rows.length} {stage1Rows.length === 1 ? 'alumno ha' : 'alumnos han'} guardado Etapa 1
                </span>
              </div>
            ) : activeStageNum === 2 ? (
              <div
                style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
                className="mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold text-slate-800"
              >
                <Users className="h-4 w-4 shrink-0" style={{ color: theme.hex }} />
                <span>
                  Muro del grupo {activeCode ? `(${activeCode})` : ''}: cada quien sube su propuesta individual y votan para elegir la ganadora.
                </span>
              </div>
            ) : activeStageNum === 3 && winningProposal ? (
              <div
                style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
                className="mt-3 rounded-xl border p-3.5 space-y-1"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Award className="h-4 w-4 shrink-0" style={{ color: theme.hex }} />
                  <span>Propuesta ganadora activa: {winningProposal.titulo}</span>
                </div>
                <p className="text-xs text-slate-700">
                  Autor: {winningProposal.nombre_alumno} · Costo: {formatCOP(winningProposal.costo)} · Materiales: {winningProposal.materiales}
                </p>
              </div>
            ) : null}

            {/* Teacher quick switcher across students in Etapa 1 */}
            {activeStageNum === 1 && session.role === 'teacher' && stage1Rows.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-500 mr-1">
                  Ver alumno:
                </span>
                {stage1Rows.map((row) => {
                  const owner = row.alumno_nombre || row.creado_por || row.ultimo_editor || 'Alumno';
                  const active = owner.toLowerCase() === targetOwnerName.toLowerCase();
                  return (
                    <button
                      key={`${row.id}-${owner}`}
                      type="button"
                      onClick={() => setTeacherSelectedStudent(owner)}
                      style={{
                        backgroundColor: active ? theme.hex : '#F8FAFC',
                        color: active ? '#FFFFFF' : '#334155',
                      }}
                      className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold"
                    >
                      {owner}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeStageNum === 2 ? (
            <Etapa2Workspace
              grupoId={activeGrupoId}
              grupoNumero={grupoNumero}
              activeCode={activeCode}
              theme={theme}
              session={session}
              members={members}
              stage1Rows={stage1Rows}
              propuestas={propuestas}
              votosEtapa2={votosEtapa2}
              etapa2MissingTables={etapa2MissingTables}
              onDataUpdated={onDataUpdated}
              onGoToStage={(num) => setActiveStageNum(num)}
            />
          ) : activeStageNum === 3 && isStage3Locked && session.role === 'student' ? (
            <div className="border-t border-slate-100 pt-5">
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200 text-slate-700">
                  <Lock className="h-6 w-6" />
                </div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Etapa 3 bloqueada hasta que haya propuesta ganadora
                </h3>
                <p className="mx-auto max-w-md text-sm text-slate-600 leading-relaxed">
                  Primero suban sus propuestas individuales en la Etapa 2 y elijan por votación (o decisión del profesor) la propuesta ganadora del grupo.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveStageNum(2)}
                  style={{ backgroundColor: theme.hex }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-sm hover:opacity-95"
                >
                  Ir a Etapa 2 (Propuestas y Votación)
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Activities */}
              <div className="border-t border-slate-100 pt-5">
                <h3 className="mb-3 font-display text-sm font-bold text-slate-900">
                  Actividades de la etapa ({actividadesDone.length}/{activeStage.actividades.length})
                </h3>
                <div className="space-y-2">
                  {activeStage.actividades.map((act) => {
                    const checked = actividadesDone.includes(act.id);
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => toggleActivity(act.id)}
                        style={{
                          backgroundColor: checked ? theme.softBg : '#FFFFFF',
                          borderColor: checked ? theme.softBorder : '#E2E8F0',
                        }}
                        className="flex w-full min-h-[48px] items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors"
                      >
                        <span
                          style={{
                            backgroundColor: checked ? theme.hex : '#FFFFFF',
                            borderColor: checked ? theme.hex : '#CBD5E1',
                          }}
                          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-white"
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span
                          className={`text-sm leading-snug ${
                            checked ? 'font-medium text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          {act.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Writing Area */}
              <div className="border-t border-slate-100 pt-5">
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="stage-content"
                    className="font-display text-sm font-bold text-slate-900"
                  >
                    {activeStageNum === 1
                      ? `Tu propuesta de problema (${targetOwnerName})`
                      : 'Bitácora escrita del equipo'}
                  </label>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {contenido.length} caracteres
                  </span>
                </div>
                <textarea
                  id="stage-content"
                  rows={5}
                  value={contenido}
                  onChange={(e) => setContenido(e.target.value)}
                  placeholder={activeStage.promptEscritura}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 leading-relaxed"
                />
              </div>

              {/* Photo Upload */}
              <div className="border-t border-slate-100 pt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-slate-900">
                    Evidencia en foto (boceto, mapa o prototipo)
                  </span>
                  {fotoUrl && (
                    <button
                      type="button"
                      onClick={() => setFotoUrl('')}
                      className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Quitar foto
                    </button>
                  )}
                </div>

                {fotoUrl ? (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                    <img
                      src={fotoUrl}
                      alt={`Evidencia de ${activeStage.nombreCompleto}`}
                      referrerPolicy="no-referrer"
                      className="max-h-72 w-full object-contain bg-slate-100"
                    />
                  </div>
                ) : (
                  <label className="flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center hover:border-slate-400 hover:bg-slate-50 transition-colors">
                    <div className="mb-2 flex items-center gap-2 text-slate-600">
                      <Camera className="h-5 w-5" />
                      <ImageIcon className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-semibold text-slate-800">
                      {uploadingPhoto
                        ? 'Procesando imagen...'
                        : 'Toca para tomar foto o subir desde tu galería'}
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500">
                      Se comprime automáticamente para celular
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoChange}
                      disabled={uploadingPhoto}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {/* Completion toggle + Save to Supabase */}
              <div className="border-t border-slate-100 pt-5 space-y-4">
                <button
                  type="button"
                  onClick={() => setCompletada((prev) => !prev)}
                  className="flex w-full min-h-[48px] items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-left transition-colors hover:bg-slate-100"
                >
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className="h-5 w-5"
                      style={{ color: completada ? theme.hex : '#94A3B8' }}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {completada
                        ? 'Etapa marcada como completada'
                        : 'Marcar esta etapa como completada'}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    {completada ? 'Lista' : 'En progreso'}
                  </span>
                </button>

                {saveError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                    {saveError}
                  </div>
                )}

                {saveMessage && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                    {saveMessage}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleSaveStage()}
                  disabled={savingStage || uploadingPhoto}
                  style={{ backgroundColor: theme.hex }}
                  className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-55 transition-all"
                >
                  <Save className="h-5 w-5" />
                  <span>{savingStage ? 'Guardando en Supabase...' : 'Guardar en Supabase'}</span>
                </button>
              </div>
            </>
          )}

          {/* Comments Section for Etapa 1 and Etapa 2 */}
          {(activeStageNum === 1 || activeStageNum === 2) && (
            <div className="border-t border-slate-200 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-slate-600" />
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Comentarios de Etapa {activeStageNum} ({visibleComments.length})
                  </h3>
                </div>
                <span className="text-xs text-slate-500">
                  Registro de quién trabajó
                </span>
              </div>

              {visibleComments.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
                  Aún no hay comentarios en esta etapa. Escribe un aporte o nota para el equipo.
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {visibleComments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900">
                          {c.autor}
                          {c.rol === 'teacher' ? ' · Profe' : ''}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {new Date(c.created_at).toLocaleString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-700 leading-snug">
                        {c.texto}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={nuevoComentario}
                  onChange={(e) => setNuevoComentario(e.target.value)}
                  placeholder={`Comentar como ${session.nombre}...`}
                  disabled={savingComment}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingComment || !nuevoComentario.trim()}
                  style={{ backgroundColor: theme.hex }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs sm:text-sm font-bold text-white hover:opacity-95 disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Comentar</span>
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right: Tutor Mentor Chat */}
        <div
          className={`lg:col-span-5 ${
            mobileTab === 'trabajo' ? 'hidden lg:block' : 'block'
          }`}
        >
          <SocraticChatPanel
            stage={activeStage}
            theme={theme}
            grupoNombre={grupoRecord?.nombre || theme.nombreDefault}
            codigoGrupo={activeCode}
            alumnoNombre={session.nombre}
            borradorTexto={contenido}
            messages={chatHistory}
            onMessagesSaved={handleSaveMessages}
            onApplyFormulatedProblem={
              activeStageNum === 1 ? handleApplyFormulatedProblem : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}
